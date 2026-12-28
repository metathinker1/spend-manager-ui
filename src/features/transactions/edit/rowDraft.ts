// Pure editing rules for one transaction row (unit 2 Functional Design §2,
// rules D1–D11; tags: unit 4 rules G1–G7). No React, no DOM: everything here
// is unit-tested directly.
import type { TagRef, TransactionEdit, TransactionRow } from '../../../api/client';
import { formatDate } from '../../../lib/dates';
import { formatCents, formatCentsPlain, parseAmountToCents } from '../../../lib/money';

export const PAYEE_MAX = 200;
export const MEMO_MAX = 500;
/** G2: a tag name is 1–50 characters after trimming. */
export const TAG_NAME_MAX = 50;
/** G4: at most 20 tags on one line (transaction or split). */
export const TAG_MAX_PER_LINE = 20;
export const TOO_MANY_TAGS = `At most ${TAG_MAX_PER_LINE} tags per line`;
export const TAG_TOO_LONG = `Tag names are at most ${TAG_NAME_MAX} characters`;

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
  /** The split's tag names (G1); resolved to ids when saving (G3). */
  tagNames: string[];
}

export interface RowDraft {
  payee: string;
  memo: string;
  /** Only used when the transaction isn't split. */
  categoryId: number | null;
  /** The transaction's own tag names, also on a split transaction (G1). */
  tagNames: string[];
  isSplit: boolean;
  splits: SplitDraft[];
}

export type FocusTarget =
  | { field: 'payee' | 'memo' | 'category' | 'tags' }
  | { field: 'splitCategory' | 'splitMemo' | 'splitTags' | 'splitAmount'; key: string };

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

/** G2: trimmed names, empty ones dropped, case-insensitive duplicates ignored (first wins). */
export function cleanTagNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    const lower = name.toLowerCase();
    if (!name || seen.has(lower)) continue;
    seen.add(lower);
    result.push(name);
  }
  return result;
}

const tagNamesOf = (tags: TagRef[] | undefined) => (tags ?? []).map((tag) => tag.name);

