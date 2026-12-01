import { boxPlotStats, fmtVal, niceTicks } from '../lib/chart';
import { t } from '../lib/i18n/index';

/**
 * Vertical box-and-whisker plot + a persistent five-number summary table.
 * Inputs are already in display units (bpm, km/h / mph, or sec per unit).
 */
export function BoxPlot({
  label,
  values,
  color,
  unit,
  formatValue = fmtVal,
}: {
  label: string;
  values: number[];
  color: string;
  unit: string;
  formatValue?: (value: number) => string;
}) {
  const stats = boxPlotStats(values);
  if (!stats) return null;

  const W = 170;
  const H = 260;
  const padL = 42;
  const padR = 12;
  const padT = 26;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const span = Math.max(1e-9, stats.max - stats.min);
  const center = padL + plotW / 2;
  const y = (value: number): number =>
    stats.min === stats.max ? padT + plotH / 2 : padT + (1 - (value - stats.min) / span) * plotH;
  const boxW = 46;
  const ticks = niceTicks(stats.min, stats.max, 4);

  const rows: Array<[string, string]> = [
    [t('detail.boxMin'), formatValue(stats.min)],
    [t('detail.boxP25'), formatValue(stats.q1)],
    [t('detail.boxP50'), formatValue(stats.median)],
    [t('detail.boxP75'), formatValue(stats.q3)],
    [t('detail.boxP90'), formatValue(stats.p90)],
    [t('detail.boxP99'), formatValue(stats.p99)],
    [t('detail.boxMax'), formatValue(stats.max)],
  ];

  return (
    <div className="box-plot-card">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="box-plot"
        role="img"
        aria-label={`${label} box plot`}
      >
        <text x={center} y={16} textAnchor="middle" className="chart-axis">
          {label}
        </text>
        <text x={W - padR} y={H - 4} textAnchor="end" className="chart-axis">
          {unit}
        </text>

        {ticks.map((tick) => {
          const ty = y(tick);
          return (
            <g key={tick}>
              <line x1={padL} x2={W - padR} y1={ty} y2={ty} className="chart-grid" />
              <text x={padL - 6} y={ty + 3.5} textAnchor="end" className="chart-axis">
                {formatValue(tick)}
              </text>
            </g>
          );
        })}

        {/* whiskers + caps */}
        <line
          x1={center}
          x2={center}
          y1={y(stats.min)}
          y2={y(stats.max)}
          stroke={color}
          strokeWidth={2}
        />
        {[stats.min, stats.max].map((value) => (
          <line
            key={value}
            x1={center - 13}
            x2={center + 13}
            y1={y(value)}
            y2={y(value)}
            stroke={color}
            strokeWidth={2}
          />
        ))}

        {/* interquartile box + median */}
        <rect
          x={center - boxW / 2}
          y={y(stats.q3)}
          width={boxW}
          height={Math.max(1, y(stats.q1) - y(stats.q3))}
          rx={4}
          fill={color}
          fillOpacity={0.22}
          stroke={color}
          strokeWidth={2}
        />
        <line
          x1={center - boxW / 2}
          x2={center + boxW / 2}
          y1={y(stats.median)}
          y2={y(stats.median)}
          stroke={color}
          strokeWidth={4}
        />
      </svg>

      <table className="box-stats" aria-label={`${label} statistics`}>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th>{name}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
