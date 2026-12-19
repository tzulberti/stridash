import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ActivityDistancePoint } from '@stridash/types';
import { RecordsSection } from './RecordsSection';
import { setLang } from '../../lib/i18n/index';
import { setLocale, setUnit } from '../../lib/format';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: apiMock }));

const points: ActivityDistancePoint[] = [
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
  apiMock.mockResolvedValue({ items: [], nextCursor: null, distancePoints: points });
  window.history.replaceState(null, '', '/records');
});

afterEach(() => cleanup());

describe('RecordsSection', () => {
  it('loads fastest running records for the default 1y range', async () => {
    const openActivity = vi.fn();
    render(<RecordsSection token="tok" onBack={vi.fn()} openActivity={openActivity} />);

    expect(screen.getByRole('heading', { name: 'Records' })).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Running records' });
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 1, types: ['RUN'], ...defaultRange() },
    });

    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    expect(within(rows[0]!).getByText('25:00')).toBeTruthy();
    expect(within(rows[0]!).getByText('Fast 5k')).toBeTruthy();
    expect(within(rows[1]!).getAllByText('—').length).toBeGreaterThan(0);
    expect(within(rows[2]!).getAllByText('—').length).toBeGreaterThan(0);
    expect(within(rows[3]!).getByText('1:30:00')).toBeTruthy();
    expect(within(rows[3]!).getByText('Half PR')).toBeTruthy();
    expect(within(rows[4]!).getByText('3:00:00')).toBeTruthy();
    expect(within(rows[4]!).getByText('Marathon PR')).toBeTruthy();
    expect(screen.queryByText('Fast ride 5k')).toBeNull();

    fireEvent.click(within(table).getByRole('link', { name: 'Fast 5k' }));
    expect(openActivity).toHaveBeenCalledWith('fast-5k');
  });

  it('re-queries with calendar presets and persists all in the URL', async () => {
    render(<RecordsSection token="tok" onBack={vi.fn()} openActivity={vi.fn()} />);
    await screen.findByRole('table', { name: 'Running records' });

    fireEvent.click(screen.getByRole('button', { name: '7d' }));
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const from7d = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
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
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 1, types: ['RUN'] },
      }),
    );
    expect(new URLSearchParams(window.location.search).get('range')).toBe('all');
  });

  it('shows an empty state and surfaces errors', async () => {
    apiMock.mockResolvedValueOnce({ items: [], nextCursor: null, distancePoints: [] });
    const { unmount } = render(
      <RecordsSection token="tok" onBack={vi.fn()} openActivity={vi.fn()} />,
    );
    expect(await screen.findByText('No running records match this time range.')).toBeTruthy();
    unmount();

    apiMock.mockRejectedValueOnce(new Error('records down'));
    render(<RecordsSection token="tok" onBack={vi.fn()} openActivity={vi.fn()} />);
    expect(await screen.findByText('records down')).toBeTruthy();
  });
});
