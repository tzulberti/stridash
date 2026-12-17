import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Activity } from '@stridash/types';
import { AdvancedSearchSection } from './AdvancedSearchSection';
import { setLang } from '../lib/i18n/index';
import { setLocale, setUnit } from '../lib/format';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../lib/api', () => ({ api: apiMock }));

const ride: Activity = {
  id: 'a1',
  userId: 'u1',
  headline: 'Morning Ride',
  workoutName: 'Sweet spot',
  type: 'RIDE',
  startTime: '2026-11-26T08:00:00.000Z',
  durationS: 3_600,
  movingTimeS: null,
  distanceM: 30_000,
  totalAscentM: null,
  totalDescentM: null,
  elevationHighM: null,
  elevationLowM: null,
  avgSpeedMs: 8.33,
  maxSpeedMs: null,
  avgHr: 140,
  maxHr: null,
  avgPowerW: 200,
  maxPowerW: null,
  avgCadence: null,
  maxCadence: null,
  caloriesKcal: null,
  trainingLoad: null,
  sweatLossMl: null,
  aerobicTe: null,
  anaerobicTe: null,
  aerobicTeMessage: null,
  anaerobicTeMessage: null,
  vo2max: null,
  recoveryMinutes: null,
  normalizedPowerW: null,
  performanceCondition: null,
  trainingStatus: null,
  providers: ['GARMIN'],
  indoor: false,
  gearId: 'g1',
  createdAt: '2026-11-26T09:00:00.000Z',
};

const run: Activity = {
  ...ride,
  id: 'a2',
  headline: 'Lunch Run',
  workoutName: 'Easy run',
  type: 'RUN',
  distanceM: 8_000,
  gearId: null,
};

const baseProps = {
  token: 'tok',
  gear: [{ id: 'g1', name: 'Road bike' }],
  openActivity: vi.fn(),
  onBack: vi.fn(),
};

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
  apiMock.mockReset();
  apiMock.mockResolvedValue({ items: [ride], nextCursor: null });
  window.history.replaceState(null, '', '/search');
});

afterEach(() => cleanup());

