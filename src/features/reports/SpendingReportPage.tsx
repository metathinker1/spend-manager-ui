import { Anchor, Box, Loader, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { BarChart } from '@mantine/charts';
import type { MouseEvent, ReactNode } from 'react';
import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Category, SpendingByCategoryReport } from '../../api/client';
import { useCategories, useCategoryByMonth, useSpendingByCategory } from '../../api/hooks';
import { QueryErrorPanel } from '../../app/QueryErrorPanel';
import { monthLabel } from '../../lib/dates';
import { formatCents } from '../../lib/money';
import {
  categoryDrillDownUrl,
  periodRange,
  spendingCategoryIds,
  totalDrillDownUrl,
} from './drillDown';
import { SpendingPeriodControl } from './ReportPeriodControl';
import {
  isAllPeriod,
  lineChartQuery,
  parseSelection,
  parseSpendingPeriod,
  sameSelection,
  type SpendingPeriod,
  type SpendingSelection,
  spendingSearch,
  TOTAL,
} from './reportPeriod';
import { percentOfTotal, spendingByCategoryCsv, spendingByCategoryFileName } from './reportCsv';
import { ReportHeader } from './ReportHeader';
import { SpendingLineChart } from './SpendingLineChart';

function periodName(period: SpendingPeriod): string {
  if (isAllPeriod(period)) return 'any period';
  const { year, month } = period;
  return month === undefined ? String(year) : monthLabel({ year, month });
}

/** An id that is not a spending category (unknown, income, Transfer) shows Total (U4). */
function validSelection(selection: SpendingSelection, categories?: Category[]): SpendingSelection {
  if (selection.kind === 'total' || selection.categoryId === null || !categories) return selection;
  return spendingCategoryIds(categories).includes(selection.categoryId) ? selection : TOTAL;
}

