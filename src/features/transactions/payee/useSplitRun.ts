// The split workflow for a payee: prefilled splits, one transaction at a time
// or all covered ones on the page (bulk-categorize-by-payee unit 2 FD §3).
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  type Category,
  type PayeeBulkInfo,
  type Tag,
  type TransactionRow,
  UNREACHABLE,
} from '../../../api/client';
import {
  invalidateAfterEdit,
  useBulkSaveTransactions,
  useSaveTransaction,
} from '../../../api/hooks';
import { queryKeys } from '../../../api/queryKeys';
import {
  applyDraftAction,
  type DraftAction,
  type RowDraft,
  toTransactionEdit,
} from '../edit/rowDraft';
import { showSaved } from '../edit/undoNotification';
import type { FocusRequest } from '../edit/useRowEdit';
import { serializeFilter, type TransactionFilter } from '../filterUrl';
import {
  finalDraft,
  prefillCategoryIds,
  prefilledDraft,
  prefilledStatus,
  type PrefilledStatus,
  validatePrefilled,
} from './prefilledSplits';
import { coveredOnPage, firstPosition, nearestPage, nextCovered, pageOf } from './splitQueue';
import { transactionsText } from './usePayeeCategorize';

export const SPLITS_UNREACHABLE = `${UNREACHABLE}. Your amounts are still here; try again.`;

/** What the user typed for one transaction, with the row it was typed for. */
interface Entry {
  row: TransactionRow;
  draft: RowDraft;
}

interface RunState {
  /** The filter (without page) the workflow was opened for; null when closed. */
  search: string | null;
  many: boolean;
  /** One at a time: the open transaction and where the search for the next one starts. */
  currentId: number | null;
  from: number;
  skipped: ReadonlySet<number>;
  entries: ReadonlyMap<number, Entry>;
  errors: ReadonlyMap<number, string>;
  conflicts: ReadonlySet<number>;
  saving: boolean;
  message?: string;
  focus?: { id: number; request: FocusRequest };
}

const CLOSED: RunState = {
  search: null,
  many: false,
  currentId: null,
  from: 0,
  skipped: new Set(),
  entries: new Map(),
  errors: new Map(),
  conflicts: new Set(),
  saving: false,
};

/** One open transaction, ready to draw. */
export interface OpenSplitRow {
  row: TransactionRow;
  draft: RowDraft;
  status: PrefilledStatus;
  error?: string;
  conflict: boolean;
  focus?: FocusRequest;
}

export interface DiscardRequest {
  count: number;
  proceed: () => void;
  stay?: () => void;
}

interface Options {
  filter: TransactionFilter;
  info: PayeeBulkInfo | undefined;
  /** The transactions of the page shown; empty while another page loads. */
  items: TransactionRow[];
  categories: Category[];
  goToPage: (page: number) => void;
  undo: (changeSetId: number) => Promise<void>;
}

const NO_COVERED: PayeeBulkInfo['covered'] = [];

let focusSeq = 0;
const focusAmount = (id: number, key: string): RunState['focus'] => ({
  id,
  request: { target: { field: 'splitAmount', key }, seq: --focusSeq },
});

function without<T>(map: ReadonlyMap<number, T>, ids: Iterable<number>): Map<number, T> {
  const next = new Map(map);
  for (const id of ids) next.delete(id);
  return next;
}

