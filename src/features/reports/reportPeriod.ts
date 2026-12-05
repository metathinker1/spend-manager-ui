// Report period ↔ URL (Functional Design §2): spending `?year=&month=` or
// `?range=all` (default: current year) plus the line chart's `?category=`
// (2026-12-05 FD U1–U3); matrix `?year=` or `?range=last12` (default).
import { currentYearMonth } from '../../lib/dates';
import type { MatrixQuery, SpendingQuery } from '../../api/queryKeys';

export type SpendingPeriod = SpendingQuery;

export function isAllPeriod(period: SpendingPeriod): period is { range: 'all' } {
  return 'range' in period;
}

/** What the line chart shows: total spending, or one category (`null` = Uncategorized). */
export type SpendingSelection = { kind: 'total' } | { kind: 'category'; categoryId: number | null };

export const TOTAL: SpendingSelection = { kind: 'total' };

function intParam(search: URLSearchParams, name: string, min: number, max: number) {
  const value = search.get(name);
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return n >= min && n <= max ? n : undefined;
}

export function parseSpendingPeriod(search: URLSearchParams, now = new Date()): SpendingPeriod {
  if (search.get('range') === 'all') return { range: 'all' };
  const year = intParam(search, 'year', 1900, 2100);
  const month = intParam(search, 'month', 1, 12);
  if (year === undefined) return { year: currentYearMonth(now).year };
  return month === undefined ? { year } : { year, month };
}

export function serializeSpendingPeriod(period: SpendingPeriod): URLSearchParams {
  if (isAllPeriod(period)) return new URLSearchParams({ range: 'all' });
  const params = new URLSearchParams({ year: String(period.year) });
  if (period.month !== undefined) params.set('month', String(period.month));
  return params;
}

export function parseSelection(search: URLSearchParams): SpendingSelection {
  const value = search.get('category');
  if (value === 'uncategorized') return { kind: 'category', categoryId: null };
  if (value !== null && /^[1-9]\d{0,9}$/.test(value)) {
    return { kind: 'category', categoryId: Number(value) };
  }
  return TOTAL;
}

export function serializeSelection(selection: SpendingSelection): URLSearchParams {
  if (selection.kind === 'total') return new URLSearchParams();
  return new URLSearchParams({ category: String(selection.categoryId ?? 'uncategorized') });
}

/** The URL for a period and a selection; each is kept when the other changes (U3). */
export function spendingSearch(
  period: SpendingPeriod,
  selection: SpendingSelection,
): URLSearchParams {
  const params = serializeSpendingPeriod(period);
  serializeSelection(selection).forEach((value, key) => params.set(key, value));
  return params;
}

export function sameSelection(a: SpendingSelection, b: SpendingSelection): boolean {
  if (a.kind === 'total' || b.kind === 'total') return a.kind === b.kind;
  return a.categoryId === b.categoryId;
}

/** The months the line chart shows for a period (S4); Month marks its month. */
export function lineChartQuery(period: SpendingPeriod): { query: MatrixQuery; marked?: string } {
  if (isAllPeriod(period)) return { query: { range: 'all' } };
  if (period.month === undefined) return { query: { year: period.year } };
  const end = yearMonthKey(period.year, period.month);
  return { query: { range: 'last12', end }, marked: end };
}

function yearMonthKey(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function parseMatrixPeriod(search: URLSearchParams): MatrixQuery {
  const year = intParam(search, 'year', 1900, 2100);
  return year === undefined ? { range: 'last12' } : { year };
}

export function serializeMatrixPeriod(period: MatrixQuery): URLSearchParams {
  return new URLSearchParams(
    'year' in period ? { year: String(period.year) } : { range: 'last12' },
  );
}
