// In-cell editing on the Transactions screen (unit 2 Functional Design §3,
// test plan §5). MSW plays a small in-memory service.
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import type { Category, TransactionEdit, TransactionPage, TransactionRow } from '../../api/client';
import {
  categories,
  costcoSplit,
  GROCERIES,
  HOUSEHOLD,
  refundLineSplit,
  refundTxn,
  saveResult,
  transactionPage,
  transferTxn,
  uncategorizedTxn,
} from '../../test/fixtures';
import { currentLocation, renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import { NEW_CATEGORY_LABEL } from './edit/CategorySelect';
import { TransactionsPage } from './TransactionsPage';

interface Service {
  rows: TransactionRow[];
  saves: { id: number; body: TransactionEdit }[];
  pageGets: () => number;
}

/**
 * GET returns the current rows (optionally filtered), PUT replaces a row's
 * payee/memo/category and bumps its version. `onSave` can answer instead.
 */
function fakeService(
  rows: TransactionRow[] = [refundTxn, costcoSplit, transferTxn, uncategorizedTxn],
  {
    filter = () => true,
    page = {},
    onSave,
  }: {
    filter?: (row: TransactionRow) => boolean;
    page?: Partial<TransactionPage>;
    onSave?: (id: number, body: TransactionEdit) => Response | undefined;
  } = {},
): Service {
  const service: Service = { rows: [...rows], saves: [], pageGets: () => gets };
  let gets = 0;
  server.use(
    http.get('*/api/transactions', () => {
      gets += 1;
      const items = service.rows.filter(filter);
      return HttpResponse.json(
        transactionPage({ items, total_transactions: items.length, ...page }),
      );
    }),
    http.put('*/api/transactions/:id', async ({ params, request }) => {
      const id = Number(params.id);
      const body = (await request.json()) as TransactionEdit;
      service.saves.push({ id, body });
      const answer = onSave?.(id, body);
      if (answer) return answer;
      const index = service.rows.findIndex((row) => row.id === id);
      const current = service.rows[index]!;
      const updated: TransactionRow = {
        ...current,
        payee: body.payee,
        memo: body.memo,
        category_id: body.category_id,
        category_name: body.category_id === HOUSEHOLD ? 'Household' : current.category_name,
        is_split: body.is_split,
      };
      const result = saveResult(updated);
      service.rows[index] = result.transaction;
      return HttpResponse.json(result);
    }),
  );
  return service;
}

async function renderPage(route = '/transactions') {
  const utils = renderWithProviders(<TransactionsPage />, { route });
  await screen.findByTestId('transaction-table');
  return utils;
}

const row = (id: number) => screen.getByTestId(`transaction-row-${id}`);
const cell = (id: number, text: string) => within(row(id)).getByText(text);

describe('Transactions in-cell editing', () => {
  it('opens the clicked cell for editing without a request', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    const gets = service.pageGets();

    await user.click(cell(104, 'Corner Store'));

    const payee = screen.getByRole('textbox', { name: 'Payee for Corner Store, Feb 3, 2026' });
    expect(payee).toHaveFocus();
    expect(payee).toHaveValue('Corner Store');
    expect(row(104)).toHaveAttribute('data-editing', 'true');
    expect(within(row(104)).getByText('Editing Corner Store, Feb 3, 2026')).toBeInTheDocument();
    expect(screen.getByTestId('row-edit-save')).toBeDisabled();
    expect(service.pageGets()).toBe(gets);
  });

  it('focuses the clicked field: memo, category, or payee for read-only cells', async () => {
    fakeService();
    const { user } = await renderPage();

    await user.click(cell(108, 'refund'));
    expect(screen.getByTestId('row-edit-memo')).toHaveFocus();

    await user.click(cell(104, 'Uncategorized'));
    const category = screen.getByTestId('row-edit-category');
    expect(category).toHaveFocus();
    expect(category).toHaveAccessibleName('Category for Corner Store, Feb 3, 2026');

    await user.click(cell(105, '-$1,000.00'));
    expect(screen.getByRole('textbox', { name: /^Payee for Online Transfer/ })).toHaveFocus();
  });

  it('opens from the ✎ button with the keyboard', async () => {
    fakeService();
    const { user } = await renderPage();

    const edit = screen.getByRole('button', { name: 'Edit COSTCO, Feb 14, 2026' });
    edit.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('row-edit-payee')).toHaveFocus();
    // A split transaction's splits show while it's edited.
    expect(screen.getByTestId('row-edit-split-1')).toBeInTheDocument();
    expect(screen.getByTestId('row-edit-split-2')).toBeInTheDocument();
  });

  it('tabs through the fields in reading order', async () => {
    fakeService();
    const { user } = await renderPage();
    await user.click(cell(104, 'Corner Store'));

    await user.tab();
    expect(screen.getByTestId('row-edit-category')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('row-edit-memo')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('row-edit-tags')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('row-edit-split-transaction')).toHaveFocus();
  });

  it('saves with Enter: sends the row, refreshes the list, offers Undo, refocuses ✎', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await user.click(cell(104, 'Corner Store'));

    await user.clear(screen.getByTestId('row-edit-payee'));
    await user.type(screen.getByTestId('row-edit-payee'), 'Corner Shop  {Enter}');

    await waitFor(() => expect(row(104)).not.toHaveAttribute('data-editing'));
    expect(service.saves).toEqual([
      {
        id: 104,
        body: {
          expected_version: 1,
          payee: 'Corner Shop',
          memo: null,
          category_id: null,
          tag_ids: [],
          new_tag_names: [],
          is_split: false,
          splits: [],
        },
      },
    ]);
    expect(cell(104, 'Corner Shop')).toBeInTheDocument();
    expect(await screen.findByText('Saved Corner Shop')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Corner Shop, Feb 3, 2026' })).toHaveFocus();
  });

  it('marks changed fields and saves a new category picked from the list', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await user.click(cell(104, 'Uncategorized'));

    await user.click(screen.getByTestId('row-edit-category'));
    await user.click(screen.getByRole('option', { name: 'Household' }));
    expect(within(row(104)).getByText('(changed)')).toBeInTheDocument();
    await user.click(screen.getByTestId('row-edit-save'));

    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body.category_id).toBe(HOUSEHOLD);
    expect(await within(row(104)).findByText('Household')).toBeInTheDocument();
  });

  it('saves with Ctrl+Enter from any field', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await user.click(cell(108, 'refund'));
    await user.type(screen.getByTestId('row-edit-memo'), ' 2');
    await user.click(screen.getByTestId('row-edit-category'));
    await user.keyboard('{Escape}');

    await user.keyboard('{Control>}{Enter}{/Control}');

    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body.memo).toBe('refund 2');
  });

  it('removes a saved row that no longer matches the filter', async () => {
    const service = fakeService(undefined, { filter: (r) => r.category_id === null });
    const { user } = await renderPage('/transactions?uncategorized=true');
    await user.click(cell(104, 'Uncategorized'));

    await user.click(screen.getByTestId('row-edit-category'));
    await user.click(screen.getByRole('option', { name: 'Groceries' }));
    await user.click(screen.getByTestId('row-edit-save'));

    await waitFor(() =>
      expect(screen.queryByTestId('transaction-row-104')).not.toBeInTheDocument(),
    );
    expect(service.saves[0]!.body.category_id).toBe(GROCERIES);
    // Focus falls back to the first row's ✎ button.
    expect(screen.getByRole('button', { name: /^Edit COSTCO/ })).toHaveFocus();
  });

  it('closes without a request or notification when nothing changed', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await user.click(cell(104, 'Corner Store'));
    await user.type(screen.getByTestId('row-edit-payee'), ' {Enter}');

    expect(screen.getByTestId('row-edit-save')).toBeDisabled();
    await user.keyboard('{Escape}');

    expect(row(104)).not.toHaveAttribute('data-editing');
    expect(service.saves).toEqual([]);
    expect(screen.queryByTestId('saved-notification')).not.toBeInTheDocument();
  });

  it('cancels with Escape and keeps the old values', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await user.click(cell(104, 'Corner Store'));
    await user.type(screen.getByTestId('row-edit-payee'), 'XYZ');

    await user.keyboard('{Escape}');

    expect(cell(104, 'Corner Store')).toBeInTheDocument();
    expect(service.saves).toEqual([]);
    expect(screen.getByRole('button', { name: /^Edit Corner Store/ })).toHaveFocus();
  });

  it('a Cancel click closes the edit', async () => {
    fakeService();
    const { user } = await renderPage();
    await user.click(cell(104, 'Corner Store'));
    await user.click(screen.getByTestId('row-edit-cancel'));
    expect(row(104)).not.toHaveAttribute('data-editing');
  });

  describe('splits', () => {
    it('opens the parent from a split row and keeps Save off until the splits add up', async () => {
      const service = fakeService(undefined, {});
      const { user } = await renderPage('/transactions?category_id=10');

      await user.click(within(screen.getByTestId('split-row-202')).getByText('-$40.00'));
      const amount = screen.getByRole('textbox', { name: 'Amount of split 2' });
      expect(amount).toHaveFocus();
      expect(amount).toHaveValue('40.00');
      expect(screen.getByTestId('row-edit-remaining')).toHaveTextContent('Remaining $0.00');

      await user.clear(amount);
      await user.type(amount, '30');
      expect(screen.getByTestId('row-edit-remaining')).toHaveTextContent('Remaining $10.00');
      expect(screen.getByTestId('row-edit-message')).toHaveTextContent(
        'Splits must add up: Remaining $10.00',
      );
      expect(screen.getByTestId('row-edit-save')).toBeDisabled();

      await user.click(screen.getByTestId('row-edit-add-split'));
      expect(screen.getByTestId('row-edit-split-3-category')).toHaveFocus();
      expect(screen.getByTestId('row-edit-split-3-category')).toHaveAccessibleName(
        'Category of split 3',
      );
      expect(screen.getByTestId('row-edit-split-3-amount')).toHaveValue('10.00');
      await user.type(screen.getByTestId('row-edit-split-3-memo'), 'snacks');
      await user.click(screen.getByTestId('row-edit-save'));

      await waitFor(() => expect(service.saves).toHaveLength(1));
      expect(service.saves[0]!.body).toMatchObject({
        is_split: true,
        category_id: null,
        splits: [
          { id: 201, amount_cents: -8000 },
          { id: 202, amount_cents: -3000, category_id: HOUSEHOLD, memo: 'paper towels' },
          { id: null, amount_cents: -1000, category_id: null, memo: 'snacks' },
        ],
      });
    });

    it('deletes splits down to one', async () => {
      const service = fakeService();
      const { user } = await renderPage();
      await user.click(cell(106, 'COSTCO'));

      await user.click(screen.getByRole('button', { name: 'Delete split 2' }));
      expect(screen.queryByTestId('row-edit-split-2')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete split 1' })).toBeDisabled();
      await user.clear(screen.getByTestId('row-edit-split-1-amount'));
      await user.type(screen.getByTestId('row-edit-split-1-amount'), '120');
      await user.click(screen.getByTestId('row-edit-save'));

      await waitFor(() => expect(service.saves).toHaveLength(1));
      expect(service.saves[0]!.body.splits).toEqual([
        {
          id: 201,
          category_id: GROCERIES,
          memo: null,
          amount_cents: -12000,
          tag_ids: [],
          new_tag_names: [],
        },
      ]);
    });

    it('splits an ordinary transaction', async () => {
      const service = fakeService();
      const { user } = await renderPage();
      await user.click(cell(105, 'Online Transfer to Savings'));

      await user.click(screen.getByTestId('row-edit-split-transaction'));
      expect(within(row(105)).getByText('Split (2)')).toBeInTheDocument();
      expect(screen.getByTestId('row-edit-split-1-amount')).toHaveValue('1000.00');
      const second = screen.getByTestId('row-edit-split-2-amount');
      expect(second).toHaveFocus();
      expect(screen.queryByTestId('row-edit-split-transaction')).not.toBeInTheDocument();
      expect(screen.getByTestId('row-edit-add-split')).toBeInTheDocument();
      await user.clear(screen.getByTestId('row-edit-split-1-amount'));
      await user.type(screen.getByTestId('row-edit-split-1-amount'), '600');
      await user.type(second, 'abc');
      expect(
        screen.getByText('Enter an amount greater than 0 with up to 2 decimals'),
      ).toBeInTheDocument();
      await user.clear(second);
      await user.type(second, '400{Enter}');

      await waitFor(() => expect(service.saves).toHaveLength(1));
      expect(service.saves[0]!.body).toMatchObject({
        is_split: true,
        category_id: null,
        splits: [
          { id: null, category_id: 13, amount_cents: -60000 },
          { id: null, category_id: null, amount_cents: -40000 },
        ],
      });
    });

    it('shows refund lines and saves them with their own sign', async () => {
      const service = fakeService([refundLineSplit]);
      const { user } = await renderPage();
      await user.click(cell(109, 'Target'));

      expect(screen.queryByTestId('refund-badge-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('refund-badge-2')).toHaveTextContent('refund');
      await user.type(screen.getByTestId('row-edit-split-2-memo'), '!');
      await user.click(screen.getByTestId('row-edit-save'));

      await waitFor(() => expect(service.saves).toHaveLength(1));
      expect(service.saves[0]!.body.tag_ids).toEqual([1]);
      expect(service.saves[0]!.body.splits!.map((s) => [s.amount_cents, s.tag_ids])).toEqual([
        [-4000, [2]],
        [1000, []],
      ]);
    });
  });

  describe('errors', () => {
    it('shows a validation error and highlights the split it names', async () => {
      fakeService(undefined, {
        onSave: () => HttpResponse.json({ detail: 'Split 2: category not found' }, { status: 400 }),
      });
      const { user } = await renderPage();
      await user.click(cell(106, 'COSTCO'));
      await user.type(screen.getByTestId('row-edit-split-2-memo'), 'x');
      await user.click(screen.getByTestId('row-edit-save'));

      expect(await screen.findByText('Split 2: category not found')).toBeInTheDocument();
      expect(screen.getByTestId('row-edit-split-2')).toHaveAttribute('data-error', 'true');
      expect(screen.getByTestId('row-edit-split-2-memo')).toHaveValue('paper towelsx');
    });

    it('explains a conflict and reloads the latest values', async () => {
      const service = fakeService(undefined, {
        onSave: () =>
          HttpResponse.json(
            { detail: 'changed elsewhere', transaction_ids: [104] },
            { status: 409 },
          ),
      });
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-memo'), 'mine');
      await user.click(screen.getByTestId('row-edit-save'));

      expect(
        await screen.findByText(/This transaction was changed elsewhere\. Reload/),
      ).toBeInTheDocument();
      expect(screen.getByTestId('row-edit-memo')).toBeDisabled();
      service.rows = service.rows.map((r) =>
        r.id === 104 ? { ...r, memo: 'theirs', version: 2 } : r,
      );

      await user.click(screen.getByTestId('row-edit-reload'));

      await waitFor(() => expect(screen.getByTestId('row-edit-memo')).toHaveValue('theirs'));
      expect(screen.getByTestId('row-edit-payee')).toHaveFocus();
      expect(screen.queryByTestId('row-edit-reload')).not.toBeInTheDocument();
    });

    it('closes after a conflict when the row is gone', async () => {
      const service = fakeService(undefined, {
        onSave: () => HttpResponse.json({ detail: 'changed' }, { status: 409 }),
      });
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-memo'), 'mine');
      await user.click(screen.getByTestId('row-edit-save'));
      await screen.findByTestId('row-edit-reload');
      service.rows = service.rows.filter((r) => r.id !== 104);

      await user.click(screen.getByTestId('row-edit-reload'));

      await waitFor(() =>
        expect(screen.queryByTestId('transaction-row-104')).not.toBeInTheDocument(),
      );
      expect(screen.queryByTestId('row-edit-actions')).not.toBeInTheDocument();
    });

    it('keeps the input when the service is unreachable', async () => {
      fakeService(undefined, { onSave: () => HttpResponse.error() });
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-memo'), 'still here');
      await user.click(screen.getByTestId('row-edit-save'));

      expect(
        await screen.findByText(
          "Can't reach the Spend Manager service. Your changes are still here; try Save again.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByTestId('row-edit-memo')).toHaveValue('still here');
      expect(screen.getByTestId('row-edit-save')).toBeEnabled();
    });
  });

  describe('unsaved changes', () => {
    async function dirtyEdit() {
      const service = fakeService(undefined, { page: { total_transactions: 120 } });
      const utils = await renderPage();
      await utils.user.click(cell(104, 'Corner Store'));
      await utils.user.type(screen.getByTestId('row-edit-memo'), 'draft');
      return { ...utils, service };
    }

    it('switches rows without asking when nothing changed', async () => {
      fakeService();
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.click(cell(108, 'Safeway'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(row(108)).toHaveAttribute('data-editing', 'true');
    });

    it('asks before switching rows: Keep editing, Discard', async () => {
      const { user } = await dirtyEdit();

      await user.click(cell(108, 'Safeway'));
      expect(await screen.findByText('Save changes to Corner Store?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Keep editing' }));
      await waitFor(() =>
        expect(screen.queryByText('Save changes to Corner Store?')).not.toBeInTheDocument(),
      );
      expect(screen.getByTestId('row-edit-memo')).toHaveValue('draft');

      await user.click(cell(108, 'Safeway'));
      await user.click(await screen.findByRole('button', { name: 'Discard' }));
      await waitFor(() => expect(row(108)).toHaveAttribute('data-editing', 'true'));
      expect(row(104)).not.toHaveAttribute('data-editing');
    });

    it('saves from the dialog, then opens the other row', async () => {
      const { user, service } = await dirtyEdit();

      await user.click(cell(108, 'Safeway'));
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }),
      );

      await waitFor(() => expect(row(108)).toHaveAttribute('data-editing', 'true'));
      expect(service.saves[0]!.body.memo).toBe('draft');
    });

    it('stays when saving from the dialog fails', async () => {
      fakeService(undefined, {
        onSave: () => HttpResponse.json({ detail: 'memo is too long' }, { status: 400 }),
      });
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-memo'), 'draft');
      await user.click(cell(108, 'Safeway'));
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }),
      );

      expect(await screen.findByText('memo is too long')).toBeInTheDocument();
      expect(row(104)).toHaveAttribute('data-editing', 'true');
      expect(row(108)).not.toHaveAttribute('data-editing');
    });

    it('asks before changing the page', async () => {
      const { user } = await dirtyEdit();

      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('Save changes to Corner Store?')).toBeInTheDocument();
      expect(currentLocation()).toBe('/transactions');
      await user.click(screen.getByRole('button', { name: 'Discard' }));

      await waitFor(() => expect(currentLocation()).toBe('/transactions?page=2'));
    });

    it('asks before changing the filter', async () => {
      const { user } = await dirtyEdit();

      await user.click(
        screen.getAllByLabelText('Accounts').find((element) => element.tagName === 'INPUT')!,
      );
      await user.click(screen.getByRole('option', { name: 'Card' }));
      expect(await screen.findByText('Save changes to Corner Store?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Keep editing' }));

      expect(currentLocation()).toBe('/transactions');
      expect(screen.getByTestId('row-edit-memo')).toHaveValue('draft');
    });

    it('asks before leaving for another screen', async () => {
      fakeService();
      const { user, router } = renderWithProviders(
        <Routes>
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/import" element={<p>Import screen</p>} />
        </Routes>,
        { route: '/transactions' },
      );
      await screen.findByTestId('transaction-table');
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-memo'), 'draft');

      void router.navigate('/import');
      expect(await screen.findByText('Save changes to Corner Store?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Keep editing' }));
      expect(currentLocation()).toBe('/transactions');

      void router.navigate('/import');
      await user.click(await screen.findByRole('button', { name: 'Discard' }));
      expect(await screen.findByText('Import screen')).toBeInTheDocument();
    });

    it('warns before the tab closes while a draft is dirty', async () => {
      await dirtyEdit();
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('undo', () => {
    it('undoes the last save from the notification', async () => {
      const service = fakeService();
      const undos: string[] = [];
      server.use(
        http.post('*/api/change-sets/:id/undo', ({ params }) => {
          undos.push(String(params.id));
          service.rows = service.rows.map((r) => (r.id === 104 ? uncategorizedTxn : r));
          return HttpResponse.json({ change_set_id: 502, transaction_ids: [104] });
        }),
      );
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-payee'), ' Two{Enter}');
      expect(await cell104Async('Corner Store Two')).toBeInTheDocument();

      await user.click(
        within(await screen.findByTestId('saved-notification')).getByRole('button', {
          name: 'Undo',
        }),
      );

      expect(await screen.findByText('Undone')).toBeInTheDocument();
      expect(undos).toEqual(['501']);
      expect(await cell104Async('Corner Store')).toBeInTheDocument();
    });

    it("explains when an undo isn't possible", async () => {
      fakeService();
      server.use(
        http.post('*/api/change-sets/:id/undo', () =>
          HttpResponse.json({ detail: 'a later edit changed this transaction' }, { status: 409 }),
        ),
      );
      const { user } = await renderPage();
      await user.click(cell(104, 'Corner Store'));
      await user.type(screen.getByTestId('row-edit-payee'), '!{Enter}');

      await user.click(
        within(await screen.findByTestId('saved-notification')).getByRole('button', {
          name: 'Undo',
        }),
      );

      expect(
        await screen.findByText("Can't undo: a later edit changed this transaction"),
      ).toBeInTheDocument();
    });
  });
});

