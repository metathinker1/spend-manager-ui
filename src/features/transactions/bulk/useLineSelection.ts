import { useCallback, useMemo, useState } from 'react';
import type { TransactionRow } from '../../../api/client';
import { type LineKey, pruneSelection } from './lineSelection';

/**
 * Selected lines on the current page (FR-B1). Lines that leave the page
 * after a refetch drop out of the selection (B-UI7).
 */
export function useLineSelection(items: TransactionRow[]) {
  const [raw, setRaw] = useState<ReadonlySet<LineKey>>(new Set());
  const selected = useMemo(() => pruneSelection(raw, items), [raw, items]);

  const toggle = useCallback(
    (key: LineKey) =>
      setRaw((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [],
  );
  const setMany = useCallback(
    (keys: LineKey[], on: boolean) =>
      setRaw((current) => {
        const next = new Set(current);
        for (const key of keys) {
          if (on) next.add(key);
          else next.delete(key);
        }
        return next;
      }),
    [],
  );
  const clear = useCallback(() => setRaw((current) => (current.size ? new Set() : current)), []);

  return { selected, toggle, setMany, clear };
}

export type LineSelection = ReturnType<typeof useLineSelection>;
