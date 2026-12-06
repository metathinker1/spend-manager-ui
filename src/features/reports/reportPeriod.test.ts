import {
  lineChartQuery,
  parseMatrixPeriod,
  parseSelection,
  parseSpendingPeriod,
  sameSelection,
  serializeMatrixPeriod,
  serializeSelection,
  serializeSpendingPeriod,
  spendingSearch,
  TOTAL,
} from './reportPeriod';

const NOW = new Date(2026, 10, 1);
const params = (query: string) => new URLSearchParams(query);

describe('report periods', () => {
  it('defaults spending to the current year', () => {
    expect(parseSpendingPeriod(params(''), NOW)).toEqual({ year: 2026 });
    expect(parseSpendingPeriod(params('year=1800&month=3'), NOW)).toEqual({ year: 2026 });
  });

  it('reads spending year and month', () => {
    expect(parseSpendingPeriod(params('year=2025&month=8'), NOW)).toEqual({ year: 2025, month: 8 });
    expect(parseSpendingPeriod(params('year=2025&month=13'), NOW)).toEqual({ year: 2025 });
  });

  it('writes spending periods', () => {
    expect(serializeSpendingPeriod({ year: 2025, month: 8 }).toString()).toBe('year=2025&month=8');
    expect(serializeSpendingPeriod({ year: 2025 }).toString()).toBe('year=2025');
  });

  it('defaults the matrix to the last 12 months', () => {
    expect(parseMatrixPeriod(params(''))).toEqual({ range: 'last12' });
    expect(parseMatrixPeriod(params('year=abc'))).toEqual({ range: 'last12' });
    expect(parseMatrixPeriod(params('year=2025'))).toEqual({ year: 2025 });
    expect(serializeMatrixPeriod({ year: 2025 }).toString()).toBe('year=2025');
    expect(serializeMatrixPeriod({ range: 'last12' }).toString()).toBe('range=last12');
  });

  it('reads and writes the All period; range=all wins over a year', () => {
    expect(parseSpendingPeriod(params('range=all'), NOW)).toEqual({ range: 'all' });
    expect(parseSpendingPeriod(params('range=all&year=2025'), NOW)).toEqual({ range: 'all' });
    expect(parseSpendingPeriod(params('range=last12'), NOW)).toEqual({ year: 2026 });
    expect(serializeSpendingPeriod({ range: 'all' }).toString()).toBe('range=all');
  });
});

describe('line chart selection', () => {
  it('reads a category, Uncategorized or Total', () => {
    expect(parseSelection(params('category=12'))).toEqual({ kind: 'category', categoryId: 12 });
    expect(parseSelection(params('category=uncategorized'))).toEqual({
      kind: 'category',
      categoryId: null,
    });
    expect(parseSelection(params(''))).toEqual(TOTAL);
    for (const bad of ['0', '-3', '1.5', 'abc', '12345678901']) {
      expect(parseSelection(params(`category=${bad}`))).toEqual(TOTAL);
    }
  });

  it('writes the selection and keeps it with the period', () => {
    expect(serializeSelection(TOTAL).toString()).toBe('');
    expect(serializeSelection({ kind: 'category', categoryId: null }).toString()).toBe(
      'category=uncategorized',
    );
    expect(
      spendingSearch({ year: 2025, month: 3 }, { kind: 'category', categoryId: 12 }).toString(),
    ).toBe('year=2025&month=3&category=12');
    expect(spendingSearch({ range: 'all' }, TOTAL).toString()).toBe('range=all');
  });

  it('compares selections', () => {
    const groceries = { kind: 'category', categoryId: 10 } as const;
    expect(sameSelection(groceries, { kind: 'category', categoryId: 10 })).toBe(true);
    expect(sameSelection(groceries, { kind: 'category', categoryId: null })).toBe(false);
    expect(sameSelection(groceries, TOTAL)).toBe(false);
    expect(sameSelection(TOTAL, TOTAL)).toBe(true);
  });

  it('picks the line chart months for each period', () => {
    expect(lineChartQuery({ year: 2025 })).toEqual({ query: { year: 2025 } });
    expect(lineChartQuery({ range: 'all' })).toEqual({ query: { range: 'all' } });
    expect(lineChartQuery({ year: 2026, month: 3 })).toEqual({
      query: { range: 'last12', end: '2026-03' },
      marked: '2026-03',
    });
  });
});
