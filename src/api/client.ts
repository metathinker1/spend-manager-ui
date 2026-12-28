// Typed HTTP client for spend-manager-service (NFR Design §3.2).
// Types come from the generated OpenAPI schema; run `npm run generate:api`
// after the service API changes.
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

type Schemas = components['schemas'];
export type Account = Schemas['Account'];
export type Category = Schemas['Category'];
export type TransactionPage = Schemas['TransactionPage'];
export type TransactionRow = Schemas['TransactionRow'];
export type SplitRow = Schemas['SplitRow'];
export type Period = Schemas['Period'];
export type SpendingByCategoryReport = Schemas['SpendingByCategoryReport'];
export type CategoryByMonthReport = Schemas['CategoryByMonthReport'];
export type Snapshot = Schemas['Snapshot'];
export type Health = Schemas['HealthResponse'];
export type DbHealth = Schemas['DatabaseHealthResponse'];
export type ImportResponse = Schemas['MoneyWellStoreImportResponse'];
export type TagRef = Schemas['TagRef'];
export type Tag = Schemas['Tag'];
export type TransactionEdit = Schemas['TransactionEdit'];
export type SplitEdit = Schemas['SplitEdit'];
export type SaveResult = Schemas['SaveResult'];
export type UndoResult = Schemas['UndoResult'];
export type BackupNowResult = Schemas['BackupNowResult'];
export type BulkCategorize = Schemas['BulkCategorize'];
export type BulkResult = Schemas['BulkResult'];
export type CategoryCreate = Schemas['CategoryCreate'];
export type CategoryUpdate = Schemas['CategoryUpdate'];
export type TagUpdate = Schemas['TagUpdate'];
export type PayeeDefault = Schemas['PayeeDefault'];
export type PayeeDefaultCreate = Schemas['PayeeDefaultCreate'];
export type PayeeDefaultUpdate = Schemas['PayeeDefaultUpdate'];
export type PayeeKey = Schemas['PayeeKey'];
export type PayeeDefaultProposal = Schemas['PayeeDefaultProposal'];
export type InitializePreview = Schemas['InitializePreview'];
export type InitializeResult = Schemas['InitializeResult'];
export type PayeeChoice = Schemas['PayeeChoice'];
export type PayeeBulkInfo = Schemas['PayeeBulkInfo'];
export type PayeeBulkCategorize = Schemas['PayeeBulkCategorize'];
export type PayeeBulkCategorizeResult = Schemas['PayeeBulkCategorizeResult'];
export type BulkSave = Schemas['BulkSave'];
export type BulkSaveResult = Schemas['BulkSaveResult'];

/**
 * A failed request: `status` 0 means the service could not be reached.
 * `body` is the parsed error body, e.g. a 409's `transaction_ids`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly body: unknown;

  constructor(status: number, detail: string, body?: unknown) {
    super(status ? `${status}: ${detail}` : detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
}

export const UNREACHABLE = "Can't reach the Spend Manager service";

export const api = createClient<paths>({
  baseUrl: window.location.origin,
  // Look up fetch on every call (not once at import) so it can be replaced,
  // e.g. by the mock server in tests.
  fetch: (request) => globalThis.fetch(request),
});

type ApiResult<T> = { data?: T; error?: unknown; response: Response };

/** Resolve to the response body, or reject with an `ApiError`. */
export async function unwrap<T>(request: Promise<ApiResult<T>>): Promise<T> {
  let result: ApiResult<T>;
  try {
    result = await request;
  } catch {
    throw new ApiError(0, UNREACHABLE);
  }
  if (result.error !== undefined || !result.response.ok) {
    throw new ApiError(
      result.response.status,
      errorDetail(result.error, result.response),
      result.error,
    );
  }
  return result.data as T;
}

/** The service's `{detail}` text, or the messages of a 422 validation body. */
export function errorDetail(body: unknown, response: Response): string {
  const detail = (body as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (item as { msg?: unknown }).msg)
      .filter((msg): msg is string => typeof msg === 'string');
    if (messages.length) return messages.join('; ');
  }
  return response.statusText || `HTTP ${response.status}`;
}
