// Pure rules of the Categories & Tags page (unit 5 Functional Design §2,
// rules P1–P8). The service checks the same rules again.
import type { Category, Tag } from '../../api/client';
import { EMPTY_FILTER, serializeFilter } from '../transactions/filterUrl';

export const CATEGORY_NAME_MAX = 100;
export const TAG_NAME_MAX = 50;

export const TRANSFER_WARNING =
  'Lines in a category named Transfer are hidden in the transaction list by default ' +
  'and left out of reports.';

const typeLabel = (type: Category['type']) => (type === 'income' ? 'Income' : 'Expense');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** P1, P2: what's wrong with a category name, if anything. */
export function validateCategoryName(
  name: string,
  type: Category['type'],
  categories: readonly Category[],
  selfId?: number,
): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a name';
  if (trimmed.length > CATEGORY_NAME_MAX) {
    return `Name is too long (at most ${CATEGORY_NAME_MAX} characters)`;
  }
  const clash = categories.find((c) => c.id !== selfId && c.type === type && same(c.name, trimmed));
  if (clash) return `There's already an ${typeLabel(type)} category named "${clash.name}"`;
  return undefined;
}

/** P1, P2: what's wrong with a tag name, if anything. */
export function validateTagName(
  name: string,
  tags: readonly Tag[],
  selfId?: number,
): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a name';
  if (trimmed.length > TAG_NAME_MAX) return `Name is too long (at most ${TAG_NAME_MAX} characters)`;
  const clash = tags.find((t) => t.id !== selfId && same(t.name, trimmed));
  if (clash) return `There's already a tag named "${clash.name}"`;
  return undefined;
}

const isTransferName = (name: string) => same(name, 'transfer');

/** P4: warn when a name becomes, or stops being, "Transfer". */
export function transferWarning(oldName: string | undefined, newName: string): string | undefined {
  const was = oldName !== undefined && isTransferName(oldName);
  const is = isTransferName(newName);
  return was !== is ? TRANSFER_WARNING : undefined;
}

export interface CategoryGroup {
  type: Category['type'];
  label: string;
  categories: Category[];
}

/** Expense then Income, in service order; hidden ones only on request; search by name. */
export function groupCategories(
  categories: readonly Category[],
  showHidden: boolean,
  search: string,
): CategoryGroup[] {
  const needle = search.trim().toLowerCase();
  const visible = categories.filter(
    (c) => (showHidden || !c.is_hidden) && (!needle || c.name.toLowerCase().includes(needle)),
  );
  return (['expense', 'income'] as const)
    .map((type) => ({
      type,
      label: typeLabel(type),
      categories: visible.filter((c) => c.type === type),
    }))
    .filter((group) => group.categories.length > 0);
}

export function filterTags(tags: readonly Tag[], search: string): Tag[] {
  const needle = search.trim().toLowerCase();
  return needle ? tags.filter((t) => t.name.toLowerCase().includes(needle)) : [...tags];
}

/** §3.1: the category's lines for all dates (with transfers for a Transfer category). */
export function linesHref(category: Category): string {
  const params = serializeFilter({
    ...EMPTY_FILTER,
    categoryIds: [category.id],
    includeTransfers: isTransferName(category.name),
  });
  return `/transactions?${params.toString()}`;
}

const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

/** P3: why Delete is disabled, or `undefined` when the category can be deleted. */
export function deleteBlockedReason(category: Category): string | undefined {
  return category.line_count > 0
    ? `Used by ${lines(category.line_count)} — move them to another category first`
    : undefined;
}

/** P7, P8: the tag delete confirmation. */
export function deleteTagMessage(tag: Tag): string {
  return (
    `Delete tag '${tag.name}'? It's on ${lines(tag.line_count)}; it will be removed from them. ` +
    "If it came from MoneyWell it may come back after the next import. This can't be undone."
  );
}

/** P8: the category delete confirmation (only unused categories get here). */
export function deleteCategoryMessage(category: Category): string {
  return `Delete category '${category.name}'? This can't be undone.`;
}

/** §3.3: a new category from a row edit takes the transaction's direction. */
export function typeForTransaction(type: string): Category['type'] {
  return type === 'deposit' ? 'income' : 'expense';
}