export function useSplitRun({ filter, info, items, categories, goToPage, undo }: Options) {
  const queryClient = useQueryClient();
  const { mutateAsync: saveOneRow } = useSaveTransaction();
  const { mutateAsync: saveRows } = useBulkSaveTransactions();

  // The ref follows each change at once, so a save in the same event sees it.
  const [state, setState] = useState(CLOSED);
  const latest = useRef(state);
  const update = useCallback((patch: Partial<RunState>) => {
    latest.current = { ...latest.current, ...patch };
    setState(latest.current);
  }, []);
  const [discard, setDiscard] = useState<DiscardRequest | null>(null);

  const search = serializeFilter(filter, { withPage: false }).toString();
  const active = state.search !== null && state.search === search;
  const covered = info?.covered ?? NO_COVERED;
  const defaultIds = info?.default_category_ids;
  const categoryIds = useMemo(
    () => prefillCategoryIds(defaultIds ?? [], categories),
    [defaultIds, categories],
  );
  const coveredIds = useMemo(() => new Set(covered.map((c) => c.transaction_id)), [covered]);
  const prefills = useMemo(
    () =>
      new Map(
        items
          .filter((row) => coveredIds.has(row.id))
          .map((row) => [row.id, prefilledDraft(row, categoryIds)]),
      ),
    [items, coveredIds, categoryIds],
  );

  // A transaction that is no longer covered (changed elsewhere) makes way for the next.
  const current = coveredIds.has(state.currentId ?? -1)
    ? state.currentId
    : (nextCovered(covered, state.skipped, state.from)?.transaction_id ?? null);

  const open = useMemo<OpenSplitRow[]>(() => {
    if (!active) return [];
    return items.flatMap((item) => {
      const prefill = prefills.get(item.id);
      if (!prefill || (!state.many && item.id !== current)) return [];
      const entry = state.entries.get(item.id);
      const row = entry?.row ?? item;
      const draft = entry?.draft ?? prefill;
      return [
        {
          row,
          draft,
          status: prefilledStatus(draft, prefill, row),
          error: state.errors.get(item.id),
          conflict: state.conflicts.has(item.id),
          focus: state.focus?.id === item.id ? state.focus.request : undefined,
        },
      ];
    });
  }, [active, items, prefills, current, state]);

  // What the callbacks read: the latest render, so they can stay stable.
  const view = useRef({ covered, prefills, open, items, page: filter.page, search });
  useEffect(() => {
    view.current = { covered, prefills, open, items, page: filter.page, search };
  });

  /** An open transaction with the very latest draft. */
  const read = useCallback((id: number) => {
    const row = view.current.items.find((item) => item.id === id);
    const prefill = view.current.prefills.get(id);
    if (!row || !prefill) return undefined;
    const entry = latest.current.entries.get(id) ?? { row, draft: prefill };
    return { ...entry, status: prefilledStatus(entry.draft, prefill, entry.row) };
  }, []);

  const touchedCount = useCallback(
    () =>
      latest.current.search === null
        ? 0
        : [...latest.current.entries.keys()].filter((id) => {
            const status = read(id)?.status;
            return status !== undefined && status !== 'untouched';
          }).length,
    [read],
  );

  const touched = open.some((o) => o.status !== 'untouched');
  useEffect(() => {
    if (!touched) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [touched]);

  /** L1: run `proceed` now, or after the entered amounts are discarded. */
  const guard = useCallback(
    (proceed: () => void, stay?: () => void) => {
      if (latest.current.saving) {
        stay?.();
        return;
      }
      const count = touchedCount();
      if (count === 0) proceed();
      else setDiscard({ count, proceed, stay });
    },
    [touchedCount],
  );

  const stop = useCallback(() => update(CLOSED), [update]);

  const clean = { entries: CLOSED.entries, errors: CLOSED.errors, conflicts: CLOSED.conflicts };

  /** Open what belongs on `page`, dropping all drafts; K1 puts the focus on its first amount. */
  const openPage = useCallback(
    (page: number, patch: Partial<RunState> = {}) => {
      const next = { ...latest.current, ...patch };
      const from = firstPosition(page);
      const target = next.many
        ? coveredOnPage(view.current.covered, page)[0]
        : nextCovered(view.current.covered, next.skipped, from);
      update({
        ...patch,
        ...clean,
        message: undefined,
        currentId: target?.transaction_id ?? null,
        from,
        focus: target && focusAmount(target.transaction_id, 'new1'),
      });
      return target;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `clean` is constant
    [update],
  );

  const follow = useCallback(
    (position: number | undefined) => {
      if (position !== undefined && pageOf(position) !== view.current.page) {
        goToPage(pageOf(position));
      }
    },
    [goToPage],
  );

  const start = useCallback(
    (many: boolean) => {
      const target = openPage(view.current.page, {
        ...CLOSED,
        search: view.current.search,
        many,
      });
      if (!many) follow(target?.position);
    },
    [openPage, follow],
  );

  const setMany = useCallback(
    (many: boolean) =>
      guard(() => {
        const target = openPage(view.current.page, { many, skipped: CLOSED.skipped });
        if (!many) follow(target?.position);
      }),
    [guard, openPage, follow],
  );

  /** M4: go where the nearest open or waiting transactions are. */
  const goToNearest = useCallback(
    () =>
      guard(() => {
        const { covered: all, page } = view.current;
        const next = latest.current.many
          ? nearestPage(all, page)
          : pageOf(nextCovered(all, latest.current.skipped, latest.current.from)?.position ?? 0);
        if (next === undefined) return;
        openPage(next);
        if (next !== page) goToPage(next);
      }),
    [guard, openPage, goToPage],
  );

  /** O2, O3: the next covered transaction from `from` on, or the end. */
  const advance = useCallback(
    (from: number) => {
      const fresh = queryClient.getQueryData<PayeeBulkInfo>(
        queryKeys.payeeBulk(view.current.search),
      );
      const { skipped } = latest.current;
      const next = nextCovered(fresh?.covered ?? [], skipped, from);
      if (!next) {
        stop();
        notifications.show({
          message: skipped.size ? `Done. ${skipped.size} skipped` : 'All done',
          autoClose: 5_000,
        });
        return;
      }
      update({
        ...clean,
        saving: false,
        message: undefined,
        currentId: next.transaction_id,
        from: next.position,
        focus: focusAmount(next.transaction_id, 'new1'),
      });
      follow(next.position);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `clean` is constant
    [queryClient, stop, update, follow],
  );

  const positionOf = (id: number) =>
    view.current.covered.find((c) => c.transaction_id === id)?.position ?? latest.current.from;

  const skip = useCallback(
    (id: number) =>
      guard(() => {
        update({ skipped: new Set(latest.current.skipped).add(id) });
        advance(positionOf(id));
      }),
    [guard, update, advance],
  );

  const change = useCallback(
    (id: number, action: DraftAction) => {
      const entry = read(id);
      if (!entry || latest.current.saving || latest.current.conflicts.has(id)) return;
      const { draft, focus } = applyDraftAction(entry.draft, entry.row, action);
      update({
        entries: new Map(latest.current.entries).set(id, { row: entry.row, draft }),
        errors: without(latest.current.errors, [id]),
        ...(focus && { focus: { id, request: { target: focus, seq: --focusSeq } } }),
      });
    },
    [read, update],
  );

  const editOf = useCallback(
    (entry: Entry) =>
      toTransactionEdit(
        finalDraft(entry.draft),
        entry.row,
        queryClient.getQueryData<Tag[]>(queryKeys.tags) ?? [],
      ),
    [queryClient],
  );

  /** Keep every draft and say what went wrong (M5). */
  const fail = useCallback(
    (error: unknown, sent: number[]) => {
      const patch: Partial<RunState> = { saving: false };
      if (!(error instanceof ApiError)) {
        update({ ...patch, message: String(error) });
        return;
      }
      if (error.status === 409) {
        const listed = (error.body as { transaction_ids?: number[] } | undefined)?.transaction_ids;
        const changed = listed?.length ? listed : sent;
        update({
          ...patch,
          conflicts: new Set([...latest.current.conflicts, ...changed]),
          message: `Nothing was saved: ${transactionsText(changed.length)} changed elsewhere`,
        });
        return;
      }
      // The service names the transaction: "Transaction 12: Splits total …".
      const [, id, detail] = /^Transaction (\d+): (.*)$/s.exec(error.detail) ?? [];
      update({
        ...patch,
        ...(id && { errors: new Map(latest.current.errors).set(Number(id), detail!) }),
        message:
          error.status === 0
            ? SPLITS_UNREACHABLE
            : `Nothing was saved: ${id ? "one transaction isn't accepted" : error.detail}`,
      });
    },
    [update],
  );

  /** O4: save one transaction, then open the next. */
  const saveOne = useCallback(
    async (id: number) => {
      const entry = read(id);
      if (!entry || latest.current.saving || latest.current.conflicts.has(id)) return;
      if (entry.status !== 'ready') {
        const [problem] = validatePrefilled(entry.draft, entry.row).messages;
        if (problem) update({ errors: new Map(latest.current.errors).set(id, problem) });
        return;
      }
      const position = positionOf(id);
      update({ saving: true, message: undefined });
      try {
        const result = await saveOneRow({ id, edit: editOf(entry) });
        await invalidateAfterEdit(queryClient);
        const changeSetId = result.change_set_id;
        if (changeSetId !== null) {
          showSaved({
            text: `Saved ${result.transaction.payee?.trim() || 'transaction'}`,
            onUndo: () => void undo(changeSetId),
          });
        }
      } catch (error) {
        fail(error, [id]);
        return;
      }
      advance(position);
    },
    [read, update, saveOneRow, editOf, queryClient, undo, fail, advance],
  );

  /** M2, M3: save the ready transactions together; the others stay as they are. */
  const saveAll = useCallback(async () => {
    if (latest.current.saving) return;
    const entries = view.current.open.flatMap(({ row }) => {
      const entry = read(row.id);
      return entry && !latest.current.conflicts.has(row.id) ? [entry] : [];
    });
    const ready = entries.filter((e) => e.status === 'ready');
    const incomplete = entries.filter((e) => e.status === 'incomplete');
    const errors = new Map(
      incomplete.map((e) => [e.row.id, validatePrefilled(e.draft, e.row).messages[0]!]),
    );
    const notSaved = incomplete.length
      ? `${incomplete.length} not saved: amounts don't add up or something is missing`
      : undefined;
    if (ready.length === 0) {
      update({ errors, message: notSaved });
      return;
    }
    const ids = ready.map((e) => e.row.id);
    update({ saving: true, errors, message: undefined });
    try {
      const result = await saveRows({
        items: ready.map((e) => ({ transaction_id: e.row.id, edit: editOf(e) })),
      });
      await invalidateAfterEdit(queryClient);
      showSaved({
        text: `Saved ${transactionsText(ids.length)}`,
        onUndo: () => void undo(result.change_set_id),
      });
    } catch (error) {
      fail(error, ids);
      return;
    }
    const left = queryClient.getQueryData<PayeeBulkInfo>(queryKeys.payeeBulk(view.current.search));
    if (left?.covered.length === 0) {
      stop();
      notifications.show({ message: 'All done', autoClose: 5_000 });
      return;
    }
    update({
      saving: false,
      message: notSaved,
      entries: without(latest.current.entries, ids),
    });
  }, [read, update, saveRows, editOf, queryClient, undo, fail, stop]);

  /** After a conflict: read again and start that transaction over. */
  const reload = useCallback(
    async (id: number) => {
      await invalidateAfterEdit(queryClient);
      const conflicts = new Set(latest.current.conflicts);
      conflicts.delete(id);
      update({
        conflicts,
        entries: without(latest.current.entries, [id]),
        errors: without(latest.current.errors, [id]),
        message: undefined,
      });
    },
    [queryClient, update],
  );

  /** K2: Enter in an amount goes on; in one-at-a-time mode a ready transaction is saved. */
  const enter = useCallback(
    (id: number, field: string | undefined) => {
      const entry = read(id);
      if (!entry) return;
      const { many } = latest.current;
      if (entry.status === 'ready') {
        if (!many) {
          void saveOne(id);
          return;
        }
        const rows = view.current.open;
        const next = rows[rows.findIndex((o) => o.row.id === id) + 1];
        const key = next && read(next.row.id)?.draft.splits[0]?.key;
        if (key) update({ focus: focusAmount(next.row.id, key) });
        return;
      }
      const splits = entry.draft.splits;
      const index = splits.findIndex((s) => `splitAmount:${s.key}` === field);
      const next = index >= 0 ? splits[index + 1] : undefined;
      if (next) update({ focus: focusAmount(id, next.key) });
    },
    [read, saveOne, update],
  );

  const submit = useCallback(
    (id: number) => void (latest.current.many ? saveAll() : saveOne(id)),
    [saveAll, saveOne],
  );
  const close = useCallback(() => guard(stop), [guard, stop]);

  const discardActions = useMemo(
    () => ({
      discard: () => {
        setDiscard(null);
        update({ entries: new Map(), errors: new Map(), conflicts: new Set() });
        discard?.proceed();
      },
      keep: () => {
        setDiscard(null);
        discard?.stay?.();
      },
    }),
    [discard, update],
  );

  return {
    active,
    many: state.many,
    saving: state.saving,
    message: state.message,
    open,
    left:
      covered.length -
      (state.many ? 0 : [...state.skipped].filter((id) => coveredIds.has(id)).length),
    ready: open.filter((o) => o.status === 'ready' && !o.conflict).length,
    categoryIds,
    discard,
    discardActions,
    /** Whether amounts would be lost now (reads the latest state, not the last render). */
    hasUnsaved: useCallback(() => touchedCount() > 0, [touchedCount]),
    guard,
    start,
    stop,
    close,
    setMany,
    openPage,
    goToNearest,
    skip,
    change,
    saveOne,
    saveAll,
    reload,
    enter,
    submit,
  };
}

export type SplitRun = ReturnType<typeof useSplitRun>;
