import { Button, Group, Text } from '@mantine/core';
import { useState } from 'react';
import type { Category } from '../../../api/client';
import { CategorySelect } from '../edit/CategorySelect';
import classes from './BulkBar.module.css';

interface Props {
  count: number;
  categories: Category[];
  busy: boolean;
  message?: string;
  onApply: (categoryId: number | null) => void;
  onClear: () => void;
}

/** "N selected · [category] · Apply · Clear selection" (FR-B2, rule B-UI3). */
export function BulkBar({ count, categories, busy, message, onApply, onClear }: Props) {
  // `undefined` until a category (or Uncategorized) is picked.
  const [categoryId, setCategoryId] = useState<number | null | undefined>(undefined);
  return (
    <Group
      component="section"
      aria-label="Bulk categorize"
      className={classes.bar}
      gap="sm"
      wrap="wrap"
      data-testid="bulk-bar"
    >
      <Text size="sm" fw={600} aria-live="polite" data-testid="bulk-count">
        {count} selected
      </Text>
      <CategorySelect
        label="Category for the selected lines"
        placeholder="Pick a category"
        data-testid="bulk-category"
        value={categoryId}
        onChange={setCategoryId}
        categories={categories}
        disabled={busy}
      />
      <Button
        size="compact-sm"
        data-testid="bulk-apply"
        loading={busy}
        disabled={categoryId === undefined && !busy}
        onClick={() => categoryId !== undefined && onApply(categoryId)}
      >
        Apply
      </Button>
      <Button
        size="compact-sm"
        variant="default"
        data-testid="bulk-clear"
        disabled={busy}
        onClick={onClear}
      >
        Clear selection
      </Button>
      <Text size="sm" c="red" aria-live="polite" data-testid="bulk-message">
        {message}
      </Text>
    </Group>
  );
}
