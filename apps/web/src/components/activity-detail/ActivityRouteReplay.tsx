import { useEffect, useMemo, useRef, useState } from 'react';
import type { ActivityType } from '@stridash/types';
import { fmtElapsed } from '../../lib/chart';
import { fmtKm, fmtPace, metersPerUnit } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { RouteMap } from '../RouteMap';
import type { ActivitySeriesRow } from './types';

type Series = ActivitySeriesRow['series'];
type RoutePoint = { timeMs: number; lat: number; lng: number };

const PLAYBACK_SPEEDS = [60, 100, 200] as const;
const MAX_ZOOM_OFFSET = 4;

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Last index whose timestamp is at or before target (times are ascending). */
function indexAtOrBefore(times: number[], target: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] ?? 0) <= target) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, Math.min(times.length - 1, lo - 1));
}

function routePoints(series: Series | null): RoutePoint[] {
  const times = series?.timeMs ?? [];
  const lats = series?.latDeg ?? [];
  const lngs = series?.lngDeg ?? [];
  const n = Math.min(times.length, lats.length, lngs.length);
  const points: RoutePoint[] = [];
  for (let i = 0; i < n; i++) {
    const timeMs = times[i];
    const lat = lats[i];
    const lng = lngs[i];
    if (finite(timeMs) && finite(lat) && finite(lng)) points.push({ timeMs, lat, lng });
  }
  return points.sort((a, b) => a.timeMs - b.timeMs);
}

function pointAt(points: RoutePoint[], target: number): RoutePoint | null {
  if (points.length === 0) return null;
  const times = points.map((point) => point.timeMs);
  const i = indexAtOrBefore(times, target);
  const a = points[i]!;
  const b = points[i + 1];
  if (!b) return a;
  const span = b.timeMs - a.timeMs;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (target - a.timeMs) / span)) : 0;
  return {
    timeMs: target,
    lat: a.lat + (b.lat - a.lat) * ratio,
    lng: a.lng + (b.lng - a.lng) * ratio,
  };
}

/** Instantaneous pace in seconds per display unit, falling back to a short
 * distance/time window when the provider did not record speed. */
function paceAt(series: Series, index: number): number | null {
  const speed = series.speedMs?.[index];
  if (finite(speed) && speed > 0.1) return metersPerUnit() / speed;

  const times = series.timeMs ?? [];
  const distances = series.distanceM ?? [];
  if (index <= 0 || !finite(times[index]) || !finite(distances[index])) return null;
  const first = Math.max(0, index - 5);
  const dt = ((times[index] ?? 0) - (times[first] ?? 0)) / 1000;
  const dd = (distances[index] ?? 0) - (distances[first] ?? 0);
  if (dt <= 0 || dd <= 0) return null;
  return metersPerUnit() / (dd / dt);
}

function valueAt(values: number[] | undefined, index: number): number | null {
  const value = values?.[index];
  return finite(value) ? value : null;
}

