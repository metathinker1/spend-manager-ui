// Which lines can be selected for bulk categorize and the request they make
// (unit 3 plan, rules B-UI1, B-UI2, B-UI4, B-UI7). Pure functions.
import type { BulkCategorize, TransactionRow } from '../../../api/client';

type BulkLine = BulkCategorize['lines'][number];

/** `t:<transactionId>` for an ordinary transaction, `s:<transactionId>:<splitId>` for a split. */
export type LineKey = `t:${number}` | `s:${number}:${number}`;

export const MAX_BULK_LINES = 200;
export const TOO_MANY_LINES = `Select at most ${MAX_BULK_LINES} lines`;

export const transactionKey = (id: number): LineKey => `t:${id}`;
export const splitKey = (transactionId: number, splitId: number): LineKey =>
  `s:${transactionId}:${splitId}`;

/** Every line on the page in page order; splits only of expanded transactions when given. */
export function lineKeys(
  items: TransactionRow[],
  isExpanded: (item: TransactionRow) => boolean = () => true,
): LineKey[] {
  return items.flatMap((item) => {
    if (!item.is_split) return [transactionKey(item.id)];
    return isExpanded(item) ? item.splits.map((split) => splitKey(item.id, split.id)) : [];
  });
}

/** Drop selected lines that are no longer on the page; the same set if nothing changed. */
export function pruneSelection(
  selected: ReadonlySet<LineKey>,
  items: TransactionRow[],
): ReadonlySet<LineKey> {
  const present = new Set(lineKeys(items));
  const kept = [...selected].filter((key) => present.has(key));
  return kept.length === selected.size ? selected : new Set(kept);
}

export type HeaderState = 'none' | 'some' | 'all';

/** The header checkbox: all, some or none of the visible lines selected. */
export function headerState(selected: ReadonlySet<LineKey>, visible: LineKey[]): HeaderState {
  const count = visible.filter((key) => selected.has(key)).length;
  if (count === 0) return 'none';
  return count === visible.length ? 'all' : 'some';
}

/**
 * The bulk request: one line per selected key in page order, each with its
 * transaction's version from the page data.
 */
export function toBulkCategorize(
  selected: ReadonlySet<LineKey>,
  items: TransactionRow[],
  categoryId: number | null,
): BulkCategorize {
  const lines = items.flatMap((item): BulkLine[] => {
    if (!item.is_split) {
      return selected.has(transactionKey(item.id))
        ? [{ transaction_id: item.id, split_id: null, expected_version: item.version }]
        : [];
    }
    return item.splits
      .filter((split) => selected.has(splitKey(item.id, split.id)))
      .map((split) => ({
        transaction_id: item.id,
        split_id: split.id,
        expected_version: item.version,
      }));
  });
  return { category_id: categoryId, lines };
}
