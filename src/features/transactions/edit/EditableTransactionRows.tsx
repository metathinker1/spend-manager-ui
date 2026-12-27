// The row under edit: parent row, split rows and an actions row
// (unit 2 Functional Design §3.2, §3.3).
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Table,
  Text,
  TextInput,
  VisuallyHidden,
} from '@mantine/core';
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Category, TagRef } from '../../../api/client';
import { formatDate } from '../../../lib/dates';
import { formatCents } from '../../../lib/money';
import { notifyCatalog } from '../../catalog/catalogNotifications';
import { typeForTransaction } from '../../catalog/catalogRules';
import { CategoryDialog, type CategoryDialogMode } from '../../catalog/CategoryDialog';
import { TagEditor } from '../tags/TagEditor';
import { AmountInput } from './AmountInput';
import { CategorySelect } from './CategorySelect';
import classes from './EditableTransactionRows.module.css';
import {
  changedFields,
  type DraftAction,
  type DraftValidation,
  focusId,
  isRefundLine,
  remainingCents,
  remainingText,
  rowLabel,
  splitErrorIndex,
  validateDraft,
} from './rowDraft';
import type { RowEditState } from './useRowEdit';

type OpenState = Exclude<RowEditState, { status: 'closed' }>;

/** "+ New category…": which field gets the created category (unit 5 FD §3.3). */
interface Creating {
  mode: CategoryDialogMode;
  /** `undefined` for the transaction's own category. */
  splitKey?: string;
  seq: number;
}

/** Replaces the row's own validation, keys and buttons (payee split workflow). */
export interface RowWorkflow {
  validation: DraftValidation;
  /** Buttons at the end of the actions row. */
  actions: ReactNode;
  /** Enter in the field with this `data-focus-id`. */
  onEnter: (focusId: string | undefined) => void;
  /** Ctrl/⌘+Enter anywhere. */
  onSubmit: () => void;
  onEscape: () => void;
}

interface Props {
  state: OpenState;
  categories: Category[];
  /** Existing tags for the tag editor (unit 4). */
  tags?: readonly TagRef[];
  isDirty: boolean;
  /** The table has a checkbox column before ours (unit 3). */
  leadingCell?: boolean;
  onChange: (action: DraftAction) => void;
  onSave: () => void;
  /**
   * Enter / Ctrl+Enter: save if there's anything to save. Reads the latest
   * draft, so a tag added by the same keystroke is included.
   */
  onSubmit?: () => void;
  onCancel: () => void;
  onReload: () => void;
  workflow?: RowWorkflow;
}

const COLUMNS = 8;
const NO_TAGS: readonly TagRef[] = [];
const NOTHING_CHANGED: ReadonlySet<string> = new Set();

/** The empty checkbox cell; bulk selection is off while a row is edited (B-UI8). */
function Leading({ show }: { show: boolean }) {
  return show ? <Table.Td /> : null;
}

function Changed({ show }: { show: boolean }) {
  return show ? <VisuallyHidden>(changed)</VisuallyHidden> : null;
}

/** An open Select dropdown handles its own Enter, arrows and Escape. */
function isOpenCombobox(target: EventTarget): boolean {
  return target instanceof HTMLElement && target.getAttribute('aria-expanded') === 'true';
}

function isTextInput(target: EventTarget): boolean {
  return (
    target instanceof HTMLInputElement &&
    target.type === 'text' &&
    !target.hasAttribute('aria-haspopup')
  );
}