/** Animated route replay with a live stamina/pace/heart-rate panel. */
export function ActivityRouteReplay({
  series,
  activityType,
}: {
  series: Series | null;
  activityType?: ActivityType;
}) {
  const defaultMarkerInterval = activityType === 'RIDE' || activityType === 'VIRTUAL_RIDE' ? 5 : 1;
  const [showKmMarkers, setShowKmMarkers] = useState(true);
  const [markerIntervalKm, setMarkerIntervalKm] = useState(defaultMarkerInterval);
  const [playing, setPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [speed, setSpeed] = useState<(typeof PLAYBACK_SPEEDS)[number]>(200);
  const [zoomOffset, setZoomOffset] = useState(0);

  const times = series?.timeMs ?? [];
  const points = useMemo(() => routePoints(series), [series]);
  const durationMs = times.length >= 2 ? Math.max(0, (times.at(-1) ?? 0) - (times[0] ?? 0)) : 0;
  const canReplay = points.length >= 2 && durationMs > 0;

  const previousSeries = useRef<Series | null>(series);
  useEffect(() => {
    // State is already initialized from the first series; reset only when the
    // stream changes (for example after a provider re-sync). This also avoids
    // a late mount effect clobbering a user change in the meantime.
    if (previousSeries.current === series) return;
    previousSeries.current = series;
    setPlaying(false);
    setPlayheadMs(0);
    setZoomOffset(0);
    setShowKmMarkers(true);
    setMarkerIntervalKm(defaultMarkerInterval);
  }, [series, defaultMarkerInterval]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = Math.max(0, now - previous);
      previous = now;
      setPlayheadMs((current) => Math.min(durationMs, current + delta * speed));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, durationMs, speed]);

  useEffect(() => {
    if (playing && playheadMs >= durationMs) setPlaying(false);
  }, [playing, playheadMs, durationMs]);

  if (points.length < 2) return null;

  const target = (times[0] ?? 0) + playheadMs;
  const marker = canReplay ? pointAt(points, target) : null;
  const index = times.length ? indexAtOrBefore(times, target) : 0;
  const elapsed = canReplay ? playheadMs : 0;
  const distance = valueAt(series?.distanceM, index);
  const stamina = valueAt(series?.staminaPct, index);
  const hr = valueAt(series?.hrBpm, index);
  const pace = series ? paceAt(series, index) : null;
  const hasStamina = series?.staminaPct?.some(finite) ?? false;
  const staminaWidth = stamina == null ? 0 : Math.min(100, Math.max(0, stamina));

  function togglePlayback(): void {
    if (!canReplay) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (playheadMs >= durationMs) setPlayheadMs(0);
    setPlaying(true);
  }

  return (
    <section className="route-section">
      <div className="route-head">
        <h3>{t('detail.route')}</h3>
        <div className="route-marker-controls">
          <label className="route-toggle">
            <input
              type="checkbox"
              checked={showKmMarkers}
              onChange={(e) => setShowKmMarkers(e.target.checked)}
            />
            {t('detail.kmMarkers')}
          </label>
          {showKmMarkers ? (
            <select
              value={markerIntervalKm}
              aria-label={t('detail.markerInterval')}
              onChange={(e) => setMarkerIntervalKm(Number(e.target.value))}
            >
              <option value={1}>1 km</option>
              <option value={5}>5 km</option>
            </select>
          ) : null}
        </div>
      </div>
      <div className={`race-layout ${canReplay ? '' : 'race-layout-static'}`}>
        <div className="race-map">
          <div className="race-map-tools" role="group" aria-label={t('detail.zoom')}>
            <button
              type="button"
              className="btn ghost small"
              aria-label={t('detail.zoomOut')}
              disabled={zoomOffset === 0}
              onClick={() => setZoomOffset((current) => Math.max(0, current - 1))}
            >
              −
            </button>
            <button type="button" className="btn ghost small" onClick={() => setZoomOffset(0)}>
              {t('detail.zoomFit')}
            </button>
            <button
              type="button"
              className="btn ghost small"
              aria-label={t('detail.zoomIn')}
              disabled={zoomOffset === MAX_ZOOM_OFFSET}
              onClick={() => setZoomOffset((current) => Math.min(MAX_ZOOM_OFFSET, current + 1))}
            >
              +
            </button>
          </div>
          <RouteMap
            latDeg={series?.latDeg}
            lngDeg={series?.lngDeg}
            distanceM={series?.distanceM}
            showKmMarkers={showKmMarkers}
            markerIntervalKm={markerIntervalKm}
            marker={marker}
            zoomOffset={zoomOffset}
          />
        </div>
        {canReplay ? (
          <aside className="race-panel">
            <h4 className="race-title">{t('detail.replay')}</h4>
            <div className="race-controls">
              <button type="button" className="btn small" onClick={togglePlayback}>
                {playing ? t('detail.pause') : t('detail.play')}
              </button>
              <div className="race-speed" role="group" aria-label={t('detail.playbackSpeed')}>
                <span>{t('detail.playbackSpeed')}</span>
                {PLAYBACK_SPEEDS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`btn ghost small ${speed === option ? 'active' : ''}`}
                    onClick={() => setSpeed(option)}
                  >
                    {option}×
                  </button>
                ))}
              </div>
            </div>
            <input
              className="race-scrub"
              type="range"
              min={0}
              max={durationMs}
              step={100}
              value={Math.min(playheadMs, durationMs)}
              aria-label={t('detail.elapsed')}
              onChange={(e) => {
                setPlaying(false);
                setPlayheadMs(Number(e.target.value));
              }}
            />
            <table className="race-stats" aria-label={t('detail.replay')}>
              <tbody>
                <tr>
                  <th>{t('detail.elapsed')}</th>
                  <td>{fmtElapsed(elapsed)}</td>
                </tr>
                <tr>
                  <th>{t('detail.distanceC')}</th>
                  <td>{fmtKm(distance)}</td>
                </tr>
                <tr>
                  <th>{t('detail.energyLeft')}</th>
                  <td>
                    {stamina == null ? '—' : `${Math.round(stamina)}%`}
                    {stamina != null ? (
                      <span className="race-energy-track" aria-hidden="true">
                        <span style={{ width: `${staminaWidth}%` }} />
                      </span>
                    ) : null}
                  </td>
                </tr>
                <tr>
                  <th>{t('detail.pace')}</th>
                  <td>{fmtPace(pace)}</td>
                </tr>
                <tr>
                  <th>{t('series.hr')}</th>
                  <td>{hr == null ? '—' : `${Math.round(hr)} bpm`}</td>
                </tr>
              </tbody>
            </table>
            {!hasStamina ? <p className="muted race-note">{t('detail.noStamina')}</p> : null}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