/** Spending by category for a month, a year or all history (FD §3.7; 2026-12-05 FD). */
export default function SpendingReportPage() {
  const [search, setSearch] = useSearchParams();
  const period = useMemo(() => parseSpendingPeriod(search), [search]);
  const report = useSpendingByCategory(period);
  const categories = useCategories();
  const selection = useMemo(
    () => validSelection(parseSelection(search), categories.data),
    [search, categories.data],
  );
  const line = lineChartQuery(period);
  const matrix = useCategoryByMonth(line.query);
  const data = report.data;
  const select = (next: SpendingSelection) => {
    const toggled = sameSelection(next, selection) && next.kind === 'category' ? TOTAL : next;
    setSearch(spendingSearch(period, toggled));
  };

  return (
    <Stack gap="md">
      <ReportHeader
        title="Spending by category"
        control={
          <SpendingPeriodControl
            value={period}
            onChange={(next) => setSearch(spendingSearch(next, parseSelection(search)))}
          />
        }
        csv={
          data?.rows.length
            ? {
                fileName: spendingByCategoryFileName(data),
                build: () => spendingByCategoryCsv(data),
              }
            : null
        }
      />
      {matrix.isError ? (
        <QueryErrorPanel error={matrix.error} onRetry={() => void matrix.refetch()} />
      ) : (
        <SpendingLineChart
          report={matrix.data}
          selection={selection}
          markedKey={line.marked}
          categories={categories.data}
          stale={matrix.isPlaceholderData}
        />
      )}
      {report.isError ? (
        <QueryErrorPanel error={report.error} onRetry={() => void report.refetch()} />
      ) : !data ? (
        <Loader aria-label="Loading report" />
      ) : data.rows.length === 0 ? (
        <Text data-testid="report-empty">No spending in {periodName(period)}.</Text>
      ) : (
        <Box style={{ opacity: report.isPlaceholderData ? 0.5 : 1 }}>
          <Stack gap="lg">
            <SpendingTable
              report={data}
              categories={categories.data}
              selection={selection}
              onSelect={select}
            />
            <SpendingChart report={data} />
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

/** Keeps a drill-down link click from also selecting the row (S2). */
const stop = (event: MouseEvent) => event.stopPropagation();

export function SpendingTable({
  report,
  categories,
  selection = TOTAL,
  onSelect,
}: {
  report: SpendingByCategoryReport;
  categories?: Category[];
  selection?: SpendingSelection;
  onSelect?: (selection: SpendingSelection) => void;
}) {
  const range = periodRange(report.period);
  const lines = report.rows.reduce((sum, row) => sum + row.line_count, 0);
  const percent = (cents: number) => {
    const value = percentOfTotal(cents, report.total_cents);
    return value && `${value}%`;
  };
  return (
    <Table.ScrollContainer minWidth={480}>
      <Table striped data-testid="spending-table">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Category</Table.Th>
            <Table.Th ta="right">Spending</Table.Th>
            <Table.Th ta="right">% of total</Table.Th>
            <Table.Th ta="right">Lines</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {report.rows.map((row) => {
            const rowSelection: SpendingSelection = {
              kind: 'category',
              categoryId: row.category_id,
            };
            return (
              <SelectableRow
                key={row.category_id ?? 'uncategorized'}
                selected={sameSelection(rowSelection, selection)}
                onSelect={onSelect && (() => onSelect(rowSelection))}
                label={row.category_name}
                dimmed={row.category_id === null}
              >
                <Table.Td ta="right">
                  <Anchor
                    component={Link}
                    to={categoryDrillDownUrl(row.category_id, range)}
                    title={`Show the ${row.category_name} transactions`}
                    onClick={stop}
                  >
                    {formatCents(row.spending_cents)}
                  </Anchor>
                </Table.Td>
                <Table.Td ta="right">{percent(row.spending_cents)}</Table.Td>
                <Table.Td ta="right">{row.line_count}</Table.Td>
              </SelectableRow>
            );
          })}
        </Table.Tbody>
        <Table.Tfoot>
          <SelectableRow
            selected={selection.kind === 'total'}
            onSelect={onSelect && (() => onSelect(TOTAL))}
            label="Total"
            bold
          >
            <Table.Td ta="right">
              {categories ? (
                <Anchor
                  component={Link}
                  to={totalDrillDownUrl(categories, range)}
                  title="Show all spending transactions"
                  fw={700}
                  onClick={stop}
                >
                  {formatCents(report.total_cents)}
                </Anchor>
              ) : (
                formatCents(report.total_cents)
              )}
            </Table.Td>
            <Table.Td ta="right">{percent(report.total_cents)}</Table.Td>
            <Table.Td ta="right">{lines}</Table.Td>
          </SelectableRow>
        </Table.Tfoot>
      </Table>
    </Table.ScrollContainer>
  );
}

/**
 * A row that selects what the line chart shows (S1, S3). The first cell is a
 * button so the row can be selected from the keyboard (NFR-3).
 */
function SelectableRow({
  selected,
  onSelect,
  label,
  dimmed,
  bold,
  children,
}: {
  selected: boolean;
  onSelect?: () => void;
  label: string;
  dimmed?: boolean;
  bold?: boolean;
  children: ReactNode;
}) {
  return (
    <Table.Tr
      fw={bold ? 700 : undefined}
      onClick={onSelect}
      data-selected={selected || undefined}
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      style={onSelect ? { cursor: 'pointer' } : undefined}
    >
      <Table.Td c={dimmed ? 'dimmed' : undefined}>
        {onSelect ? (
          <UnstyledButton
            fz="sm"
            fw={bold ? 700 : undefined}
            c="inherit"
            aria-pressed={selected}
            title={`Show ${label} by month`}
            onClick={(event) => {
              event.stopPropagation();
              onSelect();
            }}
          >
            {label}
          </UnstyledButton>
        ) : (
          label
        )}
      </Table.Td>
      {children}
    </Table.Tr>
  );
}

function SpendingChart({ report }: { report: SpendingByCategoryReport }) {
  const navigate = useNavigate();
  const range = periodRange(report.period);
  // Two series so the Uncategorized bar can have a neutral colour; each row
  // has a value in only one of them.
  const data = report.rows.map((row) => ({
    category: row.category_name,
    spending: row.category_id === null ? 0 : row.spending_cents / 100,
    uncategorized: row.category_id === null ? row.spending_cents / 100 : 0,
  }));
  const label = (value: unknown) =>
    typeof value === 'number' && value !== 0 ? formatCents(Math.round(value * 100)) : '';
  return (
    <BarChart
      h={Math.max(160, report.rows.length * 30 + 40)}
      data={data}
      dataKey="category"
      orientation="vertical"
      type="stacked"
      series={[
        { name: 'spending', label: 'Spending', color: 'blue.6' },
        { name: 'uncategorized', label: 'Uncategorized', color: 'gray.6' },
      ]}
      valueFormatter={(value) => formatCents(Math.round(value * 100))}
      yAxisProps={{ width: 180 }}
      gridAxis="x"
      barProps={{
        cursor: 'pointer',
        label: { position: 'right', formatter: label, fontSize: 11 },
        onClick: (_entry: unknown, index: number) => {
          const row = report.rows[index];
          if (row) void navigate(categoryDrillDownUrl(row.category_id, range));
        },
      }}
      aria-hidden
      data-testid="spending-bar-chart"
    />
  );
}
