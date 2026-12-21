import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ActivityPerformancePoint } from '@stridash/types';
import { setLocale } from '../../lib/format';
import { setLang } from '../../lib/i18n/index';
import { TrainingEffectScatterWidget } from './TrainingEffectScatterWidget';

const basePoint = {
  aerobicTeMessage: null,
  anaerobicTeMessage: null,
  trainingStatus: null,
} as const;

const points: ActivityPerformancePoint[] = [
  {
    ...basePoint,
    type: 'RUN',
    startTime: '2026-12-01T08:00:00.000Z',
    aerobicTe: 3.6,
    anaerobicTe: 1.2,
  },
  {
    ...basePoint,
    type: 'RIDE',
    startTime: '2026-12-02T08:00:00.000Z',
    aerobicTe: 4.2,
    anaerobicTe: 2.5,
  },
  {
    ...basePoint,
    type: 'RUN',
    startTime: '2026-12-03T08:00:00.000Z',
    aerobicTe: null,
    anaerobicTe: 1,
  },
  {
    ...basePoint,
    type: 'SWIM',
    startTime: '2026-12-04T08:00:00.000Z',
    aerobicTe: 2.1,
    anaerobicTe: null,
  },
];

beforeEach(() => {
  setLang('en');
  setLocale('en');
});
afterEach(() => cleanup());

describe('TrainingEffectScatterWidget', () => {
  it('plots activities with both values and filters them by activity type', () => {
    const { container } = render(<TrainingEffectScatterWidget points={points} />);

    expect(
      screen.getByRole('heading', { name: 'Aerobic vs anaerobic training effect' }),
    ).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Aerobic vs anaerobic training effect' })).toBeTruthy();
    expect(container.querySelectorAll('.scatter-point')).toHaveLength(2);
    expect(screen.getByText('Aerobic TE')).toBeTruthy();
    expect(screen.getByText('Anaerobic TE')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /run/i }));
    expect(container.querySelectorAll('.scatter-point')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /run/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /ride/i }).getAttribute('aria-pressed')).toBe(
      'false',
    );

    fireEvent.click(screen.getByRole('button', { name: /run/i }));
    expect(container.querySelectorAll('.scatter-point')).toHaveLength(2);
  });

  it('shows a tooltip with the activity date, type and both values on hover', () => {
    const { container } = render(<TrainingEffectScatterWidget points={points} />);
    const svg = screen.getByRole('img', { name: 'Aerobic vs anaerobic training effect' });
    svg.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 900,
        bottom: 340,
        width: 900,
        height: 340,
        toJSON: () => ({}),
      }) as DOMRect;

    // 3.6 aerobic / 1.2 anaerobic in the fixed 0–5 plot domain
    fireEvent.mouseMove(svg, { clientX: 650.16, clientY: 222.72 });

    const tip = container.querySelector('.chart-tip')?.parentElement;
    expect(tip).toBeTruthy();
    expect(tip?.textContent).toContain('Dec 1, 2026');
    expect(tip?.textContent).toContain('run');
    expect(tip?.textContent).toContain('Aerobic TE: 3.6');
    expect(tip?.textContent).toContain('Anaerobic TE: 1.2');
    expect(container.querySelectorAll('.scatter-point.hover')).toHaveLength(1);

    fireEvent.mouseLeave(svg);
    expect(container.querySelector('.chart-tip')).toBeNull();
  });

  it('renders nothing when no activity has both values', () => {
    const { container } = render(
      <TrainingEffectScatterWidget
        points={[
          {
            ...basePoint,
            type: 'RUN',
            startTime: '2026-12-01T08:00:00.000Z',
            aerobicTe: 3.6,
            anaerobicTe: null,
          },
          {
            ...basePoint,
            type: 'RIDE',
            startTime: '2026-12-02T08:00:00.000Z',
            aerobicTe: null,
            anaerobicTe: 1.2,
          },
        ]}
      />,
    );

    expect(container.childElementCount).toBe(0);
  });
});
