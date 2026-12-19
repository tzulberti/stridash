import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AdvancedSearchCharts } from './AdvancedSearchCharts';
import { setLang } from '../lib/i18n/index';
import { setLocale, setUnit } from '../lib/format';

const points = [
  { type: 'RIDE' as const, startTime: '2026-01-05T08:00:00.000Z', distanceM: 10_000 },
  { type: 'RIDE' as const, startTime: '2026-01-06T08:00:00.000Z', distanceM: 5_000 },
  { type: 'RIDE' as const, startTime: '2026-02-10T08:00:00.000Z', distanceM: 20_000 },
  { type: 'RIDE' as const, startTime: '2026-02-17T08:00:00.000Z', distanceM: 7_000 },
  { type: 'RIDE' as const, startTime: '2026-03-03T08:00:00.000Z', distanceM: 4_000 },
];

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
});

afterEach(() => {
  cleanup();
});

describe('AdvancedSearchCharts', () => {
  it('keeps the applied date range and groups distance by day, week or month', () => {
    const { container } = render(
      <AdvancedSearchCharts points={points} from="2026-01-01" to="2026-12-10" />,
    );

    expect(screen.getByRole('img', { name: 'Distance per day' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumulative distance' })).toBeTruthy();
    expect(container.querySelectorAll('.chart-bar')).toHaveLength(5);
    expect(container.textContent).toContain("Dec '26");

    const grouping = screen.getByLabelText('Group by');
    fireEvent.change(grouping, { target: { value: 'week' } });
    expect(screen.getByRole('img', { name: 'Distance per week' })).toBeTruthy();
    expect(container.querySelectorAll('.chart-bar')).toHaveLength(4);

    fireEvent.change(grouping, { target: { value: 'month' } });
    const monthChart = screen.getByRole('img', { name: 'Distance per month' });
    expect(monthChart).toBeTruthy();
    expect(container.querySelectorAll('.chart-bar')).toHaveLength(3);
    const bars = monthChart.querySelectorAll('.chart-bar');
    for (const [index, label] of ['Jan 2026', 'Feb 2026', 'Mar 2026'].entries()) {
      const labelEl = [...monthChart.querySelectorAll('text')].find(
        (el) => el.textContent === label,
      );
      expect(labelEl).toBeTruthy();
      const bar = bars[index]!;
      const barCenter = Number(bar.getAttribute('x')) + Number(bar.getAttribute('width')) / 2;
      expect(Number(labelEl!.getAttribute('x'))).toBeCloseTo(barCenter, 5);
    }
  });
});
