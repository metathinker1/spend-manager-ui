import { LineChart } from '@mantine/charts';
import { Box, Loader, Stack, Text, Title } from '@mantine/core';
import type { Category, CategoryByMonthReport } from '../../api/client';
import { formatCents } from '../../lib/money';
import type { SpendingSelection } from './reportPeriod';
import { lineSeries, lineTitle } from './spendingLineData';

interface Props {
  report?: CategoryByMonthReport;
  selection: SpendingSelection;
  /** `YYYY-MM` to mark (Month periods). */
  markedKey?: string;
  categories?: Category[];
  /** Previous period's data shown while the next one loads (S10). */
  stale?: boolean;
}

/** Monthly spending for the selected category or the total (2026-12-05 FD §4). */
export function SpendingLineChart({ report, selection, markedKey, categories, stale }: Props) {
  const title = lineTitle(selection, report, categories);
  if (!report) return <Loader size="sm" aria-label="Loading monthly spending" />;
  const series = lineSeries(report, selection, markedKey);
  const uncategorized = selection.kind === 'category' && selection.categoryId === null;
  const average = formatCents(series.averageCents);
  return (
    <Stack gap={4} data-testid="spending-line-chart" aria-label={title} role="figure">
      <Title order={4}>{title}</Title>
      {series.hasLines ? (
        <Box style={{ opacity: stale ? 0.5 : 1 }}>
          <Text size="xs" c="dimmed" data-testid="spending-line-average">
            Average {average} per month
          </Text>
          <LineChart
            h={260}
            data={series.points}
            dataKey="month"
            series={[
              { name: 'spending', label: 'Spending', color: uncategorized ? 'gray.6' : 'blue.6' },
            ]}
            curveType="linear"
            connectNulls={false}
            withDots
            valueFormatter={(value) => formatCents(Math.round(value * 100))}
            yAxisProps={{ width: 80 }}
            referenceLines={[
              {
                y: series.averageCents / 100,
                color: 'gray.6',
                strokeDasharray: '5 5',
                label: `Avg ${average}`,
                labelPosition: 'insideTopRight',
              },
              ...(series.markedMonth
                ? [{ x: series.markedMonth, color: 'orange.6', label: series.markedMonth }]
                : []),
            ]}
            aria-hidden
          />
        </Box>
      ) : (
        <Text size="sm" c="dimmed" data-testid="spending-line-empty">
          No spending in these months.
        </Text>
      )}
    </Stack>
  );
}
