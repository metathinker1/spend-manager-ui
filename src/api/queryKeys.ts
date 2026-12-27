// TanStack Query keys (NFR Design §3.3). Everything except `health` is
// refreshed after an import; edits refresh transactions, reports,
// categories, tags, payees and payee defaults (`invalidateAfterEdit`).
export const queryKeys = {
  health: ['health'] as const,
  dbHealth: ['dbHealth'] as const,
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
  tags: ['tags'] as const,
  snapshots: ['snapshots'] as const,
  // Payee defaults (payee-default-categories unit 2 FD §1): the preview
  // shares the root so refreshing the list refreshes it too.
  payeeDefaults: ['payeeDefaults'] as const,
  payeeInitPreview: ['payeeDefaults', 'preview'] as const,
  payeeKey: (payee: string) => ['payeeKey', payee] as const,
  // Payee filter and bulk update panel (bulk-categorize-by-payee unit 2 FD §4).
  payees: ['payees'] as const,
  payeeBulk: (search: string) => ['payeeBulk', search] as const,
  transactions: (search: string) => ['transactions', search] as const,
  spending: (period: SpendingQuery) =>
    'range' in period
      ? (['report', 'spending', 'all'] as const)
      : (['report', 'spending', period.year, period.month ?? null] as const),
  matrix: (period: MatrixQuery) =>
    'year' in period
      ? (['report', 'matrix', period.year] as const)
      : period.range === 'all'
        ? (['report', 'matrix', 'all'] as const)
        : (['report', 'matrix', 'last12', period.end ?? null] as const),
};

/** Spending by category: a month, a year or the whole history. */
export type SpendingQuery = { year: number; month?: number } | { range: 'all' };

/** Category by month: a year, 12 months (ending this month or `end`, YYYY-MM) or all history. */
export type MatrixQuery = { year: number } | { range: 'last12'; end?: string } | { range: 'all' };
