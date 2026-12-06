import { Group, SegmentedControl } from '@mantine/core';
import type { MatrixQuery } from '../../api/queryKeys';
import { addMonths, currentYearMonth, monthLabel } from '../../lib/dates';
import { Stepper } from '../transactions/PeriodControl';
import { isAllPeriod, type SpendingPeriod } from './reportPeriod';

/** Month | Year | All, with ‹ › stepping for Month and Year (spending by category). */
export function SpendingPeriodControl({
  value,
  onChange,
}: {
  value: SpendingPeriod;
  onChange: (period: SpendingPeriod) => void;
}) {
  const mode = isAllPeriod(value) ? 'all' : value.month === undefined ? 'year' : 'month';
  return (
    <Group gap="sm">
      <SegmentedControl
        size="xs"
        aria-label="Report period"
        value={mode}
        data={[
          { value: 'month', label: 'Month' },
          { value: 'year', label: 'Year' },
          { value: 'all', label: 'All' },
        ]}
        onChange={(next) => {
          const now = currentYearMonth();
          if (next === 'all') onChange({ range: 'all' });
          else if (isAllPeriod(value)) {
            onChange(next === 'month' ? now : { year: now.year });
          } else if (next === 'month') {
            onChange({ year: value.year, month: value.year === now.year ? now.month : 12 });
          } else onChange({ year: value.year });
        }}
      />
      <SpendingStepper value={value} onChange={onChange} />
    </Group>
  );
}

function SpendingStepper({
  value,
  onChange,
}: {
  value: SpendingPeriod;
  onChange: (period: SpendingPeriod) => void;
}) {
  if (isAllPeriod(value)) return null;
  const { year, month } = value;
  if (month === undefined) {
    return (
      <Stepper
        name="year"
        label={String(year)}
        onStep={(delta) => onChange({ year: year + delta })}
      />
    );
  }
  return (
    <Stepper
      name="month"
      label={monthLabel({ year, month })}
      onStep={(delta) => onChange(addMonths({ year, month }, delta))}
    />
  );
}

/** Last 12 months | Year with ‹ › stepping (category by month). */
export function MatrixPeriodControl({
  value,
  onChange,
}: {
  value: MatrixQuery;
  onChange: (period: MatrixQuery) => void;
}) {
  return (
    <Group gap="sm">
      <SegmentedControl
        size="xs"
        aria-label="Report period"
        value={'year' in value ? 'year' : 'last12'}
        data={[
          { value: 'last12', label: 'Last 12 months' },
          { value: 'year', label: 'Year' },
        ]}
        onChange={(mode) =>
          onChange(mode === 'year' ? { year: currentYearMonth().year } : { range: 'last12' })
        }
      />
      {'year' in value && (
        <Stepper
          name="year"
          label={String(value.year)}
          onStep={(delta) => onChange({ year: value.year + delta })}
        />
      )}
    </Group>
  );
}
