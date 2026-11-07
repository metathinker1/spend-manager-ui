import {
  allTags,
  costcoSplit,
  GROCERIES,
  HOUSEHOLD,
  refundLineSplit,
  refundTxn,
  transaction,
  uncategorizedTxn,
} from '../../../test/fixtures';
import {
  addSplit,
  AMOUNT_MESSAGE,
  applyDraftAction,
  changedFields,
  cleanTagNames,
  deleteSplit,
  draftFromRow,
  focusId,
  isDirty,
  isRefundLine,
  remainingCents,
  remainingText,
  rowLabel,
  type RowDraft,
  splitErrorIndex,
  splitTransaction,
  TAG_TOO_LONG,
  toTransactionEdit,
  TOO_MANY_TAGS,
  typeSign,
  validateDraft,
} from './rowDraft';

const withSplitAmount = (draft: RowDraft, index: number, amountText: string): RowDraft => ({
  ...draft,
  splits: draft.splits.map((split, i) => (i === index ? { ...split, amountText } : split)),
});

describe('draftFromRow (D1)', () => {
  it('copies text, category and tags of an ordinary row', () => {
    expect(draftFromRow(uncategorizedTxn)).toEqual({
      payee: 'Corner Store',
      memo: '',
      categoryId: null,
      tagNames: [],
      isSplit: false,
      splits: [],
    });
  });

  it('turns splits into positive amount text with their own sign', () => {
    const draft = draftFromRow(refundLineSplit);
    expect(draft.tagNames).toEqual(['Vacation']);
    expect(draft.splits).toEqual([
      {
        key: 's211',
        id: 211,
        categoryId: GROCERIES,
        memo: '',
        amountText: '40.00',
        sign: -1,
        tagNames: ['Gift'],
      },
      {
        key: 's212',
        id: 212,
        categoryId: HOUSEHOLD,
        memo: 'returned lamp',
        amountText: '10.00',
        sign: 1,
        tagNames: [],
      },
    ]);
  });

  it('treats a missing payee as empty text', () => {
    expect(draftFromRow(transaction({ id: 1, payee: null })).payee).toBe('');
  });
});

describe('labels', () => {
  it('names the row by payee and date', () => {
    expect(rowLabel(costcoSplit)).toBe('COSTCO, Feb 14, 2026');
    expect(rowLabel(transaction({ id: 1, payee: '  ' }))).toBe('transaction, Feb 14, 2026');
  });

  it('builds focus ids', () => {
    expect(focusId({ field: 'payee' })).toBe('payee');
    expect(focusId({ field: 'splitAmount', key: 'new2' })).toBe('splitAmount:new2');
  });
});

describe('signs (D3)', () => {
  it('uses + for deposits and − for withdrawals and checks', () => {
    expect(typeSign('deposit')).toBe(1);
    expect(typeSign('withdrawal')).toBe(-1);
    expect(typeSign('check')).toBe(-1);
  });

  it('marks a split with the opposite sign as a refund line', () => {
    const [purchase, refund] = draftFromRow(refundLineSplit).splits;
    expect(isRefundLine(purchase!, refundLineSplit)).toBe(false);
    expect(isRefundLine(refund!, refundLineSplit)).toBe(true);
  });

  it('keeps each existing split’s sign and gives new splits the type’s sign', () => {
    const draft = addSplit(withSplitAmount(draftFromRow(refundLineSplit), 0, '45.00'), {
      ...refundLineSplit,
    }).draft;
    const edit = toTransactionEdit(withSplitAmount(draft, 2, '5.00'), refundLineSplit);
    expect(edit.splits!.map((split) => split.amount_cents)).toEqual([-4500, 1000, -500]);
  });

  it('gives new splits of a deposit a positive amount', () => {
    const draft = splitTransaction(draftFromRow(refundTxn), refundTxn).draft;
    const edit = toTransactionEdit(withSplitAmount(draft, 0, '10.00'), refundTxn);
    expect(edit.splits!.map((split) => split.amount_cents)).toEqual([1000, 0]);
  });
});

