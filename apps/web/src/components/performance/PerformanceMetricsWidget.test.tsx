import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ActivityPerformancePoint } from '@stridash/types';
import { setLang } from '../../lib/i18n/index';
import { PerformanceMetricsWidget } from './PerformanceMetricsWidget';

const basePoint = {
  type: 'RUN',
  aerobicTeMessage: null,
  anaerobicTeMessage: null,
  trainingStatus: null,
} as const;

const points: ActivityPerformancePoint[] = [
  {
    ...basePoint,
    startTime: '2026-12-01T08:00:00.000Z',
    trainingLoad: 88,
    vo2max: 49.3,
  },
  {
    ...basePoint,
    startTime: '2026-12-03T08:00:00.000Z',
    trainingLoad: 122,
    vo2max: 50.4,
  },
  {
    ...basePoint,
    startTime: '2026-12-05T08:00:00.000Z',
    trainingLoad: null,
    vo2max: 0,
  },
];

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

describe('PerformanceMetricsWidget', () => {
  it('renders training load and VO2 max line charts with recorded values', () => {
    const { container } = render(
      <PerformanceMetricsWidget points={points} from="2026-12-01" to="2026-12-31" />,
    );

    expect(screen.getByRole('heading', { name: 'Training load & VO2 max' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Training load' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Vo2 max' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Training load by activity' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Vo2 max by activity' })).toBeTruthy();
    // one circle per valid point on each chart; the null load and zero VO2 max
    // placeholder are not plotted
    expect(container.querySelectorAll('svg circle')).toHaveLength(4);
  });

  it('renders only the metric that has recorded values', () => {
    render(
      <PerformanceMetricsWidget
        points={[
          { ...basePoint, startTime: '2026-12-01T08:00:00.000Z', trainingLoad: 88, vo2max: null },
          { ...basePoint, startTime: '2026-12-03T08:00:00.000Z', trainingLoad: 122, vo2max: 0 },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Training load' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Training load by activity' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Vo2 max' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Vo2 max by activity' })).toBeNull();
  });

  it('renders nothing when no activity recorded either metric', () => {
    const { container } = render(
      <PerformanceMetricsWidget
        points={[
          { ...basePoint, startTime: '2026-12-01T08:00:00.000Z', trainingLoad: 0, vo2max: 0 },
          { ...basePoint, startTime: '2026-12-03T08:00:00.000Z', trainingLoad: null, vo2max: null },
        ]}
      />,
    );

    expect(container.childElementCount).toBe(0);
  });
});
