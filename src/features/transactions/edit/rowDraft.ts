// Pure editing rules for one transaction row (unit 2 Functional Design §2,
// rules D1–D11). No React, no DOM: everything here is unit-tested directly.
import type { TransactionEdit, TransactionRow } from '../../../api/client';
import { formatDate } from '../../../lib/dates';
import { formatCents, formatCentsPlain, parseAmountToCents } from '../../../lib/money';

export const PAYEE_MAX = 200;
export const MEMO_MAX = 500;

export type Sign = 1 | -1;

export interface SplitDraft {
  /** Stable React key: `s<id>` for a saved split, `new<n>` for a new one. */
  key: string;
  /** `null` for a split that isn't saved yet. */
  id: number | null;
  categoryId: number | null;
  memo: string;
  /** What the user typed: a positive amount such as `12.50`. */
  amountText: string;
  /** The saved split's sign, or the transaction type's sign for a new split (D3). */
  sign: Sign;
  /** Passed through unchanged until tags can be edited (unit 4). */
  tagIds: number[];
}

export interface RowDraft {
  payee: string;
  memo: string;
  /** Only used when the transaction isn't split. */
  categoryId: number | null;
  tagIds: number[];
  isSplit: boolean;
  splits: SplitDraft[];
}

export type FocusTarget =
  | { field: 'payee' | 'memo' | 'category' }
  | { field: 'splitCategory' | 'splitMemo' | 'splitAmount'; key: string };

/** The DOM `data-focus-id` of a focus target. */
export function focusId(target: FocusTarget): string {
  return 'key' in target ? `${target.field}:${target.key}` : target.field;
}

/** "COSTCO, Feb 14, 2026": names the row in accessible labels and messages. */
export function rowLabel(row: Pick<TransactionRow, 'payee' | 'date'>): string {
  return `${row.payee?.trim() || 'transaction'}, ${formatDate(row.date)}`;
}

/** The sign a new amount takes for this transaction type (D3). */
export function typeSign(type: TransactionRow['type']): Sign {
  return type === 'deposit' ? 1 : -1;
}

/** D1: the draft for an unedited row. */
export function draftFromRow(row: TransactionRow): RowDraft {
  return {
    payee: row.payee ?? '',
    memo: row.memo ?? '',
    categoryId: row.is_split ? null : row.category_id,
    tagIds: (row.tags ?? []).map((tag) => tag.id),
    isSplit: row.is_split,
    splits: row.splits.map((split) => ({
      key: `s${split.id}`,
      id: split.id,
      categoryId: split.category_id,
      memo: split.memo ?? '',
      amountText: formatCentsPlain(split.amount_cents),
      sign: split.amount_cents < 0 ? -1 : 1,
      tagIds: (split.tags ?? []).map((tag) => tag.id),
    })),
  };
}

/** The direction of the transaction's amount: -1 for money out, +1 for money in. */
function direction(row: TransactionRow): Sign {
  if (row.amount_cents === 0) return typeSign(row.type);
  return row.amount_cents < 0 ? -1 : 1;
}

/** A split whose sign is opposite to the transaction's, e.g. a returned item (D3). */
export function isRefundLine(split: SplitDraft, row: TransactionRow): boolean {
  return split.sign !== direction(row);
}

/** D4: signed cents still to assign to splits (invalid amounts count as 0). */
export function remainingCents(draft: RowDraft, row: TransactionRow): number {
  const assigned = draft.splits.reduce(
    (sum, split) => sum + split.sign * (parseAmountToCents(split.amountText) ?? 0),
    0,
  );
  return row.amount_cents - assigned;
}

/** D4: "Remaining $2.50" or "$1.00 over", relative to the transaction's direction. */
export function remainingText(remaining: number, row: TransactionRow): string {
  const relative = remaining * direction(row);
  const amount = formatCents(Math.abs(remaining));
  return relative < 0 ? `${amount} over` : `Remaining ${amount}`;
}

export const AMOUNT_MESSAGE = 'Enter an amount greater than 0 with up to 2 decimals';

export interface DraftValidation {
  /** Messages for fields: `payee`, `memo`, `split:<key>:memo`, `split:<key>:amount`, `splits`. */
  fields: Record<string, string>;
  /** Every message in display order; split messages start with "Split n:". */
  messages: string[];
}