describe('remaining (D4)', () => {
  it('is zero for a balanced split transaction, refund lines included', () => {
    expect(remainingCents(draftFromRow(costcoSplit), costcoSplit)).toBe(0);
    expect(remainingCents(draftFromRow(refundLineSplit), refundLineSplit)).toBe(0);
  });

  it('counts invalid amounts as zero', () => {
    const draft = withSplitAmount(draftFromRow(costcoSplit), 1, 'abc');
    expect(remainingCents(draft, costcoSplit)).toBe(-4000);
  });

  it('describes money still to assign and money over, for both directions', () => {
    expect(remainingText(-250, costcoSplit)).toBe('Remaining $2.50');
    expect(remainingText(100, costcoSplit)).toBe('$1.00 over');
    expect(remainingText(0, costcoSplit)).toBe('Remaining $0.00');
    expect(remainingText(250, refundTxn)).toBe('Remaining $2.50');
    expect(remainingText(-100, refundTxn)).toBe('$1.00 over');
  });

  it('uses the type for a zero-amount transaction', () => {
    const zero = transaction({ id: 1, amount_cents: 0, type: 'deposit' });
    expect(remainingText(-100, zero)).toBe('$1.00 over');
  });
});

describe('validateDraft (D5)', () => {
  it('accepts an unchanged row', () => {
    expect(validateDraft(draftFromRow(costcoSplit), costcoSplit).messages).toEqual([]);
  });

  it('limits payee and memo lengths', () => {
    const draft = {
      ...draftFromRow(uncategorizedTxn),
      payee: 'p'.repeat(201),
      memo: 'm'.repeat(501),
    };
    const result = validateDraft(draft, uncategorizedTxn);
    expect(result.fields.payee).toBe('Payee is too long (at most 200 characters)');
    expect(result.fields.memo).toBe('Memo is too long (at most 500 characters)');
    expect(
      validateDraft({ ...draft, payee: ` ${'p'.repeat(200)} `, memo: '' }, uncategorizedTxn)
        .messages,
    ).toEqual([]);
  });

  it('reports bad split amounts and memos with the split number', () => {
    let draft = withSplitAmount(draftFromRow(costcoSplit), 1, '1.234');
    draft = {
      ...draft,
      splits: draft.splits.map((s, i) => (i === 0 ? { ...s, memo: 'x'.repeat(501) } : s)),
    };
    const result = validateDraft(draft, costcoSplit);
    expect(result.fields['split:s202:amount']).toBe(AMOUNT_MESSAGE);
    expect(result.messages).toEqual([
      'Split 1: Memo is too long (at most 500 characters)',
      `Split 2: ${AMOUNT_MESSAGE}`,
    ]);
  });

  it('requires the splits to add up', () => {
    expect(
      validateDraft(withSplitAmount(draftFromRow(costcoSplit), 1, '37.50'), costcoSplit).messages,
    ).toEqual(['Splits must add up: Remaining $2.50']);
    expect(
      validateDraft(withSplitAmount(draftFromRow(costcoSplit), 1, '41'), costcoSplit).messages,
    ).toEqual(['Splits must add up: $1.00 over']);
  });

  it('requires at least one split', () => {
    const draft = { ...draftFromRow(costcoSplit), splits: [] };
    expect(validateDraft(draft, costcoSplit).messages).toEqual(['Add at least one split']);
  });
});

describe('isDirty and changedFields (D6)', () => {
  it('ignores surrounding whitespace and equivalent amounts', () => {
    const draft = withSplitAmount(
      { ...draftFromRow(costcoSplit), payee: ' COSTCO ', memo: 'big shop  ' },
      0,
      '$80',
    );
    expect(isDirty(draft, costcoSplit)).toBe(false);
    expect(changedFields(draft, costcoSplit).size).toBe(0);
  });

  it('notices changed text, category and splits', () => {
    const draft = withSplitAmount(
      { ...draftFromRow(costcoSplit), payee: 'Costco Wholesale' },
      1,
      '40.01',
    );
    expect(isDirty(draft, costcoSplit)).toBe(true);
    expect([...changedFields(draft, costcoSplit)]).toEqual(['payee', 'split:s202']);

    const recategorized = { ...draftFromRow(uncategorizedTxn), categoryId: GROCERIES, memo: 'x' };
    expect([...changedFields(recategorized, uncategorizedTxn)]).toEqual(['memo', 'category']);
  });

  it('counts a removed split as a change', () => {
    const draft = deleteSplit(draftFromRow(costcoSplit), 's202').draft;
    expect(isDirty(draft, costcoSplit)).toBe(true);
  });

  it('marks new splits as changed', () => {
    const draft = splitTransaction(draftFromRow(uncategorizedTxn), uncategorizedTxn).draft;
    expect([...changedFields(draft, uncategorizedTxn)]).toEqual([
      'category',
      'split:new1',
      'split:new2',
    ]);
  });
});

