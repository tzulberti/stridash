import type { ActivityWeather } from '@stridash/types';
import { fmtTime } from '../../lib/format';
import { t } from '../../lib/i18n/index';

/** WMO weather code → a compact visual cue; details stay textual. */
export function weatherIcon(code: number | null): string {
  if (code === null) return '🌡️';
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '🌨️';
  if (code >= 80 && code <= 82) return '🌦️';
  if (code >= 85 && code <= 86) return '🌨️';
  if (code >= 95) return '⛈️';
  return '🌡️';
}

export function ActivityWeatherSection({ weather }: { weather: ActivityWeather | null }) {
  if (!weather?.samples?.length) return null;
  return (
    <section className="weather-section">
      <h3>{t('detail.weather')}</h3>
      <div className="weather-strip">
        {weather.samples.map((s) => (
          <div key={s.time} className="weather-sample">
            <div className="weather-time">{fmtTime(s.time)}</div>
            <div className="weather-main">
              <span aria-hidden="true">{weatherIcon(s.weatherCode)}</span>
              <span>{s.temperatureC != null ? `${Math.round(s.temperatureC)}°C` : '—'}</span>
              <span className="weather-temp-label">{t('detail.weatherActual')}</span>
            </div>
            <div className="weather-detail">
              {s.apparentTemperatureC != null
                ? `${t('detail.weatherFeels')} ${Math.round(s.apparentTemperatureC)}°C`
                : `${t('detail.weatherFeels')} —`}
            </div>
            <div className="weather-detail">
              {s.precipitationMm != null
                ? `${s.precipitationMm.toFixed(1)} mm/h ${t('detail.rain')}`
                : '—'}
            </div>
            <div className="weather-detail">
              {s.windSpeedKmh != null
                ? `${Math.round(s.windSpeedKmh)} km/h ${t('detail.wind')}`
                : '—'}
            </div>
          </div>
        ))}
      </div>
      <p className="conn-sub weather-source">{t('detail.weatherSource')}</p>
    </section>
  );
}
