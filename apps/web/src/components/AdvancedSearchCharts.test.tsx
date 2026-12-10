import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AdvancedSearchCharts } from './AdvancedSearchCharts';
import { setLang } from '../lib/i18n/index';
import { setLocale, setUnit } from '../lib/format';

const points = [
  { type: 'RIDE' as const, startTime: '2026-01-10T08:00:00.000Z', distanceM: 10_000 },
  { type: 'RIDE' as const, startTime: '2026-02-10T08:00:00.000Z', distanceM: 20_000 },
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
  it('keeps the full applied date range on both charts', () => {
    const { container } = render(
      <AdvancedSearchCharts points={points} from="2026-01-01" to="2026-12-10" />,
    );

    expect(screen.getByRole('img', { name: 'Distance per activity' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumulative distance' })).toBeTruthy();
    expect(container.textContent).toContain("Dec '26");
  });
});
