// Data hooks: one per endpoint (Application Design → Component Methods §3).
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  apiFilter,
  apiQuery,
  serializeFilter,
  type TransactionFilter,
} from '../features/transactions/filterUrl';
import {
  api,
  ApiError,
  type BulkCategorize,
  type BulkSave,
  type CategoryCreate,
  type CategoryUpdate,
  type DbHealth,
  type PayeeBulkCategorize,
  type PayeeDefaultCreate,
  type PayeeDefaultUpdate,
  type TagUpdate,
  type TransactionEdit,
  unwrap,
  UNREACHABLE,
} from './client';
import { type MatrixQuery, queryKeys, type SpendingQuery } from './queryKeys';

const REFERENCE_STALE_MS = 5 * 60_000;
const DATA_STALE_MS = 30_000;

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => unwrap(api.GET('/health')),
    staleTime: Infinity,
  });
}

/** `/health/db` answers 503 with the same body when the database has a problem. */
export function useDbHealth() {
  return useQuery({
    queryKey: queryKeys.dbHealth,
    queryFn: fetchDbHealth,
    staleTime: Infinity,
  });
}

async function fetchDbHealth(): Promise<DbHealth> {
  let result;
  try {
    result = await api.GET('/health/db');
  } catch {
    throw new ApiError(0, UNREACHABLE);
  }
  if (result.response.status === 503) return result.error as DbHealth;
  return unwrap(Promise.resolve(result));
}

export function useAccounts() {
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: () => unwrap(api.GET('/api/accounts')),
    staleTime: REFERENCE_STALE_MS,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => unwrap(api.GET('/api/categories')),
    staleTime: REFERENCE_STALE_MS,
  });
}

/** All tags with their line counts (unit 4); refreshed after every edit. */
export function useTags() {
  return useQuery({
    queryKey: queryKeys.tags,
    queryFn: () => unwrap(api.GET('/api/tags')),
    staleTime: REFERENCE_STALE_MS,
  });
}

export function useTransactions(filter: TransactionFilter) {
  return useQuery({
    queryKey: queryKeys.transactions(serializeFilter(filter).toString()),
    queryFn: () => unwrap(api.GET('/api/transactions', { params: { query: apiQuery(filter) } })),
    staleTime: DATA_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useSpendingByCategory(params: SpendingQuery) {
  return useQuery({
    queryKey: queryKeys.spending(params),
    queryFn: () =>
      unwrap(api.GET('/api/reports/spending-by-category', { params: { query: params } })),
    staleTime: DATA_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useCategoryByMonth(params: MatrixQuery) {
  return useQuery({
    queryKey: queryKeys.matrix(params),
    queryFn: () => unwrap(api.GET('/api/reports/category-by-month', { params: { query: params } })),
    staleTime: DATA_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useSnapshots() {
  return useQuery({
    queryKey: queryKeys.snapshots,
    queryFn: () => unwrap(api.GET('/api/moneywell-snapshots')),
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/** Start an import; on success every cached query except `health` is refreshed (FR-I5). */
export function useImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (budgetFolder: string) =>
      unwrap(api.POST('/imports/moneywell-store', { body: { budget_folder: budgetFolder } })),
    onSuccess: () =>
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'health' }),
  });
}

/**
 * Refresh what an edit can change: transactions, reports, categories (line
 * counts), tags, payees and payee defaults (a deleted category leaves them).
 * Resolves when the active queries have refetched, so the list shows the saved values before an edit closes (FR-V1). Inactive report
 * queries are only marked stale (FR-V2).
 */
export function invalidateAfterEdit(queryClient: QueryClient): Promise<void> {
  const keys = new Set([
    'transactions',
    'report',
    'categories',
    'tags',
    'payeeDefaults',
    'payees',
    'payeeBulk',
  ]);
  return queryClient.invalidateQueries({
    predicate: (query) => keys.has(String(query.queryKey[0])),
  });
}

/** Save the full editable state of one transaction (PUT semantics). */
export function useSaveTransaction() {
  return useMutation({
    mutationFn: ({ id, edit }: { id: number; edit: TransactionEdit }) =>
      unwrap(
        api.PUT('/api/transactions/{transaction_id}', {
          params: { path: { transaction_id: id } },
          body: edit,
        }),
      ),
  });
}

/** Set one category on many lines in one change set (FR-B2). */
export function useBulkCategorize() {
  return useMutation({
    mutationFn: (body: BulkCategorize) => unwrap(api.POST('/api/lines/categorize', { body })),
  });
}

/** Undo a change set; the caller refreshes with `invalidateAfterEdit`. */
export function useUndoChangeSet() {
  return useMutation({
    mutationFn: (changeSetId: number) =>
      unwrap(
        api.POST('/api/change-sets/{change_set_id}/undo', {
          params: { path: { change_set_id: changeSetId } },
        }),
      ),
  });
}

/** Back up the database now (FR-K1). Failures to back up come back as `status: failed`. */
export function useBackupNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/backups')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.dbHealth }),
  });
}

/**
 * A catalog change (unit 5): a category or tag mutation that refreshes
 * everything an edit can change once it succeeded (FR-C6). Not undoable (P8).
 */
function useCatalogMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => invalidateAfterEdit(queryClient),
  });
}

export function useCreateCategory() {
  return useCatalogMutation((body: CategoryCreate) =>
    unwrap(api.POST('/api/categories', { body })),
  );
}

/** Rename and/or hide or show a category. */
export function useUpdateCategory() {
  return useCatalogMutation(({ id, update }: { id: number; update: CategoryUpdate }) =>
    unwrap(
      api.PATCH('/api/categories/{category_id}', {
        params: { path: { category_id: id } },
        body: update,
      }),
    ),
  );
}

/** The service refuses (400) while any line uses the category (C4). */
export function useDeleteCategory() {
  return useCatalogMutation((id: number) =>
    unwrap(api.DELETE('/api/categories/{category_id}', { params: { path: { category_id: id } } })),
  );
}

export function useUpdateTag() {
  return useCatalogMutation(({ id, update }: { id: number; update: TagUpdate }) =>
    unwrap(api.PATCH('/api/tags/{tag_id}', { params: { path: { tag_id: id } }, body: update })),
  );
}

/** Removes the tag from every line that has it (T3). */
export function useDeleteTag() {
  return useCatalogMutation((id: number) =>
    unwrap(api.DELETE('/api/tags/{tag_id}', { params: { path: { tag_id: id } } })),
  );
}

// --- Payee default categories (payee-default-categories unit 2 FD §1) -----------

/** Every stored payee with its default categories, by display name. */
export function usePayeeDefaults() {
  return useQuery({
    queryKey: queryKeys.payeeDefaults,
    queryFn: () => unwrap(api.GET('/api/payee-defaults')),
    staleTime: DATA_STALE_MS,
  });
}

/** The normalized key of a typed name (the service owns the rule). */
export function usePayeeKey(payee: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.payeeKey(payee),
    queryFn: () => unwrap(api.GET('/api/payee-defaults/key', { params: { query: { payee } } })),
    enabled,
    staleTime: 0,
  });
}

