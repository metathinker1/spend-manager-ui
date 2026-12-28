// Synthetic API responses shaped like spend-manager-service v0.4.0.
// No real financial data.
import type {
  Account,
  Category,
  CategoryByMonthReport,
  ImportResponse,
  InitializePreview,
  PayeeBulkInfo,
  PayeeChoice,
  PayeeDefault,
  SaveResult,
  Snapshot,
  SpendingByCategoryReport,
  SplitRow,
  Tag,
  TransactionPage,
  TransactionRow,
} from '../api/client';

export const GROCERIES = 10;
export const HOUSEHOLD = 11;
export const DINING = 12;
export const TRANSFER = 13;
export const SALARY = 20;

export const accounts: Account[] = [
  { id: 1, name: 'Checking', type: 'checking', is_hidden: false },
  { id: 2, name: 'Card', type: 'credit_card', is_hidden: false },
  { id: 3, name: 'Old Card', type: 'credit_card', is_hidden: true },
];

export const categories: Category[] = [
  { id: GROCERIES, name: 'Groceries', type: 'expense', is_hidden: false, line_count: 3 },
  { id: HOUSEHOLD, name: 'Household', type: 'expense', is_hidden: false, line_count: 1 },
  { id: DINING, name: 'Dining', type: 'expense', is_hidden: true, line_count: 2 },
  { id: TRANSFER, name: 'Transfer', type: 'expense', is_hidden: false, line_count: 1 },
  { id: SALARY, name: 'Salary', type: 'income', is_hidden: false, line_count: 0 },
];

export function split(overrides: Partial<SplitRow> & { id: number }): SplitRow {
  return {
    category_id: GROCERIES,
    category_name: 'Groceries',
    memo: null,
    amount_cents: -1000,
    is_transfer: false,
    matches: true,
    tags: [],
    ...overrides,
  };
}

export function transaction(overrides: Partial<TransactionRow> & { id: number }): TransactionRow {
  return {
    date: '2026-02-14',
    account_id: 1,
    account_name: 'Checking',
    type: 'withdrawal',
    payee: 'Payee',
    memo: null,
    amount_cents: -1000,
    category_id: GROCERIES,
    category_name: 'Groceries',
    is_split: false,
    is_transfer: false,
    matches: true,
    version: 1,
    updated_at: null,
    tags: [],
    splits: [],
    ...overrides,
  };
}

export const costcoSplit = transaction({
  id: 106,
  date: '2026-02-14',
  account_id: 2,
  account_name: 'Card',
  payee: 'COSTCO',
  memo: 'big shop',
  amount_cents: -12000,
  category_id: null,
  category_name: null,
  is_split: true,
  splits: [
    split({ id: 201, amount_cents: -8000 }),
    split({
      id: 202,
      category_id: HOUSEHOLD,
      category_name: 'Household',
      memo: 'paper towels',
      amount_cents: -4000,
      matches: false,
    }),
  ],
});

export const transferTxn = transaction({
  id: 105,
  date: '2026-02-10',
  payee: 'Online Transfer to Savings',
  amount_cents: -100000,
  category_id: TRANSFER,
  category_name: 'Transfer',
  is_transfer: true,
});

export const uncategorizedTxn = transaction({
  id: 104,
  date: '2026-02-03',
  payee: 'Corner Store',
  amount_cents: -1234,
  category_id: null,
  category_name: null,
});

export const refundTxn = transaction({
  id: 108,
  date: '2026-03-15',
  type: 'deposit',
  account_id: 2,
  account_name: 'Card',
  payee: 'Safeway',
  memo: 'refund',
  amount_cents: 1500,
});

/** The tag list `GET /api/tags` answers by default (synthetic). */
export const allTags: Tag[] = [
  { id: 1, name: 'Vacation', line_count: 1 },
  { id: 2, name: 'Gift', line_count: 1 },
  { id: 3, name: 'Work', line_count: 0 },
];

