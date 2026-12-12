import { useEffect, useMemo, useState } from 'react';
import type {
  Activity,
  ActivityWeather,
  ChartChannelConfig,
  ChartProvider,
  Device,
} from '@stridash/types';
import { buildKmSplits } from '../lib/chart';
import { setLocale } from '../lib/format';
import { LANGUAGES, localeOf, setLang, t, type Lang } from '../lib/i18n/index';
import { ActivityBoxPlots } from './activity-detail/ActivityBoxPlots';
import { ActivityCharts } from './activity-detail/ActivityCharts';
import { ActivityRouteReplay } from './activity-detail/ActivityRouteReplay';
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

const PUBLIC_THEME_KEY = 'stridash.public.theme';
const PUBLIC_LANG_KEY = 'stridash.public.language';

function initialPublicLang(): Lang {
  try {
    const stored = localStorage.getItem(PUBLIC_LANG_KEY) as Lang | null;
    if (stored && LANGUAGES.some((language) => language.code === stored)) return stored;
  } catch {
    // storage can be unavailable; fall through to English
  }
  return 'en';
}

function initialPublicTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem(PUBLIC_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Read-only activity view served by a public capability link. */
export function PublicActivityPage({ shareId }: { shareId: string }) {
  const [data, setData] = useState<PublicActivityPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [xAxis, setXAxis] = useState<'time' | 'distance'>('time');
  const [theme, setTheme] = useState<'dark' | 'light'>(initialPublicTheme);
  const [lang, setLangState] = useState<Lang>(() => {
    const initial = initialPublicLang();
    setLang(initial);
    setLocale(localeOf(initial));
    return initial;
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(PUBLIC_THEME_KEY, theme);
    } catch {
      // preferences are cosmetic
    }
  }, [theme]);

  useEffect(() => {
    setLang(lang);
    setLocale(localeOf(lang));
    document.documentElement.lang = localeOf(lang);
    try {
      localStorage.setItem(PUBLIC_LANG_KEY, lang);
    } catch {
      // preferences are cosmetic
    }
  }, [lang]);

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
        <div className="public-header-actions">
          <span className="pill">{t('public.sharedActivity')}</span>
          <div className="public-controls">
            <select
              value={lang}
              onChange={(e) => {
                const next = e.target.value as Lang;
                // t() reads the module-level language, so switch it before
                // the state update renders the new labels.
                setLang(next);
                setLocale(localeOf(next));
                setLangState(next);
              }}
              aria-label={t('public.language')}
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? '🌙' : '☀️'}{' '}
              {theme === 'light' ? t('public.darkTheme') : t('public.lightTheme')}
            </button>
          </div>
        </div>
      </header>
      <p className="public-readonly">{t('public.readOnly')}</p>
      <ActivitySummary
        act={act}
        canResync={false}
        resyncing={false}
        resyncMsg={null}
        onResync={() => undefined}
      />
      <ActivityRouteReplay series={rows?.[0]?.series ?? null} activityType={act.type} />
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