/** D5: the draft's problems (the service checks the same rules again). */
export function validateDraft(draft: RowDraft, row: TransactionRow): DraftValidation {
  const fields: Record<string, string> = {};
  const messages: string[] = [];
  const add = (field: string, message: string, summary = message) => {
    fields[field] = message;
    messages.push(summary);
  };

  if (draft.payee.trim().length > PAYEE_MAX) {
    add('payee', `Payee is too long (at most ${PAYEE_MAX} characters)`);
  }
  if (draft.memo.trim().length > MEMO_MAX) {
    add('memo', `Memo is too long (at most ${MEMO_MAX} characters)`);
  }
  if (draft.isSplit) {
    let amountsValid = true;
    draft.splits.forEach((split, index) => {
      const n = index + 1;
      if (split.memo.trim().length > MEMO_MAX) {
        const message = `Memo is too long (at most ${MEMO_MAX} characters)`;
        add(`split:${split.key}:memo`, message, `Split ${n}: ${message}`);
      }
      if (parseAmountToCents(split.amountText) === null) {
        amountsValid = false;
        add(`split:${split.key}:amount`, AMOUNT_MESSAGE, `Split ${n}: ${AMOUNT_MESSAGE}`);
      }
    });
    if (draft.splits.length === 0) {
      add('splits', 'Add at least one split');
    } else if (amountsValid) {
      const remaining = remainingCents(draft, row);
      if (remaining !== 0) add('splits', `Splits must add up: ${remainingText(remaining, row)}`);
    }
  }
  return { fields, messages };
}

/** The comparable meaning of a draft: trimmed text, amounts in cents. */
function normalize(draft: RowDraft) {
  return {
    payee: draft.payee.trim(),
    memo: draft.memo.trim(),
    categoryId: draft.isSplit ? null : draft.categoryId,
    tagIds: draft.tagIds,
    isSplit: draft.isSplit,
    splits: draft.splits.map((split) => ({
      id: split.id,
      categoryId: split.categoryId,
      memo: split.memo.trim(),
      amount: parseAmountToCents(split.amountText) ?? split.amountText.trim(),
      sign: split.sign,
      tagIds: split.tagIds,
    })),
  };
}

/** D6: whether the draft differs from the row it started from. */
export function isDirty(draft: RowDraft, row: TransactionRow): boolean {
  return JSON.stringify(normalize(draft)) !== JSON.stringify(normalize(draftFromRow(row)));
}

/** Fields that differ from the row: `payee`, `memo`, `category`, `split:<key>`. */
export function changedFields(draft: RowDraft, row: TransactionRow): Set<string> {
  const now = normalize(draft);
  const before = normalize(draftFromRow(row));
  const changed = new Set<string>();
  if (now.payee !== before.payee) changed.add('payee');
  if (now.memo !== before.memo) changed.add('memo');
  if (now.categoryId !== before.categoryId || now.isSplit !== before.isSplit) {
    changed.add('category');
  }
  draft.splits.forEach((split, index) => {
    const original = before.splits.find((s) => s.id !== null && s.id === split.id);
    if (!original || JSON.stringify(original) !== JSON.stringify(now.splits[index])) {
      changed.add(`split:${split.key}`);
    }
  });
  return changed;
}

function nextKey(draft: RowDraft): string {
  const used = draft.splits
    .map((split) => /^new(\d+)$/.exec(split.key)?.[1])
    .filter((n): n is string => n !== undefined)
    .map(Number);
  return `new${Math.max(0, ...used) + 1}`;
}

function newSplit(key: string, row: TransactionRow, overrides: Partial<SplitDraft> = {}) {
  return {
    key,
    id: null,
    categoryId: null,
    memo: '',
    amountText: '',
    sign: typeSign(row.type),
    tagIds: [],
    ...overrides,
  } satisfies SplitDraft;
}

export interface DraftChange {
  draft: RowDraft;
  focus?: FocusTarget;
}

