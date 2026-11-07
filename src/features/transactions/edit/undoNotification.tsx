// "Saved COSTCO · Undo" and the undo outcome (unit 2 Functional Design §3.5).
import { Button, Group, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';

/** One undo notification at a time: a newer save replaces it (NFR Design). */
export const UNDO_NOTIFICATION_ID = 'undo-last-save';
const UNDO_RESULT_ID = 'undo-result';

/** `text` is e.g. "Saved COSTCO" or "Categorized 3 lines". */
export function showSaved({ text, onUndo }: { text: string; onUndo: () => void }) {
  notifications.hide(UNDO_NOTIFICATION_ID);
  notifications.show({
    id: UNDO_NOTIFICATION_ID,
    autoClose: 10_000,
    'data-testid': 'saved-notification',
    message: (
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Text size="sm">{text}</Text>
        <Button
          size="compact-sm"
          variant="light"
          onClick={() => {
            notifications.hide(UNDO_NOTIFICATION_ID);
            onUndo();
          }}
        >
          Undo
        </Button>
      </Group>
    ),
  });
}

export function showUndoResult(result: { ok: true } | { ok: false; detail: string }) {
  notifications.hide(UNDO_RESULT_ID);
  notifications.show({
    id: UNDO_RESULT_ID,
    autoClose: result.ok ? 4_000 : 8_000,
    color: result.ok ? undefined : 'red',
    'data-testid': 'undo-notification',
    message: result.ok ? 'Undone' : `Can't undo: ${result.detail}`,
  });
}
