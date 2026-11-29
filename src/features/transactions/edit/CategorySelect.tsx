import { type ComboboxParsedItem, defaultOptionsFilter, Select } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { Category } from '../../../api/client';
import { categoryOptions, UNCATEGORIZED_VALUE } from '../categoryOptions';

/** The value of the "+ New category…" option (unit 5 FD §3.3). */
const NEW_CATEGORY_VALUE = 'new-category';
export const NEW_CATEGORY_LABEL = '+ New category…';

interface Props {
  /** `null` = Uncategorized; `undefined` = nothing chosen yet (shows `placeholder`). */
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  categories: Category[];
  /** Accessible name, e.g. "Category for COSTCO, Feb 14, 2026". */
  label: string;
  disabled?: boolean;
  placeholder?: string;
  /**
   * Adds "+ New category…" as the last option (row edit only). Choosing it
   * leaves the value alone and passes what was typed, to prefill the name.
   */
  onCreate?: (typed: string) => void;
  'data-testid'?: string;
  'data-focus-id'?: string;
}

const isNewOption = (item: ComboboxParsedItem<string>) =>
  'value' in item && item.value === NEW_CATEGORY_VALUE;

/** Grouped, searchable category picker; "Uncategorized" is `null`. */
export function CategorySelect({
  value,
  onChange,
  categories,
  label,
  disabled,
  placeholder,
  onCreate,
  ...rest
}: Props) {
  const [search, setSearch] = useState('');
  const data = useMemo(() => {
    const groups = categoryOptions(categories);
    return onCreate
      ? [...groups, { value: NEW_CATEGORY_VALUE, label: NEW_CATEGORY_LABEL }]
      : groups;
  }, [categories, onCreate]);
  const selected =
    value === undefined ? null : value === null ? UNCATEGORIZED_VALUE : String(value);

  return (
    <Select
      {...rest}
      aria-label={label}
      size="xs"
      data={data}
      value={selected}
      placeholder={placeholder}
      searchable
      onSearchChange={setSearch}
      // "+ New category…" stays offered whatever is typed.
      filter={(input) => [
        ...(defaultOptionsFilter({
          ...input,
          options: input.options.filter((o) => !isNewOption(o)),
        }) as ComboboxParsedItem<string>[]),
        ...input.options.filter(isNewOption),
      ]}
      onChange={(next) => {
        if (next === NEW_CATEGORY_VALUE) {
          // The search box still shows what was typed, unless it's the current choice.
          const selectedLabel = data
            .flatMap((entry) => ('items' in entry ? entry.items : [entry]))
            .find((item) => item.value === selected)?.label;
          const typed = search.trim();
          onCreate?.(typed && typed !== selectedLabel ? typed : '');
          return;
        }
        onChange(!next || next === UNCATEGORIZED_VALUE ? null : Number(next));
      }}
      allowDeselect={false}
      disabled={disabled}
      nothingFoundMessage="No matching category"
      maxDropdownHeight={280}
      comboboxProps={{ width: 260, position: 'bottom-start' }}
    />
  );
}
