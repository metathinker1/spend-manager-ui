// Categories & Tags page (unit 5 Functional Design §3, §5; rules P1–P8).
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { Category, Tag } from '../../api/client';
import { allTags, categories, DINING, GROCERIES, SALARY } from '../../test/fixtures';
import { currentLocation, renderWithProviders } from '../../test/render';
import { server } from '../../test/server';
import CatalogPage from './CatalogPage';
import { TRANSFER_WARNING } from './catalogRules';

interface Service {
  categories: Category[];
  tags: Tag[];
  requests: { method: string; path: string; body?: unknown }[];
  categoryGets: number;
  tagGets: number;
}

/** An in-memory catalog; `fail` answers a mutation instead. */
function fakeService(fail?: (method: string, path: string) => Response | undefined): Service {
  const service: Service = {
    categories: categories.map((c) => ({ ...c })),
    tags: allTags.map((t) => ({ ...t })),
    requests: [],
    categoryGets: 0,
    tagGets: 0,
  };
  const record = async (request: Request, path: string) => {
    const body = request.method === 'DELETE' ? undefined : await request.json();
    service.requests.push({ method: request.method, path, body });
    return { body, failed: fail?.(request.method, path) };
  };
  server.use(
    http.get('*/api/categories', () => {
      service.categoryGets += 1;
      return HttpResponse.json(service.categories);
    }),
    http.get('*/api/tags', () => {
      service.tagGets += 1;
      return HttpResponse.json(service.tags);
    }),
    http.post('*/api/categories', async ({ request }) => {
      const { body, failed } = await record(request, '/api/categories');
      if (failed) return failed;
      const created = { ...(body as Category), id: 99, is_hidden: false, line_count: 0 };
      service.categories.push(created);
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch('*/api/categories/:id', async ({ request, params }) => {
      const { body, failed } = await record(request, `/api/categories/${params.id}`);
      if (failed) return failed;
      const index = service.categories.findIndex((c) => c.id === Number(params.id));
      service.categories[index] = { ...service.categories[index]!, ...(body as object) };
      return HttpResponse.json(service.categories[index]);
    }),
    http.delete('*/api/categories/:id', async ({ request, params }) => {
      const { failed } = await record(request, `/api/categories/${params.id}`);
      if (failed) return failed;
      service.categories = service.categories.filter((c) => c.id !== Number(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
    http.patch('*/api/tags/:id', async ({ request, params }) => {
      const { body, failed } = await record(request, `/api/tags/${params.id}`);
      if (failed) return failed;
      const index = service.tags.findIndex((t) => t.id === Number(params.id));
      service.tags[index] = { ...service.tags[index]!, ...(body as object) };
      return HttpResponse.json(service.tags[index]);
    }),
    http.delete('*/api/tags/:id', async ({ request, params }) => {
      const { failed } = await record(request, `/api/tags/${params.id}`);
      if (failed) return failed;
      service.tags = service.tags.filter((t) => t.id !== Number(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return service;
}

async function renderPage(route = '/categories') {
  const utils = renderWithProviders(<CatalogPage />, { route });
  await screen.findByRole('heading', { name: 'Categories & Tags' });
  return utils;
}

const categoryRow = (id: number) => screen.getByTestId(`category-row-${id}`);
const dialog = () => screen.getByRole('dialog');

describe('Categories & Tags page', () => {
  it('lists visible categories by type with line counts linked to the transactions', async () => {
    fakeService();
    await renderPage();
    await screen.findByTestId('category-table');

    const expense = screen.getByTestId('category-group-expense');
    expect(
      within(expense)
        .getAllByRole('row')
        .map((r) => r.firstChild?.textContent),
    ).toEqual(['Groceries', 'Household', 'Transfer']);
    expect(within(categoryRow(SALARY)).getByText('Income')).toBeInTheDocument();
    expect(screen.queryByTestId(`category-row-${DINING}`)).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: '3 lines in Groceries' })).toHaveAttribute(
      'href',
      '/transactions?category_id=10',
    );
    expect(screen.getByRole('link', { name: '1 line in Transfer' })).toHaveAttribute(
      'href',
      '/transactions?category_id=13&include_transfers=true',
    );
  });

  it('shows hidden categories on request and searches names', async () => {
    fakeService();
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    await user.click(screen.getByRole('checkbox', { name: 'Show hidden (1)' }));
    expect(within(categoryRow(DINING)).getByText('hidden')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Search categories' }), 'house');
    expect(screen.getByTestId('category-row-11')).toBeInTheDocument();
    expect(screen.queryByTestId(`category-row-${GROCERIES}`)).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Search categories' }), 'zzz');
    expect(screen.getByText('No matching categories')).toBeInTheDocument();
  });

  it('creates a category with a type, after checking the name', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    await user.click(screen.getByRole('button', { name: '+ New category' }));
    expect(dialog()).toHaveTextContent('New category');
    const name = screen.getByTestId('category-name');
    expect(name).toHaveFocus();

    await user.click(screen.getByTestId('category-save'));
    expect(within(dialog()).getByText('Enter a name')).toBeInTheDocument();

    await user.type(name, 'groceries');
    expect(
      within(dialog()).getByText('There\'s already an Expense category named "Groceries"'),
    ).toBeInTheDocument();
    await user.click(within(dialog()).getByRole('radio', { name: 'Income' }));
    expect(within(dialog()).queryByText(/already/)).not.toBeInTheDocument();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(service.requests).toEqual([
      { method: 'POST', path: '/api/categories', body: { name: 'groceries', type: 'income' } },
    ]);
    expect(await screen.findByText("Category 'groceries' created")).toBeInTheDocument();
    expect(await screen.findByTestId('category-row-99')).toHaveTextContent('Income');
  });

  it('shows the service refusal in the dialog', async () => {
    fakeService(() => HttpResponse.json({ detail: 'name already used' }, { status: 400 }));
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    await user.click(screen.getByRole('button', { name: '+ New category' }));
    await user.type(screen.getByTestId('category-name'), 'Pets{Enter}');
    expect(await screen.findByTestId('category-dialog-error')).toHaveTextContent(
      'name already used',
    );
    expect(dialog()).toBeInTheDocument();
  });

  it('renames a category, warning about the Transfer name; the type is read-only', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    await user.click(screen.getByRole('button', { name: 'Rename Household' }));
    expect(within(dialog()).getByTestId('category-type')).toHaveTextContent('Type: Expense');
    expect(within(dialog()).queryByRole('radio')).not.toBeInTheDocument();
    const name = screen.getByTestId('category-name');
    await user.clear(name);
    await user.type(name, 'transfer');
    expect(within(dialog()).getByTestId('transfer-warning')).toHaveTextContent(TRANSFER_WARNING);
    // An Expense "Transfer" exists already.
    expect(within(dialog()).getByText(/already an Expense category/)).toBeInTheDocument();

    await user.clear(name);
    await user.type(name, 'Home');
    expect(within(dialog()).queryByTestId('transfer-warning')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('category-save'));

    expect(await screen.findByText("Category 'Home' renamed")).toBeInTheDocument();
    expect(service.requests).toEqual([
      { method: 'PATCH', path: '/api/categories/11', body: { name: 'Home' } },
    ]);
    expect(await screen.findByText('Home')).toBeInTheDocument();
  });

  it('warns when renaming Transfer away; an unchanged name sends nothing', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    await user.click(screen.getByRole('button', { name: 'Rename Transfer' }));
    await user.type(screen.getByTestId('category-name'), 's');
    expect(within(dialog()).getByTestId('transfer-warning')).toBeInTheDocument();
    await user.type(screen.getByTestId('category-name'), '{Backspace}{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(service.requests).toEqual([]);
  });

  it('hides and unhides a category', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    await user.click(screen.getByRole('button', { name: 'Hide Household' }));
    expect(await screen.findByText("Category 'Household' hidden")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('category-row-11')).not.toBeInTheDocument());

    await user.click(screen.getByRole('checkbox', { name: 'Show hidden (2)' }));
    await user.click(screen.getByRole('button', { name: 'Unhide Household' }));
    expect(await screen.findByText("Category 'Household' shown")).toBeInTheDocument();
    expect(service.requests.map((r) => r.body)).toEqual([
      { is_hidden: true },
      { is_hidden: false },
    ]);
  });

  it('reports a failed hide', async () => {
    fakeService(() => HttpResponse.error());
    const { user } = await renderPage();
    await screen.findByTestId('category-table');
    await user.click(screen.getByRole('button', { name: 'Hide Household' }));
    expect(await screen.findByTestId('catalog-error')).toHaveTextContent(
      "Couldn't hide 'Household': Can't reach the Spend Manager service",
    );
  });

  it('deletes only unused categories, after confirmation', async () => {
    const service = fakeService();
    const { user } = await renderPage();
    await screen.findByTestId('category-table');

    const used = screen.getByRole('button', { name: 'Delete Groceries' });
    expect(used).toBeDisabled();
    expect(used).toHaveAccessibleDescription(
      'Used by 3 lines — move them to another category first',
    );
    await user.hover(screen.getByTestId(`delete-wrapper-${GROCERIES}`));
    expect(
      await screen.findByText('Used by 3 lines — move them to another category first', {
        selector: '.mantine-Tooltip-tooltip',
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete Salary' }));
    expect(screen.getByTestId('confirm-delete-message')).toHaveTextContent(
      "Delete category 'Salary'? This can't be undone.",
    );
    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(screen.getByTestId('confirm-delete'));

    expect(await screen.findByText("Category 'Salary' deleted")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByTestId(`category-row-${SALARY}`)).not.toBeInTheDocument(),
    );
    expect(service.requests).toEqual([{ method: 'DELETE', path: '/api/categories/20' }]);
  });

  it('keeps the confirmation open with the service refusal', async () => {
    fakeService(() =>
      HttpResponse.json({ detail: 'category is used by 2 lines' }, { status: 400 }),
    );
    const { user } = await renderPage();
    await screen.findByTestId('category-table');
    await user.click(screen.getByRole('button', { name: 'Delete Salary' }));
    await user.click(screen.getByTestId('confirm-delete'));
    expect(await screen.findByTestId('confirm-delete-error')).toHaveTextContent(
      'category is used by 2 lines',
    );
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the tab in the URL and lists tags with counts', async () => {
    fakeService();
    const { user } = await renderPage();

    await user.click(screen.getByRole('tab', { name: 'Tags' }));
    expect(currentLocation()).toBe('/categories?tab=tags');
    const row = await screen.findByTestId('tag-row-1');
    expect(row).toHaveTextContent('Vacation');
    expect(row).toHaveTextContent('1');

    await user.type(screen.getByRole('textbox', { name: 'Search tags' }), 'gi');
    expect(screen.queryByTestId('tag-row-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('tag-row-2')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Categories' }));
    expect(currentLocation()).toBe('/categories');
  });

  it('renames a tag and refreshes', async () => {
    const service = fakeService();
    const { user } = await renderPage('/categories?tab=tags');
    await screen.findByTestId('tag-table');
    const gets = service.tagGets;

    await user.click(screen.getByRole('button', { name: 'Rename tag Gift' }));
    const name = screen.getByTestId('tag-name');
    await user.clear(name);
    await user.type(name, 'VACATION');
    expect(
      within(dialog()).getByText('There\'s already a tag named "Vacation"'),
    ).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Presents{Enter}');

    expect(await screen.findByText("Tag 'Presents' renamed")).toBeInTheDocument();
    expect(service.requests).toEqual([
      { method: 'PATCH', path: '/api/tags/2', body: { name: 'Presents' } },
    ]);
    await waitFor(() => expect(service.tagGets).toBeGreaterThan(gets));
    expect(within(screen.getByTestId('tag-row-2')).getByText('Presents')).toBeInTheDocument();
  });

  it('shows a tag rename refusal in the dialog', async () => {
    fakeService(() => HttpResponse.json({ detail: 'tag name taken' }, { status: 400 }));
    const { user } = await renderPage('/categories?tab=tags');
    await screen.findByTestId('tag-table');
    await user.click(screen.getByRole('button', { name: 'Rename tag Work' }));
    await user.type(screen.getByTestId('tag-name'), 's{Enter}');
    expect(await screen.findByTestId('tag-dialog-error')).toHaveTextContent('tag name taken');
  });

  it('deletes a tag after the CR-1 warning', async () => {
    const service = fakeService();
    const { user } = await renderPage('/categories?tab=tags');
    await screen.findByTestId('tag-table');

    await user.click(screen.getByRole('button', { name: 'Delete tag Vacation' }));
    expect(screen.getByTestId('confirm-delete-message')).toHaveTextContent(
      "Delete tag 'Vacation'? It's on 1 line; it will be removed from them. If it came from " +
        "MoneyWell it may come back after the next import. This can't be undone.",
    );
    await user.click(screen.getByTestId('confirm-delete'));
    expect(await screen.findByText("Tag 'Vacation' deleted")).toBeInTheDocument();
    expect(service.requests).toEqual([{ method: 'DELETE', path: '/api/tags/1' }]);
    await waitFor(() => expect(screen.queryByTestId('tag-row-1')).not.toBeInTheDocument());
  });

  it('says how to get tags when there are none', async () => {
    fakeService();
    server.use(http.get('*/api/tags', () => HttpResponse.json([])));
    await renderPage('/categories?tab=tags');
    expect(
      await screen.findByText('No tags yet — add tags while editing a transaction'),
    ).toBeInTheDocument();
  });

  it('refetches the transactions after a category change (FR-C6)', async () => {
    const service = fakeService();
    const { user, queryClient } = await renderPage();
    await screen.findByTestId('category-table');
    queryClient.setQueryData(['transactions', 'x'], { items: [] });
    const gets = service.categoryGets;

    await user.click(screen.getByRole('button', { name: 'Hide Household' }));
    await waitFor(() => expect(service.categoryGets).toBeGreaterThan(gets));
    expect(queryClient.getQueryState(['transactions', 'x'])?.isInvalidated).toBe(true);
  });
});
