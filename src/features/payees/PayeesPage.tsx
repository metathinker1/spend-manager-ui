// Payees: default categories per payee (payee-default-categories unit 2 FD §2, FR-3).
import {
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError, type PayeeDefault } from '../../api/client';
import { useCategories, useDeletePayeeDefault, usePayeeDefaults } from '../../api/hooks';
import { QueryErrorPanel } from '../../app/QueryErrorPanel';
import { notifyCatalog } from '../catalog/catalogNotifications';
import { ConfirmDeleteDialog } from '../catalog/ConfirmDeleteDialog';
import { InitializePanel } from './InitializePanel';
import { PayeeDialog, type PayeeDialogMode } from './PayeeDialog';
import { PayeeTable } from './PayeeTable';
import {
  filterPayees,
  KIND_FILTER_OPTIONS,
  type KindFilter,
  parsePayeeFilter,
  serializePayeeFilter,
} from './payeeRules';

export default function PayeesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = parsePayeeFilter(searchParams);
  const payees = usePayeeDefaults();
  const categories = useCategories();
  const remove = useDeletePayeeDefault();

  const [dialog, setDialog] = useState<PayeeDialogMode | null>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const [initializing, setInitializing] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PayeeDefault | null>(null);
  const [deleteError, setDeleteError] = useState<string>();

  const allCategories = useMemo(() => categories.data ?? [], [categories.data]);
  const categoriesById = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c])),
    [allCategories],
  );
  const entries = payees.data ?? [];
  const shown = filterPayees(entries, filter);

  const setFilter = (next: Partial<typeof filter>) =>
    setSearchParams(serializePayeeFilter({ ...filter, ...next }), { replace: true });

  const openDialog = (mode: PayeeDialogMode) => {
    setDialogKey((k) => k + 1);
    setDialog(mode);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await remove.mutateAsync(pendingDelete.id);
      notifyCatalog(`Defaults for '${pendingDelete.display_name}' deleted`);
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.detail : String(error));
    }
  };

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Title order={2}>Payees</Title>
        <Group gap="xs">
          <Button
            variant="default"
            onClick={() => setInitializing(true)}
            data-testid="payee-initialize"
          >
            Initialize from transactions
          </Button>
          <Button onClick={() => openDialog({ kind: 'create' })} data-testid="payee-add">
            + Add payee
          </Button>
        </Group>
      </Group>
      <Group gap="md" wrap="wrap">
        <TextInput
          size="sm"
          w={260}
          aria-label="Search payees"
          placeholder="Search"
          value={filter.q}
          onChange={(event) => setFilter({ q: event.currentTarget.value })}
        />
        <SegmentedControl
          size="sm"
          aria-label="Kind"
          data={KIND_FILTER_OPTIONS}
          value={filter.kind}
          onChange={(value) => setFilter({ kind: value as KindFilter })}
          data-testid="payee-kind-filter"
        />
      </Group>

      {payees.isPending ? (
        <Loader aria-label="Loading" />
      ) : payees.error ? (
        <QueryErrorPanel error={payees.error} onRetry={() => void payees.refetch()} />
      ) : entries.length === 0 ? (
        <Text c="dimmed" data-testid="payee-empty">
          No payee defaults yet. Initialize from transactions or add a payee.
        </Text>
      ) : shown.length === 0 ? (
        <Text c="dimmed" data-testid="payee-no-match">
          No payees match
        </Text>
      ) : (
        <>
          <Text size="sm" c="dimmed" data-testid="payee-count">
            {shown.length === entries.length
              ? `${entries.length} payees`
              : `${shown.length} of ${entries.length} payees`}
          </Text>
          <PayeeTable
            entries={shown}
            categoriesById={categoriesById}
            onEdit={(entry) => openDialog({ kind: 'edit', entry })}
            onDelete={(entry) => {
              setDeleteError(undefined);
              setPendingDelete(entry);
            }}
          />
        </>
      )}

      <PayeeDialog
        key={dialogKey}
        mode={dialog}
        categories={allCategories}
        entries={entries}
        onClose={() => setDialog(null)}
        onSaved={(entry, created) => {
          setDialog(null);
          notifyCatalog(
            created
              ? `Payee '${entry.display_name}' added`
              : `Defaults for '${entry.display_name}' saved`,
          );
        }}
      />
      <InitializePanel
        opened={initializing}
        categoriesById={categoriesById}
        onClose={() => setInitializing(false)}
      />
      <ConfirmDeleteDialog
        opened={pendingDelete !== null}
        title="Delete payee defaults"
        message={
          pendingDelete
            ? `Delete defaults for '${pendingDelete.display_name}'? Future imports won't categorize this payee.`
            : ''
        }
        busy={remove.isPending}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </Stack>
  );
}
