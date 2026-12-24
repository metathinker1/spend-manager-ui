// Add a payee or edit its default categories (unit 2 FD §2, FR-3.4, FR-3.5).
import { Button, Group, Modal, MultiSelect, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useState } from 'react';
import { ApiError, type Category, type PayeeDefault } from '../../api/client';
import { useCreatePayeeDefault, usePayeeKey, useUpdatePayeeDefault } from '../../api/hooks';
import { payeeCategoryOptions } from './payeeRules';

export const PAYEE_NAME_MAX = 200;
const KEY_DEBOUNCE_MS = 300;

export type PayeeDialogMode = { kind: 'create' } | { kind: 'edit'; entry: PayeeDefault };

interface Props {
  mode: PayeeDialogMode | null;
  categories: readonly Category[];
  /** Stored payees, to name the one a new name would duplicate. */
  entries: readonly PayeeDefault[];
  onClose: () => void;
  /** After the service saved; `created` tells add from edit. */
  onSaved: (entry: PayeeDefault, created: boolean) => void;
}

/** Mount with a `key` per opening so the form starts fresh. */
export function PayeeDialog({ mode, categories, entries, onClose, onSaved }: Props) {
  return (
    <Modal
      opened={mode !== null}
      onClose={onClose}
      title={
        mode?.kind === 'edit' ? `Default categories for '${mode.entry.display_name}'` : 'Add payee'
      }
    >
      {mode && (
        <PayeeForm
          mode={mode}
          categories={categories}
          entries={entries}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

function PayeeForm({
  mode,
  categories,
  entries,
  onClose,
  onSaved,
}: Props & { mode: PayeeDialogMode }) {
  const original = mode.kind === 'edit' ? mode.entry : undefined;
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>(original?.category_ids.map(String) ?? []);
  const [serviceError, setServiceError] = useState<string>();
  const create = useCreatePayeeDefault();
  const update = useUpdatePayeeDefault();
  const busy = create.isPending || update.isPending;

  const trimmed = name.trim();
  const [debounced] = useDebouncedValue(trimmed, KEY_DEBOUNCE_MS);
  const keyQuery = usePayeeKey(debounced, original === undefined && debounced !== '');
  const keyInfo = keyQuery.data && keyQuery.data.payee === debounced ? keyQuery.data : undefined;
  const keyReady = keyInfo !== undefined && debounced === trimmed;
  const emptyKey = keyReady && keyInfo.payee_key === '';
  const taken = keyReady && keyInfo.existing_id !== null;
  const createBlocked = trimmed === '' || !keyReady || emptyKey || taken;

  const options = payeeCategoryOptions(categories, original?.category_ids ?? []);
  const categoryIds = selected.map(Number);

  const submit = async () => {
    if (busy || (original === undefined && createBlocked)) return;
    setServiceError(undefined);
    try {
      const saved = original
        ? await update.mutateAsync({ id: original.id, update: { category_ids: categoryIds } })
        : await create.mutateAsync({ display_name: trimmed, category_ids: categoryIds });
      onSaved(saved, original === undefined);
    } catch (error) {
      setServiceError(error instanceof ApiError ? error.detail : String(error));
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Stack gap="sm">
        {original ? (
          <Text size="sm" c="dimmed" data-testid="payee-dialog-key">
            Matches payees like: <code>{original.payee_key}</code>
          </Text>
        ) : (
          <>
            <TextInput
              label="Payee name"
              data-autofocus
              data-testid="payee-name"
              value={name}
              maxLength={PAYEE_NAME_MAX}
              onChange={(event) => {
                setName(event.currentTarget.value);
                setServiceError(undefined);
              }}
              error={
                emptyKey
                  ? 'No letters to match on'
                  : taken
                    ? `Already has defaults: ${existingName(keyInfo.existing_id, keyInfo.payee_key)}`
                    : undefined
              }
            />
            {keyReady && !emptyKey && (
              <Text size="sm" c="dimmed" data-testid="payee-dialog-key">
                Matches payees like: <code>{keyInfo.payee_key}</code>
              </Text>
            )}
          </>
        )}
        <MultiSelect
          label="Default categories"
          data-testid="payee-categories"
          data={options}
          value={selected}
          onChange={setSelected}
          searchable
          clearable
          placeholder={selected.length ? undefined : 'No default'}
          nothingFoundMessage="No matching categories"
        />
        <Text size="xs" c="dimmed">
          One category: applied to new uncategorized transactions on import. Several or none: stored
          only.
        </Text>
        {serviceError && (
          <Text size="sm" c="red" role="alert" data-testid="payee-dialog-error">
            {serviceError}
          </Text>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={busy}
            disabled={original === undefined && createBlocked}
            data-testid="payee-save"
          >
            {original ? 'Save' : 'Add'}
          </Button>
        </Group>
      </Stack>
    </form>
  );

  function existingName(id: number | null, key: string): string {
    return entries.find((e) => e.id === id)?.display_name ?? key;
  }
}
