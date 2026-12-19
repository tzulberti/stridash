import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ActivityDistancePoint, ActivityTypeSummary } from '@stridash/types';
import { ActivityTypeSummaryWidget } from './ActivityTypeSummaryWidget';
import { setLang } from '../../lib/i18n/index';

const summary: ActivityTypeSummary[] = [
  { type: 'RUN', count: 8, distanceM: 120_000, durationS: 28_800 },
  { type: 'RIDE', count: 1, distanceM: 10_050, durationS: 1_800 },
];

const points: ActivityDistancePoint[] = [
  { type: 'RUN', startTime: '2026-01-01T00:00:00Z', distanceM: 5_050 },
  { type: 'RUN', startTime: '2026-01-02T00:00:00Z', distanceM: 10_050 },
  { type: 'RUN', startTime: '2026-01-03T00:00:00Z', distanceM: 15_100 },
  { type: 'RUN', startTime: '2026-01-04T00:00:00Z', distanceM: 21_200 },
  { type: 'RUN', startTime: '2026-01-05T00:00:00Z', distanceM: 30_000 },
  { type: 'RUN', startTime: '2026-02-01T00:00:00Z', distanceM: 42_500 },
  { type: 'RUN', startTime: '2026-02-02T00:00:00Z', distanceM: 4_000 },
  { type: 'RUN', startTime: '2026-02-03T00:00:00Z', distanceM: null },
  { type: 'RIDE', startTime: '2026-02-04T00:00:00Z', distanceM: 10_050 },
];

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

function countCells(): string[] {
  const table = screen.getByRole('table', { name: /Distance breakdown/i });
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[1]?.textContent ?? '');
}

describe('ActivityTypeSummaryWidget', () => {
  it('shows the distance breakdown when a type row is clicked and toggles it', () => {
    const onDistanceClick = vi.fn();
    render(
      <ActivityTypeSummaryWidget
        summary={summary}
        points={points}
        onDistanceClick={onDistanceClick}
      />,
    );

    const summaryTable = screen.getByRole('table', { name: 'Summary by type' });
    expect(within(summaryTable).getByRole('button', { name: /run/i })).toBeTruthy();
    expect(screen.queryByRole('table', { name: /Distance breakdown/i })).toBeNull();

    fireEvent.click(within(summaryTable).getByRole('row', { name: /run/i }));
    expect(screen.getByRole('heading', { name: /Distance breakdown · .*run/i })).toBeTruthy();
    expect(countCells()).toEqual(['1', '1', '1', '1', '1', '1', '2']);

    fireEvent.click(within(summaryTable).getByRole('button', { name: /run/i }));
    expect(screen.queryByRole('table', { name: /Distance breakdown/i })).toBeNull();

    fireEvent.click(within(summaryTable).getByRole('button', { name: /ride/i }));
    expect(countCells()).toEqual(['0', '1', '0', '0', '0', '0', '0']);

    fireEvent.click(within(summaryTable).getByRole('button', { name: /run/i }));
    const breakdown = screen.getByRole('table', { name: /Distance breakdown/i });
    const rows = within(breakdown).getAllByRole('row').slice(1);
    fireEvent.click(within(rows[0]!).getByRole('button', { name: /5 km/i }));
    expect(onDistanceClick).toHaveBeenLastCalledWith('RUN', '5k');
    expect(within(rows[6]!).queryByRole('button')).toBeNull();
    fireEvent.click(rows[6]!);
    expect(onDistanceClick).toHaveBeenCalledTimes(1);
  });
});
