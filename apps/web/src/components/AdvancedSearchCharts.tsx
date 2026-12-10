import { useEffect, useMemo, useState } from 'react';
import type { ActivityDistancePoint, ActivityType } from '@stridash/types';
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
  const activityPoints = useMemo(
    () =>
      filtered.map((point) => ({
        x: Date.parse(point.startTime),
        y: (point.distanceM ?? 0) / unitM,
      })),
    [filtered, unitM],
  );
  const cumulativePoints = useMemo(() => {
    if (filtered.length === 0) return [];
    let total = 0;
    const out = [
      {
        x: Number.isFinite(domain.start) ? domain.start : Date.parse(filtered[0]!.startTime) - 1,
        y: 0,
      },
    ];
    for (const point of filtered) {
      total += (point.distanceM ?? 0) / unitM;
      out.push({ x: Date.parse(point.startTime), y: total });
    }
    if (Number.isFinite(domain.end) && domain.end > out[out.length - 1]!.x) {
      out.push({ x: domain.end, y: total });
    }
    return out;
  }, [filtered, unitM, domain]);

  if (points.length === 0) return null;

  return (
    <section className="card search-charts">
      <div className="search-charts-head">
        <div>
          <h3>{t('search.charts')}</h3>
          <p className="muted">{t('search.chartsHint')}</p>
        </div>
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
      </div>

      <section className="search-chart">
        <h4>{t('search.distanceChart')}</h4>
        <BarChart
          points={activityPoints}
          color="#30a46c"
          label={unitLabel()}
          ariaLabel={t('search.distanceChart')}
          unit={` ${unitLabel()}`}
          xMin={Number.isFinite(domain.start) ? domain.start : undefined}
          xMax={Number.isFinite(domain.end) ? domain.end : undefined}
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
