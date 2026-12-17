import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  Activity,
  ActivityDistancePoint,
  ActivityPage,
  ActivityType,
  ActivityTypeSummary,
} from '@stridash/types';
import { api } from '../lib/api';
import { ActivityFilterBuilder, type GearOption } from './ActivityFilterBuilder';
import { AdvancedSearchCharts } from './AdvancedSearchCharts';
import { activityQueryBody, type ActivityFilters } from '../lib/activity-filters';
import { FEED_TYPES, TYPE_EMOJI, fmtDate, fmtKm, fmtMin, fmtSpeed } from '../lib/format';
import { t } from '../lib/i18n/index';
import {
  DEFAULT_ACTIVITY_SORT,
  nextActivitySort,
  sortActivities,
  type ActivitySortState,
} from '../lib/activity-sort';
import { SortableTh } from './SortableTh';

function typeLabel(ty: ActivityType): string {
  return ty.toLowerCase().replaceAll('_', ' ');
}

export function AdvancedSearchSection(props: {
  token: string;
  gear: GearOption[];
  openActivity: (id: string) => void;
  onBack: () => void;
}) {
  const { token, gear, openActivity, onBack } = props;
  const [applied, setApplied] = useState<ActivityFilters | null>(null);
  const [items, setItems] = useState<Activity[]>([]);
  const [summary, setSummary] = useState<ActivityTypeSummary[]>([]);
  const [distancePoints, setDistancePoints] = useState<ActivityDistancePoint[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [activitySort, setActivitySort] = useState<ActivitySortState>(DEFAULT_ACTIVITY_SORT);
  const [loading, setLoading] = useState(false);
  const [ran, setRan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const countLabel = useMemo(
    () =>
      nextCursor
        ? t('search.resultCountMore', { n: items.length })
        : t('search.resultCount', { n: items.length }),
    [items.length, nextCursor],
  );
  const orderedSummary = useMemo(() => {
    const rank = new Map(FEED_TYPES.map((type, index) => [type, index]));
    return [...summary].sort(
      (a, b) => (rank.get(a.type) ?? FEED_TYPES.length) - (rank.get(b.type) ?? FEED_TYPES.length),
    );
  }, [summary]);
  const sortedItems = useMemo(() => sortActivities(items, activitySort), [items, activitySort]);
  const toggleSort = (key: ActivitySortState['key']): void =>
    setActivitySort((current) => nextActivitySort(current, key));

  const execute = useCallback(
    async (next: ActivityFilters, cursor: string | null): Promise<boolean> => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);
      try {
        const res = await api<ActivityPage>('/activities/query', {
          method: 'QUERY',
          token,
          body: activityQueryBody(next, { limit: 100, cursor }),
        });
        if (seq !== requestSeq.current) return false;
        setItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
        if (!cursor) {
          setSummary(res.summary ?? []);
          setDistancePoints(res.distancePoints ?? []);
        }
        setNextCursor(res.nextCursor);
        setApplied(next);
        setRan(true);
        return true;
      } catch (err) {
        if (seq !== requestSeq.current) return false;
        setError(String(err).replace(/^Error: /, ''));
        return false;
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [token],
  );

  const handleSearch = useCallback((next: ActivityFilters) => execute(next, null), [execute]);

  return (
    <section className="connections-page advanced-search">
      <button type="button" className="btn ghost small" onClick={onBack}>
        {t('nav.backDashboard')}
      </button>
      <h2>{t('nav.search')}</h2>
      <p className="muted">{t('search.intro')}</p>

      <ActivityFilterBuilder
        basePath="/search"
        gear={gear}
        loading={loading}
        onSearch={handleSearch}
      />

      {error && <p className="error">{error}</p>}

      {(ran || loading) && (
        <section>
          <div className="results-head">
            <h3>{t('search.results')}</h3>
            {ran && <span className="muted">{countLabel}</span>}
          </div>
          {ran && orderedSummary.length > 0 && (
            <div className="card search-summary">
              <h3>{t('search.summary')}</h3>
              <div className="table-scroll">
                <table className="list">
                  <thead>
                    <tr>
                      <th>{t('feed.type')}</th>
                      <th>{t('search.activities')}</th>
                      <th>{t('feed.distance')}</th>
                      <th>{t('feed.time')}</th>
                      <th>{t('search.avgDistance')}</th>
                      <th>{t('search.avgTime')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedSummary.map((row) => (
                      <tr key={row.type}>
                        <td>
                          {TYPE_EMOJI[row.type] ?? '⌚'} {typeLabel(row.type)}
                        </td>
                        <td>{row.count}</td>
                        <td>{fmtKm(row.distanceM)}</td>
                        <td>{fmtMin(row.durationS)}</td>
                        <td>{row.count > 0 ? fmtKm(row.distanceM / row.count) : '—'}</td>
                        <td>{row.count > 0 ? fmtMin(row.durationS / row.count) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {ran && (
            <AdvancedSearchCharts
              points={distancePoints}
              from={applied?.from ?? ''}
              to={applied?.to ?? ''}
            />
          )}
          {loading && items.length === 0 && <p>{t('common.loading')}</p>}
          {ran && items.length === 0 && <p className="empty">{t('search.none')}</p>}
          {items.length > 0 && (
            <>
              <div className="table-scroll">
                <table className="list">
                  <thead>
                    <tr>
                      <th></th>
                      <SortableTh
                        column="startTime"
                        label={t('feed.when')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="type"
                        label={t('feed.type')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="provider"
                        label={t('feed.provider')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="workout"
                        label={t('feed.workout')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="distance"
                        label={t('feed.distance')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="duration"
                        label={t('feed.time')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="avgSpeed"
                        label={t('feed.avgSpeed')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="avgHr"
                        label={t('feed.hr')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <SortableTh
                        column="avgPower"
                        label={t('feed.power')}
                        sort={activitySort}
                        onSort={toggleSort}
                      />
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedItems.map((a) => (
                      <tr key={a.id}>
                        <td>{TYPE_EMOJI[a.type] ?? '⌚'}</td>
                        <td>{fmtDate(a.startTime)}</td>
                        <td>{a.type}</td>
                        <td>{(a.providers ?? []).map((p) => p.toLowerCase()).join(', ')}</td>
                        <td>{a.workoutName ?? '—'}</td>
                        <td>{fmtKm(a.distanceM)}</td>
                        <td>{fmtMin(a.durationS)}</td>
                        <td>{fmtSpeed(a.avgSpeedMs)}</td>
                        <td>{a.avgHr ?? '—'}</td>
                        <td>
                          {a.avgPowerW ?? '—'}
                          {a.avgPowerW != null ? ' W' : ''}
                        </td>
                        <td>
                          <a
                            href={`/activity/${a.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              openActivity(a.id);
                            }}
                          >
                            {t('feed.details')}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {nextCursor && applied && (
                <button
                  type="button"
                  className="btn ghost"
                  disabled={loading}
                  onClick={() => void execute(applied, nextCursor)}
                >
                  {t('search.loadMore')}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}
