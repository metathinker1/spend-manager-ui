import { TextInput } from '@mantine/core';
import classes from './EditableTransactionRows.module.css';

interface Props {
  /** The text as typed: a positive amount such as `12.50`. */
  value: string;
  onChange: (value: string) => void;
  /** Accessible name, e.g. "Amount of split 2". */
  label: string;
  error?: string;
  disabled?: boolean;
  'data-testid'?: string;
  'data-focus-id'?: string;
}

/**
 * Amount as text (not a number input), so the exact text is kept and parsed
 * to cents without floating point (NFR Design).
 */
export function AmountInput({ value, onChange, label, error, disabled, ...rest }: Props) {
  return (
    <TextInput
      {...rest}
      aria-label={label}
      size="xs"
      leftSection="$"
      leftSectionWidth={22}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      disabled={disabled}
      classNames={{ input: classes.amountInput }}
    />
  );
}
