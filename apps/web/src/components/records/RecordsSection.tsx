import { useEffect, useRef, useState } from 'react';
import type { ActivityPage, ActivityQueryRequest, ActivityType } from '@stridash/types';
import { api } from '../../lib/api';
import {
  activeDatePreset,
  datePresetRange,
  SEARCH_DATE_PRESETS,
  type DatePresetId,
} from '../../lib/date-presets';
import { fmtDate, fmtMin } from '../../lib/format';
import { t, type MsgKey } from '../../lib/i18n/index';
import {
  findRunningRecords,
  readRecordTimeRange,
  RECORD_BUCKET_IDS,
  type RecordBucketId,
  type RunningRecords,
} from '../../lib/running-records';
import { DatePicker } from '../DatePicker';

const RECORD_BUCKETS: ReadonlyArray<{ id: RecordBucketId; label: MsgKey; range: string }> = [
  { id: '5k', label: 'summary.bucket5k', range: '5–5.1 km' },
  { id: '10k', label: 'summary.bucket10k', range: '10–10.1 km' },
  { id: '15k', label: 'summary.bucket15k', range: '15–15.2 km' },
  { id: 'half', label: 'summary.bucketHalf', range: '21.1–21.3 km' },
  { id: 'marathon', label: 'records.marathon', range: '42–43 km' },
];

/** Fastest running times for standard distance marks in a selected time range. */
export function RecordsSection({
  token,
  openActivity,
}: {
  token: string;
  openActivity: (id: string) => void;
}) {
  const [initial] = useState(() => readRecordTimeRange(window.location.search));
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [filteredRecords, setFilteredRecords] = useState<RunningRecords | null>(null);
  const [allTimeRecords, setAllTimeRecords] = useState<RunningRecords | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const activePreset = activeDatePreset(from, to, SEARCH_DATE_PRESETS);

  useEffect(() => {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    if (!from && !to) q.set('range', 'all');
    const s = q.toString();
    window.history.replaceState(null, '', `/records${s ? `?${s}` : ''}`);
  }, [from, to]);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    const rangeBody: ActivityQueryRequest = { limit: 1, types: ['RUN'] as ActivityType[] };
    if (from) rangeBody.from = `${from}T00:00:00.000Z`;
    if (to) rangeBody.to = `${to}T23:59:59.999Z`;
    const allTimeBody: ActivityQueryRequest = { limit: 1, types: ['RUN'] as ActivityType[] };
    Promise.all([
      api<ActivityPage>('/activities/query', { method: 'QUERY', token, body: rangeBody }),
      api<ActivityPage>('/activities/query', { method: 'QUERY', token, body: allTimeBody }),
    ])
      .then(([rangeRes, allRes]) => {
        if (seq !== requestSeq.current) return;
        setFilteredRecords(findRunningRecords(rangeRes.distancePoints ?? []));
        setAllTimeRecords(findRunningRecords(allRes.distancePoints ?? []));
      })
      .catch((err: unknown) => {
        if (seq !== requestSeq.current) return;
        setError(String(err).replace(/^Error: /, ''));
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false);
      });
  }, [token, from, to]);

  function applyPreset(preset: DatePresetId | null): void {
    if (preset === null) {
      setFrom('');
      setTo('');
      return;
    }
    const next = datePresetRange(preset);
    setFrom(next.from);
    setTo(next.to);
  }

  const hasAnyRecord =
    filteredRecords && allTimeRecords
      ? RECORD_BUCKET_IDS.some((id) => filteredRecords[id] !== null || allTimeRecords[id] !== null)
      : false;

  return (
    <section className="connections-page records-page">
      <h2>{t('nav.records')}</h2>
      <p className="muted">{t('records.intro')}</p>

      <div className="card records-filter">
        <span className="range-label">{t('records.timeRange')}</span>
        <div className="date-presets">
          {SEARCH_DATE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`btn ghost small ${activePreset === preset ? 'active' : ''}`}
              onClick={() => applyPreset(preset)}
            >
              {preset}
            </button>
          ))}
          <button
            type="button"
            className={`btn ghost small ${activePreset === null ? 'active' : ''}`}
            onClick={() => applyPreset(null)}
          >
            {t('dash.all')}
          </button>
        </div>
        <DatePicker
          value={from}
          onChange={setFrom}
          placeholder={t('dash.fromDate')}
          max={to || undefined}
        />
        <span className="range-sep">→</span>
        <DatePicker
          value={to}
          onChange={setTo}
          placeholder={t('dash.toDate')}
          min={from || undefined}
        />
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p>{t('common.loading')}</p>}
      {!loading && !error && filteredRecords && allTimeRecords && (
        <div className="card records-card">
          <h3>{t('records.heading')}</h3>
          {!hasAnyRecord ? (
            <p className="empty">{t('records.empty')}</p>
          ) : (
            <div className="table-scroll">
              <table className="list records-table" aria-label={t('records.heading')}>
                <thead>
                  <tr>
                    <th rowSpan={2}>{t('feed.distance')}</th>
                    <th colSpan={3}>{t('records.filtered')}</th>
                    <th colSpan={3}>{t('records.allTime')}</th>
                  </tr>
                  <tr>
                    <th>{t('records.record')}</th>
                    <th>{t('records.activity')}</th>
                    <th>{t('records.date')}</th>
                    <th>{t('records.record')}</th>
                    <th>{t('records.activity')}</th>
                    <th>{t('records.date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {RECORD_BUCKETS.map((bucket) => {
                    const filtered = filteredRecords[bucket.id];
                    const allTime = allTimeRecords[bucket.id];
                    const recordCells = (record: RunningRecords[RecordBucketId]) => (
                      <>
                        <td className="records-time">{record ? fmtMin(record.durationS) : '—'}</td>
                        <td>
                          {record ? (
                            <a
                              href={`/activity/${record.id}`}
                              onClick={(e) => {
                                e.preventDefault();
                                openActivity(record.id);
                              }}
                            >
                              {record.headline}
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>{record ? fmtDate(record.startTime) : '—'}</td>
                      </>
                    );
                    return (
                      <tr key={bucket.id}>
                        <td>
                          <span className="distance-bucket">
                            <span>{t(bucket.label)}</span>
                            <span className="muted">{bucket.range}</span>
                          </span>
                        </td>
                        {recordCells(filtered)}
                        {recordCells(allTime)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