/** D7: turn an ordinary transaction into a split one with two lines. */
export function splitTransaction(draft: RowDraft, row: TransactionRow): DraftChange {
  if (draft.isSplit) return { draft };
  const first = newSplit(nextKey(draft), row, {
    categoryId: draft.categoryId,
    amountText: formatCentsPlain(row.amount_cents),
  });
  const second = newSplit(nextKey({ ...draft, splits: [first] }), row);
  return {
    draft: { ...draft, isSplit: true, categoryId: null, splits: [first, second] },
    focus: { field: 'splitAmount', key: second.key },
  };
}

/** D8: append a split holding whatever is still unassigned. */
export function addSplit(draft: RowDraft, row: TransactionRow): DraftChange {
  const remaining = remainingCents(draft, row);
  const split = newSplit(nextKey(draft), row, {
    amountText: remaining * typeSign(row.type) > 0 ? formatCentsPlain(remaining) : '',
  });
  return {
    draft: { ...draft, splits: [...draft.splits, split] },
    focus: { field: 'splitCategory', key: split.key },
  };
}

/** D9: remove a split; the last one can't be removed. */
export function deleteSplit(draft: RowDraft, key: string): DraftChange {
  if (draft.splits.length <= 1) return { draft };
  const index = draft.splits.findIndex((split) => split.key === key);
  if (index < 0) return { draft };
  const splits = draft.splits.filter((split) => split.key !== key);
  const neighbour = splits[Math.min(index, splits.length - 1)];
  return {
    draft: { ...draft, splits },
    focus: neighbour ? { field: 'splitAmount', key: neighbour.key } : undefined,
  };
}

export type DraftAction =
  | { type: 'setPayee' | 'setMemo'; value: string }
  | { type: 'setCategory'; value: number | null }
  | { type: 'setSplitCategory'; key: string; value: number | null }
  | { type: 'setSplitMemo' | 'setSplitAmount'; key: string; value: string }
  | { type: 'splitTransaction' | 'addSplit' }
  | { type: 'deleteSplit'; key: string };

/** Apply one user action to the draft. */
export function applyDraftAction(
  draft: RowDraft,
  row: TransactionRow,
  action: DraftAction,
): DraftChange {
  const updateSplit = (key: string, patch: Partial<SplitDraft>): DraftChange => ({
    draft: {
      ...draft,
      splits: draft.splits.map((split) => (split.key === key ? { ...split, ...patch } : split)),
    },
  });
  switch (action.type) {
    case 'setPayee':
      return { draft: { ...draft, payee: action.value } };
    case 'setMemo':
      return { draft: { ...draft, memo: action.value } };
    case 'setCategory':
      return { draft: { ...draft, categoryId: action.value } };
    case 'setSplitCategory':
      return updateSplit(action.key, { categoryId: action.value });
    case 'setSplitMemo':
      return updateSplit(action.key, { memo: action.value });
    case 'setSplitAmount':
      return updateSplit(action.key, { amountText: action.value });
    case 'splitTransaction':
      return splitTransaction(draft, row);
    case 'addSplit':
      return addSplit(draft, row);
    case 'deleteSplit':
      return deleteSplit(draft, action.key);
  }
}

const orNull = (text: string) => text.trim() || null;

/** D10: the request body for `PUT /api/transactions/{id}` (call with a valid draft). */
export function toTransactionEdit(draft: RowDraft, row: TransactionRow): TransactionEdit {
  return {
    expected_version: row.version,
    payee: orNull(draft.payee),
    memo: orNull(draft.memo),
    category_id: draft.isSplit ? null : draft.categoryId,
    tag_ids: draft.tagIds,
    new_tag_names: [],
    is_split: draft.isSplit,
    splits: draft.isSplit
      ? draft.splits.map((split) => ({
          id: split.id,
          category_id: split.categoryId,
          memo: orNull(split.memo),
          amount_cents: split.sign * (parseAmountToCents(split.amountText) ?? 0),
          tag_ids: split.tagIds,
          new_tag_names: [],
        }))
      : [],
  };
}

/** The 0-based split a "Split n: …" message refers to, or `null`. */
export function splitErrorIndex(message: string | undefined): number | null {
  const match = /^Split (\d+):/.exec(message ?? '');
  return match ? Number(match[1]) - 1 : null;
}
