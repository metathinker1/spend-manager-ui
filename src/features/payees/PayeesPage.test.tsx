// Payees page (payee-default-categories unit 2 FD §2, §3, §5).
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PayeeDefault } from '../../api/client';
import {
  GROCERIES,
  HOUSEHOLD,
  initializePreview,
  payeeDefaults,
  SALARY,
} from '../../test/fixtures';
import { currentSearch, renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import PayeesPage from './PayeesPage';

type Recorded = { method: string; path: string; body?: unknown };

function record(): Recorded[] {
  const requests: Recorded[] = [];
  server.events.on('request:start', async ({ request }) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/payee-defaults') || request.method === 'GET') return;
    const body = request.method === 'DELETE' ? undefined : await request.clone().json();
    requests.push({ method: request.method, path: url.pathname, body });
  });
  return requests;
}

afterEach(() => server.events.removeAllListeners());

async function renderPage(route = '/payees') {
  const utils = renderWithProviders(<PayeesPage />, { route });
  await screen.findByTestId('payee-table');
  return utils;
}

const row = (id: number) => screen.getByTestId(`payee-row-${id}`);

/** The text input of the categories MultiSelect (its dropdown list carries the same label). */
const categoriesInput = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByLabelText('Default categories')
    .find((element) => element.tagName === 'INPUT')!;

