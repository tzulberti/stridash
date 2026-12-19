import { useEffect, useMemo, useState } from 'react';
import type { ActivityDistancePoint, ActivityType, ActivityTypeSummary } from '@stridash/types';
import {
  countDistanceBuckets,
  type DistanceBucketId,
  type KnownDistanceBucketId,
} from '../../lib/distance-buckets';
import { FEED_TYPES, TYPE_EMOJI, fmtKm, fmtMin } from '../../lib/format';
import { t, type MsgKey } from '../../lib/i18n/index';

function typeLabel(ty: ActivityType): string {
  return ty.toLowerCase().replaceAll('_', ' ');
}

const BUCKETS: ReadonlyArray<{
  id: DistanceBucketId;
  label: MsgKey;
  range: string;
}> = [
  { id: '5k', label: 'summary.bucket5k', range: '5–5.1 km' },
  { id: '10k', label: 'summary.bucket10k', range: '10–10.1 km' },
  { id: '15k', label: 'summary.bucket15k', range: '15–15.2 km' },
  { id: 'half', label: 'summary.bucketHalf', range: '21.1–21.3 km' },
  { id: 'overHalf', label: 'summary.bucketOverHalf', range: '21.3–42 km' },
  { id: 'marathon', label: 'summary.bucketMarathon', range: '42–43 km' },
  { id: 'other', label: 'summary.bucketOther', range: '' },
];

/** Per-activity-type totals for the full filtered result set, with a
 * clickable distance breakdown per type. */
export function ActivityTypeSummaryWidget({
  summary,
  points,
  onDistanceClick,
}: {
  summary: readonly ActivityTypeSummary[];
  points: readonly ActivityDistancePoint[];
  onDistanceClick?: (type: ActivityType, bucket: KnownDistanceBucketId) => void;
}) {
  const [selectedType, setSelectedType] = useState<ActivityType | null>(null);
  const orderedSummary = useMemo(() => {
    const rank = new Map(FEED_TYPES.map((type, index) => [type, index]));
    return [...summary].sort(
      (a, b) => (rank.get(a.type) ?? FEED_TYPES.length) - (rank.get(b.type) ?? FEED_TYPES.length),
    );
  }, [summary]);

  useEffect(() => {
    if (selectedType && !orderedSummary.some((row) => row.type === selectedType)) {
      setSelectedType(null);
    }
  }, [orderedSummary, selectedType]);

  const bucketCounts = useMemo(
    () => (selectedType ? countDistanceBuckets(points, selectedType) : null),
    [points, selectedType],
  );

  if (orderedSummary.length === 0) return null;

  function toggleType(type: ActivityType): void {
    setSelectedType((current) => (current === type ? null : type));
  }

  return (
    <div className="card search-summary">
      <h3>{t('search.summary')}</h3>
      <div className="table-scroll">
        <table className="list summary-type-table" aria-label={t('search.summary')}>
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
            {orderedSummary.map((row) => {
              const selected = selectedType === row.type;
              return (
                <tr
                  key={row.type}
                  className={`summary-type-row ${selected ? 'selected' : ''}`}
                  onClick={() => toggleType(row.type)}
                >
                  <td>
                    <button
                      type="button"
                      className="summary-type-button"
                      aria-expanded={selected}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleType(row.type);
                      }}
                    >
                      <span>
                        {TYPE_EMOJI[row.type] ?? '⌚'} {typeLabel(row.type)}
                      </span>
                      <span className="summary-expand" aria-hidden="true">
                        {selected ? '▾' : '▸'}
                      </span>
                    </button>
                  </td>
                  <td>{row.count}</td>
                  <td>{fmtKm(row.distanceM)}</td>
                  <td>{fmtMin(row.durationS)}</td>
                  <td>{row.count > 0 ? fmtKm(row.distanceM / row.count) : '—'}</td>
                  <td>{row.count > 0 ? fmtMin(row.durationS / row.count) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selectedType && bucketCounts && (
        <div className="distance-breakdown">
          <h4>
            {t('summary.distanceTitle')} · {TYPE_EMOJI[selectedType] ?? '⌚'}{' '}
            {typeLabel(selectedType)}
          </h4>
          <div className="table-scroll">
            <table
              className="list distance-breakdown-table"
              aria-label={`${t('summary.distanceTitle')} ${typeLabel(selectedType)}`}
            >
              <thead>
                <tr>
                  <th>{t('feed.distance')}</th>
                  <th>{t('search.activities')}</th>
                </tr>
              </thead>
              <tbody>
                {BUCKETS.map((bucket) => {
                  const knownBucket = bucket.id === 'other' ? null : bucket.id;
                  const clickable = knownBucket !== null && !!onDistanceClick;
                  const activate = (): void => {
                    if (knownBucket !== null) onDistanceClick?.(selectedType, knownBucket);
                  };
                  const content = (
                    <span className="distance-bucket">
                      <span>
                        {t(bucket.label)}
                        {clickable && (
                          <span className="distance-bucket-arrow" aria-hidden="true">
                            {' '}
                            ↗
                          </span>
                        )}
                      </span>
                      {bucket.range && <span className="muted">{bucket.range}</span>}
                    </span>
                  );
                  return (
                    <tr
                      key={bucket.id}
                      className={
                        clickable ? 'distance-bucket-row clickable' : 'distance-bucket-row'
                      }
                      onClick={clickable ? activate : undefined}
                    >
                      <td>
                        {clickable ? (
                          <button
                            type="button"
                            className="distance-bucket-button"
                            aria-label={`${t(bucket.label)} ${bucket.range}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              activate();
                            }}
                          >
                            {content}
                          </button>
                        ) : (
                          content
                        )}
                      </td>
                      <td>{bucketCounts[bucket.id]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
