/** Quick date-range presets shared by the dashboard and advanced search. */
export type DatePresetId = '7d' | '1m' | '90d' | '1y';

export const DASHBOARD_DATE_PRESETS: DatePresetId[] = ['7d', '1m', '90d', '1y'];
export const SEARCH_DATE_PRESETS: DatePresetId[] = ['7d', '1m', '1y'];

const DAY_MS = 86_400_000;

export function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function datePresetRange(
  preset: DatePresetId,
  now = Date.now(),
): { from: string; to: string } {
  const to = isoDay(now);
  if (preset === '7d') return { from: isoDay(now - 7 * DAY_MS), to };
  if (preset === '90d') return { from: isoDay(now - 90 * DAY_MS), to };
  if (preset === '1m') {
    const d = new Date(now);
    return { from: isoDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)), to };
  }
  const d = new Date(now);
  return { from: isoDay(Date.UTC(d.getUTCFullYear(), 0, 1)), to };
}

/** null = no bounds ("all"), undefined = a custom range. */
export function activeDatePreset(
  from: string,
  to: string,
  presets: readonly DatePresetId[],
  now = Date.now(),
): DatePresetId | null | undefined {
  if (!from && !to) return null;
  if (to !== isoDay(now)) return undefined;
  for (const preset of presets) {
    if (from === datePresetRange(preset, now).from) return preset;
  }
  return undefined;
}
