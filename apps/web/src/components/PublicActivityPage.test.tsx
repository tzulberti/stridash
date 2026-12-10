import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PublicActivityPage } from './PublicActivityPage';
import { setLang } from '../lib/i18n/index';
import { setLocale } from '../lib/format';

const payload = {
  sharedAt: '2026-12-08T08:00:00.000Z',
  activity: {
    id: 'a1',
    headline: 'Shared marathon',
    type: 'RUN',
    startTime: '2026-12-06T20:36:06.000Z',
    durationS: 19_773,
    movingTimeS: 19_594,
    distanceM: 42_776.48,
    avgSpeedMs: 2.16,
    maxSpeedMs: 5.08,
    totalAscentM: 110,
    totalDescentM: 110,
    avgHr: 153,
    maxHr: 176,
    avgPowerW: 231,
    maxPowerW: 620,
    avgCadence: 80,
    maxCadence: 90,
    caloriesKcal: 3405,
    tags: [],
    indoor: false,
    hrZonesMin: [1, 2, 3, 4, 5],
    device: { model: 'Forerunner 955', manufacturer: 'garmin' },
    weather: null,
  },
  series: [
    {
      provider: 'GARMIN',
      sampleCount: 3,
      series: {
        timeMs: [0, 1000, 2000],
        distanceM: [0, 500, 1000],
        latDeg: [1.29, 1.291, 1.292],
        lngDeg: [103.8, 103.801, 103.802],
        hrBpm: [140, 150, 160],
        speedMs: [2.5, 2.7, 2.9],
      },
    },
  ],
};

beforeEach(() => {
  setLang('en');
  setLocale('en');
  localStorage.clear();
  document.documentElement.dataset.theme = 'dark';
  document.documentElement.lang = 'en';
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PublicActivityPage', () => {
  it('renders a shared activity without authentication chrome', async () => {
    render(<PublicActivityPage shareId="share-1" />);

    expect(await screen.findByText(/Shared marathon/)).toBeTruthy();
    expect(screen.getByText('Shared activity')).toBeTruthy();
    expect(screen.getByText('Shared publicly · read-only')).toBeTruthy();
    expect(screen.getByText('42.78 km')).toBeTruthy();
    expect(screen.getByText('Forerunner 955')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith('/api/public/activities/share-1', { cache: 'no-store' });
  });

  it('lets public visitors choose the language and light theme', async () => {
    render(<PublicActivityPage shareId="share-1" />);
    await screen.findByText(/Shared marathon/);

    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'fr' } });
    expect(await screen.findByText('Activité partagée')).toBeTruthy();
    expect(screen.getByText('Partagée publiquement · lecture seule')).toBeTruthy();
    expect(document.documentElement.lang).toBe('fr');

    fireEvent.click(screen.getByRole('button', { name: /Thème clair/ }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('stridash.public.theme')).toBe('light');
    expect(screen.getByRole('button', { name: /Thème sombre/ })).toBeTruthy();
  });
});
