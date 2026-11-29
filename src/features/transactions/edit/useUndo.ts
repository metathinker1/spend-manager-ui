// Undo of a change set from the "Saved … · Undo" notification (FR-V5),
// shared by row saves and bulk categorize.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { ApiError } from '../../../api/client';
import { invalidateAfterEdit, useUndoChangeSet } from '../../../api/hooks';
import { showUndoResult } from './undoNotification';

/** `undo(changeSetId)`: undo on the service, refresh, report; then `onUndone`. */
export function useUndo(onUndone?: () => void) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUndoChangeSet();
  const onUndoneRef = useRef(onUndone);
  useEffect(() => {
    onUndoneRef.current = onUndone;
  }, [onUndone]);

  return useCallback(
    async (changeSetId: number) => {
      try {
        await mutateAsync(changeSetId);
        await invalidateAfterEdit(queryClient);
        showUndoResult({ ok: true });
        onUndoneRef.current?.();
      } catch (error) {
        const detail = error instanceof ApiError ? error.detail : String(error);
        showUndoResult({ ok: false, detail });
      }
    },
    [mutateAsync, queryClient],
  );
}
