// The one open row edit and its save flow (unit 2 Functional Design §3.4).
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ApiError,
  type Tag,
  type TransactionPage,
  type TransactionRow,
  UNREACHABLE,
} from '../../../api/client';
import { invalidateAfterEdit, useSaveTransaction } from '../../../api/hooks';
import { queryKeys } from '../../../api/queryKeys';
import {
  applyDraftAction,
  type DraftAction,
  draftFromRow,
  type FocusTarget,
  isDirty,
  type RowDraft,
  rowLabel,
  toTransactionEdit,
  validateDraft,
} from './rowDraft';
import { showSaved } from './undoNotification';
import { useUndo } from './useUndo';

export const CONFLICT_MESSAGE =
  'This transaction was changed elsewhere. Reload to see the latest values. ' +
  'Your changes here will be dropped.';
export const UNREACHABLE_MESSAGE = `${UNREACHABLE}. Your changes are still here; try Save again.`;

/** Asks the table to move focus; `seq` changes on every request. */
export interface FocusRequest {
  target: FocusTarget | { field: 'editButton'; rowId: number };
  seq: number;
}

export type RowEditState =
  | { status: 'closed'; focus?: FocusRequest }
  | {
      status: 'editing' | 'saving';
      row: TransactionRow;
      draft: RowDraft;
      focus?: FocusRequest;
      error?: string;
    }
  | {
      status: 'conflict';
      row: TransactionRow;
      draft: RowDraft;
      focus?: FocusRequest;
      message: string;
    };

export type RowEditAction =
  | { type: 'open'; row: TransactionRow; focus: FocusTarget }
  | { type: 'change'; action: DraftAction }
  | { type: 'cancel' }
  | { type: 'saveStart' }
  | { type: 'saved' }
  | { type: 'saveFailed'; message: string }
  | { type: 'conflict'; message: string }
  | { type: 'reloaded'; row: TransactionRow }
  | { type: 'dismissError' };

export const CLOSED: RowEditState = { status: 'closed' };

let focusSeq = 0;
const request = (target: FocusRequest['target']): FocusRequest => ({ target, seq: ++focusSeq });

/** Pure state machine: closed → editing ⇄ saving → closed, saving → conflict → editing. */
export function rowEditReducer(state: RowEditState, action: RowEditAction): RowEditState {
  switch (action.type) {
    case 'open':
      return {
        status: 'editing',
        row: action.row,
        draft: draftFromRow(action.row),
        focus: request(action.focus),
      };
    case 'change': {
      if (state.status !== 'editing') return state;
      const change = applyDraftAction(state.draft, state.row, action.action);
      return {
        ...state,
        draft: change.draft,
        error: undefined,
        focus: change.focus ? request(change.focus) : state.focus,
      };
    }
    case 'cancel':
    case 'saved':
      if (state.status === 'closed') return state;
      return { status: 'closed', focus: request({ field: 'editButton', rowId: state.row.id }) };
    case 'saveStart':
      if (state.status !== 'editing') return state;
      return { ...state, status: 'saving', error: undefined };
    case 'saveFailed':
      if (state.status !== 'saving' && state.status !== 'editing') return state;
      return { ...state, status: 'editing', error: action.message };
    case 'conflict':
      if (state.status !== 'saving') return state;
      return {
        status: 'conflict',
        row: state.row,
        draft: state.draft,
        focus: state.focus,
        message: action.message,
      };
    case 'reloaded':
      if (state.status !== 'conflict') return state;
      return {
        status: 'editing',
        row: action.row,
        draft: draftFromRow(action.row),
        focus: request({ field: 'payee' }),
      };
    case 'dismissError':
      if (state.status !== 'editing') return state;
      return { ...state, error: undefined };
  }
}

/** The freshest copy of a transaction among the cached transaction pages. */
function cachedRow(
  queryClient: ReturnType<typeof useQueryClient>,
  id: number,
): TransactionRow | undefined {
  let found: TransactionRow | undefined;
  for (const [, page] of queryClient.getQueriesData<TransactionPage>({
    queryKey: ['transactions'],
  })) {
    for (const item of page?.items ?? []) {
      if (item.id === id && (!found || item.version > found.version)) found = item;
    }
  }
  return found;
}

export interface LeaveRequest {
  payee: string;
  proceed: () => void;
  stay?: () => void;
}

export interface RowEditOptions {
  /** Called when a row edit opens (bulk selection is cleared then). */
  onOpen?: () => void;
  /** Called after an undo from the notification succeeded. */
  onUndone?: () => void;
}

