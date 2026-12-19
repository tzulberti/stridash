import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ActivityDistancePoint } from '@stridash/types';
import { RecordsSection } from './RecordsSection';
import { setLang } from '../../lib/i18n/index';
import { setLocale, setUnit } from '../../lib/format';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: apiMock }));

const filteredPoints: ActivityDistancePoint[] = [
  {
    id: 'slow-5k',
    headline: 'Slow 5k',
    type: 'RUN',
    startTime: '2026-01-10T08:00:00.000Z',
    distanceM: 5_050,
    durationS: 1_700,
  },
  {
    id: 'fast-5k',
    headline: 'Fast 5k',
    type: 'RUN',
    startTime: '2026-02-10T08:00:00.000Z',
    distanceM: 5_080,
    durationS: 1_500,
  },
  {
    id: 'ride-5k',
    headline: 'Fast ride 5k',
    type: 'RIDE',
    startTime: '2026-02-11T08:00:00.000Z',
    distanceM: 5_050,
    durationS: 600,
  },
  {
    id: 'half',
    headline: 'Half PR',
    type: 'RUN',
    startTime: '2026-03-01T08:00:00.000Z',
    distanceM: 21_200,
    durationS: 5_400,
  },
  {
    id: 'full',
    headline: 'Marathon PR',
    type: 'RUN',
    startTime: '2026-04-01T08:00:00.000Z',
    distanceM: 42_500,
    durationS: 10_800,
  },
];

const allTimePoints: ActivityDistancePoint[] = [
  ...filteredPoints,
  {
    id: 'old-5k',
    headline: 'Old 5k record',
    type: 'RUN',
    startTime: '2025-05-01T08:00:00.000Z',
    distanceM: 5_050,
    durationS: 1_400,
  },
  {
    id: 'all-10k',
    headline: 'All 10k',
    type: 'RUN',
    startTime: '2025-06-01T08:00:00.000Z',
    distanceM: 10_050,
    durationS: 3_000,
  },
  {
    id: 'old-half',
    headline: 'Old half',
    type: 'RUN',
    startTime: '2025-07-01T08:00:00.000Z',
    distanceM: 21_150,
    durationS: 5_100,
  },
];

function defaultRange(): { from: string; to: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
  return { from: `${yearStart}T00:00:00.000Z`, to: `${today}T23:59:59.999Z` };
}

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
  apiMock.mockReset();
  apiMock.mockImplementation(
    async (_path: string, opts?: { body?: { from?: string; to?: string } }) => ({
      items: [],
      nextCursor: null,
      distancePoints: opts?.body?.from || opts?.body?.to ? filteredPoints : allTimePoints,
    }),
  );
  window.history.replaceState(null, '', '/records');
});

afterEach(() => cleanup());

function tbodyRows(table: HTMLElement): HTMLElement[] {
  return within(table.querySelector('tbody') as HTMLElement).getAllByRole('row');
}

describe('RecordsSection', () => {
  it('compares filtered records with all-time records for the default 1y range', async () => {
    const openActivity = vi.fn();
    render(<RecordsSection token="tok" openActivity={openActivity} />);

    expect(screen.getByRole('heading', { name: 'Records' })).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Running records' });
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 1, types: ['RUN'], ...defaultRange() },
    });
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 1, types: ['RUN'] },
    });
    expect(within(table).getByText('Selected range')).toBeTruthy();
    expect(within(table).getByText('All time')).toBeTruthy();

    const rows = tbodyRows(table);
    expect(rows).toHaveLength(5);

    const fiveK = within(rows[0]!).getAllByRole('cell');
    expect(fiveK[1]?.textContent).toBe('25:00');
    expect(fiveK[2]?.textContent).toBe('Fast 5k');
    expect(fiveK[4]?.textContent).toBe('23:20');
    expect(fiveK[5]?.textContent).toBe('Old 5k record');

    const tenK = within(rows[1]!).getAllByRole('cell');
    expect(tenK[1]?.textContent).toBe('—');
    expect(tenK[4]?.textContent).toBe('50:00');
    expect(tenK[5]?.textContent).toBe('All 10k');

    const half = within(rows[3]!).getAllByRole('cell');
    expect(half[1]?.textContent).toBe('1:30:00');
    expect(half[2]?.textContent).toBe('Half PR');
    expect(half[4]?.textContent).toBe('1:25:00');
    expect(half[5]?.textContent).toBe('Old half');

    expect(screen.queryByText('Fast ride 5k')).toBeNull();
    fireEvent.click(within(table).getByRole('link', { name: 'Fast 5k' }));
    expect(openActivity).toHaveBeenCalledWith('fast-5k');
  });

  it('re-queries with calendar presets and persists all in the URL', async () => {
    render(<RecordsSection token="tok" openActivity={vi.fn()} />);
    await screen.findByRole('table', { name: 'Running records' });

    fireEvent.click(screen.getByRole('button', { name: '7d' }));
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const from7d = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 1,
          types: ['RUN'],
          from: `${from7d}T00:00:00.000Z`,
          to: `${today}T23:59:59.999Z`,
        },
      }),
    );
    expect(new URLSearchParams(window.location.search).get('from')).toBe(from7d);

    fireEvent.click(screen.getByRole('button', { name: 'all' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 1, types: ['RUN'] },
      }),
    );
    expect(new URLSearchParams(window.location.search).get('range')).toBe('all');
  });

  it('shows an empty state and surfaces errors', async () => {
    apiMock.mockResolvedValue({ items: [], nextCursor: null, distancePoints: [] });
    const { unmount } = render(<RecordsSection token="tok" openActivity={vi.fn()} />);
    expect(await screen.findByText('No running records match this time range.')).toBeTruthy();
    unmount();

    apiMock.mockRejectedValueOnce(new Error('records down'));
    render(<RecordsSection token="tok" openActivity={vi.fn()} />);
    expect(await screen.findByText('records down')).toBeTruthy();
  });
});
