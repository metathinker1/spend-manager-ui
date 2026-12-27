import { Button, Checkbox, Group, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { Category, PayeeBulkInfo } from '../../../api/client';
import { CategorySelect } from '../edit/CategorySelect';
import type { TransactionFilter } from '../filterUrl';
import { transactionsText, usePayeeCategorize } from './usePayeeCategorize';

interface Props {
  filter: TransactionFilter;
  info: PayeeBulkInfo;
  categories: Category[];
  /** Another edit is open; asks about its unsaved changes, then runs the update (C6). */
  confirmLeave: (proceed: () => void) => void;
  undo: (changeSetId: number) => Promise<void>;
}

/**
 * "[category] · Save as this payee's default · Update N transactions" (C1–C6).
 * Mount with a `key` per payee and defaults, so the category starts over.
 */
export function PayeeCategoryForm({ filter, info, categories, confirmLeave, undo }: Props) {
  const defaults = info.default_category_ids;
  const [categoryId, setCategoryId] = useState<number | undefined>(
    defaults.length === 1 ? defaults[0] : undefined,
  );
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const { apply, busy, message } = usePayeeCategorize({ filter, info, undo });
  const first = useMemo(
    () => (defaults.length > 1 ? { group: "This payee's defaults", ids: defaults } : undefined),
    [defaults],
  );
  const isOnlyDefault = defaults.length === 1 && defaults[0] === categoryId;
  const savesDefault = saveAsDefault && !isOnlyDefault;

  return (
    <>
      <Group gap="sm" wrap="wrap">
        <CategorySelect
          label={`Category for all uncategorized transactions of ${info.display_name}`}
          placeholder="Pick a category"
          data-testid="payee-category"
          value={categoryId}
          onChange={(value) => setCategoryId(value ?? undefined)}
          categories={categories}
          first={first}
          categoryRequired
          disabled={busy}
        />
        <Checkbox
          size="xs"
          label="Save as this payee's default"
          data-testid="payee-save-default"
          checked={savesDefault}
          disabled={busy || isOnlyDefault}
          onChange={(event) => setSaveAsDefault(event.currentTarget.checked)}
        />
        <Button
          size="compact-sm"
          data-testid="payee-update"
          loading={busy}
          disabled={categoryId === undefined}
          onClick={() =>
            categoryId !== undefined && confirmLeave(() => void apply(categoryId, savesDefault))
          }
        >
          Update {transactionsText(info.covered.length)}
        </Button>
      </Group>
      {savesDefault && defaults.length > 1 && (
        <Text size="sm" c="orange" data-testid="payee-default-warning">
          Replaces this payee&apos;s {defaults.length} defaults. Undo won&apos;t bring them back.
        </Text>
      )}
      {message && (
        <Text size="sm" c="red" role="alert" data-testid="payee-message">
          {message}
        </Text>
      )}
    </>
  );
}
