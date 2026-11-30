import { boxPlotStats, fmtVal, niceTicks } from '../lib/chart';

/**
 * Compact horizontal box-and-whisker plot used for the activity's HR/speed
 * distributions. Inputs are already in display units (bpm, km/h or mph).
 */
export function BoxPlot({
  label,
  values,
  color,
  unit,
}: {
  label: string;
  values: number[];
  color: string;
  unit: string;
}) {
  const stats = boxPlotStats(values);
  if (!stats) return null;

  const W = 600;
  const H = 150;
  const padL = 78;
  const padR = 24;
  const padT = 34;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const span = Math.max(1e-9, stats.max - stats.min);
  const center = padL + plotW / 2;
  const x = (value: number): number =>
    stats.min === stats.max ? center : padL + ((value - stats.min) / span) * plotW;
  const y = padT + plotH / 2;
  const boxH = 30;
  const ticks = niceTicks(stats.min, stats.max, 4);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="chart box-plot"
      role="img"
      aria-label={`${label} box plot`}
    >
      <text x={padL} y={18} className="chart-axis">
        {label} ({stats.count})
      </text>
      <text x={W - padR} y={18} textAnchor="end" className="chart-axis">
        {unit}
      </text>

      {ticks.map((tick) => {
        const tx = x(tick);
        return (
          <g key={tick}>
            <line x1={tx} x2={tx} y1={padT} y2={H - padB} className="chart-grid" />
            <text x={tx} y={H - padB + 16} textAnchor="middle" className="chart-axis">
              {fmtVal(tick)}
            </text>
          </g>
        );
      })}

      {/* whiskers + caps */}
      <line x1={x(stats.min)} x2={x(stats.max)} y1={y} y2={y} stroke={color} strokeWidth={2} />
      {[stats.min, stats.max].map((value) => (
        <line
          key={value}
          x1={x(value)}
          x2={x(value)}
          y1={y - boxH / 2}
          y2={y + boxH / 2}
          stroke={color}
          strokeWidth={2}
        />
      ))}

      {/* interquartile box + median */}
      <rect
        x={x(stats.q1)}
        y={y - boxH / 2}
        width={Math.max(1, x(stats.q3) - x(stats.q1))}
        height={boxH}
        rx={4}
        fill={color}
        fillOpacity={0.22}
        stroke={color}
        strokeWidth={2}
      />
      <line
        x1={x(stats.median)}
        x2={x(stats.median)}
        y1={y - boxH / 2}
        y2={y + boxH / 2}
        stroke={color}
        strokeWidth={4}
      />
    </svg>
  );
}