describe('AdvancedSearchSection', () => {
  it('renders the query-builder filters and runs an initial search', async () => {
    render(<AdvancedSearchSection {...baseProps} />);

    expect(screen.getByText('Date range')).toBeTruthy();
    expect(screen.getByRole('button', { name: /run/i })).toBeTruthy();
    expect(screen.getByLabelText('Gear')).toBeTruthy();
    expect(screen.getByLabelText('min distance')).toBeTruthy();

    expect(await screen.findByText('1 activities')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 100 },
    });
    expect(screen.getByText('Sweet spot')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'details' }));
    expect(baseProps.openActivity).toHaveBeenCalledWith('a1');
  });

  it('sorts the activity table by clicking column headers', async () => {
    apiMock.mockResolvedValueOnce({ items: [ride, run], nextCursor: null });
    render(<AdvancedSearchSection {...baseProps} />);

    expect(await screen.findByText('Sweet spot')).toBeTruthy();
    const table = screen.getByRole('table');
    fireEvent.click(within(table).getByRole('button', { name: 'distance' }));

    let rows = within(table).getAllByRole('row');
    expect(rows[1]?.textContent).toContain('Easy run');
    expect(rows[2]?.textContent).toContain('Sweet spot');

    fireEvent.click(within(table).getByRole('button', { name: 'distance' }));
    rows = within(table).getAllByRole('row');
    expect(rows[1]?.textContent).toContain('Sweet spot');
    expect(rows[2]?.textContent).toContain('Easy run');
  });

  it('shows a per-type distance and time summary before the activity list', async () => {
    apiMock.mockResolvedValueOnce({
      items: [ride, run],
      nextCursor: null,
      summary: [
        { type: 'RUN', count: 2, distanceM: 15_000, durationS: 5_400 },
        { type: 'RIDE', count: 1, distanceM: 30_000, durationS: 3_600 },
      ],
      distancePoints: [
        { type: 'RUN', startTime: '2026-11-20T08:00:00.000Z', distanceM: 4_000 },
        { type: 'RIDE', startTime: '2026-11-25T08:00:00.000Z', distanceM: 30_000 },
        { type: 'RUN', startTime: '2026-11-26T08:00:00.000Z', distanceM: 11_000 },
      ],
    });
    render(<AdvancedSearchSection {...baseProps} />);

    const heading = await screen.findByRole('heading', { name: 'Summary by type' });
    const card = heading.closest('.search-summary') as HTMLElement;
    const rows = within(card).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText(/run/i)).toBeTruthy();
    expect(within(rows[1]!).getByText('2')).toBeTruthy();
    expect(within(rows[1]!).getByText('15.00 km')).toBeTruthy();
    expect(within(rows[1]!).getByText('1:30:00')).toBeTruthy();
    expect(within(rows[1]!).getByText('7.50 km')).toBeTruthy();
    expect(within(rows[1]!).getByText('45:00')).toBeTruthy();
    expect(within(rows[2]!).getByText(/ride/i)).toBeTruthy();
    expect(within(rows[2]!).getAllByText('30.00 km')).toHaveLength(2);
    expect(within(rows[2]!).getAllByText('1:00:00')).toHaveLength(2);

    const firstResult = screen.getByText('Sweet spot');
    expect(
      heading.compareDocumentPosition(firstResult) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(screen.getByRole('heading', { name: 'Distance charts' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Distance per activity' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumulative distance' })).toBeTruthy();

    const chartType = screen.getByRole('combobox', { name: 'type' });
    fireEvent.change(chartType, { target: { value: 'RUN' } });
    expect(screen.getByRole('img', { name: 'Distance per activity' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumulative distance' })).toBeTruthy();
  });

  it('does not render the full-result performance widgets in advanced search', async () => {
    apiMock.mockResolvedValueOnce({
      items: [ride],
      nextCursor: null,
      summary: [{ type: 'RIDE', count: 1, distanceM: 30_000, durationS: 3_600 }],
      benefitCounts: {
        aerobic: [{ code: 'IMPROVING_AEROBIC_BASE_8', count: 3 }],
        anaerobic: [{ code: 'NO_ANAEROBIC_BENEFIT_0', count: 2 }],
      },
      trainingStatusCounts: [{ status: 'MAINTAINING_2', count: 1 }],
    });
    render(<AdvancedSearchSection {...baseProps} />);

    expect(await screen.findByRole('heading', { name: 'Summary by type' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Training benefits' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Training status' })).toBeNull();
  });

  it('filters by aerobic benefit, anaerobic benefit and training status', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    const aerobic = screen.getByLabelText('Aerobic benefit') as HTMLSelectElement;
    const anaerobic = screen.getByLabelText('Anaerobic benefit') as HTMLSelectElement;
    const status = screen.getByLabelText('Training status') as HTMLSelectElement;
    expect(aerobic.options[0]?.textContent).toBe('Any aerobic benefit');
    expect(anaerobic.options[0]?.textContent).toBe('Any anaerobic benefit');
    expect(status.options[0]?.textContent).toBe('Any training status');
    expect(
      Array.from(aerobic.options).some((option) => option.textContent === 'Improving aerobic base'),
    ).toBe(true);

    fireEvent.change(aerobic, { target: { value: 'IMPROVING_AEROBIC_BASE' } });
    fireEvent.change(anaerobic, { target: { value: 'NO_ANAEROBIC_BENEFIT' } });
    fireEvent.change(status, { target: { value: 'MAINTAINING' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          aerobicBenefit: 'IMPROVING_AEROBIC_BASE',
          anaerobicBenefit: 'NO_ANAEROBIC_BENEFIT',
          trainingStatus: 'MAINTAINING',
        },
      }),
    );
    expect(window.location.search).toContain('aerobicBenefit=IMPROVING_AEROBIC_BASE');
    expect(window.location.search).toContain('anaerobicBenefit=NO_ANAEROBIC_BENEFIT');
    expect(window.location.search).toContain('trainingStatus=MAINTAINING');
  });

  it('hydrates the training benefit and status filters from a deep link', async () => {
    window.history.replaceState(
      null,
      '',
      '/search?aerobicBenefit=RECOVERY&anaerobicBenefit=MINOR_ANAEROBIC_BENEFIT&trainingStatus=PRODUCTIVE',
    );
    render(<AdvancedSearchSection {...baseProps} />);

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          aerobicBenefit: 'RECOVERY',
          anaerobicBenefit: 'MINOR_ANAEROBIC_BENEFIT',
          trainingStatus: 'PRODUCTIVE',
        },
      }),
    );
    expect(screen.getByLabelText('Aerobic benefit')).toHaveProperty('value', 'RECOVERY');
    expect(screen.getByLabelText('Anaerobic benefit')).toHaveProperty(
      'value',
      'MINOR_ANAEROBIC_BENEFIT',
    );
    expect(screen.getByLabelText('Training status')).toHaveProperty('value', 'PRODUCTIVE');
  });

  it('hydrates every filter from a deep link', async () => {
    window.history.replaceState(
      null,
      '',
      '/search?from=2026-11-01&to=2026-11-30&types=RUN,RIDE&gearId=g1&dminM=5000&dmaxM=10000&show=date,types,gear,distance',
    );
    render(<AdvancedSearchSection {...baseProps} />);

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          from: '2026-11-01T00:00:00.000Z',
          to: '2026-11-30T23:59:59.999Z',
          types: ['RUN', 'RIDE'],
          gearId: 'g1',
          distanceMinM: 5000,
          distanceMaxM: 10000,
        },
      }),
    );
    expect(screen.getByLabelText('min distance')).toHaveProperty('value', '5');
  });

  it('removes and re-adds a filter', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter distance' }));
    expect(screen.queryByLabelText('min distance')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Date range' }));
    expect(screen.queryByText('from date')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter type' }));
    expect(screen.queryByRole('button', { name: /run/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Gear' }));
    expect(screen.queryByLabelText('Gear')).toBeNull();

    fireEvent.change(screen.getByRole('combobox', { name: 'Add filter' }), {
      target: { value: 'distance' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add filter' }));
    expect(screen.getByLabelText('min distance')).toBeTruthy();
  });

  it('toggles types, clears all values and re-runs the query', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.click(screen.getByRole('button', { name: /run/i }));
    fireEvent.click(screen.getByRole('button', { name: /run/i })); // selected → deselected
    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, distanceMinM: 2000 },
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100 },
      }),
    );
    expect(screen.getByLabelText('min distance')).toHaveProperty('value', '');
  });

  it('shows empty and error states', async () => {
    apiMock.mockResolvedValueOnce({ items: [], nextCursor: null });
    const { unmount } = render(<AdvancedSearchSection {...baseProps} />);
    expect(await screen.findByText('No activities match this query.')).toBeTruthy();
    unmount();

    apiMock.mockRejectedValueOnce(new Error('search down'));
    render(<AdvancedSearchSection {...baseProps} />);
    expect(await screen.findByText('search down')).toBeTruthy();
  });

  it('combines date, type, gear and distance filters into one query', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.click(screen.getByRole('button', { name: /run/i }));
    fireEvent.change(screen.getByLabelText('Gear'), { target: { value: 'g1' } });
    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('max distance'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          types: ['RUN'],
          gearId: 'g1',
          distanceMinM: 5000,
          distanceMaxM: 10000,
        },
      }),
    );
  });

  it('filters activities with no gear and keeps it in the URL', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.change(screen.getByLabelText('Gear'), { target: { value: '__none__' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, noGear: true },
      }),
    );
    expect(window.location.search).toContain('noGear=1');
  });

  it('hydrates the no-gear filter from a deep link', async () => {
    window.history.replaceState(null, '', '/search?noGear=1&show=gear');
    render(<AdvancedSearchSection {...baseProps} />);

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, noGear: true },
      }),
    );
    expect(screen.getByLabelText('Gear')).toHaveProperty('value', '__none__');
  });

  it('applies the 7d, 1m and 1y date presets', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
    for (const [label, from] of [
      ['7d', new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)],
      ['1m', monthStart],
      ['1y', yearStart],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await waitFor(() =>
        expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
          method: 'QUERY',
          token: 'tok',
          body: {
            limit: 100,
            from: `${from}T00:00:00.000Z`,
            to: `${today}T23:59:59.999Z`,
          },
        }),
      );
    }
  });

  it('blocks an inverted distance range', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('max distance'), { target: { value: '5' } });

    expect(screen.getByText(/Minimum distance cannot be greater/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' }).hasAttribute('disabled')).toBe(true);
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it('appends the next page with the cursor from the applied query', async () => {
    apiMock.mockImplementation(async (_path: string, opts?: { body?: Record<string, unknown> }) =>
      opts?.body?.cursor
        ? { items: [run], nextCursor: null }
        : { items: [ride], nextCursor: 'cursor-1' },
    );
    render(<AdvancedSearchSection {...baseProps} />);

    expect(await screen.findByText('1+ activities')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, cursor: 'cursor-1' },
      }),
    );
    expect(await screen.findByText('2 activities')).toBeTruthy();
    expect(screen.getByText('Easy run')).toBeTruthy();
  });
});
