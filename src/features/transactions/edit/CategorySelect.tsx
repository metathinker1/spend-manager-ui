import { Select } from '@mantine/core';
import { useMemo } from 'react';
import type { Category } from '../../../api/client';
import { categoryOptions, UNCATEGORIZED_VALUE } from '../categoryOptions';

interface Props {
  value: number | null;
  onChange: (value: number | null) => void;
  categories: Category[];
  /** Accessible name, e.g. "Category for COSTCO, Feb 14, 2026". */
  label: string;
  disabled?: boolean;
  'data-testid'?: string;
  'data-focus-id'?: string;
}

/** Grouped, searchable category picker; "Uncategorized" is `null`. */
export function CategorySelect({ value, onChange, categories, label, disabled, ...rest }: Props) {
  const data = useMemo(() => categoryOptions(categories), [categories]);
  return (
    <Select
      {...rest}
      aria-label={label}
      size="xs"
      data={data}
      value={value === null ? UNCATEGORIZED_VALUE : String(value)}
      onChange={(next) => onChange(!next || next === UNCATEGORIZED_VALUE ? null : Number(next))}
      searchable
      allowDeselect={false}
      disabled={disabled}
      nothingFoundMessage="No matching category"
      maxDropdownHeight={280}
      comboboxProps={{ width: 260, position: 'bottom-start' }}
    />
  );
}
