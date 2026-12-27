# spend-manager-ui

Browser UI for Spend Manager. It shows the transaction list and expense
reports, lets you edit transactions and splits in place, and starts imports
from MoneyWell. All data comes from
[spend-manager-service](../spend-manager-service) (**v0.4.0 or newer, database
schema v3**), which is the only process that opens the Spend Manager database.
Edits are made only here: MoneyWell is used for imports only.

Built with AI-DLC. The requirements and design are in Google Drive under
`AI-DLC → spend-manager-ui` (`2026-10-31-spend-manager-ui` for the first
release, `2026-11-03-transactions-inline-edit` for editing).

## Screens

| Route               | Screen                                                                                                                                                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/transactions`     | Transaction list: one row per transaction, expandable splits, filters (period, accounts, categories incl. Uncategorized, payees, show transfers, search), bulk update of one payee, matching-line summary, paging, CSV export. Filters live in the URL, so any view can be bookmarked. |
| `/reports/spending` | Spending by category for a month, a year or all history (`?range=all`): monthly line chart, table, bar chart, CSV.                                                                                                                                                                     |
| `/reports/matrix`   | Category by month for a calendar year or the last 12 months: table, stacked chart, CSV.                                                                                                                                                                                                |
| `/categories`       | Categories & Tags: create, rename, hide/unhide and delete categories; rename and delete tags. `?tab=tags` opens the Tags tab.                                                                                                                                                          |
| `/payees`           | Payees: default categories per payee — initialize them from your transactions, add a payee, edit or delete its defaults. Search and kind filter live in the URL (`?q=&kind=`).                                                                                                         |
| `/import`           | Pick a MoneyWell snapshot, confirm (the dialog names the environment), see counts, warnings, backup status and how many lines payee defaults categorized.                                                                                                                              |

**Spending line chart:** click a row of the Spending table (or press Enter on
its category name) to chart that category month by month; click it again, or
click Total, to chart total spending. The selection is kept in the URL
(`?category=12`, `?category=uncategorized`) and survives period changes. A
year shows its 12 months, All shows every month from the first transaction, and
a month shows the 12 months ending with it (marked). Months with no lines are
gaps; the dashed line is the monthly average (gaps count as zero). The
Spending amounts still open the transaction list.

Every report value links to the transaction list filtered to exactly the lines
behind it. The list total equals the report value with the sign flipped: reports
show spending as a positive number, and the list shows signed amounts.

**Transfers:** lines in the category named `Transfer` are hidden in the list
unless "Show transfers" is on, and they are always left out of the reports.

## Categories & Tags

- **Categories** are listed Expense then Income with the number of lines using
  each; the number links to those lines (all dates). Hidden categories appear
  with "Show hidden"; they stay assignable everywhere and show "(hidden)" in
  pickers. The type (Expense / Income) is chosen when a category is created.
- **Delete** is only possible for a category no line uses; otherwise move its
  lines first (bulk categorize helps). Renaming a category to or from
  `Transfer` changes what the list hides by default and what the reports leave
  out; the dialog warns about it.
- **Tags** can be renamed or deleted (deleting removes the tag from every line).
  A MoneyWell re-import may bring renamed or deleted tags back.
- Category and tag changes refresh the list and the reports; they can't be
  undone.

## Payees

Default categories are stored per **payee**, matched on a normalized form of
the payee text (lower-case, without `*` reference codes, digits or most
punctuation), so `AMAZON PRIME*B94J7` and `Amazon Prime*Q1` are one payee. The
service owns this rule; the Add payee dialog shows the result as you type
("Matches payees like: `amazon prime`").

- **Kinds**: _Single_ (one category — applied on import), _Multiple_ (stored
  only), _None_ (no default).
- **Initialize from transactions** previews defaults computed from your lines:
  payees with split transactions get all their categories, others their most
  common one (at least 3 categorized lines; hidden categories ignored). New
  payees start selected, changes to existing ones start unselected; Apply
  writes only what is selected, so your edits are never overwritten unless you
  choose to.
- **Add payee / Edit**: pick the categories (hidden categories aren't offered,
  except one the payee already has). A name that matches a stored payee or has
  no letters can't be added.
- **On import**, a new uncategorized, non-split transaction gets its payee's
  default when the payee has a single default; the import result shows how
  many lines that categorized. Existing lines are never changed.
- Deleting a category removes it from every payee. Changes have no history or
  undo.

Requires spend-manager-service with schema v4 (`spend-manager-db migrate`).

## Updating one payee in bulk

The **Payees** filter groups payee texts the way the Payees page does. With
exactly **one** payee chosen, a panel above the list updates its uncategorized
transactions that match **all** current filters, on every page. Transactions
that already have a category or splits are never changed. The service decides
which update a payee gets: from 10% split transactions on, prefilled splits;
otherwise one category for all.

- **One category for all**: the field starts with the payee's only default
  category. With several defaults it starts empty and lists them first. _Save
  as this payee's default_ also stores the choice, replacing any other
  defaults; Undo reverts the transactions but not the default. If the
  transactions changed meanwhile, nothing is saved and the new count is shown.
- **Prefilled splits**: _Open splits_ opens transactions with one split per
  default category, by name, without amounts. Fill in the ones you need; the
  others are dropped. If you use only one split, the transaction gets that
  category instead (its memo and tags move to the transaction). A payee
  without defaults needs them set on the Payees page first.
  - **One at a time**: Save or Skip goes on to the next transaction, also on
    another page.
  - **Multi-transaction**: all of the page's transactions are open. _Save all_
    saves those whose amounts add up, with one Undo; the others stay open.
- **Keyboard**: Enter goes to the next amount. Once the amounts add up, it
  saves (one at a time) or goes to the next transaction (Multi-transaction).
  Ctrl/⌘+Enter saves, Escape closes.
- While splits are open, other rows can't be edited or selected. Leaving with
  entered amounts asks first.

## Editing transactions

- **Open**: click any cell of a row (the clicked field gets focus), or tab to
  the row's ✎ button and press Enter. Clicking a split opens its transaction
  with that split's field focused. One row is edited at a time.
- **Fields**: payee, memo, category and tags of a transaction; category, memo,
  tags and amount of each split. Date, account and the transaction amount come from
  MoneyWell and can't be changed.
- **New category**: the last option of a row's category picker, _+ New
  category…_, creates one without leaving the edit (Income for a deposit,
  Expense otherwise; the typed text becomes the name) and selects it.
- **Splits**: _Split transaction_ turns an ordinary row into two lines (the
  current category with the full amount, plus an empty line); _+ Add split_
  adds a line holding whatever is still unassigned; 🗑 removes a line (the last
  one stays). Amounts are typed without a sign: a new line takes the
  transaction's direction, an existing line keeps its own (lines marked
  _refund_ go the other way, as MoneyWell allows). Save is enabled when the
  splits add up to the transaction amount ("Remaining $0.00").
- **Tags**: the Tags column shows each line's tags (a split transaction shows
  its own; its splits show theirs). In edit mode, type to pick an existing tag
  from the suggestions, or type a new name and press Enter or `,`. A new tag is
  marked "(new)" with a dashed border and only exists once you Save; Cancel
  creates nothing. Names are trimmed, up to 50 characters, at most 20 per line;
  a name that matches an existing tag in another case uses that tag, and
  duplicates are ignored. Backspace in an empty Tags field removes the last tag.
- **Keyboard**: Tab / Shift+Tab move between fields, Enter in a text field
  saves, Ctrl/⌘+Enter saves from anywhere in the row, Escape closes an open
  list first and otherwise cancels. In Tags, Enter adds the typed tag instead
  of saving; Ctrl/⌘+Enter adds it and saves.
- **Saving**: the list (and the reports) refresh from the service; a row that
  no longer matches the filter disappears. "Saved COSTCO · Undo" stays for 10
  seconds; Undo reverts that save on the service.
- **Unsaved changes**: switching rows, changing filters or pages, leaving the
  screen or closing the tab asks first (Save / Discard / Keep editing).
- **Conflicts**: each row carries a version. If it was changed elsewhere (e.g.
  another tab) since the edit started, Save is refused with "This transaction
  was changed elsewhere"; _Reload_ restarts the edit from the latest values.

**Bulk categorize**: tick the checkboxes of ordinary rows and of visible
split lines (expand a split transaction to pick its lines; split parents have
no checkbox), or use the header checkbox for every visible line on the page.
The bar above the list shows how many lines are selected; pick a category (or
Uncategorized) and press **Apply**. All lines change together in one save (at
most 200), with the same version check and **Undo** as a row save. If a row
changed elsewhere, nothing is saved, the list refreshes and Apply can be
pressed again. The selection clears after Apply or Undo and on page or filter
changes; it isn't available while a row is being edited.

Tags are kept by Spend Manager only. A later MoneyWell re-import doesn't know
about tags renamed or deleted here and may bring the original names back (an
accepted limitation of this release).

**Back up now** in the header asks the service to back up the database
immediately (it skips the copy when nothing changed since the last backup).

## Requirements

- Node.js ≥ 22.12 and npm
- spend-manager-service v0.4.0+ running on `http://127.0.0.1:8000`, with its
  database migrated to schema v3 (`uv run spend-manager-db migrate`, add
  `--env production` for production; see the service README)

