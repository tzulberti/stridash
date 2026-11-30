import { useMemo } from 'react';
import type { ChartChannelConfig, ChartProvider } from '@stridash/types';
import { t, type MsgKey } from '../../lib/i18n/index';
import { hrZoneThresholds, ZONE_COLORS, type Point } from '../../lib/chart';
import { orderedChannels, PROVIDER_CHANNELS, SERIES_CHANNELS } from '../../lib/chart-config';
import { LineChart } from '../LineChart';
import type { ActivityDetailRow, ActivitySeriesRow } from './types';

export function ActivityCharts({
  rows,
  act,
  xAxis,
  onXAxisChange,
  chartChannels,
  compareId,
  error,
}: {
  rows: ActivitySeriesRow[] | null;
  act: ActivityDetailRow;
  xAxis: 'time' | 'distance';
  onXAxisChange: (axis: 'time' | 'distance') => void;
  chartChannels: Partial<Record<ChartProvider, ChartChannelConfig[]>>;
  compareId: string;
  error: string | null;
}) {
  const hasDistance = (rows?.[0]?.series.distanceM?.length ?? 0) >= 2;

  // streams come back as labeled numeric arrays aligned with timeMs — plot
  // against the real sample clock so the axes show elapsed time; distance
  // mode plots them against the distance stream instead. The HR chart gets
  // zone coloring derived from the stored per-zone minutes
  const charts = useMemo(() => {
    const s = rows?.[0]?.series;
    const ts = s?.timeMs ?? [];
    if (!s || ts.length < 2) return [];
    const dist = s.distanceM ?? [];
    const byDistance = xAxis === 'distance' && dist.length === ts.length;
    const out: Array<{
      key: string;
      titleKey: MsgKey;
      color: string;
      points: Point[];
      unit: string;
      zones: number[] | null;
    }> = [];
    for (const [key, titleKey, color, unit] of orderedChannels(
      rows?.[0]?.provider,
      chartChannels,
    )) {
      const vals = (s as Record<string, number[] | undefined>)[key];
      if (!vals?.length) continue;
      out.push({
        key,
        titleKey,
        color,
        unit,
        zones: key === 'hrBpm' ? hrZoneThresholds(vals, act?.hrZonesMin ?? null) : null,
        points: vals.map((v, i) => ({
          x: byDistance && dist[i] !== undefined ? dist[i] : (ts[i] ?? i),
          y: v,
        })),
      });
    }
    return out;
  }, [rows, act, xAxis, chartChannels]);

  // provider-recordable channels this activity's series never carries —
  // surfaced under the charts so the missing sections explain themselves
  const missingChannels = (() => {
    if (compareId !== '' || rows === null) return [];
    const row = rows[0];
    if (!row) return [];
    const s = row.series;
    const capable = PROVIDER_CHANNELS[row.provider as ChartProvider];
    if (!s || !capable) return [];
    return capable
      .filter((key) => !(s as Record<string, number[] | undefined>)[key]?.length)
      .map((key) => SERIES_CHANNELS.find(([k]) => k === key)![1]);
  })();

  return (
    <>
      {rows === null && !error ? <p>{t('detail.loadingSeries')}</p> : null}
      {compareId === '' && charts.length > 0 ? (
        <div className="chart-toolbar">
          <h3>{t('detail.charts')}</h3>
          <div className="metric-tabs">
            <button
              className={`btn ghost ${xAxis === 'time' ? 'active' : ''}`}
              onClick={() => onXAxisChange('time')}
            >
              {t('detail.timeTab')}
            </button>
            <button
              className={`btn ghost ${xAxis === 'distance' ? 'active' : ''}`}
              disabled={!hasDistance}
              onClick={() => onXAxisChange('distance')}
            >
              {t('detail.distanceTab')}
            </button>
          </div>
        </div>
      ) : null}
      {/* while a comparison is active the overlaid charts above replace these
          single-activity ones — no duplicated heart-rate/speed walls */}
      {compareId === '' &&
        charts.map((c) => (
          <section key={c.key}>
            <h3>{t(c.titleKey)}</h3>
            <LineChart
              points={c.points}
              color={c.color}
              label={t(c.titleKey)}
              unit={c.unit}
              zoneThresholds={c.zones}
              xMode={xAxis === 'distance' && hasDistance ? 'distance' : 'time'}
            />
            {c.key === 'hrBpm' && c.zones ? (
              <div className="zone-legend">
                {Array.from({ length: c.zones.length + 1 }, (_, i) => (
                  <span key={i} className="zone-item">
                    <span
                      className="zone-sw"
                      style={{ background: ZONE_COLORS[Math.min(i, ZONE_COLORS.length - 1)] }}
                    />
                    Z{i + 1}
                  </span>
                ))}
              </div>
            ) : null}
          </section>
        ))}
      {compareId === '' && rows !== null && charts.length === 0 && !error ? (
        <p className="empty">{t('detail.noSeries')}</p>
      ) : null}
      {compareId === '' && rows !== null && missingChannels.length > 0 ? (
        <p className="muted">
          {t('detail.noChannelData', { channels: missingChannels.join(', ') })}
        </p>
      ) : null}
    </>
  );
}
