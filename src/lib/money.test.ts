import { formatCents, formatCentsPlain, parseAmountToCents } from './money';

describe('formatCents', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [-1200, '-$12.00'],
    [123456, '$1,234.56'],
    [-123456789, '-$1,234,567.89'],
  ])('%i → %s', (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });
});

describe('formatCentsPlain', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [-1250, '12.50'],
    [123456789, '1234567.89'],
  ])('%i → %s', (cents, text) => {
    expect(formatCentsPlain(cents)).toBe(text);
  });
});

describe('parseAmountToCents', () => {
  it.each([
    ['12.50', 1250],
    ['12.5', 1250],
    ['12', 1200],
    ['12.', 1200],
    ['.5', 50],
    ['  $0.01 ', 1],
    ['$ 7', 700],
    ['1,234.5', 123450],
    ['1,234,567', 123456700],
    ['100000000', 10_000_000_000],
  ])('%j → %i', (text, cents) => {
    expect(parseAmountToCents(text)).toBe(cents);
  });

  it.each([
    [''],
    ['   '],
    ['.'],
    ['$'],
    ['0'],
    ['0.00'],
    ['-5'],
    ['+5'],
    ['1.234'],
    ['12,34'],
    ['1,2345'],
    ['abc'],
    ['1e3'],
    ['100000000.01'],
  ])('%j → null', (text) => {
    expect(parseAmountToCents(text)).toBeNull();
  });
});
