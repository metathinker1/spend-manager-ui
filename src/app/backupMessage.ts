import type { BackupNowResult } from '../api/client';

/** The notification text for a backup outcome (unit 2 FD §3.6). */
export function backupMessage(result: BackupNowResult): { message: string; failed: boolean } {
  switch (result.status) {
    case 'created':
      return { message: `Backup created: ${result.file ?? ''}`.trim(), failed: false };
    case 'skipped_unchanged':
      return {
        message: result.file
          ? `No changes since the last backup (${result.file})`
          : 'No changes since the last backup',
        failed: false,
      };
    case 'disabled':
      return { message: "Backups aren't configured for this environment", failed: false };
    case 'failed':
      return { message: `Backup failed: ${result.detail ?? 'unknown error'}`, failed: true };
  }
}
