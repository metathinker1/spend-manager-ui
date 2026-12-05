import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { downloadCsv } from '../../lib/csv';
import { recordRequests } from '../../test/handlers';
import { matrixLast12, spendingYear } from '../../test/fixtures';
import { currentLocation, currentSearch, renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import SpendingReportPage from './SpendingReportPage';

vi.mock('../../lib/csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/csv')>()),
  downloadCsv: vi.fn(),
}));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 10, 1) }));
afterEach(() => vi.useRealTimers());

describe('SpendingReportPage', () => {
  it('defaults to the current year and shows rows, percentages and the total', async () => {
    const recorder = recordRequests('/api/reports/spending-by-category', () => spendingYear);
    server.use(recorder.handler);
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending' });

    const table = await screen.findByTestId('spending-table');
    expect(recorder.urls[0]!.searchParams.toString()).toBe('year=2026');
    const rows = within(table).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'CategorySpending% of totalLines',
      'Groceries$115.0045.6%3',
      'Household$40.0015.9%1',
      'Dining$35.0013.9%2',
      'Uncategorized$62.3424.7%2',
      'Total$252.34100.0%8',
    ]);
  });

  it('drills down from a category, the Uncategorized row and the total', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    const table = await screen.findByTestId('spending-table');

    await user.click(within(table).getByRole('link', { name: '$115.00' }));
    expect(currentLocation()).toBe(
      '/transactions?date_from=2026-01-01&date_to=2026-12-31&category_id=10',
    );
  });

  it('drills down from the Uncategorized row', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });

    await user.click(await screen.findByRole('link', { name: '$62.34' }));

    expect(currentLocation()).toBe(
      '/transactions?date_from=2026-01-01&date_to=2026-12-31&uncategorized=true',
    );
  });

  it('drills down from the total to every spending category plus uncategorized', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });

    await user.click(await screen.findByRole('link', { name: '$252.34' }));

    expect(currentSearch().getAll('category_id')).toEqual(['10', '11', '12']);
    expect(currentSearch().get('uncategorized')).toBe('true');
    expect(currentSearch().has('include_transfers')).toBe(false);
  });

  it('steps years and switches to months', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    await screen.findByTestId('spending-table');

    await user.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(currentLocation()).toBe('/reports/spending?year=2025');

    await user.click(screen.getByRole('radio', { name: 'Month' }));
    expect(currentLocation()).toBe('/reports/spending?year=2025&month=12');

    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(currentLocation()).toBe('/reports/spending?year=2026&month=1');

    await user.click(screen.getByRole('radio', { name: 'Year' }));
    expect(currentLocation()).toBe('/reports/spending?year=2026');
  });

  it('starts month mode at the current month in the current year', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    await screen.findByTestId('spending-table');

    await user.click(screen.getByRole('radio', { name: 'Month' }));

    expect(currentLocation()).toBe('/reports/spending?year=2026&month=11');
  });

  it('downloads the CSV', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    await screen.findByTestId('spending-table');

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    expect(downloadCsv).toHaveBeenCalledWith(
      'spending_by_category_2026.csv',
      expect.stringContaining('Total,252.34,100.0,8'),
    );
  });

  it('shows the empty state', async () => {
    server.use(
      http.get('*/api/reports/spending-by-category', () =>
        HttpResponse.json({ ...spendingYear, rows: [], total_cents: 0 }),
      ),
    );
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending?year=2026&month=8' });

    expect(await screen.findByTestId('report-empty')).toHaveTextContent(
      'No spending in August 2026.',
    );
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeEnabled();
  });

  it('shows errors with Retry', async () => {
    server.use(
      http.get('*/api/reports/spending-by-category', () =>
        HttpResponse.json({ detail: 'Internal server error' }, { status: 500 }),
      ),
    );
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending' });

    expect(await screen.findByTestId('query-error')).toHaveTextContent('see its log');
  });

  it('shows a plain total until categories load', async () => {
    server.use(http.get('*/api/categories', () => new Promise(() => {})));
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending?year=2026' });

    const table = await screen.findByTestId('spending-table');
    expect(within(table).queryByRole('link', { name: '$252.34' })).not.toBeInTheDocument();
    expect(within(table).getByText('$252.34')).toBeInTheDocument();
  });

  it('shows the line chart above the table and the bar chart below it', async () => {
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending?year=2026' });

    const table = await screen.findByTestId('spending-table');
    const line = await screen.findByTestId('spending-line-chart');
    const bar = screen.getByTestId('spending-bar-chart');
    expect(line.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(table.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(line).getByRole('heading')).toHaveTextContent('Total spending by month');
    // matrixLast12 total 33233 cents over 12 months.
    expect(screen.getByTestId('spending-line-average')).toHaveTextContent(
      'Average $27.69 per month',
    );
  });

  it('asks for the year, the trailing 12 months or all history for the line chart', async () => {
    const recorder = recordRequests('/api/reports/category-by-month', () => matrixLast12);
    server.use(recorder.handler);
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    await screen.findByTestId('spending-table');
    expect(recorder.urls.at(-1)!.searchParams.toString()).toBe('year=2026');

    await user.click(screen.getByRole('radio', { name: 'Month' }));
    expect(recorder.urls.at(-1)!.searchParams.toString()).toBe('range=last12&end=2026-11');

    await user.click(screen.getByRole('radio', { name: 'All' }));
    expect(recorder.urls.at(-1)!.searchParams.toString()).toBe('range=all');
  });

  it('switches to All and back to the current year or month', async () => {
    const recorder = recordRequests('/api/reports/spending-by-category', () => ({
      ...spendingYear,
      period: { ...spendingYear.period, kind: 'all', label: 'all' },
    }));
    server.use(recorder.handler);
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2024',
    });
    await screen.findByTestId('spending-table');

    await user.click(screen.getByRole('radio', { name: 'All' }));
    expect(currentLocation()).toBe('/reports/spending?range=all');
    expect(recorder.urls.at(-1)!.searchParams.toString()).toBe('range=all');
    expect(screen.queryByRole('button', { name: /Previous/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(downloadCsv).toHaveBeenCalledWith('spending_by_category_all.csv', expect.any(String));

    await user.click(screen.getByRole('radio', { name: 'Month' }));
    expect(currentLocation()).toBe('/reports/spending?year=2026&month=11');

    await user.click(screen.getByRole('radio', { name: 'All' }));
    await user.click(screen.getByRole('radio', { name: 'Year' }));
    expect(currentLocation()).toBe('/reports/spending?year=2026');
  });

  it('says there is no spending in any period for an empty All', async () => {
    server.use(
      http.get('*/api/reports/spending-by-category', () =>
        HttpResponse.json({ ...spendingYear, rows: [], total_cents: 0 }),
      ),
    );
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending?range=all' });

    expect(await screen.findByTestId('report-empty')).toHaveTextContent(
      'No spending in any period.',
    );
    // The line chart is still there (FD S9).
    expect(await screen.findByTestId('spending-line-chart')).toBeInTheDocument();
  });

  it('selects a category by clicking its row, and clicking it again goes back to Total', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    const table = await screen.findByTestId('spending-table');
    const row = within(table).getByRole('row', { name: /Household/ });

    await user.click(within(row).getByText('15.9%'));
    expect(currentLocation()).toBe('/reports/spending?year=2026&category=11');
    expect(row).toHaveAttribute('data-selected');
    expect(within(row).getByRole('button', { name: 'Household' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('heading', { name: 'Household by month' })).toBeInTheDocument();

    await user.click(within(row).getByText('15.9%'));
    expect(currentLocation()).toBe('/reports/spending?year=2026');
    expect(within(table).getByRole('row', { name: /^Total/ })).toHaveAttribute('data-selected');
  });

  it('selects Uncategorized and Total from the keyboard', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });
    const table = await screen.findByTestId('spending-table');

    within(table).getByRole('button', { name: 'Uncategorized' }).focus();
    await user.keyboard('{Enter}');
    expect(currentLocation()).toBe('/reports/spending?year=2026&category=uncategorized');
    expect(screen.getByRole('heading', { name: 'Uncategorized by month' })).toBeInTheDocument();

    within(table).getByRole('button', { name: 'Total' }).focus();
    await user.keyboard(' ');
    expect(currentLocation()).toBe('/reports/spending?year=2026');
  });

  it('opens the transactions from an amount without selecting the row', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026',
    });

    await user.click(await screen.findByRole('link', { name: '$40.00' }));

    expect(currentSearch().get('category_id')).toBe('11');
    expect(currentLocation()).toMatch(/^\/transactions/);
  });

  it('keeps the selection when the period changes', async () => {
    const { user } = renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026&category=10',
    });
    await screen.findByTestId('spending-table');

    await user.click(screen.getByRole('radio', { name: 'All' }));
    expect(currentLocation()).toBe('/reports/spending?range=all&category=10');

    await user.click(screen.getByRole('radio', { name: 'Year' }));
    expect(currentLocation()).toBe('/reports/spending?year=2026&category=10');
  });

  it('shows Total for a category that is not a spending category', async () => {
    renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026&category=20',
    });
    const table = await screen.findByTestId('spending-table');

    expect(
      await screen.findByRole('heading', { name: 'Total spending by month' }),
    ).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /^Total/ })).toHaveAttribute('data-selected');
  });

  it('keeps a category with no spending in the period selected, with an empty chart', async () => {
    server.use(
      http.get('*/api/reports/category-by-month', () =>
        HttpResponse.json({
          ...matrixLast12,
          rows: matrixLast12.rows.filter((r) => r.category_id !== 12),
        }),
      ),
    );
    renderWithProviders(<SpendingReportPage />, {
      route: '/reports/spending?year=2026&category=12',
    });

    expect(await screen.findByRole('heading', { name: 'Dining by month' })).toBeInTheDocument();
    expect(screen.getByTestId('spending-line-empty')).toBeInTheDocument();
  });

  it('shows a line chart error without hiding the table', async () => {
    server.use(
      http.get('*/api/reports/category-by-month', () =>
        HttpResponse.json({ detail: 'Internal server error' }, { status: 500 }),
      ),
    );
    renderWithProviders(<SpendingReportPage />, { route: '/reports/spending?year=2026' });

    expect(await screen.findByTestId('query-error')).toBeInTheDocument();
    expect(await screen.findByTestId('spending-table')).toBeInTheDocument();
  });
});
