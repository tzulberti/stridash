import { useEffect, useMemo, useState } from 'react';
import type { Activity, ChartChannelConfig, ChartProvider } from '@stridash/types';
import { buildKmSplits } from '../lib/chart';
import { t } from '../lib/i18n/index';
import { RouteMap } from './RouteMap';
import { ActivityBoxPlots } from './activity-detail/ActivityBoxPlots';
import { ActivityCharts } from './activity-detail/ActivityCharts';
import { ActivityComparison } from './activity-detail/ActivityComparison';
import { ActivitySplits } from './activity-detail/ActivitySplits';
import { ActivityShareControl } from './activity-detail/ActivityShareControl';
import { ActivitySummary } from './activity-detail/ActivitySummary';
import { ActivityZones } from './activity-detail/ActivityZones';
import { ActivityWeatherSection } from './activity-detail/ActivityWeather';
import { useActivityComparison } from './activity-detail/useActivityComparison';
import { useActivityDetail } from './activity-detail/useActivityDetail';
import { useActivityResync } from './activity-detail/useActivityResync';

export { weatherIcon } from './activity-detail/ActivityWeather';

export function ActivityDetail({
  id,
  token,
  preview,
  onBack,
  chartChannels,
}: {
  id: string;
  token: string;
  /** summary row known from the dashboard list — instant header on click; a
   * deep-linked URL has none and just starts with the fetch */
  preview: Activity | null;
  onBack: () => void;
  /** per-provider chart visibility/order from the user's Settings */
  chartChannels: Partial<Record<ChartProvider, ChartChannelConfig[]>>;
}) {
  const { act, rows, weather, error, refresh } = useActivityDetail({ id, token, preview });
  /** shared X axis for the stream charts: elapsed time (default) or distance */
  const [xAxis, setXAxis] = useState<'time' | 'distance'>(() =>
    new URLSearchParams(window.location.search).get('x') === 'distance' ? 'distance' : 'time',
  );
  const [showKmMarkers, setShowKmMarkers] = useState(true);

  // keep the choice in the URL so axis-shared activity links match the view
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (xAxis === 'distance') q.set('x', 'distance');
    else q.delete('x');
    const s = q.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
  }, [xAxis]);

  const { canResync, resyncing, resyncMsg, resyncActivity } = useActivityResync({
    id,
    token,
    act,
    preview,
    refresh,
  });

  const gps = useMemo(
    () =>
      rows?.find((r) => (r.series.latDeg?.length ?? 0) >= 2 && (r.series.lngDeg?.length ?? 0) >= 2)
        ?.series ?? null,
    [rows],
  );

  // per-unit split table (needs a distance stream ≥ 1 unit)
  const splits = useMemo(() => {
    const s = rows?.[0]?.series;
    if (!s) return null;
    return buildKmSplits(s);
  }, [rows]);

  const comparison = useActivityComparison({
    id,
    token,
    act,
    rows,
    splits,
    chartChannels,
  });

  if (error) return <p className="error">{error}</p>;
  if (!act) return <p>{t('detail.loading')}</p>;

  return (
    <div>
      <button className="btn" onClick={onBack}>
        {t('nav.backDetail')}
      </button>
      <ActivitySummary
        act={act}
        canResync={canResync}
        resyncing={resyncing}
        resyncMsg={resyncMsg}
        onResync={() => void resyncActivity()}
      />
      <ActivityShareControl id={id} token={token} />
      {gps ? (
        <section className="route-section">
          <div className="route-head">
            <h3>{t('detail.route')}</h3>
            <label className="route-toggle">
              <input
                type="checkbox"
                checked={showKmMarkers}
                onChange={(e) => setShowKmMarkers(e.target.checked)}
              />
              {t('detail.kmMarkers')}
            </label>
          </div>
          <RouteMap
            latDeg={gps.latDeg}
            lngDeg={gps.lngDeg}
            distanceM={gps.distanceM}
            showKmMarkers={showKmMarkers}
          />
        </section>
      ) : null}
      <ActivityWeatherSection weather={weather} />
      <ActivitySplits splits={splits} />
      <ActivityComparison act={act} comparison={comparison} />
      <ActivityCharts
        rows={rows}
        act={act}
        xAxis={xAxis}
        onXAxisChange={setXAxis}
        chartChannels={chartChannels}
        compareId={comparison.compareId}
        error={error}
      />
      <ActivityBoxPlots series={rows?.[0]?.series} />
      {act.hrZonesMin?.length ? <ActivityZones minutes={act.hrZonesMin} /> : null}
      {act.notes ? (
        <section>
          <h3>{t('detail.notes')}</h3>
          <p>{act.notes}</p>
        </section>
      ) : null}
    </div>
  );
}
