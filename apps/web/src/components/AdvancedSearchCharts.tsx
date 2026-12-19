import { useEffect, useMemo, useState } from 'react';
import type { ActivityDistancePoint, ActivityType } from '@stridash/types';
import { fmtDay, monthShort, type Point } from '../lib/chart';
import { groupDistancePoints, type DistanceGrouping } from '../lib/distance-chart';
import { FEED_TYPES, metersPerUnit, unitLabel } from '../lib/format';
import { t } from '../lib/i18n/index';
import { BarChart } from './BarChart';
import { LineChart } from './LineChart';

type TypeFilter = ActivityType | '';

/** Full-result distance charts for advanced search, optionally filtered by type. */
export function AdvancedSearchCharts({
  points,
  from,
  to,
}: {
  points: ActivityDistancePoint[];
  /** Applied search bounds (YYYY-MM-DD); the charts keep this full X domain. */
  from?: string;
  to?: string;
}) {
  const [type, setType] = useState<TypeFilter>('');
  const [grouping, setGrouping] = useState<DistanceGrouping>('day');

  const availableTypes = useMemo(() => {
    const seen = new Set(points.map((point) => point.type));
    return FEED_TYPES.filter((candidate) => seen.has(candidate));
  }, [points]);

  useEffect(() => {
    if (type && !availableTypes.includes(type)) setType('');
  }, [availableTypes, type]);

  const filtered = useMemo(() => {
    return points
      .filter((point) => (!type || point.type === type) && point.distanceM !== null)
      .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  }, [points, type]);

  const unitM = metersPerUnit();
  const domain = useMemo(() => {
    const fromMs = from ? Date.parse(`${from}T00:00:00.000Z`) : NaN;
    const toMs = to ? Date.parse(`${to}T23:59:59.999Z`) : NaN;
    const first = filtered[0] ? Date.parse(filtered[0].startTime) : NaN;
    const last = filtered.at(-1) ? Date.parse(filtered.at(-1)!.startTime) : NaN;
    const start = Number.isFinite(fromMs) ? fromMs : first;
    const end = Number.isFinite(toMs) ? Math.max(toMs, last) : last;
    return { start, end };
  }, [filtered, from, to]);
  const grouped = useMemo(() => groupDistancePoints(filtered, grouping), [filtered, grouping]);
  const clampX = (timeMs: number): number => {
    let x = timeMs;
    if (Number.isFinite(domain.start)) x = Math.max(x, domain.start);
    if (Number.isFinite(domain.end)) x = Math.min(x, domain.end);
    return x;
  };
  const bucketLabel = (timeMs: number): string => {
    if (grouping === 'week') return t('chart.weekOf', { date: fmtDay(timeMs) });
    if (grouping === 'month') {
      const d = new Date(timeMs);
      return `${monthShort(d)} ${d.getUTCFullYear()}`;
    }
    return fmtDay(timeMs);
  };
  const activityPoints = grouped.map((bucket) => ({
    x: clampX(bucket.timeMs),
    y: bucket.distanceM / unitM,
    label: bucketLabel(bucket.timeMs),
  }));
  const cumulativePoints = (() => {
    if (grouped.length === 0) return [];
    let total = 0;
    const startX = Number.isFinite(domain.start) ? domain.start : clampX(grouped[0]!.timeMs);
    const out: Point[] = [{ x: startX, y: 0, label: fmtDay(startX) }];
    for (const bucket of grouped) {
      total += bucket.distanceM / unitM;
      out.push({ x: clampX(bucket.timeMs), y: total, label: bucketLabel(bucket.timeMs) });
    }
    if (Number.isFinite(domain.end) && domain.end > out[out.length - 1]!.x) {
      out.push({ x: domain.end, y: total });
    }
    return out;
  })();
  const distanceTitle =
    grouping === 'day'
      ? t('search.distanceByDay')
      : grouping === 'week'
        ? t('search.distanceByWeek')
        : t('search.distanceByMonth');

  if (points.length === 0) return null;

  return (
    <section className="card search-charts">
      <div className="search-charts-head">
        <div>
          <h3>{t('search.charts')}</h3>
          <p className="muted">{t('search.chartsHint')}</p>
        </div>
        <div className="search-charts-controls">
          <label className="search-chart-filter">
            <span>{t('feed.type')}</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as TypeFilter)}
              aria-label={t('feed.type')}
            >
              <option value="">{t('dash.allTypes')}</option>
              {availableTypes.map((option) => (
                <option key={option} value={option}>
                  {option.toLowerCase().replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label className="search-chart-filter">
            <span>{t('search.groupBy')}</span>
            <select
              value={grouping}
              onChange={(e) => setGrouping(e.target.value as DistanceGrouping)}
              aria-label={t('search.groupBy')}
            >
              <option value="day">{t('search.groupDay')}</option>
              <option value="week">{t('search.groupWeek')}</option>
              <option value="month">{t('search.groupMonth')}</option>
            </select>
          </label>
        </div>
      </div>

      <section className="search-chart">
        <h4>{distanceTitle}</h4>
        <BarChart
          points={activityPoints}
          color="#30a46c"
          label={unitLabel()}
          ariaLabel={distanceTitle}
          unit={` ${unitLabel()}`}
          xMin={Number.isFinite(domain.start) ? domain.start : undefined}
          xMax={Number.isFinite(domain.end) ? domain.end : undefined}
          xTickMode={grouping === 'month' ? 'points' : 'time'}
        />
      </section>

      <section className="search-chart">
        <h4>{t('search.cumulativeChart')}</h4>
        <LineChart
          points={cumulativePoints}
          color="#3e8ef7"
          label={unitLabel()}
          ariaLabel={t('search.cumulativeChart')}
          unit={` ${unitLabel()}`}
          xMin={Number.isFinite(domain.start) ? domain.start : undefined}
          xMax={Number.isFinite(domain.end) ? domain.end : undefined}
        />
      </section>
    </section>
  );
}
