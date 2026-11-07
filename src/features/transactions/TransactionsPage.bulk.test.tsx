// Bulk categorize on the Transactions screen (unit 3 plan, rules B-UI1–B-UI9).
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { BulkCategorize, TransactionPage, TransactionRow } from '../../api/client';
import {
  costcoSplit,
  HOUSEHOLD,
  refundTxn,
  transaction,
  transactionPage,
  transferTxn,
  uncategorizedTxn,
} from '../../test/fixtures';
import { currentLocation, renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import { NOTHING_TO_CHANGE } from './bulk/useBulkApply';
import { TransactionsPage } from './TransactionsPage';

interface Service {
  rows: TransactionRow[];
  posts: BulkCategorize[];
}

/** GET returns the current rows; POST categorize applies the category and bumps versions. */
function fakeService(
  rows: TransactionRow[] = [refundTxn, costcoSplit, transferTxn, uncategorizedTxn],
  {
    page = {},
    onPost,
  }: {
    page?: Partial<TransactionPage>;
    onPost?: (body: BulkCategorize) => Response | undefined;
  } = {},
): Service {
  const service: Service = { rows: [...rows], posts: [] };
  server.use(
    http.get('*/api/transactions', () =>
      HttpResponse.json(
        transactionPage({
          items: service.rows,
          total_transactions: service.rows.length,
          ...page,
        }),
      ),
    ),
    http.post('*/api/lines/categorize', async ({ request }) => {
      const body = (await request.json()) as BulkCategorize;
      service.posts.push(body);
      const answer = onPost?.(body);
      if (answer) return answer;
      const name = body.category_id === HOUSEHOLD ? 'Household' : null;
      const touched = new Set(body.lines.map((line) => line.transaction_id));
      service.rows = service.rows.map((row) => {
        if (!touched.has(row.id)) return row;
        const splitIds = new Set(
          body.lines.filter((l) => l.transaction_id === row.id).map((l) => l.split_id),
        );
        return {
          ...row,
          version: row.version + 1,
          ...(row.is_split
            ? {
                splits: row.splits.map((s) =>
                  splitIds.has(s.id)
                    ? { ...s, category_id: body.category_id, category_name: name }
                    : s,
                ),
              }
            : { category_id: body.category_id, category_name: name }),
        };
      });
      return HttpResponse.json({ change_set_id: 601, updated_lines: body.lines.length });
    }),
  );
  return service;
}

async function renderPage(route = '/transactions') {
  const utils = renderWithProviders(<TransactionsPage />, { route });
  await screen.findByTestId('transaction-table');
  return utils;
}

const box = (key: string) => screen.getByTestId(`select-${key}`);

async function pickCategory(user: ReturnType<typeof renderWithProviders>['user'], name: string) {
  await user.click(screen.getByTestId('bulk-category'));
  await user.click(screen.getByRole('option', { name }));
}

describe('Bulk categorize', () => {
  it('offers checkboxes on ordinary rows and visible splits only', async () => {
    fakeService();
    const { user } = await renderPage();

    expect(screen.getByRole('checkbox', { name: 'Select Corner Store, Feb 3, 2026' })).toBe(
      box('t:104'),
    );
    expect(
      within(screen.getByTestId('transaction-row-106')).queryByRole('checkbox'),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('select-s:106:201')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show splits of COSTCO' }));
    expect(screen.getByRole('checkbox', { name: 'Select split 2 of COSTCO, Feb 14, 2026' })).toBe(
      box('s:106:202'),
    );
    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
  });

  it('selects all visible lines from the header and shows the count', async () => {
    fakeService();
    const { user } = await renderPage();
    const all = screen.getByRole('checkbox', { name: 'Select all lines on this page' });

    await user.click(box('t:104'));
    expect(screen.getByTestId('bulk-count')).toHaveTextContent('1 selected');
    expect(all).toHaveAttribute('data-indeterminate', 'true');

    await user.click(all);
    expect(screen.getByTestId('bulk-count')).toHaveTextContent('3 selected');
    expect(all).toBeChecked();

    await user.click(all);
    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
  });

  it('applies a category, refreshes, clears the selection and offers Undo', async () => {
    const service = fakeService();
    const undos: string[] = [];
    server.use(
      http.post('*/api/change-sets/:id/undo', ({ params }) => {
        undos.push(String(params.id));
        return HttpResponse.json({ change_set_id: 602, transaction_ids: [104, 108] });
      }),
    );
    const { user } = await renderPage();

    await user.click(box('t:104'));
    await user.click(box('t:108'));
    expect(screen.getByTestId('bulk-apply')).toBeDisabled();
    await pickCategory(user, 'Household');
    await user.click(screen.getByTestId('bulk-apply'));

    await waitFor(() => expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument());
    expect(service.posts).toEqual([
      {
        category_id: HOUSEHOLD,
        lines: [
          { transaction_id: 108, split_id: null, expected_version: 1 },
          { transaction_id: 104, split_id: null, expected_version: 1 },
        ],
      },
    ]);
    expect(
      within(screen.getByTestId('transaction-row-104')).getByText('Household'),
    ).toBeInTheDocument();
    expect(box('t:104')).not.toBeChecked();

    const notification = await screen.findByTestId('saved-notification');
    expect(notification).toHaveTextContent('Categorized 2 lines');
    await user.click(within(notification).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(undos).toEqual(['601']);
  });

  it('categorizes split lines as Uncategorized', async () => {
    const service = fakeService();
    const { user } = await renderPage('/transactions?category_id=10');

    await user.click(box('s:106:201'));
    await pickCategory(user, 'Uncategorized');
    await user.click(screen.getByTestId('bulk-apply'));

    await waitFor(() => expect(service.posts).toHaveLength(1));
    expect(service.posts[0]).toEqual({
      category_id: null,
      lines: [{ transaction_id: 106, split_id: 201, expected_version: 1 }],
    });
    expect(await screen.findByText('Categorized 1 line')).toBeInTheDocument();
  });

  it('says so when nothing changed', async () => {
    fakeService(undefined, {
      onPost: () => HttpResponse.json({ change_set_id: null, updated_lines: 0 }),
    });
    const { user } = await renderPage();
    await user.click(box('t:108'));
    await pickCategory(user, 'Groceries');
    await user.click(screen.getByTestId('bulk-apply'));

    expect(await screen.findByText(NOTHING_TO_CHANGE)).toBeInTheDocument();
    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('saved-notification')).not.toBeInTheDocument();
  });

  it('keeps the selection on a conflict and retries with the fresh versions', async () => {
    let conflict = true;
    const service = fakeService(undefined, {
      onPost: () => {
        if (!conflict) return undefined;
        conflict = false;
        service.rows = service.rows.map((r) => (r.id === 104 ? { ...r, version: 5 } : r));
        return HttpResponse.json(
          {
            detail:
              '1 of the selected transactions were changed elsewhere. Reload to see the latest values.',
            transaction_ids: [104],
          },
          { status: 409 },
        );
      },
    });
    const { user } = await renderPage();
    await user.click(box('t:104'));
    await pickCategory(user, 'Household');
    await user.click(screen.getByTestId('bulk-apply'));

    expect(await screen.findByTestId('bulk-message')).toHaveTextContent(
      '1 of the selected transactions were changed elsewhere.',
    );
    expect(screen.getByTestId('bulk-count')).toHaveTextContent('1 selected');

    await user.click(screen.getByTestId('bulk-apply'));
    await waitFor(() => expect(service.posts).toHaveLength(2));
    expect(service.posts[1]!.lines).toEqual([
      { transaction_id: 104, split_id: null, expected_version: 5 },
    ]);
  });

  it('shows validation errors and an unreachable service in the bar', async () => {
    let answer: () => Response = () =>
      HttpResponse.json({ detail: 'Category 99 not found' }, { status: 404 });
    fakeService(undefined, { onPost: () => answer() });
    const { user } = await renderPage();
    await user.click(box('t:104'));
    await pickCategory(user, 'Household');

    await user.click(screen.getByTestId('bulk-apply'));
    expect(await screen.findByText('Category 99 not found')).toBeInTheDocument();

    answer = () => HttpResponse.error();
    await user.click(screen.getByTestId('bulk-apply'));
    expect(
      await screen.findByText("Can't reach the Spend Manager service. Try Apply again."),
    ).toBeInTheDocument();
    expect(screen.getByTestId('bulk-count')).toHaveTextContent('1 selected');

    await user.click(screen.getByTestId('bulk-clear'));
    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
  });

  it('refuses more than 200 lines without a request', async () => {
    const many = Array.from({ length: 201 }, (_, i) => transaction({ id: 1000 + i }));
    const service = fakeService(many);
    const { user } = await renderPage();

    await user.click(screen.getByTestId('select-all'));
    await pickCategory(user, 'Household');
    await user.click(screen.getByTestId('bulk-apply'));

    expect(await screen.findByText('Select at most 200 lines')).toBeInTheDocument();
    expect(service.posts).toEqual([]);
  });

  it('clears the selection on a page change and a filter change', async () => {
    fakeService(undefined, { page: { total_transactions: 120 } });
    const { user } = await renderPage();

    await user.click(box('t:104'));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(currentLocation()).toBe('/transactions?page=2'));
    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
    expect(box('t:104')).not.toBeChecked();

    await user.click(box('t:104'));
    await user.click(screen.getByRole('checkbox', { name: 'Show transfers' }));
    await waitFor(() => expect(currentLocation()).toContain('include_transfers=true'));
    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
  });

  it('a checkbox click does not open a row edit', async () => {
    fakeService();
    const { user } = await renderPage();
    await user.click(box('t:104'));
    expect(screen.getByTestId('transaction-row-104')).not.toHaveAttribute('data-editing');
  });

  it('opening a row edit clears the selection and disables the checkboxes', async () => {
    fakeService();
    const { user } = await renderPage();
    await user.click(box('t:108'));

    await user.click(within(screen.getByTestId('transaction-row-104')).getByText('Corner Store'));

    expect(screen.queryByTestId('bulk-bar')).not.toBeInTheDocument();
    expect(box('t:108')).not.toBeChecked();
    expect(box('t:108')).toBeDisabled();
    expect(screen.getByTestId('select-all')).toBeDisabled();

    await user.keyboard('{Escape}');
    expect(box('t:108')).toBeEnabled();
  });
});
