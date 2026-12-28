import { Badge, Checkbox, Group, Table, Text, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { memo, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Category, SplitRow, TagRef, TransactionRow } from '../../api/client';
import { formatDate } from '../../lib/dates';
import { formatCents } from '../../lib/money';
import {
  headerState,
  type LineKey,
  lineKeys,
  splitKey,
  transactionKey,
} from './bulk/lineSelection';
import { EditableTransactionRows } from './edit/EditableTransactionRows';
import { type FocusTarget, rowLabel } from './edit/rowDraft';
import type { RowEdit } from './edit/useRowEdit';
import { PrefilledRows } from './payee/PrefilledRows';
import type { SplitRun } from './payee/useSplitRun';
import { TagList } from './tags/TagList';
import classes from './TransactionTable.module.css';

interface Props {
  items: TransactionRow[];
  /** Split rows start expanded (a category or uncategorized condition is active). */
  autoExpand: boolean;
  /** In-cell editing (unit 2); without it the table is read-only. */
  rowEdit?: RowEdit;
  categories?: Category[];
  /** Existing tags for the tag editor (unit 4). */
  tags?: readonly TagRef[];
  /** Line checkboxes for bulk categorize (unit 3); none without it. */
  selection?: TableSelection;
  /** The payee split workflow; while it is active, other rows can't be edited. */
  splitRun?: SplitRun;
}

export interface TableSelection {
  selected: ReadonlySet<LineKey>;
  toggle: (key: LineKey) => void;
  setMany: (keys: LineKey[], on: boolean) => void;
  /** While a row edit is open (B-UI8). */
  disabled: boolean;
}

const NO_TAGS: readonly TagRef[] = [];

type StartEdit = (row: TransactionRow, focus: FocusTarget) => void;

function CategoryCell({
  name,
  isTransfer,
}: {
  name: string | null | undefined;
  isTransfer: boolean;
}) {
  return (
    <Group gap={6} wrap="nowrap">
      {name ? (
        <Text size="sm">{name}</Text>
      ) : (
        <Text size="sm" c="dimmed">
          Uncategorized
        </Text>
      )}
      {isTransfer && (
        <Badge size="xs" variant="light" color="gray">
          Transfer
        </Badge>
      )}
    </Group>
  );
}

interface ReadRowsProps {
  item: TransactionRow;
  expanded: boolean;
  onToggle: (id: number) => void;
  onEdit?: StartEdit;
  selection?: TableSelection;
}

function LineCheckbox({
  selection,
  lineKey,
  label,
}: {
  selection: TableSelection;
  lineKey: LineKey;
  label: string;
}) {
  return (
    <Checkbox
      size="xs"
      aria-label={label}
      data-testid={`select-${lineKey}`}
      checked={selection.selected.has(lineKey)}
      disabled={selection.disabled}
      onChange={() => selection.toggle(lineKey)}
    />
  );
}

/**
 * A transaction in read mode with its visible splits. Memoized: typing in the
 * row under edit doesn't re-render the other rows (NFR Design).
 */
const ReadRows = memo(function ReadRows({
  item,
  expanded,
  onToggle,
  onEdit,
  selection,
}: ReadRowsProps) {
  const edit = (focus: FocusTarget) =>
    onEdit
      ? (event: MouseEvent) => {
          if (!event.defaultPrevented) onEdit(item, focus);
        }
      : undefined;
  const editSplit = (
    split: SplitRow,
    field: 'splitCategory' | 'splitMemo' | 'splitTags' | 'splitAmount',
  ) => edit({ field, key: `s${split.id}` });
  const editable = onEdit ? classes.editable : undefined;

  return (
    <>
      <Table.Tr data-testid={`transaction-row-${item.id}`} className={editable}>
        {selection && (
          <Table.Td>
            {!item.is_split && (
              <LineCheckbox
                selection={selection}
                lineKey={transactionKey(item.id)}
                label={`Select ${rowLabel(item)}`}
              />
            )}
          </Table.Td>
        )}
        <Table.Td>
          <Group gap={2} wrap="nowrap">
            {onEdit && (
              <UnstyledButton
                className={classes.expander}
                aria-label={`Edit ${rowLabel(item)}`}
                data-testid={`row-edit-button-${item.id}`}
                onClick={(event) => {
                  event.preventDefault();
                  onEdit(item, { field: 'payee' });
                }}
              >
                ✎
              </UnstyledButton>
            )}
            {item.is_split && (
              <UnstyledButton
                className={classes.expander}
                aria-expanded={expanded}
                aria-label={`${expanded ? 'Hide' : 'Show'} splits of ${item.payee ?? 'transaction'}`}
                onClick={(event) => {
                  event.preventDefault();
                  onToggle(item.id);
                }}
              >
                {expanded ? '▾' : '▸'}
              </UnstyledButton>
            )}
          </Group>
        </Table.Td>
        <Table.Td className={classes.nowrap} onClick={edit({ field: 'payee' })}>
          {formatDate(item.date)}
        </Table.Td>
        <Table.Td onClick={edit({ field: 'payee' })}>{item.account_name}</Table.Td>
        <Table.Td onClick={edit({ field: 'payee' })}>{item.payee}</Table.Td>
        <Table.Td onClick={edit(item.is_split ? { field: 'payee' } : { field: 'category' })}>
          {item.is_split ? (
            <Text size="sm">Split ({item.splits.length})</Text>
          ) : (
            <CategoryCell name={item.category_name} isTransfer={item.is_transfer} />
          )}
        </Table.Td>
        <Table.Td onClick={edit({ field: 'memo' })}>{item.memo}</Table.Td>
        <Table.Td onClick={edit({ field: 'tags' })} data-testid={`tags-${item.id}`}>
          <TagList tags={item.tags} />
        </Table.Td>
        <Table.Td ta="right" className={classes.amount} onClick={edit({ field: 'payee' })}>
          {formatCents(item.amount_cents)}
        </Table.Td>
      </Table.Tr>
      {expanded &&
        item.splits.map((split, index) => (
          <Table.Tr
            key={`split-${split.id}`}
            data-testid={`split-row-${split.id}`}
            data-matches={split.matches}
            className={[classes.split, split.matches ? '' : classes.dimmed, editable ?? '']
              .join(' ')
              .trim()}
          >
            {selection && (
              <Table.Td>
                <LineCheckbox
                  selection={selection}
                  lineKey={splitKey(item.id, split.id)}
                  label={`Select split ${index + 1} of ${rowLabel(item)}`}
                />
              </Table.Td>
            )}
            <Table.Td />
            <Table.Td colSpan={3} onClick={editSplit(split, 'splitCategory')}>
              {!split.matches && <VisuallyHidden>Not in filter: </VisuallyHidden>}
            </Table.Td>
            <Table.Td onClick={editSplit(split, 'splitCategory')}>
              <CategoryCell name={split.category_name} isTransfer={split.is_transfer} />
            </Table.Td>
            <Table.Td onClick={editSplit(split, 'splitMemo')}>{split.memo}</Table.Td>
            <Table.Td
              onClick={editSplit(split, 'splitTags')}
              data-testid={`split-tags-${split.id}`}
            >
              <TagList tags={split.tags} />
            </Table.Td>
            <Table.Td
              ta="right"
              className={classes.amount}
              onClick={editSplit(split, 'splitAmount')}
            >
              {formatCents(split.amount_cents)}
            </Table.Td>
          </Table.Tr>
        ))}
    </>
  );
});

/**
 * One row per transaction; split transactions expand to their splits
 * (FD §3.4). With `rowEdit`, a click on a cell or the ✎ button edits the
 * row in place (unit 2 FD §3.1). Mount with a `key` per filter so manual
 * toggles reset.
 */
export function TransactionTable({
  items,
  autoExpand,
  rowEdit,
  categories = [],
  tags = NO_TAGS,
  selection,
  splitRun,
}: Props) {
  const run = splitRun?.active ? splitRun : undefined;
  // Ids the user toggled away from the default (expanded when autoExpand).
  const [toggled, setToggled] = useState<ReadonlySet<number>>(new Set());
  const toggle = useCallback(
    (id: number) =>
      setToggled((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );

  const state = rowEdit?.state;
  const isExpanded = useCallback(
    (item: TransactionRow) => item.is_split && autoExpand !== toggled.has(item.id),
    [autoExpand, toggled],
  );
  const visibleLines = useMemo(() => lineKeys(items, isExpanded), [items, isExpanded]);
  const header = selection ? headerState(selection.selected, visibleLines) : 'none';

  // After save or cancel, focus returns to the row's ✎ button, or to the
  // first row's when the row left the list (NFR-3).
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const returnFocus = state?.status === 'closed' ? state.focus : undefined;
  useEffect(() => {
    if (returnFocus?.target.field !== 'editButton') return;
    const body = bodyRef.current;
    const button =
      body?.querySelector<HTMLElement>(
        `[data-testid="row-edit-button-${returnFocus.target.rowId}"]`,
      ) ?? body?.querySelector<HTMLElement>('[data-testid^="row-edit-button-"]');
    button?.focus();
  }, [returnFocus, items]);

  return (
    <Table.ScrollContainer minWidth={880}>
      <Table highlightOnHover verticalSpacing={6} data-testid="transaction-table">
        <Table.Thead>
          <Table.Tr>
            {selection && (
              <Table.Th w={36}>
                <Checkbox
                  size="xs"
                  aria-label="Select all lines on this page"
                  data-testid="select-all"
                  checked={header === 'all'}
                  indeterminate={header === 'some'}
                  disabled={selection.disabled || visibleLines.length === 0}
                  onChange={() => selection.setMany(visibleLines, header !== 'all')}
                />
              </Table.Th>
            )}
            <Table.Th w={rowEdit ? 60 : 36}>
              <VisuallyHidden>{rowEdit ? 'Edit and splits' : 'Splits'}</VisuallyHidden>
            </Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Account</Table.Th>
            <Table.Th>Payee</Table.Th>
            <Table.Th>Category</Table.Th>
            <Table.Th>Memo</Table.Th>
            <Table.Th>Tags</Table.Th>
            <Table.Th ta="right">Amount</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody ref={bodyRef}>
          {items.map((item) => {
            const open = run?.open.find((o) => o.row.id === item.id);
            if (run && open) {
              return (
                <PrefilledRows
                  key={item.id}
                  {...open}
                  many={run.many}
                  saving={run.saving}
                  categories={categories}
                  tags={tags}
                  leadingCell={selection !== undefined}
                  change={run.change}
                  saveOne={run.saveOne}
                  skip={run.skip}
                  reload={run.reload}
                  enter={run.enter}
                  submit={run.submit}
                  close={run.close}
                />
              );
            }
            return rowEdit && state && state.status !== 'closed' && state.row.id === item.id ? (
              <EditableTransactionRows
                key={item.id}
                state={state}
                categories={categories}
                tags={tags}
                leadingCell={selection !== undefined}
                isDirty={rowEdit.isDirty}
                onChange={rowEdit.change}
                onSave={() => void rowEdit.save()}
                onSubmit={() => void rowEdit.submit()}
                onCancel={rowEdit.cancel}
                onReload={() => void rowEdit.reload()}
              />
            ) : (
              <ReadRows
                key={item.id}
                item={item}
                expanded={isExpanded(item)}
                onToggle={toggle}
                onEdit={run ? undefined : rowEdit?.start}
                selection={selection}
              />
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