export function EditableTransactionRows({
  state,
  categories,
  tags = NO_TAGS,
  isDirty,
  leadingCell = false,
  onChange,
  onSave,
  onSubmit,
  onCancel,
  onReload,
  workflow,
}: Props) {
  const { row, draft } = state;
  const parentRef = useRef<HTMLTableRowElement>(null);
  const busy = state.status === 'saving';
  const locked = state.status !== 'editing';
  const label = rowLabel(row);
  const [creating, setCreating] = useState<Creating | null>(null);
  const startCreate = (splitKey?: string) => (typed: string) =>
    setCreating((current) => ({
      mode: { kind: 'create', initialName: typed, initialType: typeForTransaction(row.type) },
      splitKey,
      seq: (current?.seq ?? 0) + 1,
    }));

  const ownValidation = useMemo(
    () => (workflow ? undefined : validateDraft(draft, row)),
    [workflow, draft, row],
  );
  const validation = workflow?.validation ?? ownValidation!;
  // Every prefilled split is new, so marking changes would mark all of them.
  const changed = useMemo(
    () => (workflow ? NOTHING_CHANGED : changedFields(draft, row)),
    [workflow, draft, row],
  );
  // Several rows can be open in the workflow: split labels name their row too.
  const ofRow = workflow ? ` for ${label}` : '';
  const remaining = draft.isSplit ? remainingCents(draft, row) : 0;
  const error = state.status === 'conflict' ? undefined : state.error;
  const highlightedSplit = splitErrorIndex(error);
  const canSave = state.status === 'editing' && isDirty && validation.messages.length === 0;
  const message =
    state.status === 'conflict'
      ? state.message
      : (error ?? (isDirty ? validation.messages[0] : undefined));

  // Move focus where the last open/change asked for it.
  const focusSeq = state.focus?.seq;
  useEffect(() => {
    const target = state.focus?.target;
    if (!target || target.field === 'editButton') return;
    const body = parentRef.current?.parentElement;
    const element = body?.querySelector<HTMLElement>(
      `[data-edit-row="${row.id}"] [data-focus-id="${focusId(target)}"]`,
    );
    element?.focus();
    // Only a new request moves focus, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSeq]);

  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key === 'Escape') {
      if (isOpenCombobox(event.target)) return;
      event.preventDefault();
      if (workflow) workflow.onEscape();
      else onCancel();
    } else if (event.key === 'Enter') {
      if (event.ctrlKey || event.metaKey) {
        // Ctrl/⌘+Enter saves from anywhere, also from Tags and an open list:
        // the input has already taken the tag or option (unit 4 FD §3).
        event.preventDefault();
        if (workflow) workflow.onSubmit();
        else if (onSubmit) onSubmit();
        else if (canSave) onSave();
      } else if (isTextInput(event.target)) {
        event.preventDefault();
        if (workflow) workflow.onEnter((event.target as HTMLElement).dataset.focusId);
        else if (canSave) onSave();
      }
      // Plain Enter in Tags adds a tag; in a list it picks an option.
    }
  };

  const fieldError = (field: string, text: string) =>
    (text.trim() || workflow) && validation.fields[field] ? validation.fields[field] : undefined;

  return (
    <>
      <Table.Tr
        ref={parentRef}
        className={classes.editing}
        data-testid={`transaction-row-${row.id}`}
        data-editing="true"
        data-edit-row={row.id}
        onKeyDown={onKeyDown}
      >
        <Leading show={leadingCell} />
        <Table.Td>
          <VisuallyHidden>Editing {label}</VisuallyHidden>
        </Table.Td>
        <Table.Td className={classes.nowrap}>{formatDate(row.date)}</Table.Td>
        <Table.Td>{row.account_name}</Table.Td>
        <Table.Td className={changed.has('payee') ? classes.changed : undefined}>
          <TextInput
            size="xs"
            aria-label={`Payee for ${label}`}
            data-testid="row-edit-payee"
            data-focus-id="payee"
            value={draft.payee}
            onChange={(event) => onChange({ type: 'setPayee', value: event.currentTarget.value })}
            error={validation.fields.payee}
            disabled={locked}
          />
          <Changed show={changed.has('payee')} />
        </Table.Td>
        <Table.Td className={changed.has('category') ? classes.changed : undefined}>
          {draft.isSplit ? (
            <Text size="sm">Split ({draft.splits.length})</Text>
          ) : (
            <CategorySelect
              label={`Category for ${label}`}
              data-testid="row-edit-category"
              data-focus-id="category"
              value={draft.categoryId}
              onChange={(value) => onChange({ type: 'setCategory', value })}
              onCreate={startCreate()}
              categories={categories}
              disabled={locked}
            />
          )}
          <Changed show={changed.has('category')} />
        </Table.Td>
        <Table.Td className={changed.has('memo') ? classes.changed : undefined}>
          <TextInput
            size="xs"
            aria-label={`Memo for ${label}`}
            data-testid="row-edit-memo"
            data-focus-id="memo"
            value={draft.memo}
            onChange={(event) => onChange({ type: 'setMemo', value: event.currentTarget.value })}
            error={validation.fields.memo}
            disabled={locked}
          />
          <Changed show={changed.has('memo')} />
        </Table.Td>
        <Table.Td className={changed.has('tags') ? classes.changed : undefined}>
          <TagEditor
            label={`Tags for ${label}`}
            data-testid="row-edit-tags"
            data-focus-id="tags"
            value={draft.tagNames}
            onChange={(value) => onChange({ type: 'setTags', value })}
            allTags={tags}
            error={validation.fields.tags}
            disabled={locked}
          />
          <Changed show={changed.has('tags')} />
        </Table.Td>
        <Table.Td ta="right" className={classes.amount}>
          {formatCents(row.amount_cents)}
        </Table.Td>
      </Table.Tr>

      {draft.isSplit &&
        draft.splits.map((split, index) => {
          const n = index + 1;
          const isChanged = changed.has(`split:${split.key}`);
          const rowClass = [
            classes.splitRow,
            workflow ? classes.belowPanel : undefined,
            highlightedSplit === index ? classes.errorRow : undefined,
          ].join(' ');
          return (
            <Table.Tr
              key={split.key}
              className={rowClass}
              data-testid={`row-edit-split-${n}`}
              data-edit-row={row.id}
              data-error={highlightedSplit === index || undefined}
              onKeyDown={onKeyDown}
            >
              <Leading show={leadingCell} />
              <Table.Td className={isChanged ? classes.changed : undefined}>
                <Changed show={isChanged} />
              </Table.Td>
              <Table.Td colSpan={3}>
                <Group gap={6} justify="flex-end" wrap="nowrap">
                  <Text size="xs" c="dimmed">
                    Split {n}
                  </Text>
                  {isRefundLine(split, row) && (
                    <Badge size="xs" variant="light" color="teal" data-testid={`refund-badge-${n}`}>
                      refund
                    </Badge>
                  )}
                </Group>
              </Table.Td>
              <Table.Td>
                <CategorySelect
                  label={`Category of split ${n}${ofRow}`}
                  data-testid={`row-edit-split-${n}-category`}
                  data-focus-id={`splitCategory:${split.key}`}
                  value={split.categoryId}
                  onChange={(value) =>
                    onChange({ type: 'setSplitCategory', key: split.key, value })
                  }
                  onCreate={startCreate(split.key)}
                  categories={categories}
                  disabled={locked}
                />
              </Table.Td>
              <Table.Td>
                <TextInput
                  size="xs"
                  aria-label={`Memo of split ${n}${ofRow}`}
                  data-testid={`row-edit-split-${n}-memo`}
                  data-focus-id={`splitMemo:${split.key}`}
                  value={split.memo}
                  onChange={(event) =>
                    onChange({
                      type: 'setSplitMemo',
                      key: split.key,
                      value: event.currentTarget.value,
                    })
                  }
                  error={validation.fields[`split:${split.key}:memo`]}
                  disabled={locked}
                />
              </Table.Td>
              <Table.Td>
                <TagEditor
                  label={`Tags of split ${n}${ofRow}`}
                  data-testid={`row-edit-split-${n}-tags`}
                  data-focus-id={`splitTags:${split.key}`}
                  value={split.tagNames}
                  onChange={(value) => onChange({ type: 'setSplitTags', key: split.key, value })}
                  allTags={tags}
                  error={validation.fields[`split:${split.key}:tags`]}
                  disabled={locked}
                />
              </Table.Td>
              <Table.Td>
                <Group gap={4} wrap="nowrap" justify="flex-end">
                  <AmountInput
                    label={`Amount of split ${n}${ofRow}`}
                    data-testid={`row-edit-split-${n}-amount`}
                    data-focus-id={`splitAmount:${split.key}`}
                    value={split.amountText}
                    onChange={(value) =>
                      onChange({ type: 'setSplitAmount', key: split.key, value })
                    }
                    error={fieldError(`split:${split.key}:amount`, split.amountText)}
                    disabled={locked}
                  />
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    aria-label={`Delete split ${n}${ofRow}`}
                    data-testid={`row-edit-split-${n}-delete`}
                    disabled={locked || draft.splits.length <= 1}
                    onClick={() => onChange({ type: 'deleteSplit', key: split.key })}
                  >
                    🗑
                  </ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          );
        })}

      <Table.Tr
        className={classes.actions}
        data-testid="row-edit-actions"
        data-edit-row={row.id}
        onKeyDown={onKeyDown}
      >
        <Leading show={leadingCell} />
        <Table.Td colSpan={COLUMNS}>
          <Group justify="space-between" wrap="wrap" gap="xs">
            <Group gap="xs" wrap="wrap">
              {draft.isSplit && (
                <Text
                  size="sm"
                  fw={500}
                  className={classes.remaining}
                  c={remaining === 0 ? undefined : 'orange'}
                  data-testid="row-edit-remaining"
                  aria-live="polite"
                >
                  {remainingText(remaining, row)}
                </Text>
              )}
              {draft.isSplit ? (
                <Button
                  size="compact-sm"
                  variant="subtle"
                  data-testid="row-edit-add-split"
                  disabled={locked}
                  onClick={() => onChange({ type: 'addSplit' })}
                >
                  + Add split
                </Button>
              ) : (
                <Button
                  size="compact-sm"
                  variant="subtle"
                  data-testid="row-edit-split-transaction"
                  disabled={locked}
                  onClick={() => onChange({ type: 'splitTransaction' })}
                >
                  Split transaction
                </Button>
              )}
            </Group>
            <Group gap="xs" wrap="nowrap">
              <Text
                size="sm"
                c={state.status === 'conflict' || error ? 'red' : 'orange'}
                aria-live="polite"
                data-testid="row-edit-message"
              >
                {message}
              </Text>
              {workflow ? (
                workflow.actions
              ) : (
                <>
                  <Button
                    size="compact-sm"
                    variant="default"
                    data-testid="row-edit-cancel"
                    disabled={busy}
                    onClick={onCancel}
                  >
                    Cancel
                  </Button>
                  {state.status === 'conflict' ? (
                    <Button size="compact-sm" data-testid="row-edit-reload" onClick={onReload}>
                      Reload
                    </Button>
                  ) : (
                    <Button
                      size="compact-sm"
                      data-testid="row-edit-save"
                      loading={busy}
                      disabled={!canSave && !busy}
                      onClick={onSave}
                    >
                      Save
                    </Button>
                  )}
                </>
              )}
            </Group>
          </Group>
        </Table.Td>
      </Table.Tr>

      {/* Outside the rows: its Enter and Escape mustn't save or cancel the row. */}
      <CategoryDialog
        key={creating?.seq ?? 0}
        mode={creating?.mode ?? null}
        categories={categories}
        onClose={() => setCreating(null)}
        onSaved={(category) => {
          const target = creating;
          setCreating(null);
          notifyCatalog(`Category '${category.name}' created`);
          if (target?.splitKey !== undefined) {
            onChange({ type: 'setSplitCategory', key: target.splitKey, value: category.id });
          } else {
            onChange({ type: 'setCategory', value: category.id });
          }
        }}
      />
    </>
  );
}
