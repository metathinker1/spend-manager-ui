import { http, HttpResponse } from 'msw';
import {
  accounts,
  allTags,
  categories,
  importResponse,
  matrixLast12,
  saveResult,
  snapshots,
  spendingYear,
  transactionPage,
} from './fixtures';

// `*/` matches any origin (the client uses window.location.origin).
export const handlers = [
  http.get('*/health', () => HttpResponse.json({ status: 'ok', env: 'development' })),
  http.get('*/health/db', () =>
    HttpResponse.json({
      status: 'ok',
      env: 'development',
      database: 'spend_manager.db',
      schema_version: 3,
      required_schema_version: 3,
      last_backup_at: null,
      last_backup_file: null,
      reason: null,
    }),
  ),
  http.get('*/api/accounts', () => HttpResponse.json(accounts)),
  http.get('*/api/categories', () => HttpResponse.json(categories)),
  http.get('*/api/transactions', () => HttpResponse.json(transactionPage())),
  http.get('*/api/reports/spending-by-category', () => HttpResponse.json(spendingYear)),
  http.get('*/api/reports/category-by-month', () => HttpResponse.json(matrixLast12)),
  http.get('*/api/moneywell-snapshots', () => HttpResponse.json(snapshots)),
  http.post('*/imports/moneywell-store', () => HttpResponse.json(importResponse, { status: 201 })),
  http.get('*/api/tags', () => HttpResponse.json(allTags)),
  http.post('*/api/categories', async ({ request }) => {
    const body = (await request.json()) as { name: string; type: 'income' | 'expense' };
    return HttpResponse.json(
      { id: 900, name: body.name, type: body.type, is_hidden: false, line_count: 0 },
      { status: 201 },
    );
  }),
  http.patch('*/api/categories/:id', async ({ params, request }) => {
    const current = categories.find((c) => c.id === Number(params.id));
    if (!current) return HttpResponse.json({ detail: 'category not found' }, { status: 404 });
    const body = (await request.json()) as { name?: string; is_hidden?: boolean };
    return HttpResponse.json({ ...current, ...body });
  }),
  http.delete('*/api/categories/:id', () => new HttpResponse(null, { status: 204 })),
  http.patch('*/api/tags/:id', async ({ params, request }) => {
    const current = allTags.find((t) => t.id === Number(params.id));
    if (!current) return HttpResponse.json({ detail: 'tag not found' }, { status: 404 });
    const body = (await request.json()) as { name: string };
    return HttpResponse.json({ ...current, ...body });
  }),
  http.delete('*/api/tags/:id', () => new HttpResponse(null, { status: 204 })),
  http.put('*/api/transactions/:id', async ({ params }) => {
    const row = transactionPage().items.find((item) => item.id === Number(params.id));
    if (!row) return HttpResponse.json({ detail: 'transaction not found' }, { status: 404 });
    return HttpResponse.json(saveResult(row));
  }),
  http.post('*/api/lines/categorize', async ({ request }) => {
    const body = (await request.json()) as { lines: unknown[] };
    return HttpResponse.json({ change_set_id: 601, updated_lines: body.lines.length });
  }),
  http.post('*/api/change-sets/:id/undo', () =>
    HttpResponse.json({ change_set_id: 502, transaction_ids: [106] }),
  ),
  http.post('*/api/backups', () =>
    HttpResponse.json({ status: 'created', file: 'spend_manager_development_20261107.db' }),
  ),
];

/** A database-health response with a problem (HTTP 503). */
export function dbProblem(reason: 'missing' | 'unreadable' | 'schema_outdated' | 'schema_newer') {
  return http.get('*/health/db', () =>
    HttpResponse.json(
      {
        status: 'error',
        env: 'development',
        database: 'spend_manager.db',
        schema_version: null,
        required_schema_version: 3,
        last_backup_at: null,
        last_backup_file: null,
        reason,
      },
      { status: 503 },
    ),
  );
}

/** Record the URLs requested from `path` while answering with the default handler's body. */
export function recordRequests(path: string, body: () => unknown) {
  const urls: URL[] = [];
  const handler = http.get(`*${path}`, ({ request }) => {
    urls.push(new URL(request.url));
    return HttpResponse.json(body() as object);
  });
  return { handler, urls };
}

/** Capture the JSON bodies sent to `PUT /api/transactions/:id` and answer with `respond`. */
export function recordSaves(
  respond: (id: number, body: unknown) => Response | Promise<Response> = (id) => {
    const row = transactionPage().items.find((item) => item.id === id)!;
    return HttpResponse.json(saveResult(row));
  },
) {
  const bodies: { id: number; body: unknown }[] = [];
  const handler = http.put('*/api/transactions/:id', async ({ params, request }) => {
    const body: unknown = await request.json();
    bodies.push({ id: Number(params.id), body });
    return respond(Number(params.id), body);
  });
  return { handler, bodies };
}
