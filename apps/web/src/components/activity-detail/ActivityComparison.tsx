import { Fragment, useState } from 'react';
import { fmtDate, unitLabel } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { CompareChart } from '../CompareChart';
import type { GearOption } from '../ActivityFilterBuilder';
import type { ActivityDetailRow } from './types';
import type { useActivityComparison } from './useActivityComparison';
import { CompareActivityDialog } from './CompareActivityDialog';

export function ActivityComparison({
  act,
  comparison,
  token,
  gear,
}: {
  act: ActivityDetailRow;
  comparison: ReturnType<typeof useActivityComparison>;
  token: string;
  gear: readonly GearOption[];
}) {
  const {
    compareId,
    setCompareId,
    compareAct,
    compareRows,
    compareCharts,
    cmpNames,
    compareSplitRows,
    compareSplitGroups,
    colors,
  } = comparison;
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <section>
      <h3>{t('compare.title')}</h3>
      <div className="cmp-pick-row">
        <button
          type="button"
          className="btn ghost small"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
        >
          {t('compare.pick')}
        </button>
        {compareId ? (
          <button type="button" className="btn ghost small" onClick={() => setCompareId('')}>
            ✕ {t('compare.remove')}
          </button>
        ) : null}
      </div>
      {pickerOpen && (
        <CompareActivityDialog
          token={token}
          baseId={act.id}
          baseType={act.type}
          baseDistanceM={act.distanceM}
          gear={gear}
          onClose={() => setPickerOpen(false)}
          onSelect={(id) => {
            setCompareId(id);
            setPickerOpen(false);
          }}
        />
      )}
      {compareId && !compareAct ? <p>{t('detail.loading')}</p> : null}
      {compareAct ? (
        <>
          <div className="cmp-legend">
            <span className="cmp-item">
              <span className="cmp-sw" style={{ background: colors.a }} />
              {act.headline} · {fmtDate(act.startTime)}
              {cmpNames?.same && cmpNames.provA ? ` · ${cmpNames.provA}` : ''}
            </span>
            <span className="cmp-item">
              <span className="cmp-sw" style={{ background: colors.b }} />
              {compareAct.headline} · {fmtDate(compareAct.startTime)}
              {cmpNames?.same && cmpNames.provB ? ` · ${cmpNames.provB}` : ''}
            </span>
          </div>
          <div className="table-scroll">
            <table className="list">
              <thead>
                <tr>
                  <th>{t('compare.metric')}</th>
                  <th>{t('compare.this')}</th>
                  <th>{t('compare.other')}</th>
                  <th>Δ</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map((r) => (
                  <tr key={r.key}>
                    <td>{t(r.label)}</td>
                    <td>{r.av}</td>
                    <td>{r.bv}</td>
                    <td>{r.delta ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {compareSplitRows.length > 0 && compareSplitGroups.length > 0 ? (
            <>
              <h4>{t('detail.splits', { unit: unitLabel() })}</h4>
              <div className="table-scroll">
                <table className="list">
                  <thead>
                    <tr>
                      <th rowSpan={2}>{unitLabel()}</th>
                      {compareSplitGroups.map((g) => (
                        <th key={g.key} colSpan={3}>
                          {t(g.labelKey)}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {compareSplitGroups.map((g) => (
                        <Fragment key={g.key}>
                          {/* column identities come from the legend
                              swatches above, not text */}
                          <th
                            className="cmp-hsw"
                            title={t('compare.this')}
                            aria-label={t('compare.this')}
                          >
                            <span className="cmp-sw" style={{ background: colors.a }} />
                          </th>
                          <th
                            className="cmp-hsw"
                            title={t('compare.other')}
                            aria-label={t('compare.other')}
                          >
                            <span className="cmp-sw" style={{ background: colors.b }} />
                          </th>
                          <th>Δ</th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compareSplitRows.map(({ a, b }) => (
                      <tr key={a.km}>
                        <td>{a.label}</td>
                        {compareSplitGroups.map((g) => (
                          <Fragment key={g.key}>
                            <td>{g.cell(a) ?? '—'}</td>
                            <td>{g.cell(b) ?? '—'}</td>
                            <td>{g.delta(a, b) ?? '—'}</td>
                          </Fragment>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          {compareCharts.charts.map((c) => (
            <div key={c.key}>
              <h4>{t(c.titleKey)}</h4>
              <CompareChart
                a={c.pointsA}
                b={c.pointsB}
                label={t(c.titleKey)}
                unit={c.unit}
                nameA={cmpNames?.a}
                nameB={cmpNames?.b}
                xMode={compareCharts.xMode}
              />
            </div>
          ))}
        </>
      ) : null}
    </section>
  );
}
