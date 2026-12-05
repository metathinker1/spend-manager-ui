import type { CategoryByMonthReport } from '../../api/client';
import { lineSeries, lineTitle } from './spendingLineData';

const report: CategoryByMonthReport = {
  period: {
    kind: 'last12',
    date_from: '2026-01-01',
    date_to: '2026-04-30',
    label: '2026-01 to 2026-04',
    months: ['2026-01', '2026-02', '2026-03', '2026-04'],
  },
  months: ['2026-01', '2026-02', '2026-03', '2026-04'],
  rows: [
    {
      category_id: 10,
      category_name: 'Groceries',
      cells_cents: [5000, 0, -1500, 0],
      line_counts: [1, 0, 1, 2],
      total_cents: 3500,
    },
    {
      category_id: null,
      category_name: 'Uncategorized',
      cells_cents: [0, 1234, 0, 0],
      line_counts: [0, 1, 0, 0],
      total_cents: 1234,
    },
  ],
  column_totals_cents: [5000, 1234, -1500, 0],
  column_line_counts: [1, 1, 1, 2],
  grand_total_cents: 4734,
};

describe('lineSeries', () => {
  it('uses the column totals for Total', () => {
    const series = lineSeries(report, { kind: 'total' });

    expect(series.points.map((p) => p.spending)).toEqual([50, 12.34, -15, 0]);
    expect(series.points[0]).toEqual({ month: 'Jan 2026', key: '2026-01', spending: 50 });
    expect(series.averageCents).toBe(1184); // 4734 / 4, rounded
    expect(series.hasLines).toBe(true);
  });

  it('leaves a gap where a category has no lines, and plots 0 where lines net to zero', () => {
    const series = lineSeries(report, { kind: 'category', categoryId: 10 });

    expect(series.points.map((p) => p.spending)).toEqual([50, null, -15, 0]);
    expect(series.averageCents).toBe(875); // (5000 + 0 - 1500 + 0) / 4, gap counted as 0
  });

  it('finds the Uncategorized row', () => {
    const series = lineSeries(report, { kind: 'category', categoryId: null });

    expect(series.points.map((p) => p.spending)).toEqual([null, 12.34, null, null]);
    expect(series.averageCents).toBe(309); // 1234 / 4 = 308.5
  });

  it('shows only gaps for a category with no row', () => {
    const series = lineSeries(report, { kind: 'category', categoryId: 99 });

    expect(series.points.every((p) => p.spending === null)).toBe(true);
    expect(series.hasLines).toBe(false);
    expect(series.averageCents).toBe(0);
  });

  it('marks a month that is in the window', () => {
    expect(lineSeries(report, { kind: 'total' }, '2026-04').markedMonth).toBe('Apr 2026');
    expect(lineSeries(report, { kind: 'total' }, '2025-04').markedMonth).toBeUndefined();
    expect(lineSeries(report, { kind: 'total' }).markedMonth).toBeUndefined();
  });

  it('handles an empty report', () => {
    const empty = {
      ...report,
      months: [],
      rows: [],
      column_totals_cents: [],
      column_line_counts: [],
    };

    expect(lineSeries(empty, { kind: 'total' })).toEqual({
      points: [],
      averageCents: 0,
      markedMonth: undefined,
      hasLines: false,
    });
  });
});

describe('lineTitle', () => {
  const categories = [
    { id: 11, name: 'Household', type: 'expense' as const, is_hidden: false, line_count: 0 },
  ];

  it('names the selection', () => {
    expect(lineTitle({ kind: 'total' })).toBe('Total spending by month');
    expect(lineTitle({ kind: 'category', categoryId: null })).toBe('Uncategorized by month');
    expect(lineTitle({ kind: 'category', categoryId: 10 }, report)).toBe('Groceries by month');
  });

  it('falls back to the category list, then to "Category"', () => {
    expect(lineTitle({ kind: 'category', categoryId: 11 }, report, categories)).toBe(
      'Household by month',
    );
    expect(lineTitle({ kind: 'category', categoryId: 12 }, report, categories)).toBe(
      'Category by month',
    );
  });
});
