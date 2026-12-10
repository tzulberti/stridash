import { describe, expect, it } from 'vitest';
import {
  activeDatePreset,
  DASHBOARD_DATE_PRESETS,
  datePresetRange,
  SEARCH_DATE_PRESETS,
} from './date-presets';

const NOW = Date.UTC(2026, 11, 10, 12); // 2026-12-10

describe('date presets', () => {
  it('uses calendar month/year starts for 1m and 1y', () => {
    expect(datePresetRange('1m', NOW)).toEqual({ from: '2026-12-01', to: '2026-12-10' });
    expect(datePresetRange('1y', NOW)).toEqual({ from: '2026-01-01', to: '2026-12-10' });
    expect(datePresetRange('7d', NOW)).toEqual({ from: '2026-12-03', to: '2026-12-10' });
  });

  it('matches preset bounds and distinguishes all/custom ranges', () => {
    expect(activeDatePreset('', '', SEARCH_DATE_PRESETS, NOW)).toBeNull();
    expect(activeDatePreset('2026-12-01', '2026-12-10', SEARCH_DATE_PRESETS, NOW)).toBe('1m');
    expect(activeDatePreset('2026-01-01', '2026-12-10', DASHBOARD_DATE_PRESETS, NOW)).toBe('1y');
    expect(activeDatePreset('2026-11-01', '2026-12-10', SEARCH_DATE_PRESETS, NOW)).toBeUndefined();
  });
});
