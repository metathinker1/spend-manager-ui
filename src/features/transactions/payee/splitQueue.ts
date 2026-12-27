// Which covered transaction comes next (bulk-categorize-by-payee unit 2 FD §3,
// rules O1–O3 and M4). Positions come from the service, so they stay right
// when saved transactions leave the list. Pure functions.
import type { PayeeBulkInfo } from '../../../api/client';
import { PAGE_SIZE } from '../filterUrl';

export type Covered = PayeeBulkInfo['covered'][number];

export const pageOf = (position: number) => Math.floor(position / PAGE_SIZE) + 1;
export const firstPosition = (page: number) => (page - 1) * PAGE_SIZE;

/** The first transaction at or after `from` that wasn't skipped, else the first earlier one. */
export function nextCovered(
  covered: readonly Covered[],
  skipped: ReadonlySet<number>,
  from: number,
): Covered | undefined {
  const left = covered.filter((c) => !skipped.has(c.transaction_id));
  return left.find((c) => c.position >= from) ?? left[0];
}

export function coveredOnPage(covered: readonly Covered[], page: number): Covered[] {
  return covered.filter((c) => pageOf(c.position) === page);
}

/** The closest page with covered transactions, a later one when two are as close. */
export function nearestPage(covered: readonly Covered[], page: number): number | undefined {
  const pages = [...new Set(covered.map((c) => pageOf(c.position)))];
  pages.sort((a, b) => Math.abs(a - page) - Math.abs(b - page) || b - a);
  return pages[0];
}
