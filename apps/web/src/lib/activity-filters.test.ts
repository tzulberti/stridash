import { describe, expect, it } from 'vitest';
import { distanceSearchPath } from './activity-filters';

describe('distanceSearchPath', () => {
  it('preserves an explicit date range and opens date/type/distance rows', () => {
    const path = distanceSearchPath({
      type: 'RUN',
      from: '2026-01-01',
      to: '2026-12-19',
      minM: 10_000,
      maxM: 10_100,
    });
    const params = new URLSearchParams(path.split('?')[1]);
    expect(path.startsWith('/search?')).toBe(true);
    expect(params.get('from')).toBe('2026-01-01');
    expect(params.get('to')).toBe('2026-12-19');
    expect(params.get('types')).toBe('RUN');
    expect(params.get('dminM')).toBe('10000');
    expect(params.get('dmaxM')).toBe('10100');
    expect(params.get('show')).toBe('date,types,distance');
    expect(params.get('range')).toBeNull();
  });

  it('marks an empty date range as all instead of falling back to 1y', () => {
    const path = distanceSearchPath({
      type: 'RUN',
      from: '',
      to: '',
      minM: 5_000,
      maxM: 5_100,
    });
    const params = new URLSearchParams(path.split('?')[1]);
    expect(params.get('from')).toBeNull();
    expect(params.get('to')).toBeNull();
    expect(params.get('range')).toBe('all');
  });
});
