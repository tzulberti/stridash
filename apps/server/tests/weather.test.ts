import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchActivityWeather } from '../src/services/weather.js';

const start = new Date('2026-11-27T22:15:16.000Z');

function meteoResponse(
  key: 'minutely_15' | 'hourly',
  times: string[],
  precip = times.map(() => 0.2),
  codes = times.map(() => 53),
): Response {
  return new Response(
    JSON.stringify({
      [key]: {
        time: times,
        temperature_2m: times.map(() => 24.6),
        apparent_temperature: times.map(() => 25.6),
        precipitation: precip,
        rain: precip,
        weather_code: codes,
        wind_speed_10m: times.map(() => 7),
        wind_direction_10m: times.map(() => 180),
        relative_humidity_2m: times.map(() => 85),
        cloud_cover: times.map(() => 90),
        is_day: times.map(() => 1),
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

const emptyResponse = (): Response =>
  new Response(JSON.stringify({ hourly: { time: [] }, minutely_15: { time: [] } }), {
    status: 200,
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('activity weather', () => {
  it('prefers archive reanalysis and samples the activity every 30 minutes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        meteoResponse(
          'hourly',
          ['2026-11-27T22:00', '2026-11-27T23:00', '2026-11-28T00:00'],
          [3.4, 0.9, 0.5],
          [63, 53, 53],
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    // 2h 07m: start, +30, +60, +90, +120 (end is 00:22)
    const weather = await fetchActivityWeather(1.294578, 103.887323, start, 7_643);

    expect(weather.version).toBe(2);
    expect(weather.source).toBe('open-meteo');
    expect(weather.model).toBe('archive');
    expect(weather.resolution).toBe('hourly');
    expect(weather.intervalMinutes).toBe(30);
    expect(weather.samples.map((s) => s.time)).toEqual([
      '2026-11-27T22:15:16.000Z',
      '2026-11-27T22:45:16.000Z',
      '2026-11-27T23:15:16.000Z',
      '2026-11-27T23:45:16.000Z',
      '2026-11-28T00:15:16.000Z',
    ]);
    expect(weather.samples[0]).toMatchObject({
      temperatureC: 24.6,
      apparentTemperatureC: 25.6,
      precipitationMm: 3.4,
      weatherCode: 63,
      windSpeedKmh: 7,
      humidityPct: 85,
      isDay: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toContain('archive-api.open-meteo.com');
    expect(url).toContain('start_date=2026-11-27');
    expect(url).toContain('end_date=2026-11-28');
  });

  it('falls back to 15-minute forecast history when archive is not ready', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(emptyResponse())
      .mockResolvedValue(
        meteoResponse('minutely_15', [
          '2026-11-27T22:15',
          '2026-11-27T22:45',
          '2026-11-27T23:15',
          '2026-11-27T23:45',
          '2026-11-28T00:15',
        ]),
      );
    vi.stubGlobal('fetch', fetchMock);

    const weather = await fetchActivityWeather(1.294578, 103.887323, start, 7_643);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]![0])).toContain('archive-api.open-meteo.com');
    expect(String(fetchMock.mock.calls[1]![0])).toContain('api.open-meteo.com/v1/forecast');
    expect(weather.model).toBe('forecast');
    expect(weather.resolution).toBe('minutely_15');
    expect(weather.samples).toHaveLength(5);
    // 15-minute values are normalised to mm/h for display.
    expect(weather.samples[0]!.precipitationMm).toBeCloseTo(0.8);
  });

  it('surfaces an empty provider response as an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => Promise.resolve(emptyResponse())),
    );

    await expect(fetchActivityWeather(1.29, 103.8, start, 3_600)).rejects.toThrow(
      'weather API returned no samples',
    );
  });
});
