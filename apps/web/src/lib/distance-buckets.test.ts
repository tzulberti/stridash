import { describe, expect, it } from 'vitest';
import type { ActivityDistancePoint } from '@stridash/types';
import { classifyDistance, countDistanceBuckets, DISTANCE_BUCKET_RANGES } from './distance-buckets';

describe('classifyDistance', () => {
  it('uses the fixed 5/10/15 km, half marathon and marathon windows', () => {
    expect(classifyDistance(5_000)).toBe('5k');
    expect(classifyDistance(5_100)).toBe('5k');
    expect(classifyDistance(5_101)).toBe('other');
    expect(classifyDistance(10_000)).toBe('10k');
    expect(classifyDistance(10_100)).toBe('10k');
    expect(classifyDistance(10_101)).toBe('other');
    expect(classifyDistance(15_000)).toBe('15k');
    expect(classifyDistance(15_200)).toBe('15k');
    expect(classifyDistance(15_201)).toBe('other');
    expect(classifyDistance(21_100)).toBe('half');
    expect(classifyDistance(21_300)).toBe('half');
    expect(classifyDistance(21_301)).toBe('overHalf');
    expect(classifyDistance(41_999)).toBe('overHalf');
    expect(classifyDistance(42_000)).toBe('marathon');
    expect(classifyDistance(43_000)).toBe('marathon');
    expect(classifyDistance(43_001)).toBe('other');
    expect(classifyDistance(4_999)).toBe('other');
    expect(classifyDistance(null)).toBe('other');
  });

  it('exposes the inclusive filter ranges used for drill-down links', () => {
    expect(DISTANCE_BUCKET_RANGES['5k']).toEqual({ minM: 5_000, maxM: 5_100 });
    expect(DISTANCE_BUCKET_RANGES['10k']).toEqual({ minM: 10_000, maxM: 10_100 });
    expect(DISTANCE_BUCKET_RANGES['15k']).toEqual({ minM: 15_000, maxM: 15_200 });
    expect(DISTANCE_BUCKET_RANGES.half).toEqual({ minM: 21_100, maxM: 21_300 });
    expect(DISTANCE_BUCKET_RANGES.overHalf).toEqual({ minM: 21_300, maxM: 42_000 });
    expect(DISTANCE_BUCKET_RANGES.marathon).toEqual({ minM: 42_000, maxM: 43_000 });
  });
});

describe('countDistanceBuckets', () => {
  it('counts only the selected type and maps unknown distances to other', () => {
    const points: ActivityDistancePoint[] = [
      { type: 'RUN', startTime: '2026-01-01T00:00:00Z', distanceM: 5_050 },
      { type: 'RUN', startTime: '2026-01-02T00:00:00Z', distanceM: 10_050 },
      { type: 'RUN', startTime: '2026-01-03T00:00:00Z', distanceM: null },
      { type: 'RIDE', startTime: '2026-01-04T00:00:00Z', distanceM: 10_050 },
    ];
    expect(countDistanceBuckets(points, 'RUN')).toEqual({
      '5k': 1,
      '10k': 1,
      '15k': 0,
      half: 0,
      overHalf: 0,
      marathon: 0,
      other: 1,
    });
    expect(countDistanceBuckets(points, 'RIDE')['10k']).toBe(1);
  });
});