/** Proposals from the transactions; always fetched fresh when the panel opens. */
export function useInitializePreview(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.payeeInitPreview,
    queryFn: () => unwrap(api.GET('/api/payee-defaults/initialize/preview')),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

function usePayeeMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      // Names in the payee filter and the bulk panel's defaults come from the entries.
      void queryClient.invalidateQueries({ queryKey: queryKeys.payees });
      void queryClient.invalidateQueries({ queryKey: ['payeeBulk'] });
      return queryClient.invalidateQueries({ queryKey: queryKeys.payeeDefaults });
    },
  });
}

export function useApplyInitialization() {
  return usePayeeMutation((payeeKeys: string[]) =>
    unwrap(api.POST('/api/payee-defaults/initialize/apply', { body: { payee_keys: payeeKeys } })),
  );
}

export function useCreatePayeeDefault() {
  return usePayeeMutation((body: PayeeDefaultCreate) =>
    unwrap(api.POST('/api/payee-defaults', { body })),
  );
}

export function useUpdatePayeeDefault() {
  return usePayeeMutation(({ id, update }: { id: number; update: PayeeDefaultUpdate }) =>
    unwrap(
      api.PUT('/api/payee-defaults/{payee_default_id}', {
        params: { path: { payee_default_id: id } },
        body: update,
      }),
    ),
  );
}

export function useDeletePayeeDefault() {
  return usePayeeMutation((id: number) =>
    unwrap(
      api.DELETE('/api/payee-defaults/{payee_default_id}', {
        params: { path: { payee_default_id: id } },
      }),
    ),
  );
}

// --- Bulk categorize by payee (bulk-categorize-by-payee unit 2 FD §4) -----------

/** The payees found in transactions, for the filter. */
export function usePayees() {
  return useQuery({
    queryKey: queryKeys.payees,
    queryFn: () => unwrap(api.GET('/api/payees')),
    staleTime: REFERENCE_STALE_MS,
  });
}

/** The panel for the filter's one payee; the page number doesn't matter to it. */
export function usePayeeBulk(filter: TransactionFilter) {
  return useQuery({
    queryKey: queryKeys.payeeBulk(serializeFilter(filter, { withPage: false }).toString()),
    queryFn: () => unwrap(api.GET('/api/payee-bulk', { params: { query: apiFilter(filter) } })),
    enabled: filter.payeeKeys.length === 1,
    staleTime: DATA_STALE_MS,
  });
}

/** One category for every covered transaction; the caller refreshes. */
export function usePayeeBulkCategorize() {
  return useMutation({
    mutationFn: (body: PayeeBulkCategorize) =>
      unwrap(api.POST('/api/payee-bulk/categorize', { body })),
  });
}

/** Save several uncategorized transactions in one change set; the caller refreshes. */
export function useBulkSaveTransactions() {
  return useMutation({
    mutationFn: (body: BulkSave) => unwrap(api.POST('/api/payee-bulk/save-transactions', { body })),
  });
}
