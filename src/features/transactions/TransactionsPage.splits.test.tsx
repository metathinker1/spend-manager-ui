// Prefilled splits for a payee (bulk-categorize-by-payee unit 2: O, M, L and K rules).
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { BulkSave, TransactionEdit, TransactionRow } from '../../api/client';
import {
  GROCERIES,
  HOUSEHOLD,
  payeeBulkInfo,
  saveResult,
  split,
  transaction,
  transactionPage,
} from '../../test/fixtures';
import { currentLocation, renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import { TransactionsPage } from './TransactionsPage';

const uncategorized = (id: number, overrides: Partial<TransactionRow> = {}) =>
  transaction({
    id,
    payee: 'COSTCO',
    amount_cents: -1000,
    category_id: null,
    category_name: null,
    ...overrides,
  });

interface ServiceOptions {
  /** Uncategorized filter: saved transactions leave the list. */
  shrinking?: boolean;
  onSave?: (id: number, edit: TransactionEdit) => Response | undefined;
  onSaveAll?: (body: BulkSave) => Response | undefined;
}

/** A stateful service: list, pages, covered positions, saves and undo of the last save. */
function fakeService(rows: TransactionRow[], options: ServiceOptions = {}) {
  const service = {
    rows,
    before: rows,
    saves: [] as { id: number; edit: TransactionEdit }[],
    batches: [] as BulkSave[],
  };
  const isCovered = (r: TransactionRow) => !r.is_split && r.category_id === null;
  const listed = () => (options.shrinking ? service.rows.filter(isCovered) : service.rows);
  const store = (id: number, edit: TransactionEdit) => {
    service.rows = service.rows.map((r) =>
      r.id === id
        ? {
            ...r,
            version: r.version + 1,
            memo: edit.memo,
            category_id: edit.category_id,
            is_split: edit.is_split,
            splits: (edit.splits ?? []).map((s, i) =>
              split({ id: id * 10 + i, category_id: s.category_id, amount_cents: s.amount_cents }),
            ),
          }
        : r,
    );
    return service.rows.find((r) => r.id === id)!;
  };
  server.use(
    http.get('*/api/transactions', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
      const all = listed();
      return HttpResponse.json(
        transactionPage({
          items: all.slice((page - 1) * 50, page * 50),
          page,
          page_size: 50,
          total_transactions: all.length,
        }),
      );
    }),
    http.get('*/api/payee-bulk', () =>
      HttpResponse.json(
        payeeBulkInfo({
          payee_key: 'costco',
          display_name: 'COSTCO',
          kind: 'split',
          default_category_ids: [HOUSEHOLD, GROCERIES],
          covered: listed().flatMap((r, position) =>
            isCovered(r) ? [{ transaction_id: r.id, position }] : [],
          ),
        }),
      ),
    ),
    http.put('*/api/transactions/:id', async ({ params, request }) => {
      const id = Number(params.id);
      const edit = (await request.json()) as TransactionEdit;
      service.saves.push({ id, edit });
      const answer = options.onSave?.(id, edit);
      if (answer) return answer;
      service.before = service.rows;
      return HttpResponse.json(saveResult(store(id, edit), 801));
    }),
    http.post('*/api/payee-bulk/save-transactions', async ({ request }) => {
      const body = (await request.json()) as BulkSave;
      service.batches.push(body);
      const answer = options.onSaveAll?.(body);
      if (answer) return answer;
      service.before = service.rows;
      const transactions = body.items.map((i) => store(i.transaction_id, i.edit));
      return HttpResponse.json({ change_set_id: 802, transactions });
    }),
    http.post('*/api/change-sets/:id/undo', () => {
      service.rows = service.before;
      return HttpResponse.json({ change_set_id: 803, transaction_ids: [] });
    }),
  );
  return service;
}

const THREE = [uncategorized(3), uncategorized(2), uncategorized(1)];

async function openSplits({ many = false, route = '/transactions?payee_key=costco' } = {}) {
  const utils = renderWithProviders(<TransactionsPage />, { route });
  const { user } = utils;
  const button = await screen.findByTestId('split-run-open');
  await waitFor(() => expect(button).toBeEnabled());
  if (many) await user.click(screen.getByRole('checkbox', { name: 'Multi-transaction' }));
  await user.click(button);
  await waitFor(() => expect(openIds().length).toBeGreaterThan(0));
  return utils;
}

const openIds = () =>
  [...document.querySelectorAll('[data-editing="true"]')].map((e) =>
    Number(e.getAttribute('data-edit-row')),
  );
