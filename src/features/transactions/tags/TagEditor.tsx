// Edit-mode tags of one line (unit 4 FD §3, rules G2–G4, G7).
import { Pill, TagsInput } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { TagRef } from '../../../api/client';
import { TAG_MAX_PER_LINE, TAG_NAME_MAX, TOO_MANY_TAGS } from '../edit/rowDraft';
import { useLazyDropdown } from '../edit/useLazyDropdown';
import classes from './TagEditor.module.css';

interface Props {
  value: string[];
  onChange: (value: string[]) => void;
  /** Every existing tag (suggestions, and what counts as new). */
  allTags: readonly TagRef[];
  /** Accessible name, e.g. "Tags for COSTCO, Feb 14, 2026". */
  label: string;
  error?: string;
  disabled?: boolean;
  'data-testid'?: string;
  'data-focus-id'?: string;
}

/** Label of the suggestion that creates a tag on Save. */
const createLabel = (name: string) => `Create tag '${name}'`;

/**
 * Suggestions are existing tags, sorted by name and filtered as you type; a
 * typed name that isn't a tag yet is offered as "Create tag 'x'" and shown
 * with a dashed border and "(new)". Enter or "," adds; Backspace removes.
 */
export function TagEditor({ value, onChange, allTags, label, error, disabled, ...rest }: Props) {
  const [search, setSearch] = useState('');
  const { keepMounted, handlers } = useLazyDropdown();
  const [limitHit, setLimitHit] = useState(false);

  const byLower = useMemo(
    () => new Map(allTags.map((tag) => [tag.name.toLowerCase(), tag.name])),
    [allTags],
  );
  const picked = useMemo(() => new Set(value.map((name) => name.toLowerCase())), [value]);

  const data = useMemo(() => {
    const options: { value: string; label: string }[] = [...byLower.values()]
      .filter((name) => !picked.has(name.toLowerCase()))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .map((name) => ({ value: name, label: name }));
    const typed = search.trim().slice(0, TAG_NAME_MAX);
    const lower = typed.toLowerCase();
    if (typed && !byLower.has(lower) && !picked.has(lower)) {
      options.push({ value: typed, label: createLabel(typed) });
    }
    return options;
  }, [byLower, picked, search]);

  // G3: an existing tag keeps its spelling, whatever case was typed.
  const change = (next: string[]) => {
    setLimitHit(false);
    onChange(next.map((name) => byLower.get(name.trim().toLowerCase()) ?? name.trim()));
  };

  const isNew = (name: string) => !byLower.has(name.trim().toLowerCase());

  return (
    <TagsInput
      {...rest}
      {...handlers}
      aria-label={label}
      size="xs"
      miw={140}
      data={data}
      value={value}
      onChange={change}
      searchValue={search}
      onSearchChange={setSearch}
      maxTags={TAG_MAX_PER_LINE}
      onMaxTags={() => setLimitHit(true)}
      maxLength={TAG_NAME_MAX}
      isDuplicate={(name, current) =>
        current.some((tag) => tag.toLowerCase() === name.trim().toLowerCase())
      }
      splitChars={[',']}
      acceptValueOnBlur
      disabled={disabled}
      error={error ?? (limitHit ? TOO_MANY_TAGS : undefined)}
      maxDropdownHeight={240}
      comboboxProps={{ width: 220, position: 'bottom-start', keepMounted }}
      renderOption={({ option }) =>
        isNew(option.value) ? (
          <span className={classes.createOption}>{createLabel(option.value)}</span>
        ) : (
          option.value
        )
      }
      renderPill={({ value: name, onRemove, disabled: pillDisabled }) => {
        const tag = name ?? '';
        const created = isNew(tag);
        return (
          <Pill
            withRemoveButton={!pillDisabled}
            onRemove={onRemove}
            disabled={pillDisabled}
            className={created ? classes.newPill : undefined}
            data-new={created || undefined}
            // Mantine hides this from assistive tech; Backspace removes by keyboard.
            removeButtonProps={{ 'aria-label': `Remove tag ${tag}` }}
          >
            {tag}
            {created && <span className={classes.newMarker}>(new)</span>}
          </Pill>
        );
      }}
    />
  );
}