/** One row edit at a time plus the unsaved-changes guard (FD §3.1, §3.4, §3.5). */
export function useRowEdit({ onOpen, onUndone }: RowEditOptions = {}) {
  const queryClient = useQueryClient();
  const saveMutation = useSaveTransaction();
  const undo = useUndo(onUndone);
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  }, [onOpen]);
  const [state, dispatch] = useReducer(rowEditReducer, CLOSED);
  const [leave, setLeave] = useState<LeaveRequest | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const dirty = state.status !== 'closed' && isDirty(state.draft, state.row);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // Warn before the tab closes or reloads with unsaved changes (NFR-4).
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** Save the open edit; resolves `true` when it saved (or there was nothing to save). */
  const save = useCallback(async (): Promise<boolean> => {
    const current = stateRef.current;
    if (current.status !== 'editing') return false;
    if (!isDirty(current.draft, current.row)) {
      dispatch({ type: 'cancel' });
      return true;
    }
    const [problem] = validateDraft(current.draft, current.row).messages;
    if (problem) {
      dispatch({ type: 'saveFailed', message: problem });
      return false;
    }
    dispatch({ type: 'saveStart' });
    try {
      const result = await saveMutation.mutateAsync({
        id: current.row.id,
        // G3: whatever tags are cached; the row's own tags cover the rest.
        edit: toTransactionEdit(
          current.draft,
          current.row,
          queryClient.getQueryData<Tag[]>(queryKeys.tags) ?? [],
        ),
      });
      await invalidateAfterEdit(queryClient);
      dispatch({ type: 'saved' });
      if (result.change_set_id !== null) {
        const changeSetId = result.change_set_id;
        showSaved({
          text: `Saved ${result.transaction.payee?.trim() || 'transaction'}`,
          onUndo: () => void undo(changeSetId),
        });
      }
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        dispatch({ type: 'conflict', message: CONFLICT_MESSAGE });
      } else if (error instanceof ApiError && error.status === 0) {
        dispatch({ type: 'saveFailed', message: UNREACHABLE_MESSAGE });
      } else {
        const detail = error instanceof ApiError ? error.detail : String(error);
        dispatch({ type: 'saveFailed', message: detail });
      }
      return false;
    }
  }, [queryClient, saveMutation, undo]);

  /** After a conflict: refetch, then restart the edit from the latest row. */
  const reload = useCallback(async () => {
    const current = stateRef.current;
    if (current.status !== 'conflict') return;
    await invalidateAfterEdit(queryClient);
    const fresh = cachedRow(queryClient, current.row.id);
    if (fresh) dispatch({ type: 'reloaded', row: fresh });
    else dispatch({ type: 'cancel' });
  }, [queryClient]);

  /** Run `proceed` now, or after the user saves or discards a dirty draft. */
  const confirmLeave = useCallback((proceed: () => void, stay?: () => void) => {
    const current = stateRef.current;
    if (current.status === 'closed' || !dirtyRef.current) {
      proceed();
      return;
    }
    setLeave({ payee: current.row.payee?.trim() || 'this transaction', proceed, stay });
  }, []);

  /** Open a row's edit, asking first if another row has unsaved changes. */
  const start = useCallback(
    (row: TransactionRow, focus: FocusTarget) => {
      const current = stateRef.current;
      if (current.status !== 'closed' && current.row.id === row.id) return;
      confirmLeave(() => {
        dispatch({ type: 'open', row, focus });
        onOpenRef.current?.();
      });
    },
    [confirmLeave],
  );

  // The ref follows each change at once, so a save in the same event (Ctrl+Enter
  // in Tags adds the typed tag, then saves) sees it.
  const change = useCallback((action: DraftAction) => {
    stateRef.current = rowEditReducer(stateRef.current, { type: 'change', action });
    dispatch({ type: 'change', action });
  }, []);

  /** Enter / Ctrl+Enter: save when the latest draft has changes; otherwise nothing. */
  const submit = useCallback(async (): Promise<boolean> => {
    const current = stateRef.current;
    if (current.status !== 'editing' || !isDirty(current.draft, current.row)) return false;
    return save();
  }, [save]);
  const cancel = useCallback(() => dispatch({ type: 'cancel' }), []);

  const leaveActions = useMemo(
    () => ({
      save: async () => {
        const pending = leave;
        setLeave(null);
        if (pending && (await save())) pending.proceed();
        else pending?.stay?.();
      },
      discard: () => {
        const pending = leave;
        setLeave(null);
        dispatch({ type: 'cancel' });
        pending?.proceed();
      },
      keepEditing: () => {
        const pending = leave;
        setLeave(null);
        pending?.stay?.();
      },
    }),
    [leave, save],
  );

  return {
    state,
    isDirty: dirty,
    label: state.status === 'closed' ? '' : rowLabel(state.row),
    start,
    change,
    cancel,
    save,
    submit,
    reload,
    confirmLeave,
    leave,
    leaveActions,
  };
}

export type RowEdit = ReturnType<typeof useRowEdit>;
