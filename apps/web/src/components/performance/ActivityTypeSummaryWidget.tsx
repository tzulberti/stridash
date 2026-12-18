import { useMemo } from 'react';
import type { ActivityType, ActivityTypeSummary } from '@stridash/types';
import { FEED_TYPES, TYPE_EMOJI, fmtKm, fmtMin } from '../../lib/format';
import { t } from '../../lib/i18n/index';

function typeLabel(ty: ActivityType): string {
  return ty.toLowerCase().replaceAll('_', ' ');
}

/** Per-activity-type totals for the full filtered result set. */
export function ActivityTypeSummaryWidget({
  summary,
}: {
  summary: readonly ActivityTypeSummary[];
}) {
  const orderedSummary = useMemo(() => {
    const rank = new Map(FEED_TYPES.map((type, index) => [type, index]));
    return [...summary].sort(
      (a, b) => (rank.get(a.type) ?? FEED_TYPES.length) - (rank.get(b.type) ?? FEED_TYPES.length),
    );
  }, [summary]);

  if (orderedSummary.length === 0) return null;

  return (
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
  );
}
