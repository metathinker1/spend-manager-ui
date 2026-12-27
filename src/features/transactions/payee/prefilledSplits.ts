// Splits prefilled with a payee's default categories (bulk-categorize-by-payee
// unit 2 FD §3, rules S1–S6). Pure functions.
import type { Category, TransactionRow } from '../../../api/client';
import { categoriesOf } from '../../payees/payeeRules';
import {
  cleanTagNames,
  type DraftValidation,
  draftFromRow,
  isUnusedSplit,
  MEMO_MAX,
  newSplit,
  type RowDraft,
  sameDraft,
  tagProblem,
  validateDraft,
} from '../edit/rowDraft';

/** S1: the default categories that exist, by name. */
export function prefillCategoryIds(
  defaultIds: readonly number[],
  categories: readonly Category[],
): number[] {
  return categoriesOf(defaultIds, new Map(categories.map((c) => [c.id, c]))).map((c) => c.id);
}

/** S1: one split per category, without amounts. */
export function prefilledDraft(row: TransactionRow, categoryIds: readonly number[]): RowDraft {
  return {
    ...draftFromRow(row),
    isSplit: true,
    categoryId: null,
    splits: categoryIds.map((categoryId, i) => newSplit(`new${i + 1}`, row, { categoryId })),
  };
}

/**
 * S3, S6: what is saved. Unused splits are dropped, and a single used split
 * becomes the transaction's own category, memo and tags.
 */
export function finalDraft(draft: RowDraft): RowDraft {
  const used = draft.splits.filter((split) => !isUnusedSplit(split));
  const [only] = used;
  if (!only || used.length > 1) return { ...draft, splits: used };
  return {
    ...draft,
    isSplit: false,
    categoryId: only.categoryId,
    memo: [draft.memo.trim(), only.memo.trim()].filter(Boolean).join('; '),
    tagNames: cleanTagNames([...draft.tagNames, ...only.tagNames]),
    splits: [],
  };
}

/** S4, S5: the problems of a prefilled draft, including those of joining memo and tags. */
export function validatePrefilled(draft: RowDraft, row: TransactionRow): DraftValidation {
  const validation = validateDraft(draft, row, { prefilled: true });
  const final = finalDraft(draft);
  if (validation.messages.length > 0 || final.isSplit) return validation;
  const memo =
    final.memo.length > MEMO_MAX
      ? `The joined memo is too long (at most ${MEMO_MAX} characters)`
      : undefined;
  const tags = tagProblem(final.tagNames);
  return {
    fields: { ...(memo && { memo }), ...(tags && { tags }) },
    messages: [memo, tags].filter((m) => m !== undefined),
  };
}

export type PrefilledStatus = 'untouched' | 'ready' | 'incomplete';

/** S2, S5. */
export function prefilledStatus(
  draft: RowDraft,
  prefill: RowDraft,
  row: TransactionRow,
): PrefilledStatus {
  if (draft === prefill || sameDraft(draft, prefill)) return 'untouched';
  return validatePrefilled(draft, row).messages.length === 0 ? 'ready' : 'incomplete';
}
