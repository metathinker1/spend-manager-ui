import { costcoSplit, uncategorizedTxn } from '../../../test/fixtures';
import { draftFromRow } from './rowDraft';
import { CLOSED, rowEditReducer, type RowEditAction, type RowEditState } from './useRowEdit';

const run = (state: RowEditState, ...actions: RowEditAction[]) =>
  actions.reduce(rowEditReducer, state);

const open: RowEditAction = { type: 'open', row: costcoSplit, focus: { field: 'memo' } };

describe('rowEditReducer', () => {
  it('opens a row with its draft and a focus request', () => {
    const state = run(CLOSED, open);
    expect(state).toMatchObject({
      status: 'editing',
      row: costcoSplit,
      draft: draftFromRow(costcoSplit),
      focus: { target: { field: 'memo' } },
    });
  });

  it('applies changes and clears the last error', () => {
    const state = run(
      CLOSED,
      open,
      { type: 'saveFailed', message: 'payee is too long' },
      { type: 'change', action: { type: 'setPayee', value: 'Costco' } },
    );
    expect(state).toMatchObject({ status: 'editing', error: undefined });
    expect(state.status !== 'closed' && state.draft.payee).toBe('Costco');
  });

  it('moves focus when a change asks for it', () => {
    const before = run(CLOSED, open);
    const after = run(before, { type: 'change', action: { type: 'addSplit' } });
    expect(after.focus?.seq).toBeGreaterThan(before.focus!.seq);
    expect(after.focus?.target).toEqual({ field: 'splitCategory', key: 'new1' });
    const typed = run(after, {
      type: 'change',
      action: { type: 'setSplitMemo', key: 'new1', value: 'x' },
    });
    expect(typed.focus).toBe(after.focus);
  });

  it('closes on cancel and asks to focus the row’s edit button', () => {
    expect(run(CLOSED, open, { type: 'cancel' })).toMatchObject({
      status: 'closed',
      focus: { target: { field: 'editButton', rowId: 106 } },
    });
    expect(run(CLOSED, { type: 'cancel' })).toBe(CLOSED);
  });

  it('goes editing → saving → closed on success', () => {
    const saving = run(CLOSED, open, { type: 'saveStart' });
    expect(saving.status).toBe('saving');
    expect(run(saving, { type: 'saved' }).status).toBe('closed');
  });

  it('ignores changes and a second save while saving', () => {
    const saving = run(CLOSED, open, { type: 'saveStart' });
    expect(run(saving, { type: 'change', action: { type: 'setMemo', value: 'x' } })).toBe(saving);
    expect(run(saving, { type: 'saveStart' })).toBe(saving);
  });

  it('returns to editing with the message on a failed save', () => {
    expect(
      run(CLOSED, open, { type: 'saveStart' }, { type: 'saveFailed', message: 'Split 2: bad' }),
    ).toMatchObject({ status: 'editing', error: 'Split 2: bad' });
    expect(run(CLOSED, { type: 'saveFailed', message: 'x' })).toBe(CLOSED);
  });

  it('handles a conflict: reload restarts from the fresh row, cancel closes', () => {
    const conflict = run(
      CLOSED,
      open,
      { type: 'change', action: { type: 'setMemo', value: 'mine' } },
      { type: 'saveStart' },
      { type: 'conflict', message: 'changed elsewhere' },
    );
    expect(conflict).toMatchObject({ status: 'conflict', message: 'changed elsewhere' });
    expect(run(conflict, { type: 'change', action: { type: 'setMemo', value: 'y' } })).toBe(
      conflict,
    );

    const fresh = { ...costcoSplit, version: 2, memo: 'theirs' };
    expect(run(conflict, { type: 'reloaded', row: fresh })).toMatchObject({
      status: 'editing',
      row: fresh,
      draft: { memo: 'theirs' },
      focus: { target: { field: 'payee' } },
    });
    expect(run(conflict, { type: 'cancel' }).status).toBe('closed');
  });

  it('only enters conflict from saving and reloads only from conflict', () => {
    const editing = run(CLOSED, open);
    expect(run(editing, { type: 'conflict', message: 'x' })).toBe(editing);
    expect(run(editing, { type: 'reloaded', row: costcoSplit })).toBe(editing);
  });

  it('dismisses an error while editing only', () => {
    const failed = run(CLOSED, open, { type: 'saveFailed', message: 'x' });
    expect(run(failed, { type: 'dismissError' })).toMatchObject({ error: undefined });
    expect(run(CLOSED, { type: 'dismissError' })).toBe(CLOSED);
  });

  it('opening another row replaces the edit', () => {
    const state = run(CLOSED, open, {
      type: 'open',
      row: uncategorizedTxn,
      focus: { field: 'payee' },
    });
    expect(state.status !== 'closed' && state.row.id).toBe(104);
  });
});
