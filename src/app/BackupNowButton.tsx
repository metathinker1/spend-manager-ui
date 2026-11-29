import { Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { ApiError } from '../api/client';
import { useBackupNow } from '../api/hooks';
import { backupMessage } from './backupMessage';

const NOTIFICATION_ID = 'backup-now';

function show({ message, failed }: { message: string; failed: boolean }) {
  notifications.hide(NOTIFICATION_ID);
  notifications.show({
    id: NOTIFICATION_ID,
    message,
    color: failed ? 'red' : undefined,
    autoClose: failed ? 10_000 : 5_000,
    'data-testid': 'backup-notification',
  });
}

/** Header button: back up the database now (FR-K1). */
export function BackupNowButton() {
  const backup = useBackupNow();
  return (
    <Button
      size="compact-sm"
      variant="default"
      loading={backup.isPending}
      onClick={() =>
        backup.mutate(undefined, {
          onSuccess: (result) => show(backupMessage(result)),
          onError: (error) =>
            show({
              message: `Backup failed: ${error instanceof ApiError ? error.detail : String(error)}`,
              failed: true,
            }),
        })
      }
    >
      Back up now
    </Button>
  );
}
