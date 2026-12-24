import {
  categories,
  DINING,
  GROCERIES,
  HOUSEHOLD,
  initializePreview,
  payeeDefaults,
} from '../../test/fixtures';
import {
  categoriesOf,
  categoryNames,
  filterPayees,
  formatUpdated,
  initialSelection,
  initializeMessage,
  kindOf,
  parsePayeeFilter,
  payeeCategoryOptions,
  serializePayeeFilter,
} from './payeeRules';

const byId = new Map(categories.map((c) => [c.id, c]));

describe('payeeRules', () => {
  it('kindOf counts the categories', () => {
    expect(kindOf({ category_ids: [] })).toBe('none');
    expect(kindOf({ category_ids: [1] })).toBe('single');
    expect(kindOf({ category_ids: [1, 2] })).toBe('multiple');
  });

  it('parses and serializes the URL filter', () => {
    expect(parsePayeeFilter(new URLSearchParams('q=cost&kind=single'))).toEqual({
      q: 'cost',
      kind: 'single',
    });
    expect(parsePayeeFilter(new URLSearchParams('kind=bogus'))).toEqual({ q: '', kind: 'all' });
    expect(serializePayeeFilter({ q: '', kind: 'all' })).toEqual({});
    expect(serializePayeeFilter({ q: 'x', kind: 'none' })).toEqual({ q: 'x', kind: 'none' });
  });

  it('filters by kind and by name or key, ignoring case', () => {
    const names = (q: string, kind: Parameters<typeof filterPayees>[1]['kind']) =>
      filterPayees(payeeDefaults, { q, kind }).map((e) => e.display_name);

    expect(names('', 'all')).toHaveLength(4);
    expect(names('', 'single')).toEqual(['Safeway', 'Cafe Rio #12']);
    expect(names('', 'multiple')).toEqual(['COSTCO']);
    expect(names('', 'none')).toEqual(['PAYPAL *XYZ']);
    expect(names('costco', 'all')).toEqual(['COSTCO']);
    expect(names('#12', 'all')).toEqual(['Cafe Rio #12']); // display name
    expect(names('cafe rio', 'single')).toEqual(['Cafe Rio #12']); // key
    expect(names('costco', 'single')).toEqual([]);
  });

  it('offers visible categories only, plus hidden ones the entry already has', () => {
    const values = (keep: number[] = []) =>
      payeeCategoryOptions(categories, keep).flatMap((g) => g.items.map((i) => i.label));

    expect(values()).toEqual(['Groceries', 'Household', 'Transfer', 'Salary']);
    expect(values([DINING])).toEqual([
      'Groceries',
      'Household',
      'Transfer',
      'Dining (hidden)',
      'Salary',
    ]);
    expect(payeeCategoryOptions(categories).map((g) => g.group)).toEqual(['Expense', 'Income']);
    expect(payeeCategoryOptions([])).toEqual([]);
  });

  it('names categories by id, skipping unknown ones', () => {
    expect(categoriesOf([HOUSEHOLD, 999, GROCERIES], byId).map((c) => c.name)).toEqual([
      'Groceries',
      'Household',
    ]);
    expect(categoryNames([HOUSEHOLD, GROCERIES], byId)).toBe('Groceries, Household');
    expect(categoryNames([], byId)).toBe('—');
  });

  it('selects new proposals and leaves changed ones unselected', () => {
    expect([...initialSelection(initializePreview.proposals)]).toEqual(['target', 'whole foods']);
  });

  it('formats the update time and the apply result', () => {
    expect(formatUpdated('2026-12-20T12:00:00')).toBe('Dec 20, 2026');
    expect(formatUpdated('garbage')).toBe('garbage');
    expect(initializeMessage({ added: 3, replaced: 1, skipped: 0 })).toBe(
      'Payee defaults: 3 added, 1 replaced',
    );
    expect(initializeMessage({ added: 0, replaced: 0, skipped: 2 })).toBe(
      'Payee defaults: 0 added, 0 replaced, 2 skipped',
    );
  });
});
