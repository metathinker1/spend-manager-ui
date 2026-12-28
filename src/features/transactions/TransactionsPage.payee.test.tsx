// One category for all transactions of a payee (bulk-categorize-by-payee unit 2, C1–C6).
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PayeeBulkCategorize, PayeeBulkInfo } from '../../api/client';
import { DINING, GROCERIES, HOUSEHOLD, payeeBulkInfo } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import { TransactionsPage } from './TransactionsPage';

const COVERED = [104, 103, 102].map((transaction_id, position) => ({ transaction_id, position }));

function fakeService(
  info: Partial<PayeeBulkInfo> = {},
  answer?: (service: { info: PayeeBulkInfo }) => Response,
) {
  const service = {
    info: payeeBulkInfo({ covered: COVERED, ...info }),
    posts: [] as PayeeBulkCategorize[],
    queries: [] as URLSearchParams[],
  };
  server.use(
    http.get('*/api/payee-bulk', ({ request }) => {
      service.queries.push(new URL(request.url).searchParams);
      return HttpResponse.json(service.info);
    }),
    http.post('*/api/payee-bulk/categorize', async ({ request }) => {
      const body = (await request.json()) as PayeeBulkCategorize;
      service.posts.push(body);
      if (answer) return answer(service);
      const n = service.info.covered.length;
      service.info = {
        ...service.info,
        covered: [],
        covered_token: 'token-2',
        default_category_ids: body.save_as_default
          ? [body.category_id]
          : service.info.default_category_ids,
      };
      return HttpResponse.json({
        change_set_id: 701,
        updated_transactions: n,
        default_saved: body.save_as_default,
      });
    }),
  );
  return service;
}

async function renderPage(query = 'payee_key=corner+store') {
  const utils = renderWithProviders(<TransactionsPage />, { route: `/transactions?${query}` });
  await screen.findByTestId('transaction-table');
  return utils;
}

const update = () => screen.findByTestId('payee-update');
const category = () => screen.getByTestId('payee-category');
const saveDefault = () => screen.getByRole('checkbox', { name: "Save as this payee's default" });

describe('Payee panel', () => {
  it.each(['', 'payee_key=corner+store&payee_key=costco'])(
    'needs exactly one payee: "%s"',
    async (query) => {
      const service = fakeService();
      await renderPage(query);

      expect(screen.queryByTestId('payee-panel')).not.toBeInTheDocument();
      expect(service.queries).toHaveLength(0);
    },
  );

  it('asks with the whole filter but not the page', async () => {
    const service = fakeService();
    await renderPage('payee_key=corner+store&account_id=1&page=2');
    await update();

    expect(service.queries[0]!.toString()).toBe('account_id=1&payee_key=corner+store');
  });

  it('says when nothing is left, and when the category filter is the reason', async () => {
    fakeService({ covered: [] });
    await renderPage(`payee_key=corner+store&category_id=${GROCERIES}`);

    expect(await screen.findByTestId('payee-count')).toHaveTextContent(
      'Corner Store · No uncategorized transactions match. Your category filter hides them.',
    );
    expect(screen.queryByTestId('payee-update')).not.toBeInTheDocument();
  });

  it('shows an error with Retry', async () => {
    server.use(
      http.get('*/api/payee-bulk', () =>
        HttpResponse.json({ detail: "No transactions of payee 'x'" }, { status: 404 }),
      ),
    );
    const { user } = await renderPage();
    expect(await screen.findByText("No transactions of payee 'x'")).toBeInTheDocument();

    fakeService();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await update()).toBeInTheDocument();
  });

  it('links a split payee without defaults to the Payees page', async () => {
    fakeService({ kind: 'split', payee_key: 'a&b', default_category_ids: [] });
    await renderPage();

    expect(
      await screen.findByRole('link', { name: 'Set default categories for this payee' }),
    ).toHaveAttribute('href', '/payees?q=a%26b');
    expect(screen.queryByTestId('payee-update')).not.toBeInTheDocument();
  });
});

