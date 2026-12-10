import { describe, expect, it } from 'vitest';
import type { Activity } from '@stridash/types';
import { DEFAULT_ACTIVITY_SORT, nextActivitySort, sortActivities } from './activity-sort';

const activities = [
  {
    id: 'a1',
    startTime: '2026-12-01T08:00:00.000Z',
    type: 'RUN',
    distanceM: 10_000,
    durationS: 3_600,
    avgHr: 150,
    workoutName: null,
    providers: ['GARMIN'],
  },
  {
    id: 'a2',
    startTime: '2026-12-03T08:00:00.000Z',
    type: 'RIDE',
    distanceM: 30_000,
    durationS: 5_400,
    avgHr: 130,
    workoutName: 'Tempo',
    providers: ['ZWIFT'],
  },
  {
    id: 'a3',
    startTime: '2026-12-02T08:00:00.000Z',
    type: 'RIDE',
    distanceM: null,
    durationS: 1_800,
    avgHr: null,
    workoutName: 'Easy',
    providers: ['GARMIN', 'ZWIFT'],
  },
] as unknown as Activity[];

describe('activity sorting', () => {
  it('sorts by date descending by default and toggles directions', () => {
    expect(
      sortActivities(activities, DEFAULT_ACTIVITY_SORT).map((activity) => activity.id),
    ).toEqual(['a2', 'a3', 'a1']);
    expect(nextActivitySort(DEFAULT_ACTIVITY_SORT, 'startTime')).toEqual({
      key: 'startTime',
      direction: 'asc',
    });
  });

  it('sorts numeric and text columns and keeps missing values last', () => {
    expect(
      sortActivities(activities, { key: 'distance', direction: 'asc' }).map((a) => a.id),
    ).toEqual(['a1', 'a2', 'a3']);
    expect(
      sortActivities(activities, { key: 'provider', direction: 'asc' }).map((a) => a.id),
    ).toEqual(['a1', 'a3', 'a2']);
    expect(
      sortActivities(activities, { key: 'avgHr', direction: 'desc' }).map((a) => a.id),
    ).toEqual(['a1', 'a2', 'a3']);
  });
});
