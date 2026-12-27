// One category for every covered transaction of a payee (bulk-categorize-by-payee
// unit 2 FD §3, rules C4 and C5).
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { ApiError, type PayeeBulkInfo, UNREACHABLE } from '../../../api/client';
import { invalidateAfterEdit, usePayeeBulkCategorize } from '../../../api/hooks';
import { showSaved } from '../edit/undoNotification';
import { apiFilter, type TransactionFilter } from '../filterUrl';

export const PAYEE_UNREACHABLE = `${UNREACHABLE}. Try again.`;

export const transactionsText = (n: number) =>
  `${n.toLocaleString('en-US')} transaction${n === 1 ? '' : 's'}`;

interface Options {
  filter: TransactionFilter;
  info: PayeeBulkInfo;
  undo: (changeSetId: number) => Promise<void>;
}

export function usePayeeCategorize({ filter, info, undo }: Options) {
  const queryClient = useQueryClient();
  const { mutateAsync } = usePayeeBulkCategorize();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  const apply = useCallback(
    async (categoryId: number, saveAsDefault: boolean) => {
      setBusy(true);
      setMessage(undefined);
      try {
        const result = await mutateAsync({
          filter: {
            ...apiFilter(filter),
            uncategorized: filter.uncategorized,
            include_transfers: filter.includeTransfers,
          },
          category_id: categoryId,
          covered_token: info.covered_token,
          save_as_default: saveAsDefault,
        });
        await invalidateAfterEdit(queryClient);
        showSaved({
          text: `Categorized ${transactionsText(result.updated_transactions)}`,
          onUndo: () => void undo(result.change_set_id),
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) setMessage(PAYEE_UNREACHABLE);
        else setMessage(error instanceof ApiError ? error.detail : String(error));
        // C5: show the new count; nothing is applied until the button is pressed again.
        if (error instanceof ApiError && error.status === 409) {
          await invalidateAfterEdit(queryClient);
        }
      } finally {
        setBusy(false);
      }
    },
    [filter, info.covered_token, mutateAsync, queryClient, undo],
  );

  return { apply, busy, message };
}
