import { useEffect, useMemo, useReducer, useState } from 'react';

/**
 * Props for a Mantine combobox whose closed list isn't kept in the page.
 *
 * Many rows can be open at once, and a kept list costs an element or more per
 * option in every field. Mantine learns the list's id only once the list is
 * drawn, so the input is drawn once more after opening; otherwise its
 * `aria-expanded` stays false while the list is open (Escape in a row and
 * screen readers rely on it).
 */
export function useLazyDropdown() {
  const [opened, setOpened] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (opened) redraw();
  }, [opened]);
  return useMemo(
    () => ({
      keepMounted: false,
      handlers: {
        onDropdownOpen: () => setOpened(true),
        onDropdownClose: () => setOpened(false),
      },
    }),
    [],
  );
}
