import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Activity } from '@stridash/types';
import { ActivityDetail, weatherIcon } from './ActivityDetail';
import { setLang } from '../lib/i18n/index';
import { setLocale, setUnit } from '../lib/format';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../lib/api', () => ({ api: apiMock }));

const activity = {
  id: 'a1',
  headline: 'Morning Ride',
  type: 'RIDE',
  startTime: '2026-11-20T08:00:00.000Z',
  durationS: 3_600,
  movingTimeS: 3_500,
  distanceM: 30_000,
  avgSpeedMs: 8.33,
  maxSpeedMs: 12,
  totalAscentM: 300,
  totalDescentM: 290,
  elevationHighM: 500,
  elevationLowM: 200,
  avgHr: 140,
  maxHr: 175,
  avgPowerW: 200,
  maxPowerW: 400,
  avgCadence: 85,
  maxCadence: 110,
  trainingLoad: 50,
  sweatLossMl: 500,
  aerobicTe: 3,
  anaerobicTe: 1,
  aerobicTeMessage: null,
  anaerobicTeMessage: null,
  vo2max: 50,
  recoveryMinutes: 60,
  normalizedPowerW: 210,
  performanceCondition: 2,
  trainingStatus: 'MAINTAINING_2',
  caloriesKcal: 700,
  indoor: false,
  hrZonesMin: [10, 20, 30, 40, 50],
  notes: null,
  workoutName: null,
  providers: ['GARMIN'],
  tags: ['race'],
  device: null,
  raw: {},
  detailRaw: null,
} as unknown as Activity;

const series = [
  {
    provider: 'GARMIN',
    sampleCount: 3,
    series: {
      timeMs: [0, 1_000, 2_000],
      latDeg: [1.29, 1.291, 1.292],
      lngDeg: [103.8, 103.801, 103.802],
      distanceM: [0, 5, 10],
      speedMs: [5, 6, 7],
      hrBpm: [120, 130, 140],
      altitudeM: [100, 101, 102],
      powerW: [180, 200, 220],
      cadenceRpm: [80, 85, 90],
    },
  },
];

function mockDetail(overrides: Record<string, unknown> = {}, seriesOverride = series) {
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path === '/activities/a1' && !opts?.method) {
      return { items: [{ ...activity, ...overrides, series: seriesOverride }] };
    }
    if (path === '/activities/a1/similar') return { items: [] };
    if (path === '/activities/a1/weather') {
      return {
        source: 'open-meteo',
        fetchedAt: '2026-11-20T08:01:00.000Z',
        latitude: 1.29,
        longitude: 103.8,
        intervalMinutes: 30,
        samples: [
          {
            time: '2026-11-20T08:00:00.000Z',
            temperatureC: 24.6,
            apparentTemperatureC: 25.6,
            precipitationMm: 0.2,
            rainMm: 0.2,
            weatherCode: 53,
            windSpeedKmh: 7,
            windDirectionDeg: 180,
            humidityPct: 85,
            cloudCoverPct: 90,
            isDay: true,
          },
          {
            time: '2026-11-20T08:30:00.000Z',
            temperatureC: 26.4,
            apparentTemperatureC: 27.0,
            precipitationMm: 0,
            rainMm: 0,
            weatherCode: 1,
            windSpeedKmh: 5,
            windDirectionDeg: 170,
            humidityPct: 80,
            cloudCoverPct: 20,
            isDay: true,
          },
        ],
      };
    }
    if (path === '/activities/a1/resync') {
      return { results: [{ provider: 'GARMIN', status: 'ok' }] };
    }
    if (path === '/activities/a2') return { items: [{ ...activity, id: 'a2', series }] };
    return {};
  });
}