describe('PayeesPage', () => {
  it('lists payees with categories, kind, key and hidden marker', async () => {
    await renderPage();

    expect(screen.getByTestId('payee-count')).toHaveTextContent('4 payees');
    expect(
      within(row(1))
        .getAllByTestId('payee-category')
        .map((b) => b.textContent),
    ).toEqual(['Groceries', 'Household']);
    expect(row(1)).toHaveTextContent('Multiple');
    expect(within(row(1)).queryByTestId('payee-key')).not.toBeInTheDocument(); // same as name
    expect(within(row(3)).getByTestId('payee-key')).toHaveTextContent('cafe rio');
    expect(within(row(3)).getByTestId('payee-category')).toHaveTextContent('Dining (hidden)');
    expect(row(4)).toHaveTextContent('No default');
    expect(row(4)).toHaveTextContent('None');
    expect(row(2)).toHaveTextContent('Single');
  });

  it('searches and filters by kind, kept in the URL', async () => {
    const { user } = await renderPage('/payees?kind=single');

    expect(screen.getByTestId('payee-count')).toHaveTextContent('2 of 4 payees');
    await user.type(screen.getByRole('textbox', { name: 'Search payees' }), 'safe');
    expect(screen.getByTestId('payee-count')).toHaveTextContent('1 of 4 payees');
    expect(currentSearch().get('q')).toBe('safe');
    expect(currentSearch().get('kind')).toBe('single');

    await user.click(screen.getByText('Multiple'));
    expect(await screen.findByTestId('payee-no-match')).toHaveTextContent('No payees match');
    await user.click(screen.getByText('All'));
    await user.clear(screen.getByRole('textbox', { name: 'Search payees' }));
    expect(screen.getByTestId('payee-count')).toHaveTextContent('4 payees');
    expect(currentSearch().toString()).toBe('');
  });

  it('explains an empty list', async () => {
    server.use(http.get('*/api/payee-defaults', () => HttpResponse.json([])));
    renderWithProviders(<PayeesPage />, { route: '/payees' });

    expect(await screen.findByTestId('payee-empty')).toHaveTextContent(
      'No payee defaults yet. Initialize from transactions or add a payee.',
    );
  });

  it('shows a load error with Retry', async () => {
    server.use(
      http.get('*/api/payee-defaults', () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    renderWithProviders(<PayeesPage />, { route: '/payees' });

    expect(await screen.findByTestId('query-error')).toBeInTheDocument();
  });

  it('edits the default categories', async () => {
    const requests = record();
    const { user } = await renderPage();

    await user.click(screen.getByRole('button', { name: 'Edit Safeway' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('payee-dialog-key')).toHaveTextContent('safeway');
    await user.click(categoriesInput(dialog));
    await user.click(await screen.findByRole('option', { name: 'Household' }));
    await user.click(within(dialog).getByTestId('payee-save'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toEqual([
      {
        method: 'PUT',
        path: '/api/payee-defaults/2',
        body: { category_ids: [GROCERIES, HOUSEHOLD] },
      },
    ]);
    expect(await screen.findByText("Defaults for 'Safeway' saved")).toBeInTheDocument();
  });

  it('offers a hidden category only to a payee that already has it', async () => {
    const { user } = await renderPage();

    await user.click(screen.getByRole('button', { name: 'Edit Cafe Rio #12' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(categoriesInput(dialog));
    // Dining is hidden: offered only because Cafe Rio already has it.
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Groceries',
      'Household',
      'Transfer',
      'Dining (hidden)',
      'Salary',
    ]);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Edit Safeway' }));
    const other = await screen.findByRole('dialog');
    await user.click(categoriesInput(other));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).not.toContain(
      'Dining (hidden)',
    );
  });

  it('adds a payee with a live key preview', async () => {
    const requests = record();
    const { user } = await renderPage();

    await user.click(screen.getByTestId('payee-add'));
    const dialog = await screen.findByRole('dialog', { name: 'Add payee' });
    const save = within(dialog).getByTestId('payee-save');
    expect(save).toBeDisabled();
    await user.type(within(dialog).getByTestId('payee-name'), 'TARGET #0042');
    expect(await within(dialog).findByTestId('payee-dialog-key')).toHaveTextContent('target');
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(categoriesInput(dialog));
    await user.click(await screen.findByRole('option', { name: 'Salary' }));
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toEqual([
      {
        method: 'POST',
        path: '/api/payee-defaults',
        body: { display_name: 'TARGET #0042', category_ids: [SALARY] },
      },
    ]);
    expect(await screen.findByText("Payee 'TARGET #0042' added")).toBeInTheDocument();
  });

  it('blocks a name that is already stored or has nothing to match on', async () => {
    const { user } = await renderPage();

    await user.click(screen.getByTestId('payee-add'));
    const dialog = await screen.findByRole('dialog', { name: 'Add payee' });
    const name = within(dialog).getByTestId('payee-name');
    await user.type(name, 'Costco #77');
    expect(await within(dialog).findByText('Already has defaults: COSTCO')).toBeInTheDocument();
    expect(within(dialog).getByTestId('payee-save')).toBeDisabled();

    await user.clear(name);
    await user.type(name, '#1234');
    expect(await within(dialog).findByText('No letters to match on')).toBeInTheDocument();
    expect(within(dialog).getByTestId('payee-save')).toBeDisabled();
  });

  it('shows a service refusal inside the dialog', async () => {
    server.use(
      http.post('*/api/payee-defaults', () =>
        HttpResponse.json({ detail: 'Hidden categories cannot be defaults: X' }, { status: 400 }),
      ),
    );
    const { user } = await renderPage();

    await user.click(screen.getByTestId('payee-add'));
    const dialog = await screen.findByRole('dialog', { name: 'Add payee' });
    await user.type(within(dialog).getByTestId('payee-name'), 'Hardware Store');
    await waitFor(() => expect(within(dialog).getByTestId('payee-save')).toBeEnabled());
    await user.click(within(dialog).getByTestId('payee-save'));

    expect(await within(dialog).findByTestId('payee-dialog-error')).toHaveTextContent(
      'Hidden categories cannot be defaults: X',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('deletes after confirmation', async () => {
    const requests = record();
    const { user } = await renderPage();

    await user.click(screen.getByRole('button', { name: 'Delete PAYPAL *XYZ' }));
    expect(await screen.findByTestId('confirm-delete-message')).toHaveTextContent(
      "Delete defaults for 'PAYPAL *XYZ'? Future imports won't categorize this payee.",
    );
    await user.click(screen.getByTestId('confirm-delete'));

    await waitFor(() =>
      expect(requests).toEqual([{ method: 'DELETE', path: '/api/payee-defaults/4' }]),
    );
    expect(await screen.findByText("Defaults for 'PAYPAL *XYZ' deleted")).toBeInTheDocument();
  });

  it('shows a delete failure in the confirmation', async () => {
    server.use(
      http.delete('*/api/payee-defaults/:id', () =>
        HttpResponse.json({ detail: 'Payee default 4 not found' }, { status: 404 }),
      ),
    );
    const { user } = await renderPage();

    await user.click(screen.getByRole('button', { name: 'Delete PAYPAL *XYZ' }));
    await user.click(await screen.findByTestId('confirm-delete'));

    expect(await screen.findByTestId('confirm-delete-error')).toHaveTextContent(
      'Payee default 4 not found',
    );
  });

  describe('initialize from transactions', () => {
    it('preselects new proposals, toggles sections and applies the selection', async () => {
      const requests = record();
      const { user } = await renderPage();

      await user.click(screen.getByTestId('payee-initialize'));
      const panel = await screen.findByRole('dialog', { name: 'Initialize from transactions' });
      expect(await within(panel).findByTestId('payee-init-summary')).toHaveTextContent(
        '2 new · 1 changed · 4 already up to date',
      );
      const changed = within(panel).getByTestId('payee-init-changed');
      expect(within(changed).getByRole('checkbox', { name: 'Select Safeway' })).not.toBeChecked();
      expect(within(changed).getByTestId('payee-proposal-safeway')).toHaveTextContent(
        'GroceriesHousehold',
      );
      expect(within(panel).getByTestId('payee-proposal-whole foods')).toHaveTextContent('splits');
      expect(within(panel).getByTestId('payee-init-apply')).toHaveTextContent('Apply 2 selected');

      await user.click(within(panel).getByRole('checkbox', { name: 'Select Target' }));
      await user.click(within(panel).getByRole('checkbox', { name: 'Select all changed' }));
      expect(within(panel).getByTestId('payee-init-apply')).toHaveTextContent('Apply 2 selected');
      await user.click(within(panel).getByTestId('payee-init-apply'));

      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Initialize from transactions' }),
        ).not.toBeInTheDocument(),
      );
      expect(requests).toEqual([
        {
          method: 'POST',
          path: '/api/payee-defaults/initialize/apply',
          body: { payee_keys: ['whole foods', 'safeway'] },
        },
      ]);
      expect(await screen.findByText('Payee defaults: 2 added, 0 replaced')).toBeInTheDocument();
    });

    it('disables Apply when nothing is selected', async () => {
      const { user } = await renderPage();

      await user.click(screen.getByTestId('payee-initialize'));
      const panel = await screen.findByRole('dialog', { name: 'Initialize from transactions' });
      await user.click(await within(panel).findByRole('checkbox', { name: 'Select all new' }));

      expect(within(panel).getByTestId('payee-init-apply')).toBeDisabled();
    });

    it('says when defaults are up to date', async () => {
      server.use(
        http.get('*/api/payee-defaults/initialize/preview', () =>
          HttpResponse.json({
            ...initializePreview,
            proposals: [],
            new_count: 0,
            changed_count: 0,
          }),
        ),
      );
      const { user } = await renderPage();

      await user.click(screen.getByTestId('payee-initialize'));
      const panel = await screen.findByRole('dialog', { name: 'Initialize from transactions' });

      expect(await within(panel).findByTestId('payee-init-empty')).toBeInTheDocument();
      expect(within(panel).queryByTestId('payee-init-apply')).not.toBeInTheDocument();
    });

    it('shows apply and preview failures', async () => {
      server.use(
        http.post('*/api/payee-defaults/initialize/apply', () =>
          HttpResponse.json({ detail: 'database is locked' }, { status: 500 }),
        ),
      );
      const { user } = await renderPage();

      await user.click(screen.getByTestId('payee-initialize'));
      const panel = await screen.findByRole('dialog', { name: 'Initialize from transactions' });
      await user.click(await within(panel).findByTestId('payee-init-apply'));
      expect(await within(panel).findByTestId('payee-init-error')).toHaveTextContent(
        'database is locked',
      );

      server.use(
        http.get('*/api/payee-defaults/initialize/preview', () =>
          HttpResponse.json({ detail: 'boom' }, { status: 500 }),
        ),
      );
      await user.click(within(panel).getByRole('button', { name: 'Cancel' }));
      await user.click(screen.getByTestId('payee-initialize'));
      expect(await screen.findByTestId('query-error')).toBeInTheDocument();
    });
  });

  it('refreshes the list after a change', async () => {
    let entries: PayeeDefault[] = payeeDefaults;
    server.use(http.get('*/api/payee-defaults', () => HttpResponse.json(entries)));
    const { user } = await renderPage();

    entries = payeeDefaults.filter((e) => e.id !== 4);
    await user.click(screen.getByRole('button', { name: 'Delete PAYPAL *XYZ' }));
    await user.click(await screen.findByTestId('confirm-delete'));

    await waitFor(() => expect(screen.queryByTestId('payee-row-4')).not.toBeInTheDocument());
  });
});
