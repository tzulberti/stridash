import type { Activity } from '@stridash/types';

/** Data columns shared by the dashboard and advanced-search activity tables. */
export type ActivitySortKey =
  | 'startTime'
  | 'type'
  | 'provider'
  | 'workout'
  | 'distance'
  | 'duration'
  | 'avgSpeed'
  | 'avgHr'
  | 'avgPower';

export type ActivitySortDirection = 'asc' | 'desc';

export interface ActivitySortState {
  key: ActivitySortKey;
  direction: ActivitySortDirection;
}

export const DEFAULT_ACTIVITY_SORT: ActivitySortState = {
  key: 'startTime',
  direction: 'desc',
};

export function nextActivitySort(
  current: ActivitySortState,
  key: ActivitySortKey,
): ActivitySortState {
  if (current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  }
  return { key, direction: key === 'startTime' ? 'desc' : 'asc' };
}

function sortValue(activity: Activity, key: ActivitySortKey): number | string | null {
  switch (key) {
    case 'startTime':
      return Date.parse(activity.startTime);
    case 'type':
      return activity.type;
    case 'provider':
      return (activity.providers ?? []).join(', ').toLowerCase() || null;
    case 'workout':
      return activity.workoutName ?? null;
    case 'distance':
      return activity.distanceM;
    case 'duration':
      return activity.durationS;
    case 'avgSpeed':
      return activity.avgSpeedMs;
    case 'avgHr':
      return activity.avgHr;
    case 'avgPower':
      return activity.avgPowerW;
  }
}

/** Stable enough for tables: missing values stay last in both directions. */
export function sortActivities<T extends Activity>(
  activities: readonly T[],
  sort: ActivitySortState,
): T[] {
  return [...activities].sort((a, b) => {
    const av = sortValue(a, sort.key);
    const bv = sortValue(b, sort.key);
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp =
      typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv));
    return sort.direction === 'asc' ? cmp : -cmp;
  });
}
