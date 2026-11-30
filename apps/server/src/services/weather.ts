/**
 * On-demand activity weather via Open-Meteo (https://open-meteo.com/).
 *
 * No API key is used. The activity's start coordinate is sampled at the start
 * and every 30 elapsed minutes. Archive reanalysis is preferred because it
 * captures local rain better than the forecast model's history; fresh
 * activities (archive not ready yet) fall back to 15-minute forecast data.
 * Precipitation is exposed as a consistent mm/h rate.
 */

import type { ActivityWeather, ActivityWeatherSample } from '@stridash/types';

const FORECAST_API = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE_API = 'https://archive-api.open-meteo.com/v1/archive';
const INTERVAL_MIN = 30;
export const ACTIVITY_WEATHER_VERSION = 2;
const FIELDS = [
  'temperature_2m',
  'apparent_temperature',
  'precipitation',
  'rain',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
  'relative_humidity_2m',
  'cloud_cover',
  'is_day',
].join(',');

interface MeteoSeries {
  time?: string[];
  temperature_2m?: Array<number | null>;
  apparent_temperature?: Array<number | null>;
  precipitation?: Array<number | null>;
  rain?: Array<number | null>;
  weather_code?: Array<number | null>;
  wind_speed_10m?: Array<number | null>;
  wind_direction_10m?: Array<number | null>;
  relative_humidity_2m?: Array<number | null>;
  cloud_cover?: Array<number | null>;
  is_day?: Array<number | null>;
}

interface MeteoResponse {
  hourly?: MeteoSeries;
  minutely_15?: MeteoSeries;
  error?: boolean;
  reason?: string;
}

function targetTimes(start: Date, durationS: number): number[] {
  const startMs = start.getTime();
  const endMs = startMs + durationS * 1000;
  const out: number[] = [];
  for (let t = startMs; t < endMs; t += INTERVAL_MIN * 60_000) out.push(t);
  if (out.length === 0) out.push(startMs);
  return out;
}

function nearestIndex(times: string[] | undefined, targetMs: number): number {
  if (!times?.length) return -1;
  let best = 0;
  let bestDelta = Infinity;
  for (let i = 0; i < times.length; i++) {
    const t = Date.parse(`${times[i]}Z`);
    if (!Number.isFinite(t)) continue;
    const delta = Math.abs(t - targetMs);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = i;
    }
  }
  return bestDelta === Infinity ? -1 : best;
}

function sample(
  series: MeteoSeries,
  targetMs: number,
  precipitationScale: number,
): ActivityWeatherSample {
  const i = nearestIndex(series.time, targetMs);
  const value = (key: keyof MeteoSeries): number | null => {
    if (i < 0) return null;
    const arr = series[key] as Array<number | null> | undefined;
    return arr?.[i] ?? null;
  };
  const precip = value('precipitation');
  const rain = value('rain');
  const isDay = value('is_day');
  return {
    time: new Date(targetMs).toISOString(),
    temperatureC: value('temperature_2m'),
    apparentTemperatureC: value('apparent_temperature'),
    // 15-minute source values are mm/15min; expose a consistent mm/h rate.
    precipitationMm: precip === null ? null : precip * precipitationScale,
    rainMm: rain === null ? null : rain * precipitationScale,
    weatherCode: value('weather_code'),
    windSpeedKmh: value('wind_speed_10m'),
    windDirectionDeg: value('wind_direction_10m'),
    humidityPct: value('relative_humidity_2m'),
    cloudCoverPct: value('cloud_cover'),
    isDay: isDay === null ? null : isDay === 1,
  };
}

function hasWeatherData(series: MeteoSeries | undefined): series is MeteoSeries {
  if (!series?.time?.length) return false;
  return (
    (series.precipitation?.some((v) => v !== null) ?? false) ||
    (series.weather_code?.some((v) => v !== null) ?? false)
  );
}

async function getJson(url: string): Promise<MeteoResponse> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Stridash/0.1 (self-hosted activity weather)' },
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => null)) as MeteoResponse | null;
  if (!res.ok || !json || json.error) {
    throw new Error(json?.reason ?? `weather API returned HTTP ${res.status}`);
  }
  return json;
}

/**
 * Fetch and shape 30-minute samples. Caller caches the returned object on the
 * activity; this function performs no database writes.
 */
export async function fetchActivityWeather(
  latitude: number,
  longitude: number,
  start: Date,
  durationS: number,
): Promise<ActivityWeather> {
  const startDate = start.toISOString().slice(0, 10);
  const endDate = new Date(start.getTime() + durationS * 1000).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    start_date: startDate,
    end_date: endDate,
    timezone: 'UTC',
    cell_selection: 'nearest',
    minutely_15: FIELDS,
    hourly: FIELDS,
  });

  // Reanalysis is much better at capturing local convective rain than the
  // forecast model's history, but it only appears after a short delay. Try it
  // first and fall back to the 15-minute forecast history for fresh activities.
  let series: MeteoSeries | undefined;
  let model: ActivityWeather['model'] = 'archive';
  let resolution: ActivityWeather['resolution'] = 'hourly';
  try {
    const archiveParams = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      start_date: startDate,
      end_date: endDate,
      timezone: 'UTC',
      cell_selection: 'nearest',
      hourly: FIELDS,
    });
    const archive = await getJson(`${ARCHIVE_API}?${archiveParams.toString()}`);
    if (hasWeatherData(archive.hourly)) series = archive.hourly;
  } catch {
    // Not archived yet (or transient failure) — use the forecast model below.
  }

  if (!series) {
    const forecast = await getJson(`${FORECAST_API}?${params.toString()}`);
    model = 'forecast';
    if (hasWeatherData(forecast.minutely_15)) {
      series = forecast.minutely_15;
      resolution = 'minutely_15';
    } else if (hasWeatherData(forecast.hourly)) {
      series = forecast.hourly;
    }
  }
  if (!series) throw new Error('weather API returned no samples');

  return {
    version: ACTIVITY_WEATHER_VERSION,
    source: 'open-meteo',
    model,
    resolution,
    fetchedAt: new Date().toISOString(),
    latitude,
    longitude,
    intervalMinutes: INTERVAL_MIN,
    samples: targetTimes(start, durationS).map((t) =>
      sample(series, t, resolution === 'minutely_15' ? 4 : 1),
    ),
  };
}
