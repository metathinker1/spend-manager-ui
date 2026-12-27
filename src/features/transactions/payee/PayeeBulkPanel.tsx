import { Anchor, Button, Group, Loader, Stack, Text } from '@mantine/core';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ApiError, type Category, type PayeeBulkInfo } from '../../../api/client';
import type { TransactionFilter } from '../filterUrl';
import classes from './PayeeBulkPanel.module.css';
import { PayeeCategoryForm } from './PayeeCategoryForm';
import { SplitRunBar } from './SplitRunBar';
import type { SplitRun } from './useSplitRun';
import { transactionsText } from './usePayeeCategorize';

interface Props {
  filter: TransactionFilter;
  bulk: UseQueryResult<PayeeBulkInfo>;
  categories: Category[];
  run: SplitRun;
  confirmLeave: (proceed: () => void) => void;
  undo: (changeSetId: number) => Promise<void>;
}

/** The bulk update of the one chosen payee (bulk-categorize-by-payee unit 2 FD §2). */
export function PayeeBulkPanel({ filter, bulk, categories, run, confirmLeave, undo }: Props) {
  const info = bulk.data;
  return (
    <Stack
      component="section"
      aria-label="Update this payee"
      className={classes.panel}
      gap="xs"
      data-testid="payee-panel"
    >
      {info ? (
        <Content {...{ filter, info, categories, run, confirmLeave, undo }} />
      ) : bulk.isError ? (
        <Group gap="sm">
          <Text size="sm" c="red">
            {bulk.error instanceof ApiError ? bulk.error.detail : String(bulk.error)}
          </Text>
          <Button size="compact-sm" variant="default" onClick={() => void bulk.refetch()}>
            Retry
          </Button>
        </Group>
      ) : (
        <Loader size="xs" aria-label="Loading payee" />
      )}
    </Stack>
  );
}

function Content({
  filter,
  info,
  categories,
  run,
  confirmLeave,
  undo,
}: Omit<Props, 'bulk'> & { info: PayeeBulkInfo }) {
  const count = info.covered.length;
  if (count === 0 && !run.active) {
    const hidden = filter.categoryIds.length > 0 && !filter.uncategorized;
    return (
      <Text size="sm" data-testid="payee-count">
        <b>{info.display_name}</b> · No uncategorized transactions match.
        {hidden && ' Your category filter hides them.'}
      </Text>
    );
  }
  return (
    <>
      <Text size="sm" aria-live="polite" data-testid="payee-count">
        <b>{info.display_name}</b> · {transactionsText(count)} without a category{' '}
        {count === 1 ? 'matches' : 'match'}
      </Text>
      {run.active ? (
        <SplitRunBar {...{ info, run, categories, confirmLeave }} />
      ) : info.kind === 'single_category' ? (
        <PayeeCategoryForm
          key={`${info.payee_key}:${info.default_category_ids.join()}`}
          {...{ filter, info, categories, confirmLeave, undo }}
        />
      ) : info.default_category_ids.length === 0 ? (
        <Text size="sm">
          <Anchor component={Link} to={`/payees?q=${encodeURIComponent(info.payee_key)}`}>
            Set default categories for this payee
          </Anchor>{' '}
          to prefill splits.
        </Text>
      ) : (
        <SplitRunBar {...{ info, run, categories, confirmLeave }} />
      )}
    </>
  );
}
