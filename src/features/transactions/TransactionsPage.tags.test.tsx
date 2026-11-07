// Tags on the Transactions screen (unit 4 Functional Design §3, §5; rules G1–G7).
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { TagRef, TransactionEdit, TransactionRow } from '../../api/client';
import {
  allTags,
  refundLineSplit,
  saveResult,
  transaction,
  transactionPage,
  uncategorizedTxn,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import { TOO_MANY_TAGS } from './edit/rowDraft';
import { TransactionsPage } from './TransactionsPage';

interface Service {
  rows: TransactionRow[];
  saves: { id: number; body: TransactionEdit }[];
}

/** GET returns the current rows; PUT stores the tags (new names get new ids). */
function fakeService(rows: TransactionRow[] = [refundLineSplit, uncategorizedTxn]): Service {
  const service: Service = { rows: [...rows], saves: [] };
  let nextId = 50;
  const toRefs = (ids: number[] = [], names: string[] = []): TagRef[] => [
    ...ids.map((id) => allTags.find((tag) => tag.id === id)!),
    ...names.map((name) => ({ id: nextId++, name })),
  ];
  server.use(
    http.get('*/api/transactions', () =>
      HttpResponse.json(
        transactionPage({ items: service.rows, total_transactions: service.rows.length }),
      ),
    ),
    http.put('*/api/transactions/:id', async ({ params, request }) => {
      const id = Number(params.id);
      const body = (await request.json()) as TransactionEdit;
      service.saves.push({ id, body });
      const index = service.rows.findIndex((row) => row.id === id);
      const current = service.rows[index]!;
      const updated: TransactionRow = {
        ...current,
        tags: toRefs(body.tag_ids, body.new_tag_names),
        splits: current.splits.map((split, i) => {
          const sent = body.splits?.[i];
          return sent ? { ...split, tags: toRefs(sent.tag_ids, sent.new_tag_names) } : split;
        }),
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
/** Mantine hides a pill's remove button from assistive tech (Backspace removes by keyboard). */
const removeButton = (container: HTMLElement, tag: string) =>
  container.querySelector<HTMLElement>(`button[aria-label="Remove tag ${tag}"]`);
const tagsInput = () => screen.getByTestId('row-edit-tags');

/** Open row 104 (no tags) on its Tags cell and wait for the tag list. */
async function editCornerStoreTags(user: ReturnType<typeof renderWithProviders>['user']) {
  await user.click(within(screen.getByTestId('tags-104')).getByText('—'));
  expect(tagsInput()).toHaveFocus();
}

describe('Tags', () => {
  it('shows a Tags column on transactions, split parents and splits', async () => {
    fakeService();
    const { user } = await renderPage();

    expect(screen.getByRole('columnheader', { name: 'Tags' })).toBeInTheDocument();
    expect(within(screen.getByTestId('tags-109')).getByText('Vacation')).toBeInTheDocument();
    expect(within(screen.getByTestId('tags-104')).getByLabelText('No tags')).toHaveTextContent('—');

    await user.click(screen.getByRole('button', { name: 'Show splits of Target' }));
    expect(within(screen.getByTestId('split-tags-211')).getByText('Gift')).toBeInTheDocument();
    expect(within(screen.getByTestId('split-tags-212')).getByText('—')).toBeInTheDocument();
  });

  it('a click on a tag opens the edit on Tags, for the transaction and for a split', async () => {
    fakeService();
    const { user } = await renderPage();

    await user.click(within(screen.getByTestId('tags-109')).getByText('Vacation'));
    expect(tagsInput()).toHaveFocus();
    expect(tagsInput()).toHaveAccessibleName('Tags for Target, Mar 20, 2026');
    expect(within(row(109)).getByText('Vacation')).toBeInTheDocument();
    await user.click(screen.getByTestId('row-edit-cancel'));

    await user.click(screen.getByRole('button', { name: 'Show splits of Target' }));
    await user.click(within(screen.getByTestId('split-tags-211')).getByText('Gift'));
    const splitTags = screen.getByTestId('row-edit-split-1-tags');
    expect(splitTags).toHaveFocus();
    expect(splitTags).toHaveAccessibleName('Tags of split 1');
  });

  it('adds an existing tag from the suggestions and saves its id', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await editCornerStoreTags(user);

    await user.type(tagsInput(), 'wo');
    await user.click(await screen.findByRole('option', { name: 'Work' }));
    expect(within(row(104)).getByText('Work')).toBeInTheDocument();
    expect(within(row(104)).queryByText('(new)')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('row-edit-save'));

    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body).toMatchObject({ tag_ids: [3], new_tag_names: [] });
    expect(await screen.findByText('Saved Corner Store')).toBeInTheDocument();
    expect(within(screen.getByTestId('tags-104')).getByText('Work')).toBeInTheDocument();
  });

  it('creates a new tag: offered as "Create tag", marked (new), sent by name', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await editCornerStoreTags(user);

    await user.type(tagsInput(), 'Road trip');
    expect(await screen.findByRole('option', { name: "Create tag 'Road trip'" })).toBeVisible();
    await user.keyboard('{Enter}');

    // Enter in Tags adds the tag; it doesn't save.
    expect(within(row(104)).getByText('(new)')).toBeInTheDocument();
    expect(row(104)).toHaveAttribute('data-editing', 'true');
    expect(service.saves).toEqual([]);

    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body).toMatchObject({ tag_ids: [], new_tag_names: ['Road trip'] });
    await waitFor(() => expect(row(104)).not.toHaveAttribute('data-editing'));
  });

  it('Ctrl+Enter with a typed name adds it and saves in one go', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await editCornerStoreTags(user);

    await user.type(tagsInput(), 'Groceries run');
    await user.keyboard('{Control>}{Enter}{/Control}');

    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body).toMatchObject({ new_tag_names: ['Groceries run'] });
  });

  it('a typed name matching a tag in another case takes the existing spelling', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await editCornerStoreTags(user);

    await user.type(tagsInput(), 'vacation{Enter}');
    expect(within(row(104)).getByText('Vacation')).toBeInTheDocument();
    expect(within(row(104)).queryByText('(new)')).not.toBeInTheDocument();

    // A duplicate in any case is ignored.
    await user.type(tagsInput(), 'VACATION{Enter}');
    expect(within(row(104)).getAllByText('Vacation')).toHaveLength(1);

    await user.click(screen.getByTestId('row-edit-save'));
    await waitFor(() => expect(service.saves).toHaveLength(1));
    expect(service.saves[0]!.body).toMatchObject({ tag_ids: [1], new_tag_names: [] });
  });

  it('removes tags with Backspace and the remove button, per line', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await user.click(within(screen.getByTestId('tags-109')).getByText('Vacation'));

    expect(removeButton(row(109), 'Vacation')).not.toBeNull();
    await user.keyboard('{Backspace}');
    expect(removeButton(row(109), 'Vacation')).toBeNull();
    expect(within(row(109)).getByText('(changed)')).toBeInTheDocument();

    const split1 = screen.getByTestId('row-edit-split-1');
    await user.click(removeButton(split1, 'Gift')!);
    await user.type(screen.getByTestId('row-edit-split-2-tags'), 'gift{Enter}');
    await user.click(screen.getByTestId('row-edit-save'));

    await waitFor(() => expect(service.saves).toHaveLength(1));
    const body = service.saves[0]!.body;
    expect(body).toMatchObject({ tag_ids: [], new_tag_names: [] });
    expect(
      body.splits!.map(({ id, tag_ids, new_tag_names }) => ({ id, tag_ids, new_tag_names })),
    ).toEqual([
      { id: 211, tag_ids: [], new_tag_names: [] },
      { id: 212, tag_ids: [2], new_tag_names: [] },
    ]);
  });

  it('Cancel creates nothing and keeps the old tags', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await editCornerStoreTags(user);

    await user.type(tagsInput(), 'Temporary{Enter}');
    await user.click(screen.getByTestId('row-edit-cancel'));

    expect(row(104)).not.toHaveAttribute('data-editing');
    expect(within(screen.getByTestId('tags-104')).getByText('—')).toBeInTheDocument();
    expect(service.saves).toEqual([]);
  });

  it('Escape closes the suggestions first, then cancels', async () => {
    fakeService();
    const { user } = await renderPage();
    await editCornerStoreTags(user);

    await user.type(tagsInput(), 'g');
    expect(await screen.findByRole('option', { name: 'Gift' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(row(104)).toHaveAttribute('data-editing', 'true');
    await user.keyboard('{Escape}');
    expect(row(104)).not.toHaveAttribute('data-editing');
  });

  it('stops at 20 tags per line and says so', async () => {
    const full = transaction({
      id: 120,
      payee: 'Busy',
      tags: Array.from({ length: 20 }, (_, i) => ({ id: 1000 + i, name: `t${i}` })),
    });
    const service = fakeService([full]);
    const { user } = await renderPage();
    await user.click(within(screen.getByTestId('tags-120')).getByText('t0'));

    await user.type(tagsInput(), 'one more{Enter}');
    expect(await screen.findByText(TOO_MANY_TAGS)).toBeInTheDocument();
    expect(within(row(120)).queryByText('one more')).not.toBeInTheDocument();
    expect(service.saves).toEqual([]);
  });
});
