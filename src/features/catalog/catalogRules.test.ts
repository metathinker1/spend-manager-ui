import { allTags, categories, DINING, GROCERIES, SALARY, TRANSFER } from '../../test/fixtures';
import {
  deleteBlockedReason,
  deleteCategoryMessage,
  deleteTagMessage,
  filterTags,
  groupCategories,
  linesHref,
  TRANSFER_WARNING,
  transferWarning,
  typeForTransaction,
  validateCategoryName,
  validateTagName,
} from './catalogRules';

const category = (id: number) => categories.find((c) => c.id === id)!;

describe('validateCategoryName (P1, P2)', () => {
  it('needs 1–100 characters after trimming', () => {
    expect(validateCategoryName('   ', 'expense', categories)).toBe('Enter a name');
    expect(validateCategoryName('x'.repeat(101), 'expense', categories)).toBe(
      'Name is too long (at most 100 characters)',
    );
    expect(validateCategoryName(` ${'x'.repeat(100)} `, 'expense', categories)).toBeUndefined();
  });

  it('refuses a duplicate of the same type in any case, but not of the other type', () => {
    expect(validateCategoryName(' groceries ', 'expense', categories)).toBe(
      'There\'s already an Expense category named "Groceries"',
    );
    expect(validateCategoryName('Groceries', 'income', categories)).toBeUndefined();
    expect(validateCategoryName('SALARY', 'income', categories)).toBe(
      'There\'s already an Income category named "Salary"',
    );
  });

  it('lets a category keep or re-case its own name', () => {
    expect(validateCategoryName('GROCERIES', 'expense', categories, GROCERIES)).toBeUndefined();
  });
});

describe('validateTagName (P1, P2)', () => {
  it('needs 1–50 characters and a name no other tag has', () => {
    expect(validateTagName('', allTags)).toBe('Enter a name');
    expect(validateTagName('x'.repeat(51), allTags)).toBe(
      'Name is too long (at most 50 characters)',
    );
    expect(validateTagName('gift', allTags)).toBe('There\'s already a tag named "Gift"');
    expect(validateTagName('gift', allTags, 2)).toBeUndefined();
    expect(validateTagName('Trip', allTags)).toBeUndefined();
  });
});

describe('transferWarning (P4)', () => {
  it('warns when a name becomes or stops being Transfer', () => {
    expect(transferWarning('Savings', ' transfer ')).toBe(TRANSFER_WARNING);
    expect(transferWarning('Transfer', 'Transfers out')).toBe(TRANSFER_WARNING);
    expect(transferWarning(undefined, 'TRANSFER')).toBe(TRANSFER_WARNING);
    expect(transferWarning('Transfer', 'transfer')).toBeUndefined();
    expect(transferWarning('Savings', 'Investments')).toBeUndefined();
  });
});

describe('groupCategories', () => {
  it('lists Expense then Income in service order, hidden ones only on request', () => {
    const groups = groupCategories(categories, false, '');
    expect(groups.map((g) => [g.label, g.categories.map((c) => c.name)])).toEqual([
      ['Expense', ['Groceries', 'Household', 'Transfer']],
      ['Income', ['Salary']],
    ]);
    expect(groupCategories(categories, true, '')[0]!.categories.map((c) => c.id)).toContain(DINING);
  });

  it('searches names case-insensitively and drops empty groups', () => {
    expect(groupCategories(categories, true, ' DIN ')).toEqual([
      { type: 'expense', label: 'Expense', categories: [category(DINING)] },
    ]);
    expect(groupCategories(categories, false, 'zzz')).toEqual([]);
  });

  it('filters tags by name', () => {
    expect(filterTags(allTags, 'i').map((t) => t.name)).toEqual(['Vacation', 'Gift']);
    expect(filterTags(allTags, '')).toEqual(allTags);
  });
});

describe('links and messages', () => {
  it('links to the category for all dates, with transfers for Transfer', () => {
    expect(linesHref(category(GROCERIES))).toBe('/transactions?category_id=10');
    expect(linesHref(category(TRANSFER))).toBe(
      '/transactions?category_id=13&include_transfers=true',
    );
  });

  it('P3: explains why a used category can not be deleted', () => {
    expect(deleteBlockedReason(category(GROCERIES))).toBe(
      'Used by 3 lines — move them to another category first',
    );
    expect(deleteBlockedReason(category(TRANSFER))).toBe(
      'Used by 1 line — move them to another category first',
    );
    expect(deleteBlockedReason(category(SALARY))).toBeUndefined();
  });

  it('P7, P8: confirmation texts', () => {
    expect(deleteTagMessage(allTags[0]!)).toBe(
      "Delete tag 'Vacation'? It's on 1 line; it will be removed from them. " +
        "If it came from MoneyWell it may come back after the next import. This can't be undone.",
    );
    expect(deleteCategoryMessage(category(SALARY))).toBe(
      "Delete category 'Salary'? This can't be undone.",
    );
  });

  it('a new category from a row takes the transaction direction', () => {
    expect(typeForTransaction('deposit')).toBe('income');
    expect(typeForTransaction('withdrawal')).toBe('expense');
  });
});
