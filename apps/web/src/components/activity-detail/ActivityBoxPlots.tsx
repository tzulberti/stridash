import { metersPerUnit, unitLabel } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { SERIES_CHANNELS } from '../../lib/chart-config';
import { BoxPlot } from '../BoxPlot';
import type { ActivitySeriesRow } from './types';

const channelColor = (key: string): string =>
  SERIES_CHANNELS.find(([channel]) => channel === key)?.[2] ?? '#e5484d';

export function ActivityBoxPlots({
  series,
}: {
  series: ActivitySeriesRow['series'] | null | undefined;
}) {
  const hr = (series?.hrBpm ?? []).filter((v) => Number.isFinite(v) && v > 0);
  const speedFactor = 3600 / metersPerUnit();
  const speed = (series?.speedMs ?? [])
    .filter((v) => Number.isFinite(v) && v >= 0)
    .map((v) => v * speedFactor);
  if (hr.length === 0 && speed.length === 0) return null;

  return (
    <section>
      <h3>{t('detail.distribution')}</h3>
      <div className="box-plots">
        {hr.length > 0 ? (
          <BoxPlot label={t('series.hr')} values={hr} color={channelColor('hrBpm')} unit="bpm" />
        ) : null}
        {speed.length > 0 ? (
          <BoxPlot
            label={t('series.speed')}
            values={speed}
            color={channelColor('speedMs')}
            unit={unitLabel() === 'km' ? 'km/h' : 'mph'}
          />
        ) : null}
      </div>
    </section>
  );
}
