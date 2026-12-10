import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { BarChart } from './BarChart';
import { setLang } from '../lib/i18n/index';
import { setLocale, setUnit } from '../lib/format';

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
});

afterEach(() => {
  cleanup();
});

describe('BarChart', () => {
  it('renders one bar per activity, including a single-point series', () => {
    const { container, rerender } = render(
      <BarChart
        points={[{ x: Date.parse('2026-12-01T08:00:00Z'), y: 10 }]}
        color="#30a46c"
        label="km"
        ariaLabel="Distance per activity"
      />,
    );

    expect(screen.getByRole('img', { name: 'Distance per activity' })).toBeTruthy();
    expect(container.querySelectorAll('.chart-bar')).toHaveLength(1);

    rerender(
      <BarChart
        points={[
          { x: Date.parse('2026-12-01T08:00:00Z'), y: 10 },
          { x: Date.parse('2026-12-02T08:00:00Z'), y: 7.5 },
        ]}
        color="#30a46c"
        label="km"
        ariaLabel="Distance per activity"
      />,
    );
    expect(container.querySelectorAll('.chart-bar')).toHaveLength(2);
  });
});