describe('split actions (D7–D9)', () => {
  it('splits an ordinary transaction into its category plus an empty line', () => {
    const row = transaction({ id: 1, category_id: GROCERIES, amount_cents: -1234 });
    const change = splitTransaction({ ...draftFromRow(row), memo: 'kept' }, row);
    expect(change.draft.isSplit).toBe(true);
    expect(change.draft.categoryId).toBeNull();
    expect(change.draft.memo).toBe('kept');
    expect(
      change.draft.splits.map(({ key, categoryId, amountText, sign }) => ({
        key,
        categoryId,
        amountText,
        sign,
      })),
    ).toEqual([
      { key: 'new1', categoryId: GROCERIES, amountText: '12.34', sign: -1 },
      { key: 'new2', categoryId: null, amountText: '', sign: -1 },
    ]);
    expect(change.focus).toEqual({ field: 'splitAmount', key: 'new2' });
  });

  it('does nothing when the transaction is already split', () => {
    const draft = draftFromRow(costcoSplit);
    expect(splitTransaction(draft, costcoSplit).draft).toBe(draft);
  });

  it('adds a split with the remaining amount, or empty when nothing remains', () => {
    const short = withSplitAmount(draftFromRow(costcoSplit), 1, '30');
    const change = addSplit(short, costcoSplit);
    expect(change.draft.splits.at(-1)).toMatchObject({
      key: 'new1',
      amountText: '10.00',
      sign: -1,
    });
    expect(change.focus).toEqual({ field: 'splitCategory', key: 'new1' });

    expect(addSplit(draftFromRow(costcoSplit), costcoSplit).draft.splits.at(-1)?.amountText).toBe(
      '',
    );
    const over = withSplitAmount(draftFromRow(costcoSplit), 1, '50');
    expect(addSplit(over, costcoSplit).draft.splits.at(-1)?.amountText).toBe('');
  });

  it('numbers new keys after the highest one', () => {
    let draft = splitTransaction(draftFromRow(uncategorizedTxn), uncategorizedTxn).draft;
    draft = deleteSplit(draft, 'new1').draft;
    expect(addSplit(draft, uncategorizedTxn).draft.splits.map((s) => s.key)).toEqual([
      'new2',
      'new3',
    ]);
  });

  it('deletes a split and focuses its neighbour, but never the last one', () => {
    const change = deleteSplit(draftFromRow(costcoSplit), 's202');
    expect(change.draft.splits.map((s) => s.key)).toEqual(['s201']);
    expect(change.focus).toEqual({ field: 'splitAmount', key: 's201' });
    expect(deleteSplit(change.draft, 's201').draft).toBe(change.draft);
    const draft = draftFromRow(costcoSplit);
    expect(deleteSplit(draft, 'missing').draft).toBe(draft);
  });
});

describe('applyDraftAction', () => {
  it('applies field and split changes', () => {
    let draft = draftFromRow(costcoSplit);
    const apply = (action: Parameters<typeof applyDraftAction>[2]) => {
      const change = applyDraftAction(draft, costcoSplit, action);
      draft = change.draft;
      return change;
    };
    apply({ type: 'setPayee', value: 'Costco' });
    apply({ type: 'setMemo', value: 'monthly' });
    apply({ type: 'setSplitCategory', key: 's201', value: null });
    apply({ type: 'setSplitMemo', key: 's201', value: 'food' });
    apply({ type: 'setSplitAmount', key: 's201', value: '70' });
    expect(apply({ type: 'addSplit' }).focus).toEqual({ field: 'splitCategory', key: 'new1' });
    apply({ type: 'deleteSplit', key: 's202' });
    apply({ type: 'splitTransaction' });
    expect(draft).toMatchObject({ payee: 'Costco', memo: 'monthly' });
    expect(draft.splits.map((s) => [s.key, s.categoryId, s.memo, s.amountText])).toEqual([
      ['s201', null, 'food', '70'],
      ['new1', null, '', '10.00'],
    ]);

    const plain = applyDraftAction(draftFromRow(uncategorizedTxn), uncategorizedTxn, {
      type: 'setCategory',
      value: HOUSEHOLD,
    });
    expect(plain.draft.categoryId).toBe(HOUSEHOLD);
  });
});

