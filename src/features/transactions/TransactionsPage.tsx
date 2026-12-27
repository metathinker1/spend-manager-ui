import { Anchor, Box, Button, Loader, Stack, Text, Title } from '@mantine/core';
import { useCallback, useEffect, useMemo } from 'react';
import { useBlocker, useSearchParams } from 'react-router';
import {
  useAccounts,
  useCategories,
  usePayeeBulk,
  usePayees,
  useTags,
  useTransactions,
} from '../../api/hooks';
import { QueryErrorPanel } from '../../app/QueryErrorPanel';
import type { TransactionRow } from '../../api/client';
import { BulkBar } from './bulk/BulkBar';
import { useBulkApply } from './bulk/useBulkApply';
import { useLineSelection } from './bulk/useLineSelection';
import { UnsavedChangesModal } from './edit/UnsavedChangesModal';
import { useRowEdit } from './edit/useRowEdit';
import { useUndo } from './edit/useUndo';
import { FilterSummary } from './FilterSummary';
import {
  EMPTY_FILTER,
  hasCategoryCondition,
  parseFilter,
  serializeFilter,
  type TransactionFilter,
} from './filterUrl';
import { Pager } from './Pager';
import { PayeeBulkPanel } from './payee/PayeeBulkPanel';
import { TransactionFilters } from './TransactionFilters';
import { TransactionTable } from './TransactionTable';

const NO_ITEMS: TransactionRow[] = [];

/**
 * The transaction list; the URL holds the filter (FR-L7). Rows are edited in
 * place; unsaved changes are guarded on row, filter, page and route changes
 * (unit 2 FD §3.1). Lines can be selected and categorized together
 * (unit 3, rules B-UI1–B-UI9).
 */
export function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = useMemo(() => parseFilter(searchParams), [searchParams]);
  const filterKey = serializeFilter(filter).toString();
  const transactions = useTransactions(filter);
  const accounts = useAccounts();
  const categories = useCategories();
  const tags = useTags();
  const payees = usePayees();
  const payeeBulk = usePayeeBulk(filter);
  const page = transactions.data;
  const items = page?.items ?? NO_ITEMS;

  const selection = useLineSelection(items);
  const { clear: clearSelection } = selection;
  const rowEdit = useRowEdit({ onOpen: clearSelection, onUndone: clearSelection });
  const { confirmLeave, cancel } = rowEdit;
  const undo = useUndo(clearSelection);
  const bulk = useBulkApply({
    items,
    selected: selection.selected,
    clear: clearSelection,
    undo,
  });
  const { dismiss: dismissBulkMessage } = bulk;
  const clearBulk = useCallback(() => {
    clearSelection();
    dismissBulkMessage();
  }, [clearSelection, dismissBulkMessage]);
  const setFilter = useCallback(
    (next: TransactionFilter, options?: { replace?: boolean }) =>
      confirmLeave(() => {
        cancel();
        clearBulk();
        setSearchParams(serializeFilter(next), options);
      }),
    [confirmLeave, cancel, clearBulk, setSearchParams],
  );
  const leaveRowEdit = useCallback(
    (proceed: () => void) =>
      confirmLeave(() => {
        cancel();
        proceed();
      }),
    [confirmLeave, cancel],
  );
  const editing = rowEdit.state.status !== 'closed';
  const tableSelection = useMemo(() => ({ ...selection, disabled: editing }), [selection, editing]);

  // Leaving for another screen with unsaved changes asks first.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      rowEdit.isDirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state === 'blocked') confirmLeave(blocker.proceed, blocker.reset);
  }, [blocker, confirmLeave]);

  return (
    <Stack gap="md">
      <Title order={2}>Transactions</Title>
      <TransactionFilters
        filter={filter}
        accounts={accounts.data ?? []}
        categories={categories.data ?? []}
        payees={payees.data}
        onChange={setFilter}
      />
      {transactions.isError ? (
        <QueryErrorPanel
          error={transactions.error}
          onRetry={() => void transactions.refetch()}
          onClearFilters={() => setFilter(EMPTY_FILTER)}
        />
      ) : !page ? (
        <Loader aria-label="Loading transactions" />
      ) : (
        <>
          <FilterSummary page={page} filter={filter} />
          {filter.payeeKeys.length === 1 && (
            <PayeeBulkPanel
              filter={filter}
              bulk={payeeBulk}
              categories={categories.data ?? []}
              confirmLeave={leaveRowEdit}
              undo={undo}
            />
          )}
          {selection.selected.size > 0 && !editing && (
            <BulkBar
              count={selection.selected.size}
              categories={categories.data ?? []}
              busy={bulk.busy}
              message={bulk.message}
              onApply={(categoryId) => void bulk.apply(categoryId)}
              onClear={clearBulk}
            />
          )}
          {page.items.length === 0 ? (
            <Stack gap="xs" align="flex-start" data-testid="transactions-empty">
              {page.total_transactions > 0 ? (
                <>
                  <Text>This page is past the end of the list.</Text>
                  <Anchor component="button" onClick={() => setFilter({ ...filter, page: 1 })}>
                    Go to first page
                  </Anchor>
                </>
              ) : (
                <>
                  <Text>No transactions match these filters.</Text>
                  <Button size="xs" variant="light" onClick={() => setFilter(EMPTY_FILTER)}>
                    Clear filters
                  </Button>
                </>
              )}
            </Stack>
          ) : (
            <Box
              style={{ opacity: transactions.isPlaceholderData ? 0.5 : 1 }}
              aria-busy={transactions.isPlaceholderData}
            >
              <TransactionTable
                key={filterKey}
                items={page.items}
                autoExpand={hasCategoryCondition(filter)}
                rowEdit={rowEdit}
                categories={categories.data ?? []}
                tags={tags.data}
                selection={tableSelection}
              />
            </Box>
          )}
          <Pager
            page={filter.page}
            pageSize={page.page_size}
            total={page.total_transactions}
            onPage={(p) => setFilter({ ...filter, page: p })}
          />
        </>
      )}
      <UnsavedChangesModal
        opened={rowEdit.leave !== null}
        payee={rowEdit.leave?.payee ?? ''}
        saving={rowEdit.state.status === 'saving'}
        onSave={() => void rowEdit.leaveActions.save()}
        onDiscard={rowEdit.leaveActions.discard}
        onKeepEditing={rowEdit.leaveActions.keepEditing}
      />
    </Stack>
  );
}
