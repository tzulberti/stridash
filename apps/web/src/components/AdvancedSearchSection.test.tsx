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

function selectMulti(label: string, options: string | RegExp | Array<string | RegExp>): void {
  const names = Array.isArray(options) ? options : [options];
  const trigger = screen.getByLabelText(label);
  fireEvent.click(trigger);
  for (const name of names) {
    fireEvent.click(screen.getByRole('checkbox', { name }));
  }
  fireEvent.click(trigger);
}

function activeFields(): string[] {
  return screen
    .queryAllByLabelText(/^Filter field/)
    .map((element) => (element as HTMLSelectElement).value);
}

function ensureFilter(field: string): void {
  if (activeFields().includes(field)) return;
  fireEvent.click(screen.getByRole('button', { name: /Add filter/ }));
  const selects = screen.getAllByLabelText(/^Filter field/);
  fireEvent.change(selects[selects.length - 1]!, { target: { value: field } });
}

function defaultRange(): { from: string; to: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
  return { from: `${yearStart}T00:00:00.000Z`, to: `${today}T23:59:59.999Z` };
}

describe('AdvancedSearchSection', () => {
  it('renders the compact dynamic query builder and runs an initial search', async () => {
    render(<AdvancedSearchSection {...baseProps} />);

    expect(screen.getByLabelText('Filter field 1')).toHaveProperty('value', 'date');
    expect(screen.getByLabelText('Operator Date range')).toHaveProperty('value', 'between');
    const range = defaultRange();
    expect(screen.getByText(range.from.slice(0, 10))).toBeTruthy();
    expect(screen.getByText(range.to.slice(0, 10))).toBeTruthy();
    expect(screen.queryByLabelText('Activity Type')).toBeNull();
    ensureFilter('types');
    expect(screen.getByLabelText('Activity Type')).toBeTruthy();

    expect(screen.getByRole('button', { name: '1y' }).className).toContain('active');
    expect(await screen.findByText('1 activities')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 100, ...defaultRange() },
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

  it('shows distance charts without the moved Summary by type card', async () => {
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

    const firstResult = await screen.findByText('Sweet spot');
    expect(screen.queryByRole('heading', { name: 'Summary by type' })).toBeNull();

    expect(screen.getByRole('heading', { name: 'Distance charts' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Distance per activity' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumulative distance' })).toBeTruthy();

    const chartType = screen.getByRole('combobox', { name: 'Activity Type' });
    fireEvent.change(chartType, { target: { value: 'RUN' } });
    expect(screen.getByRole('img', { name: 'Distance per activity' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumulative distance' })).toBeTruthy();
    expect(firstResult).toBeTruthy();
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

    expect(await screen.findByText('Sweet spot')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Summary by type' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Training benefits' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Training status' })).toBeNull();
  });

  it('multi-selects aerobic benefits, anaerobic benefits and training statuses', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('aerobicBenefit');
    ensureFilter('anaerobicBenefit');
    ensureFilter('trainingStatus');
    fireEvent.click(screen.getByLabelText('Aerobic benefit'));
    const aerobicNames = screen
      .getAllByRole('checkbox')
      .map((checkbox) => checkbox.closest('label')?.textContent?.trim());
    expect(aerobicNames).toContain('Improving aerobic base');
    expect(aerobicNames).toContain('Recovery');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Improving aerobic base' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Recovery' }));
    fireEvent.click(screen.getByLabelText('Aerobic benefit'));

    selectMulti('Anaerobic benefit', ['No anaerobic benefit', 'Minor anaerobic benefit']);
    selectMulti('Training status', ['Maintaining', 'Productive']);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          ...defaultRange(),
          aerobicBenefit: ['IMPROVING_AEROBIC_BASE', 'RECOVERY'],
          anaerobicBenefit: ['NO_ANAEROBIC_BENEFIT', 'MINOR_ANAEROBIC_BENEFIT'],
          trainingStatus: ['MAINTAINING', 'PRODUCTIVE'],
        },
      }),
    );
    const params = new URLSearchParams(window.location.search);
    expect(params.get('aerobicBenefit')).toBe('IMPROVING_AEROBIC_BASE,RECOVERY');
    expect(params.get('anaerobicBenefit')).toBe('NO_ANAEROBIC_BENEFIT,MINOR_ANAEROBIC_BENEFIT');
    expect(params.get('trainingStatus')).toBe('MAINTAINING,PRODUCTIVE');
    expect(screen.getByLabelText('Aerobic benefit').textContent).toContain(
      'Improving aerobic base',
    );
    expect(screen.getByLabelText('Aerobic benefit').textContent).toContain('Recovery');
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
    expect(screen.getByLabelText('Aerobic benefit').textContent).toContain('Recovery');
    expect(screen.getByLabelText('Anaerobic benefit').textContent).toContain(
      'Minor anaerobic benefit',
    );
    expect(screen.getByLabelText('Training status').textContent).toContain('Productive');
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

  it('switches filter fields dynamically and removes/re-adds conditions', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.change(screen.getByLabelText('Filter field 1'), {
      target: { value: 'aerobicTe' },
    });
    expect(screen.getByLabelText('Operator Aerobic TE')).toHaveProperty('value', 'gte');
    fireEvent.change(screen.getByLabelText('Operator Aerobic TE'), {
      target: { value: 'between' },
    });
    expect(screen.getByLabelText('min Aerobic TE')).toBeTruthy();
    expect(screen.getByLabelText('max Aerobic TE')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Filter field 1'), { target: { value: 'gear' } });
    expect(screen.getByLabelText('Gear')).toBeTruthy();
    expect(screen.getByLabelText('Operator Gear')).toHaveProperty('value', 'anyOf');

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Gear' }));
    expect(screen.queryByLabelText('Gear')).toBeNull();

    ensureFilter('distance');
    expect(screen.getByLabelText('min distance')).toBeTruthy();
    expect(screen.queryByLabelText('max distance')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Distance' }));
    expect(screen.queryByLabelText('min distance')).toBeNull();
  });

  it('toggles types, clears all values and re-runs the query', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('types');
    ensureFilter('distance');
    const typeTrigger = screen.getByLabelText('Activity Type');
    fireEvent.click(typeTrigger);
    const runCheckbox = screen.getByRole('checkbox', { name: /run/i });
    fireEvent.click(runCheckbox);
    fireEvent.click(runCheckbox); // selected → deselected
    fireEvent.click(typeTrigger);
    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), distanceMinM: 2000 },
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
    expect(screen.queryByLabelText('min distance')).toBeNull();
    expect(screen.getByLabelText('Filter field 1')).toHaveProperty('value', 'date');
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

    ensureFilter('types');
    ensureFilter('gear');
    ensureFilter('distance');
    selectMulti('Activity Type', /run/i);
    selectMulti('Gear', 'Road bike');
    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('max distance'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          ...defaultRange(),
          types: ['RUN'],
          gearId: 'g1',
          distanceMinM: 5000,
          distanceMaxM: 10000,
        },
      }),
    );
  });

  it('uses the active distance unit and converts miles values to meters', async () => {
    setUnit('mi');
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('distance');
    const condition = screen
      .getByLabelText('min distance')
      .closest('.filter-condition') as HTMLElement;
    expect(within(condition).getAllByText('mi').length).toBe(2);
    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('max distance'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), distanceMinM: 16093, distanceMaxM: 32187 },
      }),
    );
  });

  it('filters by duration with a native hour/minute time input and keeps seconds in the URL', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('duration');
    expect(screen.getByLabelText('Operator Duration')).toHaveProperty('value', 'between');
    expect(screen.getByLabelText('min Duration')).toHaveProperty('type', 'time');
    expect(screen.getByLabelText('min Duration')).toHaveProperty('step', '60');
    fireEvent.change(screen.getByLabelText('min Duration'), { target: { value: '00:30' } });
    fireEvent.change(screen.getByLabelText('max Duration'), { target: { value: '01:30' } });
    expect(screen.getByLabelText('min Duration')).toHaveProperty('value', '00:30');
    expect(screen.getByLabelText('max Duration')).toHaveProperty('value', '01:30');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), durationMinS: 1800, durationMaxS: 5400 },
      }),
    );
    const params = new URLSearchParams(window.location.search);
    expect(params.get('durationMinS')).toBe('1800');
    expect(params.get('durationMaxS')).toBe('5400');

    fireEvent.change(screen.getByLabelText('Operator Duration'), { target: { value: 'lte' } });
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '00:45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), durationMaxS: 2700 },
      }),
    );
    expect(new URLSearchParams(window.location.search).get('durationMaxS')).toBe('2700');

    fireEvent.change(screen.getByLabelText('Operator Duration'), { target: { value: 'eq' } });
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '01:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), durationMinS: 3600, durationMaxS: 3600 },
      }),
    );

    fireEvent.change(screen.getByLabelText('Operator Duration'), {
      target: { value: 'between' },
    });
    fireEvent.change(screen.getByLabelText('min Duration'), { target: { value: '01:00' } });
    fireEvent.change(screen.getByLabelText('max Duration'), { target: { value: '00:30' } });
    expect(screen.getByText(/Minimum duration cannot be greater/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' }).hasAttribute('disabled')).toBe(true);
  });

  it('hydrates duration comparisons from a deep link', async () => {
    window.history.replaceState(
      null,
      '',
      '/search?durationMinS=3600&durationMaxS=7200&show=duration',
    );
    render(<AdvancedSearchSection {...baseProps} />);

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, durationMinS: 3600, durationMaxS: 7200 },
      }),
    );
    expect(screen.getByLabelText('min Duration')).toHaveProperty('value', '01:00');
    expect(screen.getByLabelText('max Duration')).toHaveProperty('value', '02:00');
  });

  it('maps distance comparison operations to query bounds', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('distance');
    fireEvent.change(screen.getByLabelText('Operator Distance'), { target: { value: 'lte' } });
    fireEvent.change(screen.getByLabelText('distance'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), distanceMaxM: 10000 },
      }),
    );
    expect(new URLSearchParams(window.location.search).get('dmaxM')).toBe('10000');

    fireEvent.change(screen.getByLabelText('Operator Distance'), { target: { value: 'eq' } });
    fireEvent.change(screen.getByLabelText('distance'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), distanceMinM: 10000, distanceMaxM: 10000 },
      }),
    );
  });

  it('filters by aerobic and anaerobic TE comparisons and keeps them in the URL', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('aerobicTe');
    ensureFilter('anaerobicTe');
    fireEvent.change(screen.getByLabelText('Aerobic TE'), { target: { value: '3.5' } });
    fireEvent.change(screen.getByLabelText('Operator Anaerobic TE'), {
      target: { value: 'lte' },
    });
    fireEvent.change(screen.getByLabelText('Anaerobic TE'), { target: { value: '1.2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), aerobicTeGte: 3.5, anaerobicTeLte: 1.2 },
      }),
    );
    let params = new URLSearchParams(window.location.search);
    expect(params.get('aerobicTeGte')).toBe('3.5');
    expect(params.get('anaerobicTeLte')).toBe('1.2');

    fireEvent.change(screen.getByLabelText('Operator Aerobic TE'), {
      target: { value: 'eq' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), aerobicTeEq: 3.5, anaerobicTeLte: 1.2 },
      }),
    );
    params = new URLSearchParams(window.location.search);
    expect(params.get('aerobicTeEq')).toBe('3.5');
    expect(params.get('aerobicTeGte')).toBeNull();

    fireEvent.change(screen.getByLabelText('Operator Aerobic TE'), {
      target: { value: 'between' },
    });
    fireEvent.change(screen.getByLabelText('min Aerobic TE'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('max Aerobic TE'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          ...defaultRange(),
          aerobicTeGte: 3,
          aerobicTeLte: 4,
          anaerobicTeLte: 1.2,
        },
      }),
    );
    params = new URLSearchParams(window.location.search);
    expect(params.get('aerobicTeGte')).toBe('3');
    expect(params.get('aerobicTeLte')).toBe('4');
  });

  it('hydrates TE comparisons from a deep link and rejects out-of-range TE values', async () => {
    window.history.replaceState(
      null,
      '',
      '/search?aerobicTeEq=3.6&anaerobicTeGte=1.2&show=aerobicTe,anaerobicTe',
    );
    render(<AdvancedSearchSection {...baseProps} />);

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, aerobicTeEq: 3.6, anaerobicTeGte: 1.2 },
      }),
    );
    expect(screen.getByLabelText('Aerobic TE')).toHaveProperty('value', '3.6');
    expect(screen.getByLabelText('Operator Aerobic TE')).toHaveProperty('value', 'eq');
    expect(screen.getByLabelText('Anaerobic TE')).toHaveProperty('value', '1.2');

    fireEvent.change(screen.getByLabelText('Aerobic TE'), { target: { value: '5.1' } });
    expect(screen.getByText(/Training effect must be between 0 and 5/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' }).hasAttribute('disabled')).toBe(true);

    fireEvent.change(screen.getByLabelText('Aerobic TE'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Operator Aerobic TE'), {
      target: { value: 'between' },
    });
    fireEvent.change(screen.getByLabelText('min Aerobic TE'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('max Aerobic TE'), { target: { value: '2' } });
    expect(screen.getByText(/Minimum training effect cannot be greater than maximum/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' }).hasAttribute('disabled')).toBe(true);
  });

  it('filters activities with no gear and keeps it in the URL', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('gear');
    selectMulti('Gear', 'No gear');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, ...defaultRange(), noGear: true },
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
    expect(screen.getByLabelText('Gear').textContent).toContain('No gear');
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

  it('lets the user switch the default 1y range to all and persists it in the URL', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    fireEvent.click(screen.getByRole('button', { name: 'all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100 },
      }),
    );
    expect(new URLSearchParams(window.location.search).get('range')).toBe('all');

    cleanup();
    window.history.replaceState(null, '', '/search?range=all');
    apiMock.mockClear();
    render(<AdvancedSearchSection {...baseProps} />);
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100 },
      }),
    );
    expect(screen.getByRole('button', { name: 'all' }).className).toContain('active');
  });

  it('blocks an inverted distance range', async () => {
    render(<AdvancedSearchSection {...baseProps} />);
    await screen.findByText('1 activities');

    ensureFilter('distance');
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
        body: { limit: 100, ...defaultRange(), cursor: 'cursor-1' },
      }),
    );
    expect(await screen.findByText('2 activities')).toBeTruthy();
    expect(screen.getByText('Easy run')).toBeTruthy();
  });
});
