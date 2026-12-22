import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Activity, ActivityPage, ActivityType } from '@stridash/types';
import { api } from '../../lib/api';
import {
  activityQueryBody,
  readActivityFilters,
  type ActivityFilterState,
  type ActivityFilters,
} from '../../lib/activity-filters';
import { TYPE_EMOJI, fmtDate, fmtKm, fmtMin, metersPerUnit } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { ActivityFilterBuilder, type GearOption } from '../ActivityFilterBuilder';

/** Modal advanced-search picker for the activity comparison target. */
export function CompareActivityDialog({
  token,
  baseId,
  baseType,
  baseDistanceM,
  gear,
  onSelect,
  onClose,
}: {
  token: string;
  baseId: string;
  baseType: ActivityType;
  baseDistanceM: number | null;
  gear: readonly GearOption[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Activity[]>([]);
  const [applied, setApplied] = useState<ActivityFilters | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [ran, setRan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const initialState = useMemo<ActivityFilterState>(() => {
    const defaults = readActivityFilters('');
    const filters: ActivityFilters = { ...defaults.filters, types: [baseType] };
    const active = ['date', 'types'] as ActivityFilterState['active'];
    if (baseDistanceM === null || !Number.isFinite(baseDistanceM)) {
      return { filters, active };
    }
    const unitM = metersPerUnit();
    const halfBandM = 0.1 * unitM;
    const toDisplay = (meters: number): string => String(Number((meters / unitM).toFixed(2)));
    return {
      filters: {
        ...filters,
        distanceOp: 'between',
        distanceValue: toDisplay(Math.max(0, baseDistanceM - halfBandM)),
        distanceValue2: toDisplay(baseDistanceM + halfBandM),
      },
      active: [...active, 'distance'],
    };
  }, [baseType, baseDistanceM]);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const execute = useCallback(
    async (next: ActivityFilters, cursor: string | null): Promise<boolean> => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);
      try {
        const res = await api<ActivityPage>('/activities/query', {
          method: 'QUERY',
          token,
          body: activityQueryBody(next, { limit: 25, cursor }),
        });
        if (seq !== requestSeq.current) return false;
        setItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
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
  const results = useMemo(
    () => items.filter((activity) => activity.id !== baseId),
    [items, baseId],
  );
  const countLabel = nextCursor
    ? t('search.resultCountMore', { n: results.length })
    : t('search.resultCount', { n: results.length });

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal compare-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <div>
            <h3 id={titleId}>{t('compare.searchTitle')}</h3>
            <p className="muted">{t('compare.searchHint')}</p>
          </div>
          <button
            type="button"
            className="btn ghost small"
            onClick={onClose}
            aria-label={t('common.cancel')}
            title={t('common.cancel')}
          >
            ✕
          </button>
        </div>

        <ActivityFilterBuilder
          basePath={`/activity/${baseId}`}
          gear={gear}
          loading={loading}
          onSearch={handleSearch}
          syncUrl={false}
          initialState={initialState}
        />

        {error && <p className="error">{error}</p>}

        <section className="compare-search-results" aria-label={t('compare.results')}>
          <div className="results-head">
            <h4>{t('compare.results')}</h4>
            {ran && <span className="muted">{countLabel}</span>}
          </div>
          {loading && items.length === 0 && <p>{t('common.loading')}</p>}
          {!loading && ran && results.length === 0 && <p className="empty">{t('search.none')}</p>}
          {results.length > 0 && (
            <div className="table-scroll">
              <table className="list compare-results-table" aria-label={t('compare.results')}>
                <thead>
                  <tr>
                    <th></th>
                    <th>{t('feed.when')}</th>
                    <th>{t('feed.type')}</th>
                    <th>{t('compare.activity')}</th>
                    <th>{t('feed.distance')}</th>
                    <th>{t('feed.time')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((activity) => {
                    const name =
                      activity.headline || activity.workoutName || fmtDate(activity.startTime);
                    return (
                      <tr key={activity.id}>
                        <td>{TYPE_EMOJI[activity.type] ?? '⌚'}</td>
                        <td>{fmtDate(activity.startTime)}</td>
                        <td>{activity.type.toLowerCase().replaceAll('_', ' ')}</td>
                        <td>{name}</td>
                        <td>{fmtKm(activity.distanceM)}</td>
                        <td>{fmtMin(activity.durationS)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn ghost small"
                            aria-label={`${t('compare.select')} ${name}`}
                            onClick={() => onSelect(activity.id)}
                          >
                            {t('compare.select')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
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
        </section>
      </div>
    </div>
  );
}
