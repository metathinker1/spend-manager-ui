import { notifications } from '@mantine/notifications';

/** "Category 'X' renamed" and the like; red for a failure (unit 5 FD §3.2). */
export function notifyCatalog(message: string, failed = false) {
  notifications.show({
    autoClose: failed ? 8_000 : 4_000,
    color: failed ? 'red' : undefined,
    'data-testid': failed ? 'catalog-error' : 'catalog-notification',
    message,
  });
}