describe('One category for all', () => {
  it('starts with the only default and updates every covered transaction, with Undo', async () => {
    const service = fakeService({ default_category_ids: [HOUSEHOLD] });
    const undos: string[] = [];
    server.use(
      http.post('*/api/change-sets/:id/undo', ({ params }) => {
        undos.push(String(params.id));
        service.info = { ...service.info, covered: COVERED };
        return HttpResponse.json({ change_set_id: 702, transaction_ids: [102, 103, 104] });
      }),
    );
    const { user } = await renderPage('payee_key=corner+store&date_from=2026-01-01');

    expect(await update()).toHaveTextContent('Update 3 transactions');
    expect(category()).toHaveValue('Household');
    expect(saveDefault()).toBeDisabled(); // already the default

    await user.click(await update());

    expect(await screen.findByText('Categorized 3 transactions')).toBeInTheDocument();
    expect(service.posts).toEqual([
      {
        filter: {
          payee_key: ['corner store'],
          date_from: '2026-01-01',
          uncategorized: false,
          include_transfers: false,
        },
        category_id: HOUSEHOLD,
        covered_token: 'token-1',
        save_as_default: false,
      },
    ]);
    expect(screen.getByTestId('payee-count')).toHaveTextContent('No uncategorized');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(undos).toEqual(['701']));
    expect(await update()).toBeInTheDocument();
  });

  it('starts empty without a default and can save the choice as default', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    expect(await update()).toBeDisabled();
    expect(category()).toHaveValue('');

    await user.click(category());
    expect(screen.queryByRole('option', { name: 'Uncategorized' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Groceries' }));
    await user.click(saveDefault());
    expect(screen.queryByTestId('payee-default-warning')).not.toBeInTheDocument();
    await user.click(await update());

    await waitFor(() =>
      expect(service.posts[0]).toMatchObject({ category_id: GROCERIES, save_as_default: true }),
    );
  });

  it('lists several defaults first and warns before replacing them', async () => {
    fakeService({ default_category_ids: [HOUSEHOLD, DINING] });
    const { user } = await renderPage();
    expect(await update()).toBeDisabled();

    await user.click(category());
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options.slice(0, 2).sort()).toEqual(['Dining (hidden)', 'Household']);
    expect(options.filter((o) => o === 'Household')).toHaveLength(1);
    expect(screen.getByText("This payee's defaults")).toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: 'Household' }));
    await user.click(saveDefault());
    expect(screen.getByTestId('payee-default-warning')).toHaveTextContent(
      "Replaces this payee's 2 defaults. Undo won't bring them back.",
    );
  });

  it('shows the new count after a conflict and applies only when pressed again', async () => {
    const detail = 'The matching transactions changed; there are now 1.';
    const service = fakeService({ default_category_ids: [HOUSEHOLD] }, (s) => {
      s.info = { ...s.info, covered: COVERED.slice(0, 1), covered_token: 'token-2' };
      return HttpResponse.json({ detail, transaction_ids: [] }, { status: 409 });
    });
    const { user } = await renderPage();

    await user.click(await update());

    await waitFor(() =>
      expect(screen.getByTestId('payee-update')).toHaveTextContent('Update 1 transaction'),
    );
    expect(screen.getByTestId('payee-message')).toHaveTextContent(detail);
    expect(service.posts).toHaveLength(1);

    await user.click(await update());
    await waitFor(() => expect(service.posts[1]?.covered_token).toBe('token-2'));
  });

  it('keeps the choice when the service cannot be reached', async () => {
    fakeService({ default_category_ids: [HOUSEHOLD] }, () => HttpResponse.error() as Response);
    const { user } = await renderPage();

    await user.click(await update());

    await waitFor(() =>
      expect(screen.getByTestId('payee-message')).toHaveTextContent("Can't reach"),
    );
    expect(category()).toHaveValue('Household');
  });

  it('asks about an unsaved row edit first (C6)', async () => {
    const service = fakeService({ default_category_ids: [HOUSEHOLD] });
    const { user } = await renderPage();
    await user.click(screen.getByTestId('row-edit-button-104'));
    await user.type(screen.getByTestId('row-edit-memo'), 'note');

    await user.click(await update());
    expect(service.posts).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: 'Discard' }));

    await waitFor(() => expect(service.posts).toHaveLength(1));
  });
});
