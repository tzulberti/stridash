import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchActivityWeather } from '../src/services/weather.js';

const start = new Date('2026-11-27T22:15:16.000Z');

function meteoResponse(
  key: 'minutely_15' | 'hourly',
  times: string[],
  temp = times.map(() => 24.6),
): Response {
  return new Response(
    JSON.stringify({
      [key]: {
        time: times,
        temperature_2m: temp,
        apparent_temperature: temp.map((v) => v + 1),
        precipitation: temp.map(() => 0.2),
        rain: temp.map(() => 0.2),
        weather_code: temp.map(() => 53),
        wind_speed_10m: temp.map(() => 7),
        wind_direction_10m: temp.map(() => 180),
        relative_humidity_2m: temp.map(() => 85),
        cloud_cover: temp.map(() => 90),
        is_day: temp.map(() => 1),
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('activity weather', () => {
  it('samples the activity start and every 30 elapsed minutes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        meteoResponse('minutely_15', [
          '2026-11-27T22:15',
          '2026-11-27T22:30',
          '2026-11-27T22:45',
          '2026-11-27T23:15',
          '2026-11-27T23:45',
          '2026-11-28T00:15',
        ]),
      );
    vi.stubGlobal('fetch', fetchMock);

    // 2h 07m: start, +30, +60, +90, +120 (end is 00:22)
    const weather = await fetchActivityWeather(1.294578, 103.887323, start, 7_643);

    expect(weather.source).toBe('open-meteo');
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
      precipitationMm: 0.2,
      weatherCode: 53,
      windSpeedKmh: 7,
      humidityPct: 85,
      isDay: true,
    });
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toContain('api.open-meteo.com/v1/forecast');
    expect(url).toContain('minutely_15=');
    expect(url).toContain('start_date=2026-11-27');
    expect(url).toContain('end_date=2026-11-28');
  });

  it('falls back to archive hourly data when the forecast endpoint fails', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('forecast unavailable'))
      .mockResolvedValue(
        meteoResponse('hourly', ['2026-11-27T22:00', '2026-11-27T23:00', '2026-11-28T00:00']),
      );
    vi.stubGlobal('fetch', fetchMock);

    const weather = await fetchActivityWeather(1.294578, 103.887323, start, 7_643);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]![0])).toContain('archive-api.open-meteo.com');
    expect(weather.samples).toHaveLength(5);
    expect(weather.samples[0]!.temperatureC).toBe(24.6);
  });

  it('surfaces an empty provider response as an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ minutely_15: { time: [] }, hourly: { time: [] } }), {
          status: 200,
        }),
      ),
    );

    await expect(fetchActivityWeather(1.29, 103.8, start, 3_600)).rejects.toThrow(
      'weather API returned no samples',
    );
  });
});