describe('toTransactionEdit (D10)', () => {
  it('builds the PUT body of an ordinary row', () => {
    const draft = {
      ...draftFromRow(uncategorizedTxn),
      payee: '  Corner Shop ',
      memo: '   ',
      categoryId: GROCERIES,
    };
    expect(toTransactionEdit(draft, uncategorizedTxn)).toEqual({
      expected_version: 1,
      payee: 'Corner Shop',
      memo: null,
      category_id: GROCERIES,
      tag_ids: [],
      new_tag_names: [],
      is_split: false,
      splits: [],
    });
  });

  it('builds the PUT body of a split row with its existing tags', () => {
    expect(toTransactionEdit(draftFromRow(refundLineSplit), refundLineSplit)).toEqual({
      expected_version: 4,
      payee: 'Target',
      memo: null,
      category_id: null,
      tag_ids: [1],
      new_tag_names: [],
      is_split: true,
      splits: [
        {
          id: 211,
          category_id: GROCERIES,
          memo: null,
          amount_cents: -4000,
          tag_ids: [2],
          new_tag_names: [],
        },
        {
          id: 212,
          category_id: HOUSEHOLD,
          memo: 'returned lamp',
          amount_cents: 1000,
          tag_ids: [],
          new_tag_names: [],
        },
      ],
    });
  });
});

