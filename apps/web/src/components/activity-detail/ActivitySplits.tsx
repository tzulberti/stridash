import { useMemo } from 'react';
import { fmtPace, fmtSpeed, fmtSplitTime, unitLabel } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import type { KmSplit } from '../../lib/chart';

export function ActivitySplits({ splits }: { splits: KmSplit[] | null }) {
  // columns render only when some row actually has the metric, so each sport
  // gets the columns its data supports (Garmin-style laps)
  const splitCols = useMemo(() => {
    const rs = splits ?? [];
    const has = (pick: (r: KmSplit) => number | null): boolean => rs.some((r) => pick(r) != null);
    const cols: Array<{ key: string; head: string; cell: (r: KmSplit) => string | null }> = [
      { key: 'km', head: unitLabel(), cell: (r) => r.label },
      { key: 'time', head: t('split.time'), cell: (r) => fmtSplitTime(r.timeS) },
    ];
    if (has((r) => r.bestPaceSec))
      cols.push({ key: 'bp', head: t('split.best'), cell: (r) => fmtPace(r.bestPaceSec) });
    if (has((r) => r.paceSec))
      cols.push({ key: 'pace', head: t('split.pace'), cell: (r) => fmtPace(r.paceSec) });
    if (has((r) => r.avgHr))
      cols.push({
        key: 'hr',
        head: t('split.avgHr'),
        cell: (r) => (r.avgHr != null ? `${Math.round(r.avgHr)} bpm` : null),
      });
    if (has((r) => r.maxHr))
      cols.push({
        key: 'hrm',
        head: t('split.maxHr'),
        cell: (r) => (r.maxHr != null ? `${Math.round(r.maxHr)} bpm` : null),
      });
    if (has((r) => r.avgCadence))
      cols.push({
        key: 'cad',
        head: t('split.cadence'),
        cell: (r) => (r.avgCadence != null ? `${Math.round(r.avgCadence)}` : null),
      });
    if (has((r) => r.avgSpeedMs))
      cols.push({
        key: 'spd',
        head: t('split.speed'),
        cell: (r) => (r.avgSpeedMs != null ? fmtSpeed(r.avgSpeedMs) : null),
      });
    if (has((r) => r.avgPowerW))
      cols.push({
        key: 'pw',
        head: t('split.power'),
        cell: (r) => (r.avgPowerW != null ? `${Math.round(r.avgPowerW)} W` : null),
      });
    if (has((r) => r.avgStepM))
      cols.push({
        key: 'step',
        head: t('split.step'),
        cell: (r) => (r.avgStepM != null ? r.avgStepM.toFixed(2) : null),
      });
    if (has((r) => r.avgVoCm))
      cols.push({
        key: 'vo',
        head: t('split.vertOsc'),
        cell: (r) => (r.avgVoCm != null ? r.avgVoCm.toFixed(1) : null),
      });
    if (has((r) => r.avgVertRatioPct))
      cols.push({
        key: 'vr',
        head: t('split.vertRatio'),
        cell: (r) => (r.avgVertRatioPct != null ? r.avgVertRatioPct.toFixed(1) : null),
      });
    if (has((r) => r.avgGctPct))
      cols.push({
        key: 'gct',
        head: t('split.gct'),
        cell: (r) => (r.avgGctPct != null ? r.avgGctPct.toFixed(1) : null),
      });
    if (has((r) => r.elevM))
      cols.push({
        key: 'el',
        head: t('split.elev'),
        cell: (r) => (r.elevM != null ? `${Math.round(r.elevM)} m` : null),
      });
    return cols;
  }, [splits]);

  if (!splits || splitCols.length <= 2) return null;
  return (
    <section>
      <h3>{t('detail.splits', { unit: unitLabel() })}</h3>
      <div className="table-scroll">
        <table className="list splits">
          <thead>
            <tr>
              {splitCols.map((c) => (
                <th key={c.key}>{c.head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {splits.map((s) => (
              <tr key={s.label}>
                {splitCols.map((c) => (
                  <td key={c.key}>{c.cell(s) ?? null}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
