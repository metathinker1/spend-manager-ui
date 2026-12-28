import { categories, DINING, GROCERIES, HOUSEHOLD, transaction } from '../../../test/fixtures';
import { AMOUNT_MESSAGE, applyDraftAction, HELD_SPLIT, type RowDraft } from '../edit/rowDraft';
import {
  finalDraft,
  prefillCategoryIds,
  prefilledDraft,
  prefilledStatus,
  validatePrefilled,
} from './prefilledSplits';

const row = transaction({
  id: 1,
  amount_cents: -1000,
  category_id: null,
  tags: [{ id: 1, name: 'Vacation' }],
});
const prefill = prefilledDraft(row, [DINING, GROCERIES, HOUSEHOLD]);

type SplitPatch = Partial<RowDraft['splits'][number]>;
/** The prefilled draft with some splits filled in, by index. */
function fill(patches: Record<number, SplitPatch>, draft: Partial<RowDraft> = {}): RowDraft {
  return {
    ...prefill,
    ...draft,
    splits: prefill.splits.map((split, i) => ({ ...split, ...patches[i] })),
  };
}
const messages = (draft: RowDraft) => validatePrefilled(draft, row).messages;
const status = (draft: RowDraft) => prefilledStatus(draft, prefill, row);

describe('prefill (S1)', () => {
  it('sorts the categories by name, keeps hidden ones and drops unknown ones', () => {
    expect(prefillCategoryIds([HOUSEHOLD, 999, GROCERIES, DINING], categories)).toEqual([
      DINING,
      GROCERIES,
      HOUSEHOLD,
    ]);
  });

  it('has one split per category without amounts, in the direction of the transaction', () => {
    expect(prefill.splits.map((s) => [s.categoryId, s.amountText, s.sign, s.id])).toEqual([
      [DINING, '', -1, null],
      [GROCERIES, '', -1, null],
      [HOUSEHOLD, '', -1, null],
    ]);
    const deposit = transaction({ id: 2, type: 'deposit', amount_cents: 500 });
    expect(prefilledDraft(deposit, [GROCERIES]).splits[0]!.sign).toBe(1);
  });
});

describe('status (S2, S5)', () => {
  it('is untouched until something differs', () => {
    expect(status(prefill)).toBe('untouched');
    expect(status(fill({ 0: { amountText: '  ' } }))).toBe('untouched');
    expect(status(fill({ 0: { categoryId: HOUSEHOLD } }))).toBe('incomplete');
  });

  it.each<[string, Record<number, SplitPatch>, string | undefined]>([
    ['unused splits are ignored', { 0: { amountText: '4' }, 2: { amountText: '6.00' } }, undefined],
    ['one split with everything', { 1: { amountText: '10' } }, undefined],
    ['too little', { 0: { amountText: '4' } }, 'Splits must add up: Remaining $6.00'],
    ['too much', { 0: { amountText: '11' } }, 'Splits must add up: $1.00 over'],
    ['no amount', { 0: { categoryId: HOUSEHOLD } }, 'Enter at least one amount'],
    ['bad amount', { 2: { amountText: 'x' } }, `Split 3: ${AMOUNT_MESSAGE}`],
    ['memo only', { 0: { amountText: '10' }, 1: { memo: 'milk' } }, `Split 2: ${HELD_SPLIT}`],
    ['tags only', { 0: { amountText: '10' }, 1: { tagNames: ['a'] } }, `Split 2: ${HELD_SPLIT}`],
    ['no category', { 0: { amountText: '10', categoryId: null } }, 'Split 1: Choose a category'],
  ])('%s', (_, patches, message) => {
    const draft = fill(patches);
    expect(messages(draft)[0]).toBe(message);
    expect(status(draft)).toBe(message ? 'incomplete' : 'ready');
  });
});

describe('what is saved (S3, S6)', () => {
  it('drops unused splits', () => {
    const final = finalDraft(fill({ 0: { amountText: '4' }, 2: { amountText: '6' } }));
    expect(final.isSplit).toBe(true);
    expect(final.splits.map((s) => s.categoryId)).toEqual([DINING, HOUSEHOLD]);
  });

  it('turns one used split into an ordinary transaction with its memo and tags', () => {
    const draft = fill({ 1: { amountText: '10', memo: 'milk', tagNames: ['vacation', 'Food'] } });
    expect(finalDraft(draft)).toMatchObject({
      isSplit: false,
      categoryId: GROCERIES,
      memo: 'milk',
      tagNames: ['Vacation', 'Food'],
      splits: [],
    });
    expect(finalDraft({ ...draft, memo: 'card 1' }).memo).toBe('card 1; milk');
  });

  it('refuses a joined memo or tag list that is too long', () => {
    const only = { amountText: '10', memo: 'x'.repeat(300) };
    expect(messages(fill({ 0: only }, { memo: 'y'.repeat(300) }))[0]).toMatch(/joined memo/);
    const names = (prefix: string) => Array.from({ length: 11 }, (_, i) => `${prefix}${i}`);
    expect(
      messages(fill({ 0: { ...only, memo: '', tagNames: names('a') } }, { tagNames: names('b') })),
    ).toEqual(['At most 20 tags per line']);
  });
});

it('"+ Add split" still fills in the remaining amount (S7)', () => {
  const draft = fill({ 0: { amountText: '4' } });
  const added = applyDraftAction(draft, row, { type: 'addSplit' }).draft.splits.at(-1)!;
  expect([added.key, added.amountText]).toEqual(['new4', '6.00']);
});
