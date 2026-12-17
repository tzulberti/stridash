import { useCallback, useMemo, useState } from 'react';

/** Datadog-style category legend selection:
 * - all visible → click isolates that one
 * - partial selection → click toggles additions/removals
 * - removing the last selected one restores all
 * A selection containing categories no longer in the data falls back to all. */
export function useSeriesVisibility(categories: readonly string[]) {
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const categoriesKey = categories.join('\u0000');

  const active = useMemo(() => {
    if (!selected) return null;
    const present = new Set([...selected].filter((category) => categories.includes(category)));
    if (present.size === 0 || present.size === categories.length) return null;
    return present;
    // categoriesKey captures membership changes without depending on a new array identity
  }, [selected, categoriesKey]);

  const toggle = useCallback(
    (category: string): void => {
      setSelected((prev) => {
        const present = prev
          ? new Set([...prev].filter((item) => categories.includes(item)))
          : null;
        if (!present || present.size === 0 || present.size === categories.length) {
          return new Set([category]);
        }
        const next = new Set(present);
        if (next.has(category)) {
          next.delete(category);
          return next.size > 0 ? next : null;
        }
        next.add(category);
        return next.size === categories.length ? null : next;
      });
    },
    [categories],
  );

  const isVisible = useCallback(
    (category: string): boolean => !active || active.has(category),
    [active],
  );

  return { active, isVisible, toggle };
}
