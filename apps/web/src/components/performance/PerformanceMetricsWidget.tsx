import type { ActivityPerformancePoint } from '@stridash/types';
import type { Point } from '../../lib/chart';
import { t } from '../../lib/i18n/index';
import { LineChart } from '../LineChart';

function parseBound(value: string | undefined, endOfDay: boolean): number | undefined {
  if (!value) return undefined;
  const ms = Date.parse(
    value.includes('T') ? value : `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`,
  );
  return Number.isFinite(ms) ? ms : undefined;
}

function metricPoints(
  points: readonly ActivityPerformancePoint[],
  pick: (point: ActivityPerformancePoint) => number | null | undefined,
): Point[] {
  return points
    .map((point) => ({ x: Date.parse(point.startTime), y: pick(point) }))
    .filter(
      (point): point is { x: number; y: number } =>
        Number.isFinite(point.x) && point.y != null && point.y > 0,
    )
    .sort((a, b) => a.x - b.x);
}

/** Activity-level training load and VO2 max over the filtered date range. */
export function PerformanceMetricsWidget({
  points,
  from,
  to,
}: {
  points: readonly ActivityPerformancePoint[];
  from?: string;
  to?: string;
}) {
  const load = metricPoints(points, (point) => point.trainingLoad);
  const vo2max = metricPoints(points, (point) => point.vo2max);
  if (load.length === 0 && vo2max.length === 0) return null;

  const xMin = parseBound(from, false);
  const xMax = parseBound(to, true);

  return (
    <section className="card performance-widget performance-metrics-widget">
      <div className="performance-widget-head">
        <div>
          <h3>{t('performance.metricsTimeline')}</h3>
          <p className="muted">{t('performance.metricsHint')}</p>
        </div>
      </div>
      {load.length > 0 && (
        <section className="performance-timeline-section">
          <h4>{t('detail.trainingLoad')}</h4>
          <LineChart
            points={load}
            color="#d29922"
            label={t('detail.trainingLoad')}
            ariaLabel={`${t('detail.trainingLoad')} ${t('performance.byActivity')}`}
            xMin={xMin}
            xMax={xMax}
          />
        </section>
      )}
      {vo2max.length > 0 && (
        <section className="performance-timeline-section">
          <h4>{t('detail.vo2max')}</h4>
          <LineChart
            points={vo2max}
            color="#30a46c"
            label={t('detail.vo2max')}
            ariaLabel={`${t('detail.vo2max')} ${t('performance.byActivity')}`}
            unit=" mL/kg/min"
            xMin={xMin}
            xMax={xMax}
          />
        </section>
      )}
    </section>
  );
}