## Setup

```bash
npm ci
```

## Running (two processes)

```bash
# 1. the service (in spend-manager-service)
uv run uvicorn spend_manager.main:app                                  # development database
SPEND_MANAGER_ENV=production uv run uvicorn spend_manager.main:app     # production database

# 2. the UI (here)
npm run dev        # http://localhost:5173
```

The header shows which environment the service is using. The Vite dev server
listens on `localhost` only and forwards `/api`, `/health` and `/imports` to
the service, so the browser sees a single origin and the service needs no CORS.
To use another service address, set `SPEND_MANAGER_API_URL`, e.g.
`SPEND_MANAGER_API_URL=http://127.0.0.1:8001 npm run dev`.

## Scripts

| Script                               | Does                                                  |
| ------------------------------------ | ----------------------------------------------------- |
| `npm run dev`                        | Dev server with the API proxy                         |
| `npm run build`                      | Type check (`tsc -b`) + production build into `dist/` |
| `npm run preview`                    | Serve `dist/` with the same proxy (`localhost:4173`)  |
| `npm run lint`                       | ESLint, no warnings allowed                           |
| `npm run format` / `format:check`    | Prettier                                              |
| `npm test` / `npm run test:coverage` | Vitest (coverage must stay ≥ 80% of lines)            |
| `npm run generate:api`               | Regenerate the API types (see below)                  |

