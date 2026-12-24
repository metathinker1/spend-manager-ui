// Payees page rules (payee-default-categories unit 2 FD §3, R1–R5).
import type { Category, PayeeDefault, PayeeDefaultProposal } from '../../api/client';
import { formatDate, isoDate } from '../../lib/dates';
import { byVisibility } from '../transactions/categoryOptions';

export type PayeeKind = 'none' | 'single' | 'multiple';
export type KindFilter = 'all' | PayeeKind;

export const KIND_LABELS: Record<PayeeKind, string> = {
  none: 'None',
  single: 'Single',
  multiple: 'Multiple',
};

export const KIND_FILTER_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'single', label: 'Single' },
  { value: 'multiple', label: 'Multiple' },
  { value: 'none', label: 'No default' },
];

/** R1: no default, a single default (applied on import) or several. */
export function kindOf(entry: Pick<PayeeDefault, 'category_ids'>): PayeeKind {
  const n = entry.category_ids.length;
  return n === 0 ? 'none' : n === 1 ? 'single' : 'multiple';
}

export interface PayeeFilter {
  q: string;
  kind: KindFilter;
}

const KINDS = new Set<string>(['all', 'none', 'single', 'multiple']);

export function parsePayeeFilter(params: URLSearchParams): PayeeFilter {
  const kind = params.get('kind') ?? 'all';
  return { q: params.get('q') ?? '', kind: KINDS.has(kind) ? (kind as KindFilter) : 'all' };
}

export function serializePayeeFilter({ q, kind }: PayeeFilter): Record<string, string> {
  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (kind !== 'all') params.kind = kind;
  return params;
}

/** R1, R2: kind filter, then a case-insensitive substring of name or key. */
export function filterPayees(
  entries: readonly PayeeDefault[],
  filter: PayeeFilter,
): PayeeDefault[] {
  const needle = filter.q.trim().toLowerCase();
  return entries.filter(
    (entry) =>
      (filter.kind === 'all' || kindOf(entry) === filter.kind) &&
      (!needle ||
        entry.display_name.toLowerCase().includes(needle) ||
        entry.payee_key.includes(needle)),
  );
}

/**
 * R3: Expense and Income groups for the default-categories picker. Hidden
 * categories are left out unless the entry already has them (`keepIds`).
 * No "Uncategorized": an empty selection means no default.
 */
export function payeeCategoryOptions(
  categories: readonly Category[],
  keepIds: readonly number[] = [],
) {
  const keep = new Set(keepIds);
  const group = (type: Category['type']) =>
    byVisibility(categories.filter((c) => c.type === type && (!c.is_hidden || keep.has(c.id)))).map(
      (c) => ({ value: String(c.id), label: c.is_hidden ? `${c.name} (hidden)` : c.name }),
    );
  return [
    { group: 'Expense', items: group('expense') },
    { group: 'Income', items: group('income') },
  ].filter((g) => g.items.length > 0);
}

/** R4: the categories of `ids` that exist, sorted by name. */
export function categoriesOf(ids: readonly number[], byId: ReadonlyMap<number, Category>) {
  return ids
    .map((id) => byId.get(id))
    .filter((c): c is Category => c !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Category names for text such as the initialize preview; "—" when none. */
export function categoryNames(ids: readonly number[], byId: ReadonlyMap<number, Category>): string {
  const names = categoriesOf(ids, byId).map((c) => c.name);
  return names.length ? names.join(', ') : '—';
}

/** R5: new proposals start selected, changed ones don't. */
export function initialSelection(proposals: readonly PayeeDefaultProposal[]): Set<string> {
  return new Set(proposals.filter((p) => p.status === 'new').map((p) => p.payee_key));
}

/** `updated_at` (ISO date-time) as a local date, e.g. `Dec 24, 2026`. */
export function formatUpdated(updatedAt: string): string {
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return updatedAt;
  return formatDate(isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate()));
}

/** "Payee defaults: 3 added, 1 replaced" (+ ", 2 skipped" when any). */
export function initializeMessage(result: {
  added: number;
  replaced: number;
  skipped: number;
}): string {
  const parts = [`${result.added} added`, `${result.replaced} replaced`];
  if (result.skipped) parts.push(`${result.skipped} skipped`);
  return `Payee defaults: ${parts.join(', ')}`;
}
