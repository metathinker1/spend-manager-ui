// Apply a category to the selected lines (unit 3 plan, rules B-UI4–B-UI6).
import { useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { useCallback, useState } from 'react';
import { ApiError, type TransactionRow, UNREACHABLE } from '../../../api/client';
import { invalidateAfterEdit, useBulkCategorize } from '../../../api/hooks';
import { showSaved } from '../edit/undoNotification';
import { type LineKey, MAX_BULK_LINES, toBulkCategorize, TOO_MANY_LINES } from './lineSelection';

export const BULK_UNREACHABLE = `${UNREACHABLE}. Try Apply again.`;
export const NOTHING_TO_CHANGE = 'Nothing to change: the lines already have that category';

const linesText = (n: number) => `${n} line${n === 1 ? '' : 's'}`;

interface Options {
  items: TransactionRow[];
  selected: ReadonlySet<LineKey>;
  clear: () => void;
  undo: (changeSetId: number) => Promise<void>;
}

export function useBulkApply({ items, selected, clear, undo }: Options) {
  const queryClient = useQueryClient();
  const { mutateAsync, isPending } = useBulkCategorize();
  const [message, setMessage] = useState<string>();

  const apply = useCallback(
    async (categoryId: number | null) => {
      const body = toBulkCategorize(selected, items, categoryId);
      if (body.lines.length > MAX_BULK_LINES) {
        setMessage(TOO_MANY_LINES);
        return;
      }
      setMessage(undefined);
      try {
        const result = await mutateAsync(body);
        await invalidateAfterEdit(queryClient);
        clear();
        if (result.change_set_id === null) {
          notifications.show({ message: NOTHING_TO_CHANGE, autoClose: 5_000 });
        } else {
          const changeSetId = result.change_set_id;
          showSaved({
            text: `Categorized ${linesText(result.updated_lines)}`,
            onUndo: () => void undo(changeSetId),
          });
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) {
          setMessage(BULK_UNREACHABLE);
          return;
        }
        setMessage(error instanceof ApiError ? error.detail : String(error));
        // Fresh versions, so Apply again works after a conflict.
        if (error instanceof ApiError && error.status === 409) {
          await invalidateAfterEdit(queryClient);
        }
      }
    },
    [clear, items, mutateAsync, queryClient, selected, undo],
  );

  return { apply, busy: isPending, message, dismiss: () => setMessage(undefined) };
}
