#!/usr/bin/env node
// Compare two "Spending by category" CSV downloads, category by category.
//
//   node scripts/compare-spending.mjs [--csv] <before.csv> <after.csv>
//
// The change is after - before; the largest changes come first. The file format
// is the one written by spendingByCategoryCsv (src/features/reports/reportCsv.ts).
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

const USAGE = `Usage: node scripts/compare-spending.mjs [--csv] <before.csv> <after.csv>

Compares two CSV files downloaded from the Spending by category report.

  --csv       write the comparison as CSV instead of a table
  -h, --help  show this help`;

/** Split RFC 4180 text into rows of cells; blank lines are skipped. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || cell !== '') rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  if (quoted) throw new Error('unclosed quote');
  endRow();
  return rows;
}

/** Dollars to integer cents without floating point, e.g. `-12.30` → `-1230`. */
function parseCents(text) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new Error(`invalid amount "${text}"`);
  const [, sign, dollars, fraction = ''] = match;
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
  return sign && cents ? -cents : cents;
}

function formatCents(cents) {
  const abs = Math.abs(cents);
  const rest = String(abs % 100).padStart(2, '0');
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${rest}`;
}

/** Read a report into its total and a map of category name → cents. */
function readReport(path) {
  try {
    const [header, ...rows] = parseCsv(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
    if (header?.join(',') !== 'category,spending,percent,lines') {
      throw new Error('not a Spending by category CSV (expected category,spending,percent,lines)');
    }
    // Total is always the last row, so a category named "Total" is still a category.
    const last = rows.pop();
    if (last?.[0] !== 'Total')
      throw new Error('the last row is not "Total"; is the file complete?');

    const categories = new Map();
    for (const [name, spending = ''] of rows) {
      const category = name.replace(/^'(?=[=+\-@\t\r])/, ''); // undo the export's formula guard
      categories.set(category, (categories.get(category) ?? 0) + parseCents(spending));
    }
    return { categories, total: parseCents(last[1] ?? '') };
  } catch (error) {
    throw new Error(`${path}: ${error.message}`, { cause: error });
  }
}

function compareRow(category, before, after) {
  const b = before ?? 0;
  const a = after ?? 0;
  let note = '';
  if (before === undefined) note = 'only in after';
  else if (after === undefined) note = 'only in before';
  // As in the report, a percentage of a zero or negative amount has no meaning.
  const percent = b > 0 ? (((a - b) / b) * 100).toFixed(1) : '';
  return { category, before: b, after: a, change: a - b, percent, note };
}

function compareReports(before, after) {
  const names = new Set([...before.categories.keys(), ...after.categories.keys()]);
  const rows = [...names]
    .map((name) => compareRow(name, before.categories.get(name), after.categories.get(name)))
    .sort(
      (x, y) => Math.abs(y.change) - Math.abs(x.change) || x.category.localeCompare(y.category),
    );
  return [...rows, compareRow('Total', before.total, after.total)];
}

function toCsv(rows) {
  const quote = (text) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  const guard = (text) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
  const lines = rows.map((r) =>
    [
      quote(guard(r.category)),
      formatCents(r.before),
      formatCents(r.after),
      formatCents(r.change),
      r.percent,
      r.note,
    ].join(','),
  );
  return ['category,before,after,change,change_percent,note', ...lines].join('\r\n') + '\r\n';
}

function toTable(rows) {
  const signed = (text) => (/^-|^$|^0\.0+$/.test(text) ? text : `+${text}`);
  const cells = rows.map((r) => [
    r.category,
    formatCents(r.before),
    formatCents(r.after),
    signed(formatCents(r.change)),
    r.percent && `${signed(r.percent)}%`,
    r.note,
  ]);
  const header = ['Category', 'Before', 'After', 'Change', 'Change %', ''];
  const widths = header.map((h, i) => Math.max(h.length, ...cells.map((row) => row[i].length)));
  const line = (row) =>
    row
      .map((c, i) => (i === 0 || i === 5 ? c.padEnd(widths[i]) : c.padStart(widths[i])))
      .join('  ')
      .trimEnd();
  const rule = '-'.repeat(line(header).length);
  return [line(header), rule, ...cells.slice(0, -1).map(line), rule, line(cells.at(-1))].join('\n');
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { csv: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) {
    console.log(USAGE);
  } else {
    if (positionals.length !== 2) throw new Error(`expected two CSV files\n\n${USAGE}`);
    const [beforePath, afterPath] = positionals;
    const rows = compareReports(readReport(beforePath), readReport(afterPath));
    if (values.csv) process.stdout.write(toCsv(rows));
    else {
      console.log(`Before: ${basename(beforePath)}\nAfter:  ${basename(afterPath)}\n`);
      console.log(toTable(rows));
    }
  }
} catch (error) {
  console.error(`compare-spending: ${error.message}`);
  process.exitCode = 1;
}