## API types

`src/api/schema.d.ts` is generated from the service's OpenAPI spec and
committed, so the UI builds without the service. Regenerate it whenever the
service API changes. A change that breaks the UI then shows up as a
compile error.

```bash
npm run generate:api                                         # from the running service
npm run generate:api -- --from-service ../spend-manager-service   # from the service code, no server
```

## Project layout

```text
src/
  api/        schema.d.ts (generated), client.ts, hooks.ts, queryKeys.ts, queryClient.ts
  app/        AppShell, HealthGate, NotFound, error panel and boundary, Providers, BackupNowButton
  features/
    transactions/  page, filters, period control, table, summary, pager, filterUrl.ts, period.ts
      edit/        rowDraft.ts (editing rules), useRowEdit.ts (state machine and save),
                   EditableTransactionRows, CategorySelect, AmountInput,
                   UnsavedChangesModal, undoNotification, useUndo.ts
      bulk/        lineSelection.ts (selection rules), useLineSelection.ts, useBulkApply.ts, BulkBar
      payee/       PayeeBulkPanel, prefilledSplits.ts and splitQueue.ts (rules), useSplitRun.ts,
                   usePayeeCategorize.ts, PrefilledRows, SplitRunBar, DiscardDraftsModal
      tags/        TagList (read mode), TagEditor (edit mode)
    catalog/       Categories & Tags page, tables, dialogs, catalogRules.ts
    payees/        Payees page, table, add/edit dialog, initialize panel, payeeRules.ts
    reports/       spending and matrix pages, period controls, drillDown.ts, reportCsv.ts
    import/        page, snapshot list, confirmation dialog, result
  lib/        money.ts, csv.ts, dates.ts
  test/       setup, MSW handlers, synthetic fixtures, render helper
```

Stack: Vite, React, TypeScript (strict), Mantine (components and charts),
TanStack Query, React Router (data router, for the unsaved-changes guard),
openapi-fetch. Money is handled as integer cents throughout: typed amounts are
parsed from text to cents, and floating point is used only to display them.

## Testing

Tests sit next to the code (`*.test.ts(x)`) and run with Vitest, React Testing
Library and jsdom. HTTP is mocked at the network layer with MSW, using
synthetic data only (`src/test/fixtures.ts`), and a request with no mock fails
the test. No real financial data is in this repository.

## Out of scope (this release)

Changing a transaction's date, account or amount; turning a split transaction
back into an ordinary one; rules, income reports, LAN access or login,
end-to-end browser tests; selecting lines across pages; bulk memo or tag
edits; merging categories or tags; undo for category and tag changes.
