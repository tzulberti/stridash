import type { ActivityBenefitCount, ActivityBenefitCounts } from '@stridash/types';
import { teMessageHuman } from '../lib/format';
import { t } from '../lib/i18n/index';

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
  return (
    <section className="search-benefit-panel">
      <h4>{title}</h4>
      {rows.length === 0 ? (
        <p className="muted">{t('search.noBenefits')}</p>
      ) : (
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
                    background: color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Full-result widget + breakdown table for Garmin aerobic/anaerobic benefits. */
export function AdvancedSearchBenefits({ counts }: { counts: ActivityBenefitCounts }) {
  const aerobic = benefitRows(counts.aerobic);
  const anaerobic = benefitRows(counts.anaerobic);
  if (aerobic.length === 0 && anaerobic.length === 0) return null;

  const aerobicTotal = aerobic.reduce((sum, row) => sum + row.count, 0);
  const anaerobicTotal = anaerobic.reduce((sum, row) => sum + row.count, 0);
  const tableRows = [
    ...aerobic.map((row) => ({
      type: t('detail.aerobicBenefit'),
      ...row,
      total: aerobicTotal,
    })),
    ...anaerobic.map((row) => ({
      type: t('detail.anaerobicBenefit'),
      ...row,
      total: anaerobicTotal,
    })),
  ];

  return (
    <section className="card search-benefits">
      <div className="search-charts-head">
        <div>
          <h3>{t('search.benefits')}</h3>
          <p className="muted">{t('search.benefitsHint')}</p>
        </div>
      </div>

      <div className="search-benefit-grid">
        <BenefitPanel title={t('detail.aerobicBenefit')} rows={aerobic} color="#3e8ef7" />
        <BenefitPanel title={t('detail.anaerobicBenefit')} rows={anaerobic} color="#d29922" />
      </div>

      <h4 className="search-benefit-table-title">{t('search.benefitTable')}</h4>
      <div className="table-scroll">
        <table className="list">
          <thead>
            <tr>
              <th>{t('search.benefitType')}</th>
              <th>{t('search.benefit')}</th>
              <th>{t('search.activities')}</th>
              <th>{t('search.share')}</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((row) => (
              <tr key={`${row.type}-${row.label}`}>
                <td>{row.type}</td>
                <td>{row.label}</td>
                <td>{row.count}</td>
                <td>{row.total > 0 ? Math.round((row.count / row.total) * 100) : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