/** An input of split `n` of an open transaction. */
const cell = (id: number, n: number, name: 'amount' | 'category' | 'memo') =>
  document.querySelector<HTMLInputElement>(
    `[data-edit-row="${id}"] [data-testid="row-edit-split-${n}-${name}"]`,
  )!;
const amount = (id: number, n: number) => cell(id, n, 'amount');
const messageOf = (id: number) =>
  document.querySelector(`[data-edit-row="${id}"] [data-testid="row-edit-message"]`);
const saveAll = () => screen.getByTestId('split-run-save-all');

describe('Opening splits', () => {
  it('waits for the button, then opens the first transaction prefilled by name', async () => {
    fakeService(THREE);
    renderWithProviders(<TransactionsPage />, { route: '/transactions?payee_key=costco' });
    expect(await screen.findByText('Splits: Groceries, Household')).toBeInTheDocument();
    expect(openIds()).toEqual([]);
  });

  it('prefills categories without amounts and pauses other editing', async () => {
    fakeService(THREE);
    await openSplits();

    expect(openIds()).toEqual([3]);
    expect(cell(3, 1, 'category')).toHaveValue('Groceries');
    expect(cell(3, 2, 'category')).toHaveValue('Household');
    expect(amount(3, 1)).toHaveValue('');
    expect(amount(3, 1)).toHaveFocus();
    expect(amount(3, 1)).toHaveAccessibleName('Amount of split 1 for COSTCO, Feb 14, 2026');
    expect(screen.getByTestId('split-run-left')).toHaveTextContent('3 left');
    expect(screen.queryByTestId('row-edit-button-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('select-t:2')).toBeDisabled();
  });
});

describe('One at a time', () => {
  it('saves with Enter, moves on, and ends with the last one', async () => {
    const service = fakeService(THREE);
    const { user } = await openSplits();

    await user.keyboard('4{Enter}');
    expect(amount(3, 2)).toHaveFocus();
    expect(service.saves).toHaveLength(0);
    await user.keyboard('6{Enter}');

    await waitFor(() => expect(openIds()).toEqual([2]));
    expect(service.saves[0]).toMatchObject({
      id: 3,
      edit: {
        expected_version: 1,
        is_split: true,
        category_id: null,
        splits: [
          { id: null, category_id: GROCERIES, amount_cents: -400 },
          { id: null, category_id: HOUSEHOLD, amount_cents: -600 },
        ],
      },
    });
    expect(amount(2, 1)).toHaveFocus();
    expect(screen.getByTestId('split-run-left')).toHaveTextContent('2 left');

    // Only one split used: an ordinary transaction with that category.
    await user.click(amount(2, 2));
    await user.keyboard('10{Enter}');
    await waitFor(() => expect(openIds()).toEqual([1]));
    expect(service.saves[1]!.edit).toMatchObject({
      is_split: false,
      category_id: HOUSEHOLD,
      splits: [],
    });

    await user.type(amount(1, 1), '10');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(await screen.findByText('All done')).toBeInTheDocument();
    expect(openIds()).toEqual([]);
    expect(screen.getByTestId('payee-count')).toHaveTextContent('No uncategorized');
  });

  it('skips, returns to earlier ones and reports the skipped', async () => {
    fakeService(THREE);
    const { user } = await openSplits();

    await user.click(screen.getByTestId('split-run-skip'));
    expect(openIds()).toEqual([2]);
    expect(screen.getByTestId('split-run-left')).toHaveTextContent('2 left');
    await user.click(screen.getByTestId('split-run-skip'));
    await user.click(screen.getByTestId('split-run-skip'));

    expect(await screen.findByText('Done. 3 skipped')).toBeInTheDocument();
    expect(await screen.findByTestId('split-run-open')).toBeInTheDocument();
  });

  it.each([true, false])(
    'passes over nothing across pages (saved ones leave the list: %s)',
    async (shrinking) => {
      const categorized = Array.from({ length: 48 }, (_, i) => transaction({ id: 900 - i }));
      const rows = shrinking
        ? Array.from({ length: 52 }, (_, i) => uncategorized(600 - i))
        : [uncategorized(999), ...categorized, uncategorized(700), uncategorized(699)];
      const service = fakeService(rows, { shrinking });
      const { user } = await openSplits();

      const expected = rows.filter((r) => r.category_id === null).map((r) => r.id);
      for (const id of expected.slice(0, 3)) {
        await waitFor(() => expect(openIds()).toEqual([id]));
        await user.type(amount(id, 1), '10{Enter}');
      }

      await waitFor(() => expect(service.saves.map((s) => s.id)).toEqual(expected.slice(0, 3)));
      if (!shrinking) expect(currentLocation()).toContain('page=2');
    },
  );

  it('brings a transaction back after Undo', async () => {
    fakeService(THREE);
    const { user } = await openSplits();
    await user.type(amount(3, 1), '10{Enter}');
    await waitFor(() => expect(openIds()).toEqual([2]));

    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    await waitFor(() => expect(screen.getByTestId('split-run-left')).toHaveTextContent('3 left'));
    expect(openIds()).toEqual([2]);
  });

  it('explains an incomplete draft and keeps it after a refused save', async () => {
    fakeService(THREE, {
      onSave: () => HttpResponse.json({ detail: 'Unknown category 11' }, { status: 400 }),
    });
    const { user } = await openSplits();

    await user.type(amount(3, 1), '4');
    expect(messageOf(3)).toHaveTextContent('Splits must add up: Remaining $6.00');
    expect(screen.getByTestId('split-run-save')).toBeDisabled();
    await user.keyboard('{Control>}{Enter}{/Control}');

    await user.type(amount(3, 2), '6');
    await user.click(screen.getByTestId('split-run-save'));

    await waitFor(() =>
      expect(screen.getByTestId('split-run-message')).toHaveTextContent('Unknown category 11'),
    );
    expect(amount(3, 2)).toHaveValue('6');
    expect(openIds()).toEqual([3]);
  });

  it('offers Reload after a conflict', async () => {
    const service = fakeService(THREE, {
      onSave: (_, edit) =>
        edit.expected_version === 1
          ? HttpResponse.json({ detail: 'changed', transaction_ids: [3] }, { status: 409 })
          : undefined,
    });
    const { user } = await openSplits();
    service.rows = service.rows.map((r) => ({ ...r, version: 2 }));
    await user.type(amount(3, 1), '10{Enter}');

    await user.click(await screen.findByTestId('split-run-reload'));
    await waitFor(() => expect(amount(3, 1)).toHaveValue(''));
    await user.type(amount(3, 1), '10{Enter}');

    await waitFor(() => expect(openIds()).toEqual([2]));
  });
});

describe('Multi-transaction', () => {
  it('saves the ready ones together and keeps the others', async () => {
    const service = fakeService([...THREE, transaction({ id: 50, payee: 'COSTCO' })]);
    const { user } = await openSplits({ many: true });
    expect(openIds()).toEqual([3, 2, 1]);
    expect(amount(3, 1)).toHaveFocus();
    expect(saveAll()).toBeDisabled();

    // Enter goes on to the next transaction once the amounts add up.
    await user.keyboard('4{Enter}6{Enter}');
    expect(amount(2, 1)).toHaveFocus();
    await user.keyboard('3');
    expect(screen.getByTestId('split-run-left')).toHaveTextContent('3 left, 3 on this page');
    expect(saveAll()).toHaveTextContent('Save all (1 ready)');
    await user.click(saveAll());

    await waitFor(() => expect(openIds()).toEqual([2, 1]));
    expect(service.batches).toHaveLength(1);
    expect(service.batches[0]!.items.map((i) => i.transaction_id)).toEqual([3]);
    expect(amount(2, 1)).toHaveValue('3');
    expect(messageOf(2)).toHaveTextContent('Remaining $7.00');
    expect(screen.getByTestId('split-run-message')).toHaveTextContent('1 not saved');

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(openIds()).toEqual([3, 2, 1]));
    expect(amount(3, 1)).toHaveValue('');
    expect(amount(2, 1)).toHaveValue('3');
  });

  it('finishes when everything is saved', async () => {
    fakeService(THREE);
    const { user } = await openSplits({ many: true });
    for (const id of [3, 2, 1]) await user.type(amount(id, 1), '10');
    await user.keyboard('{Control>}{Enter}{/Control}');

    expect(await screen.findByText('All done')).toBeInTheDocument();
    expect(openIds()).toEqual([]);
  });

  it('keeps every draft when the batch is refused, and marks what changed', async () => {
    const service = fakeService(THREE, {
      onSaveAll: (body) =>
        body.items.some((i) => i.transaction_id === 2)
          ? HttpResponse.json({ detail: 'changed', transaction_ids: [2] }, { status: 409 })
          : undefined,
    });
    const { user } = await openSplits({ many: true });
    await user.type(amount(3, 1), '10');
    await user.type(amount(2, 1), '10');
    await user.click(saveAll());

    await waitFor(() =>
      expect(screen.getByTestId('split-run-message')).toHaveTextContent(
        'Nothing was saved: 1 transaction changed elsewhere',
      ),
    );
    expect(amount(3, 1)).toHaveValue('10');
    expect(saveAll()).toHaveTextContent('Save all (1 ready)');

    await user.click(screen.getByRole('button', { name: /^Reload COSTCO/ }));
    await waitFor(() => expect(amount(2, 1)).toHaveValue(''));
    expect(amount(3, 1)).toHaveValue('10');
    await user.click(saveAll());
    await waitFor(() => expect(service.batches[1]?.items).toHaveLength(1));
  });

  it.each([
    [400, 'Transaction 2: Splits total $1.00', "one transaction isn't accepted"],
    [500, 'Internal server error', 'Internal server error'],
  ])('shows what the service refused (%s)', async (status, detail, text) => {
    fakeService(THREE, { onSaveAll: () => HttpResponse.json({ detail }, { status }) });
    const { user } = await openSplits({ many: true });
    await user.type(amount(2, 1), '10');
    await user.click(saveAll());

    await waitFor(() => expect(screen.getByTestId('split-run-message')).toHaveTextContent(text));
    if (status === 400) expect(messageOf(2)).toHaveTextContent('Splits total $1.00');
  });

  it('says when the service cannot be reached', async () => {
    fakeService(THREE, { onSaveAll: () => HttpResponse.error() as Response });
    const { user } = await openSplits({ many: true });
    await user.type(amount(2, 1), '10');
    await user.click(saveAll());

    await waitFor(() =>
      expect(screen.getByTestId('split-run-message')).toHaveTextContent("Can't reach"),
    );
  });

  it('points to other pages when this one has nothing left', async () => {
    const rows = [
      uncategorized(999),
      ...Array.from({ length: 49 }, (_, i) => transaction({ id: 900 - i })),
      uncategorized(700),
    ];
    fakeService(rows);
    const { user } = await openSplits({ many: true });
    await user.type(amount(999, 1), '10');
    await user.click(saveAll());

    await user.click(await screen.findByRole('button', { name: '1 more on other pages' }));

    await waitFor(() => expect(openIds()).toEqual([700]));
    expect(currentLocation()).toContain('page=2');
    expect(amount(700, 1)).toHaveFocus();
  });
});

describe('Leaving with entered amounts (L1, L2, K4)', () => {
  // Few open rows, so the tests stay fast: 600 on page 1 and 550 on page 2.
  const rows = [
    uncategorized(600),
    ...Array.from({ length: 49 }, (_, i) => transaction({ id: 599 - i })),
    uncategorized(550),
  ];
  type User = Awaited<ReturnType<typeof openSplits>>['user'];
  const leave: [string, (user: User) => Promise<void>, () => void][] = [
    [
      'the checkbox',
      (user) => user.click(screen.getByRole('checkbox', { name: 'Multi-transaction' })),
      () => expect(openIds()).toEqual([600]),
    ],
    [
      'Close',
      (user) => user.click(screen.getByTestId('split-run-close')),
      () => expect(openIds()).toEqual([]),
    ],
    [
      'Escape',
      (user) => user.type(amount(600, 1), '{Escape}'),
      () => expect(openIds()).toEqual([]),
    ],
    [
      'a page change',
      (user) => user.click(screen.getByRole('button', { name: 'Next' })),
      () => expect(openIds()[0]).toBe(550),
    ],
    [
      'a filter change',
      (user) => user.click(screen.getByRole('checkbox', { name: 'Show transfers' })),
      () => {
        expect(openIds()).toEqual([]);
        expect(currentLocation()).toContain('include_transfers=true');
      },
    ],
  ];

  it.each(leave)('asks first: %s', async (_, act, after) => {
    fakeService(rows);
    const { user } = await openSplits({ many: true });
    await user.type(amount(600, 1), '4');

    await act(user);
    const modal = await screen.findByRole('dialog', { name: 'Discard entered amounts?' });
    expect(modal).toHaveTextContent('Discard entered amounts for 1 transaction?');
    await user.click(within(modal).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(amount(600, 1)).toHaveValue('4');

    await act(user);
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(after);
  });

  it('Escape closes an open category list first', async () => {
    fakeService(rows);
    const { user } = await openSplits();
    await user.click(cell(600, 1, 'category'));
    expect(cell(600, 1, 'category')).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(openIds()).toEqual([600]);
    await user.keyboard('{Escape}');
    expect(openIds()).toEqual([]);
  });

  it('does not ask without entered amounts', async () => {
    fakeService(rows);
    const { user } = await openSplits({ many: true });

    await user.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(openIds()[0]).toBe(550));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before another screen, Back and closing the tab', async () => {
    fakeService(rows);
    const { user, router } = await openSplits({ many: true });
    await user.type(amount(600, 1), '4');

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    void router.navigate('/reports');
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(currentLocation()).toContain('/transactions');

    void router.navigate('/transactions?payee_key=safeway');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(currentLocation()).toContain('safeway'));
    expect(openIds()).toEqual([]);
  });
});
