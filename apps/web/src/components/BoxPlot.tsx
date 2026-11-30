import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { boxPlotStats, fmtVal, niceTicks } from '../lib/chart';
import { t } from '../lib/i18n/index';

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
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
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

  const tipX = (event: ReactMouseEvent<SVGSVGElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    return rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * W : W / 2;
  };
  const showTip = (event: ReactMouseEvent<SVGSVGElement>): void => {
    setTip({ x: tipX(event), y: y });
  };
  const showCenterTip = (): void => setTip({ x: center, y });

  const rows: Array<[string, string]> = [
    [t('detail.boxMin'), fmtVal(stats.min)],
    [t('detail.boxP25'), fmtVal(stats.q1)],
    [t('detail.boxMedian'), fmtVal(stats.median)],
    [t('detail.boxP75'), fmtVal(stats.q3)],
    [t('detail.boxMax'), fmtVal(stats.max)],
    [t('detail.samples'), stats.count.toLocaleString()],
  ];
  const tipW = 176;
  const tipH = 22 + rows.length * 15;
  const boxX = tip ? Math.min(Math.max(tip.x + 12, padL), W - padR - tipW) : 0;
  const boxY = tip ? Math.min(Math.max(tip.y - tipH / 2, padT), H - padB - tipH) : 0;
  const summary = rows.map(([name, value]) => `${name} ${value}`).join(', ');

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="chart box-plot"
      role="img"
      aria-label={`${label} box plot`}
      tabIndex={0}
      onMouseEnter={showTip}
      onMouseMove={showTip}
      onMouseLeave={() => setTip(null)}
      onFocus={showCenterTip}
      onBlur={() => setTip(null)}
    >
      <title>{`${label}: ${summary}`}</title>
      <text x={padL} y={18} className="chart-axis">
        {label}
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

      {tip ? (
        <g pointerEvents="none">
          <rect x={boxX} y={boxY} width={tipW} height={tipH} rx={7} className="chart-tip" />
          <text x={boxX + 10} y={boxY + 16} className="chart-tip-date">
            {label} · {unit}
          </text>
          {rows.map(([name, value], i) => (
            <g key={name}>
              <text x={boxX + 10} y={boxY + 33 + i * 15} className="chart-tip-date">
                {name}
              </text>
              <text
                x={boxX + tipW - 10}
                y={boxY + 33 + i * 15}
                textAnchor="end"
                className="chart-tip-val"
              >
                {value}
              </text>
            </g>
          ))}
        </g>
      ) : null}
    </svg>
  );
}