async function cell104Async(text: string) {
  return within(await screen.findByTestId('transaction-row-104')).findByText(text);
}

describe('+ New category… from the row edit (unit 5 FD §3.3)', () => {
  /** The category list grows when the dialog creates one. */
  function catalog() {
    const list: Category[] = [...categories];
    const posts: unknown[] = [];
    server.use(
      http.get('*/api/categories', () => HttpResponse.json(list)),
      http.post('*/api/categories', async ({ request }) => {
        const body = (await request.json()) as Pick<Category, 'name' | 'type'>;
        posts.push(body);
        const created = { ...body, id: 900, is_hidden: false, line_count: 0 };
        list.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    return posts;
  }

  async function chooseNewCategory(
    user: ReturnType<typeof renderWithProviders>['user'],
    select: HTMLElement,
    typed: string,
  ) {
    await user.click(select);
    if (typed) {
      await user.clear(select);
      await user.type(select, typed);
    }
    await user.click(await screen.findByRole('option', { name: NEW_CATEGORY_LABEL }));
    return screen.findByRole('dialog');
  }

  it('creates an Expense category named as typed, selects it, and saves its id', async () => {
    const service = fakeService();
    const posts = catalog();
    const { user } = await renderPage();
    await user.click(cell(104, 'Uncategorized'));

    const dialog = await chooseNewCategory(user, screen.getByTestId('row-edit-category'), 'Pets');
    expect(within(dialog).getByTestId('category-name')).toHaveValue('Pets');
    expect(within(dialog).getByRole('radio', { name: 'Expense' })).toBeChecked();
    await user.click(within(dialog).getByTestId('category-save'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts).toEqual([{ name: 'Pets', type: 'expense' }]);
    expect(await screen.findByText("Category 'Pets' created")).toBeInTheDocument();
    expect(row(104)).toHaveAttribute('data-editing', 'true');
    await waitFor(() => expect(screen.getByTestId('row-edit-category')).toHaveValue('Pets'));

    await user.click(screen.getByTestId('row-edit-save'));
    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body.category_id).toBe(900);
  });

  it('preselects Income for a deposit; Cancel leaves the draft unchanged', async () => {
    fakeService();
    const posts = catalog();
    const { user } = await renderPage();
    await user.click(cell(108, 'Groceries'));

    const dialog = await chooseNewCategory(user, screen.getByTestId('row-edit-category'), '');
    expect(within(dialog).getByTestId('category-name')).toHaveValue('');
    expect(within(dialog).getByRole('radio', { name: 'Income' })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(row(108)).toHaveAttribute('data-editing', 'true');
    expect(screen.getByTestId('row-edit-category')).toHaveValue('Groceries');
    expect(screen.getByTestId('row-edit-save')).toBeDisabled();
    expect(posts).toEqual([]);
  });

  it('sets the created category on the split it came from', async () => {
    const service = fakeService();
    catalog();
    const { user } = await renderPage();
    await user.click(screen.getByRole('button', { name: 'Edit COSTCO, Feb 14, 2026' }));

    const dialog = await chooseNewCategory(
      user,
      screen.getByTestId('row-edit-split-2-category'),
      'Cleaning',
    );
    await user.type(within(dialog).getByTestId('category-name'), '{Enter}');
    await waitFor(() =>
      expect(screen.getByTestId('row-edit-split-2-category')).toHaveValue('Cleaning'),
    );
    expect(screen.getByTestId('row-edit-split-1-category')).toHaveValue('Groceries');

    await user.click(screen.getByTestId('row-edit-save'));
    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body.splits!.map((split) => split.category_id)).toEqual([
      GROCERIES,
      900,
    ]);
  });

  it('is not offered in the bulk bar', async () => {
    fakeService();
    const { user } = await renderPage();
    await user.click(screen.getByTestId('select-t:104'));
    await user.click(screen.getByTestId('bulk-category'));
    expect(await screen.findByRole('option', { name: 'Household' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: NEW_CATEGORY_LABEL })).not.toBeInTheDocument();
  });
});
