// Spending line chart data (2026-12-05 FD S5–S8): one point per month of the
// category-by-month report, a gap where the selection has no lines.
import type { Category, CategoryByMonthReport } from '../../api/client';
import { formatMonth } from '../../lib/dates';
import type { SpendingSelection } from './reportPeriod';

export interface LinePoint {
  /** Axis label, e.g. `Mar 2026`. */
  month: string;
  /** `YYYY-MM`. */
  key: string;
  /** Dollars; `null` is a gap (no lines that month). */
  spending: number | null;
}

export interface LineSeries {
  points: LinePoint[];
  /** Sum over the months shown ÷ number of months; gaps count as 0 (FR-3.12). */
  averageCents: number;
  /** Axis label of the marked month (Month periods), if it is in the window. */
  markedMonth?: string;
  /** False when every point is a gap. */
  hasLines: boolean;
}

export function lineSeries(
  report: CategoryByMonthReport,
  selection: SpendingSelection,
  markedKey?: string,
): LineSeries {
  let cells: number[];
  let counts: number[];
  if (selection.kind === 'total') {
    cells = report.column_totals_cents;
    counts = report.column_line_counts;
  } else {
    const row = report.rows.find((r) => r.category_id === selection.categoryId);
    cells = row?.cells_cents ?? [];
    counts = row?.line_counts ?? [];
  }
  const points = report.months.map((key, i) => ({
    month: formatMonth(key),
    key,
    spending: (counts[i] ?? 0) > 0 ? (cells[i] ?? 0) / 100 : null,
  }));
  const months = report.months.length;
  const sum = report.months.reduce(
    (total, _key, i) => total + ((counts[i] ?? 0) > 0 ? (cells[i] ?? 0) : 0),
    0,
  );
  return {
    points,
    averageCents: months ? Math.round(sum / months) : 0,
    markedMonth:
      markedKey && report.months.includes(markedKey) ? formatMonth(markedKey) : undefined,
    hasLines: points.some((p) => p.spending !== null),
  };
}

/** Chart title (S8). */
export function lineTitle(
  selection: SpendingSelection,
  report?: CategoryByMonthReport,
  categories?: Category[],
): string {
  if (selection.kind === 'total') return 'Total spending by month';
  if (selection.categoryId === null) return 'Uncategorized by month';
  const name =
    report?.rows.find((r) => r.category_id === selection.categoryId)?.category_name ??
    categories?.find((c) => c.id === selection.categoryId)?.name ??
    'Category';
  return `${name} by month`;
}
