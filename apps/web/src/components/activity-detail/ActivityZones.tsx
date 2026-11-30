import { ZONE_COLORS } from '../../lib/chart';
import { t } from '../../lib/i18n/index';

export function ActivityZones({ minutes }: { minutes: number[] }) {
  const max = Math.max(1, ...minutes);
  return (
    <section>
      <h3>{t('detail.zones')}</h3>
      <div className="zones-panel">
        <div className="table-scroll">
          <table className="list">
            <thead>
              <tr>
                <th>{t('zones.zone')}</th>
                <th>{t('zones.minutes')}</th>
              </tr>
            </thead>
            <tbody>
              {minutes.map((min, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>
                    {min} {t('detail.minShort')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="zone-bars" aria-label={t('detail.zones')}>
          {minutes.map((min, i) => (
            <div
              className="zone-bar-row"
              key={i}
              role="group"
              aria-label={`${t('zones.zone')} ${i + 1}: ${min} ${t('detail.minShort')}`}
            >
              <span className="zone-bar-label">Z{i + 1}</span>
              <span className="zone-bar-track">
                <span
                  className="zone-bar-fill"
                  style={{
                    width: `${(min / max) * 100}%`,
                    background: ZONE_COLORS[Math.min(i, ZONE_COLORS.length - 1)],
                  }}
                />
              </span>
              <span className="zone-bar-value">
                {min} {t('detail.minShort')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
