import type { ActivityTrainingStatusCount } from '@stridash/types';
import { trainingStatusHuman } from '../../lib/format';
import { useMemo } from 'react';
import { t } from '../../lib/i18n/index';
import { useSeriesVisibility } from './useSeriesVisibility';

interface StatusRow {
  label: string;
  count: number;
}

/** Merge raw Training Status codes that humanize to the same label (e.g.
 * MAINTAINING_1 and MAINTAINING_2 both display as "Maintaining"). */
function statusRows(counts: readonly ActivityTrainingStatusCount[]): StatusRow[] {
  const byLabel = new Map<string, number>();
  for (const { status, count } of counts) {
    const label = trainingStatusHuman(status) ?? status;
    byLabel.set(label, (byLabel.get(label) ?? 0) + count);
  }
  return [...byLabel.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Full-history widget for Garmin Training Status counts. */
export function TrainingStatusWidget({
  counts,
}: {
  counts: readonly ActivityTrainingStatusCount[];
}) {
  const rows = useMemo(() => statusRows(counts), [counts]);
  const labels = useMemo(() => rows.map((row) => row.label), [rows]);
  const visibility = useSeriesVisibility(labels);
  if (rows.length === 0) return null;
  const max = rows[0]?.count ?? 0;
  const title = t('detail.trainingStatus');

  return (
    <section className="card performance-widget performance-status-widget">
      <div className="performance-widget-head">
        <div>
          <h3>{title}</h3>
          <p className="muted">{t('performance.hint')}</p>
        </div>
      </div>
      <div className="performance-bars" role="list" aria-label={title}>
        {rows.map((row) => {
          const visible = visibility.isVisible(row.label);
          return (
            <div role="listitem" key={row.label}>
              <button
                type="button"
                className={`performance-row performance-row-button ${visible ? '' : 'is-hidden'}`}
                aria-pressed={visible}
                onClick={() => visibility.toggle(row.label)}
              >
                <div className="performance-row-head">
                  <span>{row.label}</span>
                  <strong>{row.count}</strong>
                </div>
                <div className="performance-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${max > 0 ? Math.max(2, Math.round((row.count / max) * 100)) : 0}%`,
                      background: '#6e56cf',
                    }}
                  />
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
