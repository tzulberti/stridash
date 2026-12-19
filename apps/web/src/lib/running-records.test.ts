import { describe, expect, it } from 'vitest';
import type { ActivityDistancePoint } from '@stridash/types';
import { findRunningRecords, readRecordTimeRange } from './running-records';

const point = (
  overrides: Partial<ActivityDistancePoint> & Pick<ActivityDistancePoint, 'id' | 'headline'>,
): ActivityDistancePoint => ({
  type: 'RUN',
  startTime: '2026-01-01T08:00:00.000Z',
  distanceM: 5_050,
  durationS: 1_500,
  ...overrides,
});

describe('findRunningRecords', () => {
  it('finds the fastest RUN duration in each standard distance bucket', () => {
    const records = findRunningRecords([
      point({
        id: 'slow',
        headline: 'Slow 5k',
        durationS: 1_700,
        startTime: '2026-01-01T08:00:00Z',
      }),
      point({
        id: 'fast',
        headline: 'Fast 5k',
        durationS: 1_500,
        startTime: '2026-02-01T08:00:00Z',
      }),
      point({ id: '10k', headline: '10k run', distanceM: 10_050, durationS: 3_000 }),
      point({ id: '15k', headline: '15k run', distanceM: 15_100, durationS: 4_500 }),
      point({ id: 'half', headline: 'Half', distanceM: 21_200, durationS: 5_400 }),
      point({ id: 'full', headline: 'Full', distanceM: 42_500, durationS: 10_800 }),
      point({ id: 'ride', headline: 'Fast ride', type: 'RIDE', distanceM: 5_050, durationS: 500 }),
      point({ id: '30k', headline: '30k run', distanceM: 30_000, durationS: 6_000 }),
      point({ id: 'other', headline: '3k run', distanceM: 3_000, durationS: 700 }),
    ]);
    expect(records['5k']?.id).toBe('fast');
    expect(records['10k']?.id).toBe('10k');
    expect(records['15k']?.id).toBe('15k');
    expect(records.half?.id).toBe('half');
    expect(records.marathon?.id).toBe('full');
  });

  it('keeps the earlier activity on equal times and skips incomplete rows', () => {
    const records = findRunningRecords([
      point({
        id: 'later',
        headline: 'Later',
        durationS: 1_500,
        startTime: '2026-03-01T08:00:00Z',
      }),
      point({
        id: 'earlier',
        headline: 'Earlier',
        durationS: 1_500,
        startTime: '2026-01-01T08:00:00Z',
      }),
      { type: 'RUN', startTime: '2026-01-01T08:00:00Z', distanceM: 10_000, durationS: 1_000 },
      point({ id: 'null', headline: 'No distance', distanceM: null, durationS: 500 }),
    ]);
    expect(records['5k']?.id).toBe('earlier');
    expect(records['10k']).toBeNull();
  });
});

describe('readRecordTimeRange', () => {
  it('defaults a fresh load to 1y, supports explicit all and custom bounds', () => {
    const now = new Date();
    const fresh = readRecordTimeRange('');
    expect(fresh.to).toBe(now.toISOString().slice(0, 10));
    expect(readRecordTimeRange('?range=all')).toEqual({ from: '', to: '' });
    expect(readRecordTimeRange('?from=2026-02-01&to=2026-03-01')).toEqual({
      from: '2026-02-01',
      to: '2026-03-01',
    });
  });
});
