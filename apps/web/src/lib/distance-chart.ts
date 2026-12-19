import type { ActivityDistancePoint } from '@stridash/types';

export type DistanceGrouping = 'day' | 'week' | 'month';

export interface GroupedDistance {
  /** UTC start of the day/week/month bucket (Monday for weeks). */
  timeMs: number;
  distanceM: number;
}

const DAY_MS = 86_400_000;

/** UTC start of the grouping period containing `timeMs`. */
export function distanceBucketStart(timeMs: number, grouping: DistanceGrouping): number {
  const d = new Date(timeMs);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (grouping === 'day') return dayStart;
  if (grouping === 'week') {
    const daysSinceMonday = (d.getUTCDay() + 6) % 7;
    return dayStart - daysSinceMonday * DAY_MS;
  }
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

/** Sum distance per day, ISO-style Monday week or calendar month. */
export function groupDistancePoints(
  points: readonly ActivityDistancePoint[],
  grouping: DistanceGrouping,
): GroupedDistance[] {
  const buckets = new Map<number, number>();
  for (const point of points) {
    if (point.distanceM === null || !Number.isFinite(point.distanceM)) continue;
    const timeMs = Date.parse(point.startTime);
    if (!Number.isFinite(timeMs)) continue;
    const key = distanceBucketStart(timeMs, grouping);
    buckets.set(key, (buckets.get(key) ?? 0) + point.distanceM);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([timeMs, distanceM]) => ({ timeMs, distanceM }));
}