describe('tags (unit 4, G1–G7)', () => {
  const withTags = (draft: RowDraft, tagNames: string[]): RowDraft => ({ ...draft, tagNames });
  const withSplitTags = (draft: RowDraft, index: number, tagNames: string[]): RowDraft => ({
    ...draft,
    splits: draft.splits.map((split, i) => (i === index ? { ...split, tagNames } : split)),
  });

  it('G1: starts from the names on the transaction and on each split', () => {
    const draft = draftFromRow(refundLineSplit);
    expect(draft.tagNames).toEqual(['Vacation']);
    expect(draft.splits.map((split) => split.tagNames)).toEqual([['Gift'], []]);
  });

  it('G2: trims, drops empty names and ignores case-insensitive duplicates', () => {
    expect(cleanTagNames(['  Trip ', '', '   ', 'trip', 'Gift', 'GIFT'])).toEqual(['Trip', 'Gift']);
    const change = applyDraftAction(draftFromRow(uncategorizedTxn), uncategorizedTxn, {
      type: 'setTags',
      value: [' Work', 'work '],
    });
    expect(change.draft.tagNames).toEqual(['Work']);
    const split = applyDraftAction(draftFromRow(refundLineSplit), refundLineSplit, {
      type: 'setSplitTags',
      key: 's212',
      value: ['Gift', 'gift', ' Trip'],
    });
    expect(split.draft.splits[1]!.tagNames).toEqual(['Gift', 'Trip']);
  });

  it('G2: names longer than 50 characters are refused', () => {
    const draft = withTags(draftFromRow(uncategorizedTxn), ['x'.repeat(51)]);
    expect(validateDraft(draft, uncategorizedTxn)).toEqual({
      fields: { tags: TAG_TOO_LONG },
      messages: [TAG_TOO_LONG],
    });
    expect(validateDraft(withTags(draft, ['x'.repeat(50)]), uncategorizedTxn).messages).toEqual([]);
  });

  it('G4: at most 20 tags per line, on transactions and splits', () => {
    const many = Array.from({ length: 21 }, (_, i) => `t${i}`);
    const plain = withTags(draftFromRow(uncategorizedTxn), many);
    expect(validateDraft(plain, uncategorizedTxn).fields.tags).toBe(TOO_MANY_TAGS);
    expect(validateDraft(withTags(plain, many.slice(0, 20)), uncategorizedTxn).messages).toEqual(
      [],
    );

    const split = withSplitTags(draftFromRow(refundLineSplit), 1, many);
    expect(validateDraft(split, refundLineSplit)).toEqual({
      fields: { 'split:s212:tags': TOO_MANY_TAGS },
      messages: [`Split 2: ${TOO_MANY_TAGS}`],
    });
  });

  it('G5: dirty compares sets of lowercase names', () => {
    const draft = draftFromRow(refundLineSplit);
    expect(isDirty(withTags(draft, ['VACATION']), refundLineSplit)).toBe(false);
    expect(isDirty(withTags(draft, ['Vacation', 'Trip']), refundLineSplit)).toBe(true);
    expect(isDirty(withTags(draft, []), refundLineSplit)).toBe(true);

    const reordered = withTags(draftFromRow(transaction({ id: 1, tags: allTags })), [
      'Work',
      'gift',
      'Vacation',
    ]);
    expect(isDirty(reordered, transaction({ id: 1, tags: allTags }))).toBe(false);
  });

  it('marks changed tags on the transaction and on a split', () => {
    const draft = withSplitTags(withTags(draftFromRow(refundLineSplit), []), 1, ['Work']);
    expect(changedFields(draft, refundLineSplit)).toEqual(
      new Set(['tags', 'split:s212', 'split:s212:tags']),
    );
    expect(changedFields(draftFromRow(refundLineSplit), refundLineSplit)).toEqual(new Set());
  });

  it('G3: existing names become tag_ids (any case), others new_tag_names, per line', () => {
    const draft = withSplitTags(
      withTags(draftFromRow(refundLineSplit), ['vacation', 'work', ' Road trip ']),
      1,
      ['GIFT', 'Lamp'],
    );
    const edit = toTransactionEdit(draft, refundLineSplit, allTags);
    expect(edit.tag_ids).toEqual([1, 3]);
    expect(edit.new_tag_names).toEqual(['Road trip']);
    expect(edit.splits!.map(({ tag_ids, new_tag_names }) => ({ tag_ids, new_tag_names }))).toEqual([
      { tag_ids: [2], new_tag_names: [] },
      { tag_ids: [2], new_tag_names: ['Lamp'] },
    ]);
  });

  it('G3: without the tag list, only the row’s own tags are known; the rest are sent as new', () => {
    const draft = withSplitTags(withTags(draftFromRow(refundLineSplit), ['Vacation', 'Work']), 1, [
      'gift',
    ]);
    const edit = toTransactionEdit(draft, refundLineSplit);
    expect(edit.tag_ids).toEqual([1]);
    expect(edit.new_tag_names).toEqual(['Work']);
    expect(edit.splits![1]).toMatchObject({ tag_ids: [2], new_tag_names: [] });
  });

  it('G6: removing every tag sends empty lists', () => {
    const draft = withSplitTags(withTags(draftFromRow(refundLineSplit), []), 0, []);
    const edit = toTransactionEdit(draft, refundLineSplit, allTags);
    expect(edit).toMatchObject({ tag_ids: [], new_tag_names: [] });
    expect(edit.splits![0]).toMatchObject({ tag_ids: [], new_tag_names: [] });
  });

  it('new splits start without tags; focus ids cover the Tags cells', () => {
    const change = addSplit(draftFromRow(refundLineSplit), refundLineSplit);
    expect(change.draft.splits.at(-1)!.tagNames).toEqual([]);
    expect(focusId({ field: 'tags' })).toBe('tags');
    expect(focusId({ field: 'splitTags', key: 's211' })).toBe('splitTags:s211');
  });
});

describe('splitErrorIndex', () => {
  it('finds the split a service message refers to', () => {
    expect(splitErrorIndex('Split 2: amount must be negative')).toBe(1);
    expect(splitErrorIndex('payee is too long')).toBeNull();
    expect(splitErrorIndex(undefined)).toBeNull();
  });
});