const baseProps = {
  id: 'a1',
  token: 'tok',
  preview: null,
  chartChannels: {},
};

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
  apiMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('ActivityDetail', () => {
  it('loads the activity, scalar cards and stream charts', async () => {
    mockDetail();
    render(<ActivityDetail {...baseProps} />);

    expect(await screen.findByText(/Morning Ride/)).toBeTruthy();
    expect(screen.getByText(/Friday/)).toBeTruthy();
    expect(screen.getAllByText('Distance').length).toBeGreaterThan(0);
    expect(screen.getAllByText('30.00 km').length).toBeGreaterThan(0);
    expect(screen.getByText('1:00:00')).toBeTruthy();
    expect(screen.getByText('Avg speed')).toBeTruthy();
    expect(screen.getByText('Race')).toBeTruthy();
    const details = document.querySelector('.activity-details') as HTMLDetailsElement | null;
    expect(details?.open).toBe(false);
    fireEvent.click(details!.querySelector('summary')!);
    expect(details?.open).toBe(true);
    expect(screen.getByText('Sweat loss')).toBeTruthy();
    expect(screen.getByText('Performance condition')).toBeTruthy();
    expect(screen.getByText('+2')).toBeTruthy();
    expect(screen.getByText('Training status')).toBeTruthy();
    expect(screen.getByText('Maintaining')).toBeTruthy();
    expect(screen.getByText('Max speed')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Route' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open map on OpenStreetMap' })).toBeTruthy();
    const tile = document.querySelector('.route-map-tile') as HTMLElement | null;
    expect(tile?.getAttribute('src')).toContain('tile.openstreetmap.org');
    expect(tile?.style.width).toBe('40%');
    expect(tile?.style.height).toBe('80%');
    expect(screen.getAllByRole('img').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Compare' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Compare with…' })).toBeTruthy();
    expect(apiMock).not.toHaveBeenCalledWith('/activities/a1/similar', { token: 'tok' });
    expect(apiMock).toHaveBeenCalledWith('/activities/a1', { token: 'tok' });
  });

  it('toggles kilometre markers on the route map', async () => {
    const routeSeries = [
      {
        ...series[0]!,
        series: {
          ...series[0]!.series,
          timeMs: [0, 1_000, 2_000, 3_000, 4_000],
          latDeg: [1.29, 1.2901, 1.2902, 1.2903, 1.2904],
          lngDeg: [103.8, 103.8001, 103.8002, 103.8003, 103.8004],
          distanceM: [0, 500, 1_000, 1_500, 2_000],
        },
      },
    ];
    mockDetail({}, routeSeries);
    render(<ActivityDetail {...baseProps} />);
    await screen.findByText(/Morning Ride/);

    const checkbox = screen.getByRole('checkbox', { name: 'Show km markers' }) as HTMLInputElement;
    const interval = screen.getByLabelText('Marker interval') as HTMLSelectElement;
    expect(checkbox.checked).toBe(true);
    // rides default to 5 km markers; this 2 km fixture has none
    expect(interval.value).toBe('5');
    expect(document.querySelectorAll('.route-km-marker')).toHaveLength(0);
    fireEvent.change(interval, { target: { value: '1' } });
    await waitFor(() => expect(document.querySelectorAll('.route-km-marker')).toHaveLength(2));
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);
    await waitFor(() => expect(document.querySelectorAll('.route-km-marker')).toHaveLength(0));
  });

  it('renders the cached 30-minute weather samples', async () => {
    mockDetail();
    render(<ActivityDetail {...baseProps} />);

    expect(await screen.findByRole('heading', { name: 'Weather' })).toBeTruthy();
    expect(screen.getByText('25°C')).toBeTruthy();
    expect(screen.getByText('Feels like 26°C')).toBeTruthy();
    expect(screen.getAllByText('Actual')).toHaveLength(2);
    expect(screen.getAllByText('0.2 mm/h rain')).toHaveLength(1);
    expect(screen.getByText('7 km/h wind')).toBeTruthy();
    expect(screen.getByText('Open-Meteo · sampled every 30 min')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/activities/a1/weather', { token: 'tok' });
  });

  it('shows the HR zone bars beside the table and HR/speed box plots', async () => {
    mockDetail();
    render(<ActivityDetail {...baseProps} />);

    expect(await screen.findByRole('heading', { name: 'Heart-rate zones' })).toBeTruthy();
    expect(document.querySelector('.zones-panel table')).toBeTruthy();
    const bars = Array.from(document.querySelectorAll<HTMLElement>('.zone-bar-row'));
    expect(bars).toHaveLength(5);
    expect(bars[0]?.getAttribute('aria-label')).toBe('zone 1: 10 min');
    const fills = Array.from(document.querySelectorAll<HTMLElement>('.zone-bar-fill'));
    expect(fills).toHaveLength(5);
    expect(fills.map((fill) => fill.style.backgroundColor)).toEqual([
      'rgb(154, 164, 178)',
      'rgb(62, 142, 247)',
      'rgb(48, 164, 108)',
      'rgb(210, 153, 34)',
      'rgb(229, 72, 77)',
    ]);

    expect(await screen.findByRole('heading', { name: 'Distribution' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Heart rate box plot' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Speed box plot' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Pace box plot' })).toBeTruthy();

    const hrStats = screen.getByRole('table', { name: 'Heart rate statistics' });
    for (const label of ['min', 'P25', 'P50', 'P75', 'P90', 'P99', 'max']) {
      expect(within(hrStats).getByText(label)).toBeTruthy();
    }
    expect(within(hrStats).getByText('120')).toBeTruthy();
    expect(within(hrStats).getByText('130')).toBeTruthy();
  });

  it('shows not-found and fetch errors', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/activities/a1/similar') return { items: [] };
      return { items: [] };
    });
    const { unmount } = render(<ActivityDetail {...baseProps} />);
    expect(await screen.findByText('activity not found')).toBeTruthy();
    unmount();

    apiMock.mockImplementation(async (path: string) => {
      if (path === '/activities/a1/similar') return { items: [] };
      throw new Error('detail down');
    });
    render(<ActivityDetail {...baseProps} />);
    expect(await screen.findByText(/detail down/)).toBeTruthy();
  });

  it('resyncs from the owning provider and refreshes the view', async () => {
    mockDetail();
    render(<ActivityDetail {...baseProps} />);
    await screen.findByText(/Morning Ride/);

    fireEvent.click(screen.getByRole('button', { name: 'Re-sync from provider' }));

    expect(await screen.findByText('Re-synced from GARMIN')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/activities/a1/resync', {
      method: 'POST',
      token: 'tok',
    });
    // the post-resync refresh re-reads the detail row
    await waitFor(() =>
      expect(
        apiMock.mock.calls.filter(([path, opts]) => path === '/activities/a1' && !opts?.method),
      ).toHaveLength(2),
    );
  });

  it('surfaces a failed resync result', async () => {
    mockDetail();
    apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/activities/a1' && !opts?.method) {
        return { items: [{ ...activity, series }] };
      }
      if (path === '/activities/a1/similar') return { items: [] };
      if (path === '/activities/a1/resync') {
        return { results: [{ provider: 'GARMIN', status: 'failed', error: 'api down' }] };
      }
      return {};
    });
    render(<ActivityDetail {...baseProps} />);
    await screen.findByText(/Morning Ride/);

    fireEvent.click(screen.getByRole('button', { name: 'Re-sync from provider' }));
    expect(await screen.findByText(/Re-sync failed: GARMIN — api down/)).toBeTruthy();
  });

  it('compares against an activity selected from the advanced-search popup', async () => {
    apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/activities/a1' && !opts?.method) {
        return { items: [{ ...activity, series }] };
      }
      if (path === '/activities/query') {
        return {
          items: [
            { ...activity, id: 'a1', headline: 'Morning Ride', series: undefined },
            {
              ...activity,
              id: 'a2',
              headline: 'Other Ride',
              type: 'RIDE',
              startTime: '2026-11-21T08:00:00.000Z',
              durationS: 3_900,
              movingTimeS: 3_800,
              distanceM: 31_000,
              avgSpeedMs: 8.0,
              series: undefined,
            },
          ],
          nextCursor: null,
        };
      }
      if (path === '/activities/a2') {
        return { items: [{ ...activity, id: 'a2', headline: 'Other Ride', series }] };
      }
      return {};
    });
    render(<ActivityDetail {...baseProps} />);
    await screen.findByText(/Morning Ride/);

    fireEvent.click(screen.getByRole('button', { name: 'Compare with…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Compare with another activity' });
    expect(within(dialog).getByRole('heading', { name: 'Query builder' })).toBeTruthy();

    expect(await within(dialog).findByText('Other Ride')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /Compare Morning Ride/ })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Compare Other Ride' })).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: expect.objectContaining({
        limit: 25,
        types: ['RIDE'],
        distanceMinM: 29_900,
        distanceMaxM: 30_100,
      }),
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Compare Other Ride' }));

    expect(screen.queryByRole('dialog', { name: 'Compare with another activity' })).toBeNull();
    expect(await screen.findByText(/Other Ride/)).toBeTruthy();
    expect((await screen.findAllByText(/Other Ride/)).length).toBeGreaterThan(0);
    expect(apiMock).toHaveBeenCalledWith('/activities/a2', { token: 'tok' });
  });

  it('shows average pace for run-type activities', async () => {
    mockDetail({ type: 'RUN', avgSpeedMs: 1_000 / 360 });
    render(<ActivityDetail {...baseProps} />);

    expect(await screen.findByText('Avg pace')).toBeTruthy();
    expect(screen.getByText('6:00 /km')).toBeTruthy();
  });

  it('maps WMO weather codes to compact icons', () => {
    expect(weatherIcon(null)).toBe('🌡️');
    expect(weatherIcon(0)).toBe('☀️');
    expect(weatherIcon(1)).toBe('🌤️');
    expect(weatherIcon(3)).toBe('☁️');
    expect(weatherIcon(45)).toBe('🌫️');
    expect(weatherIcon(50)).toBe('🌡️');
    expect(weatherIcon(51)).toBe('🌦️');
    expect(weatherIcon(61)).toBe('🌧️');
    expect(weatherIcon(71)).toBe('🌨️');
    expect(weatherIcon(80)).toBe('🌦️');
    expect(weatherIcon(85)).toBe('🌨️');
    expect(weatherIcon(95)).toBe('⛈️');
    expect(weatherIcon(99)).toBe('⛈️');
  });

  it('toggles the shared X axis and persists it in the URL', async () => {
    mockDetail();
    render(<ActivityDetail {...baseProps} />);
    await screen.findByText(/Morning Ride/);

    fireEvent.click(screen.getByRole('button', { name: 'distance' }));
    expect(window.location.search).toContain('x=distance');
    expect(screen.getAllByText('distance (km)').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'time' }));
    expect(window.location.search).not.toContain('x=distance');
  });
});
