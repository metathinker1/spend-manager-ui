// Create or rename a category (unit 5 FD §3.2, rules P1, P2, P4, P5).
import { Alert, Button, Group, Modal, Radio, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { ApiError, type Category } from '../../api/client';
import { useCreateCategory, useUpdateCategory } from '../../api/hooks';
import { CATEGORY_NAME_MAX, transferWarning, validateCategoryName } from './catalogRules';

export type CategoryDialogMode =
  | { kind: 'create'; initialName?: string; initialType?: Category['type'] }
  | { kind: 'rename'; category: Category };

interface Props {
  mode: CategoryDialogMode | null;
  categories: readonly Category[];
  onClose: () => void;
  /** After the service saved; `created` tells create from rename. */
  onSaved: (category: Category, created: boolean) => void;
}

/** Mount with a `key` per opening so the form starts fresh. */
export function CategoryDialog({ mode, categories, onClose, onSaved }: Props) {
  return (
    <Modal
      opened={mode !== null}
      onClose={onClose}
      title={mode?.kind === 'rename' ? `Rename category '${mode.category.name}'` : 'New category'}
    >
      {mode && (
        <CategoryForm mode={mode} categories={categories} onClose={onClose} onSaved={onSaved} />
      )}
    </Modal>
  );
}

function CategoryForm({
  mode,
  categories,
  onClose,
  onSaved,
}: Props & { mode: CategoryDialogMode }) {
  const original = mode.kind === 'rename' ? mode.category : undefined;
  const [name, setName] = useState(
    original?.name ?? (mode.kind === 'create' ? (mode.initialName ?? '') : ''),
  );
  const [type, setType] = useState<Category['type']>(
    original?.type ?? (mode.kind === 'create' ? (mode.initialType ?? 'expense') : 'expense'),
  );
  const [touched, setTouched] = useState(false);
  const [serviceError, setServiceError] = useState<string>();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const busy = create.isPending || update.isPending;

  const problem = validateCategoryName(name, type, categories, original?.id);
  const warning = transferWarning(original?.name, name);
  const unchanged = original !== undefined && name.trim() === original.name;

  const submit = async () => {
    setTouched(true);
    if (problem || busy) return;
    if (unchanged) {
      onClose();
      return;
    }
    setServiceError(undefined);
    try {
      const saved = original
        ? await update.mutateAsync({ id: original.id, update: { name: name.trim() } })
        : await create.mutateAsync({ name: name.trim(), type });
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
        <TextInput
          label="Name"
          data-autofocus
          data-testid="category-name"
          value={name}
          maxLength={CATEGORY_NAME_MAX + 20}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setServiceError(undefined);
          }}
          error={(touched || name.trim() !== '') && problem ? problem : undefined}
        />
        {original ? (
          <Text size="sm" c="dimmed" data-testid="category-type">
            Type: {original.type === 'income' ? 'Income' : 'Expense'}
          </Text>
        ) : (
          <Radio.Group
            label="Type"
            value={type}
            onChange={(value) => setType(value === 'income' ? 'income' : 'expense')}
          >
            <Group gap="md" mt={4}>
              <Radio value="expense" label="Expense" />
              <Radio value="income" label="Income" />
            </Group>
          </Radio.Group>
        )}
        {warning && (
          <Alert color="yellow" data-testid="transfer-warning">
            {warning}
          </Alert>
        )}
        {serviceError && (
          <Text size="sm" c="red" role="alert" data-testid="category-dialog-error">
            {serviceError}
          </Text>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="category-save">
            {original ? 'Rename' : 'Create'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
