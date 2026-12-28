import { Button } from '@mantine/core';
import { memo, useMemo } from 'react';
import type { Category, TagRef } from '../../../api/client';
import { EditableTransactionRows, type RowWorkflow } from '../edit/EditableTransactionRows';
import { rowLabel } from '../edit/rowDraft';
import { CONFLICT_MESSAGE, type RowEditState } from '../edit/useRowEdit';
import { validatePrefilled } from './prefilledSplits';
import type { OpenSplitRow, SplitRun } from './useSplitRun';

interface Props extends OpenSplitRow {
  many: boolean;
  saving: boolean;
  categories: Category[];
  tags?: readonly TagRef[];
  leadingCell: boolean;
  // Stable callbacks of the workflow.
  change: SplitRun['change'];
  saveOne: SplitRun['saveOne'];
  skip: SplitRun['skip'];
  reload: SplitRun['reload'];
  enter: SplitRun['enter'];
  submit: SplitRun['submit'];
  close: SplitRun['close'];
}

const noop = () => {};

/**
 * One open transaction of the split workflow. Memoized: typing redraws only
 * the transaction being edited (NFR-5).
 */
export const PrefilledRows = memo(function PrefilledRows({
  row,
  draft,
  status,
  error,
  conflict,
  focus,
  many,
  saving,
  categories,
  tags,
  leadingCell,
  change,
  saveOne,
  skip,
  reload,
  enter,
  submit,
  close,
}: Props) {
  const { id } = row;
  const label = rowLabel(row);
  const state: Exclude<RowEditState, { status: 'closed' }> = conflict
    ? { status: 'conflict', row, draft, focus, message: CONFLICT_MESSAGE }
    : { status: saving ? 'saving' : 'editing', row, draft, focus, error };

  const workflow = useMemo<RowWorkflow>(
    () => ({
      validation: validatePrefilled(draft, row),
      onEnter: (field) => enter(id, field),
      onSubmit: () => submit(id),
      onEscape: close,
      actions: (
        <>
          {!many && (
            <Button
              size="compact-sm"
              variant="default"
              data-testid="split-run-skip"
              disabled={saving}
              onClick={() => skip(id)}
            >
              Skip
            </Button>
          )}
          {conflict ? (
            <Button
              size="compact-sm"
              data-testid="split-run-reload"
              aria-label={`Reload ${label}`}
              onClick={() => void reload(id)}
            >
              Reload
            </Button>
          ) : (
            !many && (
              <Button
                size="compact-sm"
                data-testid="split-run-save"
                loading={saving}
                disabled={status !== 'ready'}
                onClick={() => void saveOne(id)}
              >
                Save
              </Button>
            )
          )}
        </>
      ),
    }),
    [
      draft,
      row,
      id,
      label,
      many,
      saving,
      conflict,
      status,
      enter,
      submit,
      close,
      skip,
      reload,
      saveOne,
    ],
  );

  return (
    <EditableTransactionRows
      state={state}
      categories={categories}
      tags={tags}
      leadingCell={leadingCell}
      isDirty={status !== 'untouched'}
      onChange={(action) => change(id, action)}
      onSave={noop}
      onCancel={noop}
      onReload={noop}
      workflow={workflow}
    />
  );
});
