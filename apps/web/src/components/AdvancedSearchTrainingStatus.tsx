import type { ActivityTrainingStatusCount } from '@stridash/types';
import { trainingStatusHuman } from '../lib/format';
import { t } from '../lib/i18n/index';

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

/** Full-result widget for Garmin Training Status counts. */
export function AdvancedSearchTrainingStatus({
  counts,
}: {
  counts: readonly ActivityTrainingStatusCount[];
}) {
  const rows = statusRows(counts);
  if (rows.length === 0) return null;
  const max = rows[0]?.count ?? 0;
  const title = t('detail.trainingStatus');

  return (
    <section className="card search-benefits search-training-status">
      <div className="search-charts-head">
        <div>
          <h3>{title}</h3>
          <p className="muted">{t('search.benefitsHint')}</p>
        </div>
      </div>
      <div className="search-benefit-bars" role="list" aria-label={title}>
        {rows.map((row) => (
          <div className="search-benefit-row" role="listitem" key={row.label}>
            <div className="search-benefit-row-head">
              <span>{row.label}</span>
              <strong>{row.count}</strong>
            </div>
            <div className="search-benefit-bar" aria-hidden="true">
              <span
                style={{
                  width: `${max > 0 ? Math.max(2, Math.round((row.count / max) * 100)) : 0}%`,
                  background: '#6e56cf',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
