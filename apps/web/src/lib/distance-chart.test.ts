import { describe, expect, it } from 'vitest';
import type { ActivityDistancePoint } from '@stridash/types';
import { distanceBucketStart, groupDistancePoints } from './distance-chart';

const point = (startTime: string, distanceM: number | null): ActivityDistancePoint => ({
  type: 'RUN',
  startTime,
  distanceM,
});

const points = [
  point('2026-01-05T08:00:00Z', 5_000), // Monday
  point('2026-01-06T08:00:00Z', 3_000), // Tuesday, same week
  point('2026-02-10T08:00:00Z', 10_000),
  point('2026-02-11T08:00:00Z', 2_000), // same week + month as Feb 10
  point('2026-02-17T08:00:00Z', 7_000), // next week, same month
  point('2026-03-03T08:00:00Z', 4_000),
  point('2026-03-04T08:00:00Z', null),
];

describe('distance chart grouping', () => {
  it('uses UTC day, Monday week and month starts', () => {
    const jan6 = Date.parse('2026-01-06T23:30:00Z');
    expect(distanceBucketStart(jan6, 'day')).toBe(Date.parse('2026-01-06T00:00:00Z'));
    expect(distanceBucketStart(jan6, 'week')).toBe(Date.parse('2026-01-05T00:00:00Z'));
    expect(distanceBucketStart(jan6, 'month')).toBe(Date.parse('2026-01-01T00:00:00Z'));
  });

  it('sums activities per day, week and month while ignoring null distances', () => {
    expect(groupDistancePoints(points, 'day')).toEqual([
      { timeMs: Date.parse('2026-01-05T00:00:00Z'), distanceM: 5_000 },
      { timeMs: Date.parse('2026-01-06T00:00:00Z'), distanceM: 3_000 },
      { timeMs: Date.parse('2026-02-10T00:00:00Z'), distanceM: 10_000 },
      { timeMs: Date.parse('2026-02-11T00:00:00Z'), distanceM: 2_000 },
      { timeMs: Date.parse('2026-02-17T00:00:00Z'), distanceM: 7_000 },
      { timeMs: Date.parse('2026-03-03T00:00:00Z'), distanceM: 4_000 },
    ]);
    expect(groupDistancePoints(points, 'week')).toEqual([
      { timeMs: Date.parse('2026-01-05T00:00:00Z'), distanceM: 8_000 },
      { timeMs: Date.parse('2026-02-09T00:00:00Z'), distanceM: 12_000 },
      { timeMs: Date.parse('2026-02-16T00:00:00Z'), distanceM: 7_000 },
      { timeMs: Date.parse('2026-03-02T00:00:00Z'), distanceM: 4_000 },
    ]);
    expect(groupDistancePoints(points, 'month')).toEqual([
      { timeMs: Date.parse('2026-01-01T00:00:00Z'), distanceM: 8_000 },
      { timeMs: Date.parse('2026-02-01T00:00:00Z'), distanceM: 19_000 },
      { timeMs: Date.parse('2026-03-01T00:00:00Z'), distanceM: 4_000 },
    ]);
  });
});