/** A split purchase with a refund line (opposite sign), as MoneyWell allows. */
export const refundLineSplit = transaction({
  id: 109,
  date: '2026-03-20',
  payee: 'Target',
  amount_cents: -3000,
  category_id: null,
  category_name: null,
  is_split: true,
  version: 4,
  tags: [{ id: 1, name: 'Vacation' }],
  splits: [
    split({ id: 211, amount_cents: -4000, tags: [{ id: 2, name: 'Gift' }] }),
    split({
      id: 212,
      category_id: HOUSEHOLD,
      category_name: 'Household',
      memo: 'returned lamp',
      amount_cents: 1000,
    }),
  ],
});

/** The service's answer to a save: the row with the next version. */
export function saveResult(row: TransactionRow, changeSetId: number | null = 501): SaveResult {
  return {
    change_set_id: changeSetId,
    transaction: { ...row, version: row.version + 1, updated_at: '2026-11-07T12:00:00Z' },
  };
}

export function transactionPage(overrides: Partial<TransactionPage> = {}): TransactionPage {
  return {
    items: [refundTxn, costcoSplit, transferTxn, uncategorizedTxn],
    page: 1,
    page_size: 50,
    total_transactions: 4,
    matching_line_count: 5,
    matching_total_cents: -113734,
    ...overrides,
  };
}

