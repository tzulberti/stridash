import type { ActivityBenefitCount, ActivityBenefitCounts } from '@stridash/types';
import { teMessageHuman } from '../../lib/format';
import { useMemo } from 'react';
import { t } from '../../lib/i18n/index';
import { useSeriesVisibility } from './useSeriesVisibility';

interface BenefitRow {
  label: string;
  count: number;
}

/** Merge raw benefit codes that humanize to the same label (e.g. two
 * different "OVERREACHING_*" codes both display as "Overreaching"). */
function benefitRows(counts: readonly ActivityBenefitCount[]): BenefitRow[] {
  const byLabel = new Map<string, number>();
  for (const { code, count } of counts) {
    const label = teMessageHuman(code) ?? code;
    byLabel.set(label, (byLabel.get(label) ?? 0) + count);
  }
  return [...byLabel.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function BenefitPanel({
  title,
  rows,
  color,
}: {
  title: string;
  rows: BenefitRow[];
  color: string;
}) {
  const max = rows[0]?.count ?? 0;
  const labels = useMemo(() => rows.map((row) => row.label), [rows]);
  const visibility = useSeriesVisibility(labels);
  return (
    <section className="performance-panel">
      <h4>{title}</h4>
      {rows.length === 0 ? (
        <p className="muted">{t('performance.noBenefits')}</p>
      ) : (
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
                        background: color,
                      }}
                    />
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Full-history widget for Garmin aerobic/anaerobic benefit counts. */
export function TrainingBenefitsWidget({ counts }: { counts: ActivityBenefitCounts }) {
  const aerobic = benefitRows(counts.aerobic);
  const anaerobic = benefitRows(counts.anaerobic);
  if (aerobic.length === 0 && anaerobic.length === 0) return null;

  return (
    <section className="card performance-widget">
      <div className="performance-widget-head">
        <div>
          <h3>{t('performance.benefits')}</h3>
          <p className="muted">{t('performance.hint')}</p>
        </div>
      </div>

      <div className="performance-grid">
        <BenefitPanel title={t('detail.aerobicBenefit')} rows={aerobic} color="#3e8ef7" />
        <BenefitPanel title={t('detail.anaerobicBenefit')} rows={anaerobic} color="#d29922" />
      </div>
    </section>
  );
}
