import {
  costcoSplit,
  refundLineSplit,
  refundTxn,
  transaction,
  uncategorizedTxn,
} from '../../../test/fixtures';
import {
  headerState,
  type LineKey,
  lineKeys,
  pruneSelection,
  splitKey,
  toBulkCategorize,
  transactionKey,
} from './lineSelection';

const ITEMS = [refundTxn, costcoSplit, uncategorizedTxn];

describe('line keys (B-UI1)', () => {
  it('builds keys for transactions and splits', () => {
    expect(transactionKey(104)).toBe('t:104');
    expect(splitKey(106, 202)).toBe('s:106:202');
  });

  it('lists ordinary rows and the splits of expanded transactions only', () => {
    expect(lineKeys(ITEMS)).toEqual(['t:108', 's:106:201', 's:106:202', 't:104']);
    expect(lineKeys(ITEMS, () => false)).toEqual(['t:108', 't:104']);
  });
});

describe('pruneSelection (B-UI7)', () => {
  it('keeps the same set when every line is still on the page', () => {
    const selected = new Set<LineKey>(['t:108', 's:106:202']);
    expect(pruneSelection(selected, ITEMS)).toBe(selected);
  });

  it('drops lines that left the page', () => {
    const selected = new Set<LineKey>(['t:108', 's:106:202', 't:999']);
    expect([...pruneSelection(selected, [costcoSplit])]).toEqual(['s:106:202']);
  });
});

describe('headerState (B-UI2)', () => {
  const visible: LineKey[] = ['t:108', 't:104'];
  it.each<[LineKey[], string]>([
    [[], 'none'],
    [['s:106:201'], 'none'],
    [['t:108'], 'some'],
    [['t:108', 't:104'], 'all'],
  ])('%j → %s', (keys, state) => {
    expect(headerState(new Set(keys), visible)).toBe(state);
  });

  it('is none for an empty page', () => {
    expect(headerState(new Set(), [])).toBe('none');
  });
});

describe('toBulkCategorize (B-UI4)', () => {
  it('sends the selected lines in page order with their transaction versions', () => {
    const items = [refundTxn, refundLineSplit, transaction({ id: 7, version: 3 })];
    const selected = new Set<LineKey>(['t:7', 's:109:212', 't:108']);
    expect(toBulkCategorize(selected, items, null)).toEqual({
      category_id: null,
      lines: [
        { transaction_id: 108, split_id: null, expected_version: 1 },
        { transaction_id: 109, split_id: 212, expected_version: 4 },
        { transaction_id: 7, split_id: null, expected_version: 3 },
      ],
    });
  });

  it('ignores keys that are not on the page', () => {
    expect(toBulkCategorize(new Set<LineKey>(['t:1']), ITEMS, 10).lines).toEqual([]);
  });
});
