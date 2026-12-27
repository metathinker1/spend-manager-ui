import { Button, Checkbox, Group, Text } from '@mantine/core';
import { useState } from 'react';
import type { Category, PayeeBulkInfo } from '../../../api/client';
import type { SplitRun } from './useSplitRun';

interface Props {
  info: PayeeBulkInfo;
  run: SplitRun;
  categories: Category[];
  /** Another edit is open; asks about its unsaved changes first. */
  confirmLeave: (proceed: () => void) => void;
}

/** The controls of the split workflow (bulk-categorize-by-payee unit 2 FD §2). */
export function SplitRunBar({ info, run, categories, confirmLeave }: Props) {
  const [many, setMany] = useState(false);
  const elsewhere = run.left - run.open.length;

  const multi = (checked: boolean, onChange: (value: boolean) => void) => (
    <Checkbox
      size="xs"
      label="Multi-transaction"
      data-testid="split-run-many"
      checked={checked}
      disabled={run.saving}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
  );

  if (!run.active) {
    const names = run.categoryIds.map((id) => categories.find((c) => c.id === id)?.name);
    return (
      <>
        <Text size="sm" c="dimmed" data-testid="split-run-categories">
          Splits: {names.join(', ')}
        </Text>
        <Group gap="sm" wrap="wrap">
          {multi(many, setMany)}
          <Button
            size="compact-sm"
            data-testid="split-run-open"
            disabled={run.categoryIds.length === 0}
            onClick={() => confirmLeave(() => run.start(many))}
          >
            Open splits
          </Button>
        </Group>
      </>
    );
  }
  return (
    <>
      <Group gap="sm" wrap="wrap">
        <Text size="sm" fw={600} aria-live="polite" data-testid="split-run-left">
          {run.left} left
          {run.many && `, ${run.open.length} on this page`}
        </Text>
        {multi(run.many, (value) => {
          setMany(value);
          run.setMany(value);
        })}
        {run.many && (
          <Button
            size="compact-sm"
            data-testid="split-run-save-all"
            loading={run.saving}
            disabled={run.ready === 0}
            onClick={() => void run.saveAll()}
          >
            Save all ({run.ready} ready)
          </Button>
        )}
        <Button
          size="compact-sm"
          variant="default"
          data-testid="split-run-close"
          disabled={run.saving}
          onClick={run.close}
        >
          Close
        </Button>
        {run.open.length === 0 && elsewhere > 0 && !run.saving && (
          <Button
            size="compact-sm"
            variant="light"
            data-testid="split-run-nearest"
            onClick={run.goToNearest}
          >
            {run.many ? `${elsewhere} more on other pages` : 'Go to the next transaction'}
          </Button>
        )}
      </Group>
      {info.covered.length > 0 && (
        <Text size="sm" c="red" aria-live="polite" data-testid="split-run-message">
          {run.message}
        </Text>
      )}
    </>
  );
}