export const spendingYear: SpendingByCategoryReport = {
  period: {
    kind: 'year',
    date_from: '2026-01-01',
    date_to: '2026-12-31',
    label: '2026',
    months: Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`),
  },
  rows: [
    { category_id: GROCERIES, category_name: 'Groceries', spending_cents: 11500, line_count: 3 },
    { category_id: HOUSEHOLD, category_name: 'Household', spending_cents: 4000, line_count: 1 },
    { category_id: DINING, category_name: 'Dining', spending_cents: 3500, line_count: 2 },
    { category_id: null, category_name: 'Uncategorized', spending_cents: 6234, line_count: 2 },
  ],
  total_cents: 25234,
};

export const LAST12_MONTHS = [
  '2025-04',
  '2025-05',
  '2025-06',
  '2025-07',
  '2025-08',
  '2025-09',
  '2025-10',
  '2025-11',
  '2025-12',
  '2026-01',
  '2026-02',
  '2026-03',
];

function cells(values: Record<string, number>): number[] {
  return LAST12_MONTHS.map((month) => values[month] ?? 0);
}

/** One line in every month with a value. */
function counts(values: Record<string, number>): number[] {
  return LAST12_MONTHS.map((month) => (month in values ? 1 : 0));
}

const MATRIX_CELLS = {
  groceries: { '2025-06': 999, '2026-01': 5000, '2026-02': 8000, '2026-03': -1500 },
  household: { '2025-12': 7000, '2026-02': 4000 },
  dining: { '2026-01': 3500 },
  uncategorized: { '2026-02': 1234, '2026-03': 5000 },
};

export const matrixLast12: CategoryByMonthReport = {
  period: {
    kind: 'last12',
    date_from: '2025-04-01',
    date_to: '2026-03-31',
    label: '2025-04 to 2026-03',
    months: LAST12_MONTHS,
  },
  months: LAST12_MONTHS,
  rows: [
    {
      category_id: GROCERIES,
      category_name: 'Groceries',
      cells_cents: cells(MATRIX_CELLS.groceries),
      line_counts: counts(MATRIX_CELLS.groceries),
      total_cents: 12499,
    },
    {
      category_id: HOUSEHOLD,
      category_name: 'Household',
      cells_cents: cells(MATRIX_CELLS.household),
      line_counts: counts(MATRIX_CELLS.household),
      total_cents: 11000,
    },
    {
      category_id: DINING,
      category_name: 'Dining',
      cells_cents: cells(MATRIX_CELLS.dining),
      line_counts: counts(MATRIX_CELLS.dining),
      total_cents: 3500,
    },
    {
      category_id: null,
      category_name: 'Uncategorized',
      cells_cents: cells(MATRIX_CELLS.uncategorized),
      line_counts: counts(MATRIX_CELLS.uncategorized),
      total_cents: 6234,
    },
  ],
  column_totals_cents: cells({
    '2025-06': 999,
    '2025-12': 7000,
    '2026-01': 8500,
    '2026-02': 13234,
    '2026-03': 3500,
  }),
  column_line_counts: LAST12_MONTHS.map((_month, i) =>
    Object.values(MATRIX_CELLS).reduce((sum, values) => sum + counts(values)[i]!, 0),
  ),
  grand_total_cents: 33233,
};

export const snapshots: Snapshot[] = [
  { name: 'Budget_20261003', kind: 'folder', snapshot_date: '2026-10-03' },
  { name: 'Budget_20260821.zip', kind: 'zip', snapshot_date: '2026-08-21' },
  { name: 'Undated', kind: 'folder', snapshot_date: null },
];

export const importResponse: ImportResponse = {
  moneywell_budget_id: 'BUDGET-1',
  counts: {
    accounts: { inserted: 0, skipped_existing: 4 },
    categories: { inserted: 1, skipped_existing: 68 },
    tags: { inserted: 0, skipped_existing: 4 },
    transactions: { inserted: 12, skipped_existing: 4060 },
    transaction_splits: { inserted: 2, skipped_existing: 345 },
    transaction_tags: { inserted: 0, skipped_existing: 0 },
    transaction_split_tags: { inserted: 0, skipped_existing: 0 },
  },
  warnings: ['activity X has no account; skipped'],
  backup: { status: 'created', file: 'spend_manager_development_20261101.db' },
  payee_defaults_applied: 3,
};

// --- Payee defaults (payee-default-categories unit 2) ---------------------------

export const payeeDefaults: PayeeDefault[] = [
  {
    id: 1,
    payee_key: 'costco',
    display_name: 'COSTCO',
    category_ids: [GROCERIES, HOUSEHOLD],
    updated_at: '2026-12-20T15:00:00+00:00',
  },
  {
    id: 2,
    payee_key: 'safeway',
    display_name: 'Safeway',
    category_ids: [GROCERIES],
    updated_at: '2026-12-21T15:00:00+00:00',
  },
  {
    id: 3,
    payee_key: 'cafe rio',
    display_name: 'Cafe Rio #12',
    category_ids: [DINING],
    updated_at: '2026-12-22T15:00:00+00:00',
  },
  {
    id: 4,
    payee_key: 'paypal',
    display_name: 'PAYPAL *XYZ',
    category_ids: [],
    updated_at: '2026-12-23T15:00:00+00:00',
  },
];

export const initializePreview: InitializePreview = {
  proposals: [
    {
      payee_key: 'target',
      display_name: 'Target',
      status: 'new',
      entry_id: null,
      current_category_ids: [],
      proposed_category_ids: [HOUSEHOLD],
      categorized_line_count: 5,
      has_splits: false,
    },
    {
      payee_key: 'whole foods',
      display_name: 'WHOLE FOODS',
      status: 'new',
      entry_id: null,
      current_category_ids: [],
      proposed_category_ids: [GROCERIES, HOUSEHOLD],
      categorized_line_count: 7,
      has_splits: true,
    },
    {
      payee_key: 'safeway',
      display_name: 'Safeway',
      status: 'changed',
      entry_id: 2,
      current_category_ids: [GROCERIES],
      proposed_category_ids: [HOUSEHOLD],
      categorized_line_count: 9,
      has_splits: false,
    },
  ],
  new_count: 2,
  changed_count: 1,
  unchanged_count: 4,
};

export const payees: PayeeChoice[] = [
  { payee_key: 'corner store', display_name: 'Corner Store', transaction_count: 4 },
  { payee_key: 'costco', display_name: 'COSTCO', transaction_count: 12 },
  { payee_key: 'safeway', display_name: 'Safeway', transaction_count: 9 },
];

/** `GET /api/payee-bulk`: by default a payee that gets one category for all. */
export function payeeBulkInfo(overrides: Partial<PayeeBulkInfo> = {}): PayeeBulkInfo {
  return {
    payee_key: 'corner store',
    display_name: 'Corner Store',
    kind: 'single_category',
    transaction_count: 4,
    split_transaction_count: 0,
    default_category_ids: [],
    covered: [{ transaction_id: 104, position: 3 }],
    covered_token: 'token-1',
    ...overrides,
  };
}