/** D1, G1: the draft for an unedited row. */
export function draftFromRow(row: TransactionRow): RowDraft {
  return {
    payee: row.payee ?? '',
    memo: row.memo ?? '',
    categoryId: row.is_split ? null : row.category_id,
    tagNames: tagNamesOf(row.tags),
    isSplit: row.is_split,
    splits: row.splits.map((split) => ({
      key: `s${split.id}`,
      id: split.id,
      categoryId: split.category_id,
      memo: split.memo ?? '',
      amountText: formatCentsPlain(split.amount_cents),
      sign: split.amount_cents < 0 ? -1 : 1,
      tagNames: tagNamesOf(split.tags),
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
  /**
   * Messages for fields: `payee`, `memo`, `tags`, `split:<key>:memo`,
   * `split:<key>:tags`, `split:<key>:amount`, `splits`.
   */
  fields: Record<string, string>;
  /** Every message in display order; split messages start with "Split n:". */
  messages: string[];
}

/** G2, G4: what's wrong with one line's tags, if anything. */
export function tagProblem(names: readonly string[]): string | undefined {
  if (names.length > TAG_MAX_PER_LINE) return TOO_MANY_TAGS;
  if (names.some((name) => name.trim().length > TAG_NAME_MAX)) return TAG_TOO_LONG;
  return undefined;
}

export const HELD_SPLIT = 'Enter an amount or clear the memo and tags';

/** A split without amount, memo and tags; a prefilled one is dropped on save. */
export function isUnusedSplit(split: SplitDraft): boolean {
  return !split.amountText.trim() && !split.memo.trim() && split.tagNames.length === 0;
}

/**
 * D5: the draft's problems (the service checks the same rules again).
 * `prefilled` splits may stay unused, but a used one needs a category
 * (bulk-categorize-by-payee unit 2, S3–S5).
 */
export function validateDraft(
  draft: RowDraft,
  row: TransactionRow,
  { prefilled = false }: { prefilled?: boolean } = {},
): DraftValidation {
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
  const tags = tagProblem(draft.tagNames);
  if (tags) add('tags', tags);
  if (draft.isSplit) {
    let amountsValid = true;
    draft.splits.forEach((split, index) => {
      if (prefilled && isUnusedSplit(split)) return;
      const n = index + 1;
      if (split.memo.trim().length > MEMO_MAX) {
        const message = `Memo is too long (at most ${MEMO_MAX} characters)`;
        add(`split:${split.key}:memo`, message, `Split ${n}: ${message}`);
      }
      const splitTags = tagProblem(split.tagNames);
      if (splitTags) add(`split:${split.key}:tags`, splitTags, `Split ${n}: ${splitTags}`);
      if (parseAmountToCents(split.amountText) === null) {
        amountsValid = false;
        const message = prefilled && !split.amountText.trim() ? HELD_SPLIT : AMOUNT_MESSAGE;
        add(`split:${split.key}:amount`, message, `Split ${n}: ${message}`);
      } else if (prefilled && split.categoryId === null) {
        add(`split:${split.key}:category`, 'Choose a category', `Split ${n}: Choose a category`);
      }
    });
    if (draft.splits.length === 0) {
      add('splits', 'Add at least one split');
    } else if (prefilled && draft.splits.every(isUnusedSplit)) {
      add('splits', 'Enter at least one amount');
    } else if (amountsValid) {
      const remaining = remainingCents(draft, row);
      if (remaining !== 0) add('splits', `Splits must add up: ${remainingText(remaining, row)}`);
    }
  }
  return { fields, messages };
}

/** G5: tags compare as sets of lowercase names. */
const tagSet = (names: readonly string[]) =>
  [...new Set(names.map((name) => name.trim().toLowerCase()))].sort();

/** The comparable meaning of a draft: trimmed text, amounts in cents, tag sets. */
function normalize(draft: RowDraft) {
  return {
    payee: draft.payee.trim(),
    memo: draft.memo.trim(),
    categoryId: draft.isSplit ? null : draft.categoryId,
    tags: tagSet(draft.tagNames),
    isSplit: draft.isSplit,
    splits: draft.splits.map((split) => ({
      id: split.id,
      categoryId: split.categoryId,
      memo: split.memo.trim(),
      amount: parseAmountToCents(split.amountText) ?? split.amountText.trim(),
      sign: split.sign,
      tags: tagSet(split.tagNames),
    })),
  };
}

/** Whether two drafts mean the same: spelling of amounts and tag order don't matter. */
export function sameDraft(a: RowDraft, b: RowDraft): boolean {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

/** D6: whether the draft differs from the row it started from. */
export function isDirty(draft: RowDraft, row: TransactionRow): boolean {
  return !sameDraft(draft, draftFromRow(row));
}

/**
 * Fields that differ from the row: `payee`, `memo`, `category`, `tags`,
 * `split:<key>` (anything on that split) and `split:<key>:tags`.
 */
export function changedFields(draft: RowDraft, row: TransactionRow): Set<string> {
  const now = normalize(draft);
  const before = normalize(draftFromRow(row));
  const changed = new Set<string>();
  if (now.payee !== before.payee) changed.add('payee');
  if (now.memo !== before.memo) changed.add('memo');
  if (now.categoryId !== before.categoryId || now.isSplit !== before.isSplit) {
    changed.add('category');
  }
  if (JSON.stringify(now.tags) !== JSON.stringify(before.tags)) changed.add('tags');
  draft.splits.forEach((split, index) => {
    const original = before.splits.find((s) => s.id !== null && s.id === split.id);
    const current = now.splits[index];
    if (!original || JSON.stringify(original) !== JSON.stringify(current)) {
      changed.add(`split:${split.key}`);
    }
    if (JSON.stringify(original?.tags ?? []) !== JSON.stringify(current?.tags ?? [])) {
      changed.add(`split:${split.key}:tags`);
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

export function newSplit(key: string, row: TransactionRow, overrides: Partial<SplitDraft> = {}) {
  return {
    key,
    id: null,
    categoryId: null,
    memo: '',
    amountText: '',
    sign: typeSign(row.type),
    tagNames: [],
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
  | { type: 'setTags'; value: string[] }
  | { type: 'setSplitTags'; key: string; value: string[] }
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
    case 'setTags':
      return { draft: { ...draft, tagNames: cleanTagNames(action.value) } };
    case 'setSplitTags':
      return updateSplit(action.key, { tagNames: cleanTagNames(action.value) });
    case 'splitTransaction':
      return splitTransaction(draft, row);
    case 'addSplit':
      return addSplit(draft, row);
    case 'deleteSplit':
      return deleteSplit(draft, action.key);
  }
}

const orNull = (text: string) => text.trim() || null;

/**
 * G3: lowercase name → existing tag. The row's own tags are always known, so
 * when the tag list hasn't loaded every other name is sent as new and the
 * service reuses an existing tag of that name (unit 1 R12).
 */
function knownTags(row: TransactionRow, allTags: readonly TagRef[]): Map<string, TagRef> {
  const known = new Map<string, TagRef>();
  const remember = (tag: TagRef) => known.set(tag.name.toLowerCase(), tag);
  allTags.forEach(remember);
  for (const tag of row.tags ?? []) if (!known.has(tag.name.toLowerCase())) remember(tag);
  for (const split of row.splits) {
    for (const tag of split.tags ?? []) if (!known.has(tag.name.toLowerCase())) remember(tag);
  }
  return known;
}

/** G3, G6: one line's names as existing `tag_ids` and `new_tag_names` (either may be empty). */
export function resolveTags(
  names: readonly string[],
  known: ReadonlyMap<string, TagRef>,
): { tag_ids: number[]; new_tag_names: string[] } {
  const tagIds: number[] = [];
  const newNames: string[] = [];
  for (const name of cleanTagNames(names)) {
    const existing = known.get(name.toLowerCase());
    if (existing) {
      if (!tagIds.includes(existing.id)) tagIds.push(existing.id);
    } else {
      newNames.push(name);
    }
  }
  return { tag_ids: tagIds, new_tag_names: newNames };
}

/**
 * D10: the request body for `PUT /api/transactions/{id}` (call with a valid
 * draft). `allTags` is the cached tag list, or empty while it loads (G3).
 */
export function toTransactionEdit(
  draft: RowDraft,
  row: TransactionRow,
  allTags: readonly TagRef[] = [],
): TransactionEdit {
  const known = knownTags(row, allTags);
  return {
    expected_version: row.version,
    payee: orNull(draft.payee),
    memo: orNull(draft.memo),
    category_id: draft.isSplit ? null : draft.categoryId,
    ...resolveTags(draft.tagNames, known),
    is_split: draft.isSplit,
    splits: draft.isSplit
      ? draft.splits.map((split) => ({
          id: split.id,
          category_id: split.categoryId,
          memo: orNull(split.memo),
          amount_cents: split.sign * (parseAmountToCents(split.amountText) ?? 0),
          ...resolveTags(split.tagNames, known),
        }))
      : [],
  };
}

/** The 0-based split a "Split n: …" message refers to, or `null`. */
export function splitErrorIndex(message: string | undefined): number | null {
  const match = /^Split (\d+):/.exec(message ?? '');
  return match ? Number(match[1]) - 1 : null;
}
