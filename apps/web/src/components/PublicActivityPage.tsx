import { useEffect, useMemo, useState } from 'react';
import type {
  Activity,
  ActivityWeather,
  ChartChannelConfig,
  ChartProvider,
  Device,
} from '@stridash/types';
import { buildKmSplits } from '../lib/chart';
import { t } from '../lib/i18n/index';
import { RouteMap } from './RouteMap';
import { ActivityBoxPlots } from './activity-detail/ActivityBoxPlots';
import { ActivityCharts } from './activity-detail/ActivityCharts';
import { ActivitySplits } from './activity-detail/ActivitySplits';
import { ActivitySummary } from './activity-detail/ActivitySummary';
import { ActivityWeatherSection } from './activity-detail/ActivityWeather';
import { ActivityZones } from './activity-detail/ActivityZones';
import type { ActivityDetailRow, ActivitySeriesRow } from './activity-detail/types';

interface PublicActivityPayload {
  sharedAt: string;
  activity: Omit<Activity, 'userId' | 'notes' | 'raw' | 'detailRaw'> & {
    device?: Pick<Device, 'model' | 'manufacturer'> | null;
  };
  series: ActivitySeriesRow[];
}

/** Read-only activity view served by a public capability link. */
export function PublicActivityPage({ shareId }: { shareId: string }) {
  const [data, setData] = useState<PublicActivityPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [xAxis, setXAxis] = useState<'time' | 'distance'>('time');
  const [showKmMarkers, setShowKmMarkers] = useState(true);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    fetch(`/api/public/activities/${encodeURIComponent(shareId)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        return (await res.json()) as PublicActivityPayload;
      })
      .then((payload) => {
        if (alive) setData(payload);
      })
      .catch(() => {
        if (alive) setError(t('public.unavailable'));
      });
    return () => {
      alive = false;
    };
  }, [shareId]);

  const act = data?.activity as ActivityDetailRow | undefined;
  const rows = data?.series ?? null;
  const splits = useMemo(() => {
    const series = rows?.[0]?.series;
    return series ? buildKmSplits(series) : null;
  }, [rows]);
  const gps = useMemo(
    () =>
      rows?.find((r) => (r.series.latDeg?.length ?? 0) >= 2 && (r.series.lngDeg?.length ?? 0) >= 2)
        ?.series ?? null,
    [rows],
  );
  const emptyChannels: Partial<Record<ChartProvider, ChartChannelConfig[]>> = {};

  if (error) {
    return (
      <main className="public-page">
        <header className="public-header">
          <a className="public-brand" href="/">
            🦾 Stridash
          </a>
        </header>
        <p className="empty">{error}</p>
      </main>
    );
  }
  if (!act) {
    return (
      <main className="public-page">
        <header className="public-header">
          <a className="public-brand" href="/">
            🦾 Stridash
          </a>
        </header>
        <p>{t('common.loading')}</p>
      </main>
    );
  }

  return (
    <main className="public-page">
      <header className="public-header">
        <a className="public-brand" href="/">
          🦾 Stridash
        </a>
        <span className="pill">{t('public.sharedActivity')}</span>
      </header>
      <p className="public-readonly">{t('public.readOnly')}</p>
      <ActivitySummary
        act={act}
        canResync={false}
        resyncing={false}
        resyncMsg={null}
        onResync={() => undefined}
      />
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
      <ActivityWeatherSection
        weather={(act.weather as ActivityWeather | null | undefined) ?? null}
      />
      <ActivitySplits splits={splits} />
      <ActivityBoxPlots series={rows?.[0]?.series} />
      <ActivityCharts
        rows={rows}
        act={act}
        xAxis={xAxis}
        onXAxisChange={setXAxis}
        chartChannels={emptyChannels}
        compareId=""
        error={null}
      />
      {act.hrZonesMin?.length ? <ActivityZones minutes={act.hrZonesMin} /> : null}
      <footer className="public-footer">{t('footer.line')}</footer>
    </main>
  );
}
