import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { createQueryClient } from '../api/queryClient';
import { Providers } from '../app/Providers';

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

/**
 * Render with Mantine (test mode), a fresh query client (no retries) and a
 * data router at `route` (like the app, so navigation blocking works).
 */
export function renderWithProviders(ui: ReactElement, { route = '/' }: { route?: string } = {}) {
  const queryClient = createQueryClient({ retry: false });
  const user = userEvent.setup();
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            {ui}
            <LocationDisplay />
          </>
        ),
      },
    ],
    { initialEntries: [route] },
  );
  const utils = render(
    <Providers client={queryClient} env="test">
      <RouterProvider router={router} />
    </Providers>,
  );
  return { ...utils, user, queryClient, router };
}

/** The router's current path and query string. */
export function currentLocation(): string {
  return screen.getByTestId('location').textContent ?? '';
}

/** The query string of the current location as URLSearchParams. */
export function currentSearch(): URLSearchParams {
  return new URLSearchParams(currentLocation().split('?')[1] ?? '');
}
