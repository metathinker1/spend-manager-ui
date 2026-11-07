import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { BackupNowResult } from '../api/client';
import { renderWithProviders } from '../test/render';
import { server } from '../test/server';
import { BackupNowButton } from './BackupNowButton';
import { backupMessage } from './backupMessage';

describe('backupMessage', () => {
  it.each<[BackupNowResult, string, boolean]>([
    [{ status: 'created', file: 'a.db' }, 'Backup created: a.db', false],
    [
      { status: 'skipped_unchanged', file: 'a.db' },
      'No changes since the last backup (a.db)',
      false,
    ],
    [{ status: 'skipped_unchanged' }, 'No changes since the last backup', false],
    [{ status: 'disabled' }, "Backups aren't configured for this environment", false],
    [{ status: 'failed', detail: 'disk full' }, 'Backup failed: disk full', true],
    [{ status: 'failed' }, 'Backup failed: unknown error', true],
  ])('%j', (result, message, failed) => {
    expect(backupMessage(result)).toEqual({ message, failed });
  });
});

describe('BackupNowButton', () => {
  it('backs up and reports the file', async () => {
    let calls = 0;
    server.use(
      http.post('*/api/backups', () => {
        calls += 1;
        return HttpResponse.json({ status: 'created', file: 'spend_manager_development_1.db' });
      }),
    );
    const { user } = renderWithProviders(<BackupNowButton />);

    await user.click(screen.getByRole('button', { name: 'Back up now' }));

    expect(
      await screen.findByText('Backup created: spend_manager_development_1.db'),
    ).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('reports a failed backup', async () => {
    server.use(
      http.post('*/api/backups', () =>
        HttpResponse.json({ status: 'failed', detail: 'disk full' }),
      ),
    );
    const { user } = renderWithProviders(<BackupNowButton />);

    await user.click(screen.getByRole('button', { name: 'Back up now' }));

    expect(await screen.findByText('Backup failed: disk full')).toBeInTheDocument();
  });

  it('reports an HTTP error', async () => {
    server.use(
      http.post('*/api/backups', () =>
        HttpResponse.json({ detail: 'database is missing' }, { status: 503 }),
      ),
    );
    const { user } = renderWithProviders(<BackupNowButton />);

    await user.click(screen.getByRole('button', { name: 'Back up now' }));

    expect(await screen.findByText('Backup failed: database is missing')).toBeInTheDocument();
  });

  it("can't be clicked twice while running", async () => {
    let release: () => void = () => {};
    server.use(
      http.post('*/api/backups', async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({ status: 'disabled' });
      }),
    );
    const { user } = renderWithProviders(<BackupNowButton />);
    const button = screen.getByRole('button', { name: 'Back up now' });

    await user.click(button);
    expect(button).toBeDisabled();
    release();

    expect(
      await screen.findByText("Backups aren't configured for this environment"),
    ).toBeInTheDocument();
    expect(button).toBeEnabled();
  });
});
