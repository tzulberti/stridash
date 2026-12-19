import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { fmtDay, fmtTick, fmtVal, niceTicks, type Point } from '../lib/chart';
import { t } from '../lib/i18n/index';

/** One bar per activity, plotted on a real date axis. */
export function BarChart({
  points,
  color,
  height = 200,
  label,
  ariaLabel,
  unit,
  xMin,
  xMax,
  xTickMode = 'time',
}: {
  points: Point[];
  color: string;
  height?: number;
  label?: string;
  ariaLabel?: string;
  unit?: string;
  /** Optional axis bounds, e.g. the applied search date range. */
  xMin?: number;
  xMax?: number;
  /** "points" places tick labels under the bars (using point.label when set). */
  xTickMode?: 'time' | 'points';
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return <div className="empty">{t('chart.noData')}</div>;

  const W = 900;
  const H = height;
  const padL = 52;
  const padR = 14;
  const padT = 14;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x0 = xMin ?? Math.min(...xs);
  const x1 = Math.max(x0, xMax ?? Math.max(...xs));
  const y0 = Math.min(0, ...ys);
  const y1 = Math.max(...ys, 1e-9);
  const spanX = x1 - x0;
  const spanY = Math.max(1e-9, y1 - y0);
  const spanDays = spanX / 86_400_000;
  const centerX = (x: number): number =>
    spanX > 0 ? padL + ((x - x0) / spanX) * plotW : padL + plotW / 2;
  const yOf = (y: number): number => padT + (1 - (y - y0) / spanY) * plotH;

  // Several activities can share a start time. Keep their bars side by side
  // around the shared date instead of drawing one opaque overlapping stack.
  const groups = new Map<number, number[]>();
  points.forEach((point, index) => {
    const list = groups.get(point.x) ?? [];
    list.push(index);
    groups.set(point.x, list);
  });
  const centers = [...new Set(points.map((point) => centerX(point.x)))].sort((a, b) => a - b);
  let minGap = Infinity;
  for (let i = 1; i < centers.length; i++) {
    const gap = centers[i]! - centers[i - 1]!;
    if (gap > 0) minGap = Math.min(minGap, gap);
  }
  const maxGroupSize = Math.max(...[...groups.values()].map((indices) => indices.length));
  const gapWidth = Number.isFinite(minGap) ? minGap / (maxGroupSize + 0.5) : 18;
  const fitWidth = plotW / (points.length + 2);
  const barWidth = Math.max(1.5, Math.min(18, gapWidth, fitWidth));
  const barX = new Map<number, number>();
  for (const [time, indices] of groups) {
    const base = centerX(time);
    const offset = (indices.length - 1) / 2;
    indices.forEach((index, position) => {
      barX.set(index, base + (position - offset) * barWidth);
    });
  }

  const yTicks = niceTicks(y0, y1, 4);
  const xTickCount = Math.max(2, Math.round(plotW / 170));
  const xTicks =
    xTickMode === 'points'
      ? (() => {
          const byX = new Map<number, string>();
          for (const point of points) {
            if (!byX.has(point.x)) byX.set(point.x, point.label ?? fmtDay(point.x));
          }
          const ordered = [...byX.entries()].sort((a, b) => a[0] - b[0]);
          const maxLabels = Math.max(1, Math.floor(plotW / 60));
          const stride = Math.max(1, Math.ceil(ordered.length / maxLabels));
          return ordered
            .filter((_, index) => index % stride === 0)
            .map(([x, label]) => ({ x, label }));
        })()
      : spanX > 0
        ? Array.from({ length: xTickCount }, (_, i) => {
            const value = x0 + (spanX * i) / (xTickCount - 1);
            return { x: value, label: fmtTick(value, spanDays, x0) };
          })
        : [{ x: x0, label: fmtDay(x0) }];

  const svgMove = (e: ReactMouseEvent<SVGSVGElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestD = Infinity;
    for (const [index, x] of barX) {
      const d = Math.abs(x - mx);
      if (d < bestD) {
        bestD = d;
        best = index;
      }
    }
    setHover(best);
  };

  const hp = hover !== null ? points[hover] : undefined;
  const hx = hp ? (barX.get(hover!) ?? 0) : 0;
  const hy = hp ? yOf(hp.y) : 0;
  const tipW = 128;
  const tipH = 36;
  const tipX = hx + 10 + tipW > W - padR ? hx - tipW - 10 : hx + 10;
  const tipY = Math.min(Math.max(hy - tipH - 10, padT), H - padB - tipH);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="chart"
      role="img"
      aria-label={ariaLabel ?? label}
      onMouseMove={svgMove}
      onMouseLeave={() => setHover(null)}
    >
      {yTicks.map((tick) => {
        const y = yOf(tick);
        return (
          <g key={`y${tick}`}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} className="chart-grid" />
            <text x={padL - 6} y={y + 3.5} textAnchor="end" className="chart-axis">
              {fmtVal(tick)}
            </text>
          </g>
        );
      })}
      {xTicks.map((tick) => (
        <text
          key={`x${tick.x}`}
          x={padL + (spanX > 0 ? ((tick.x - x0) / spanX) * plotW : plotW / 2)}
          y={H - padB + 16}
          textAnchor="middle"
          className="chart-axis"
        >
          {tick.label}
        </text>
      ))}
      {label && (
        <text
          transform={`rotate(-90 13 ${padT + plotH / 2})`}
          x={13}
          y={padT + plotH / 2}
          textAnchor="middle"
          className="chart-axis-title"
        >
          {label}
        </text>
      )}
      <text x={W - padR} y={H - 6} textAnchor="end" className="chart-axis-title">
        {spanDays < 1.5 ? t('chart.axis.elapsed') : t('chart.axis.date')}
      </text>

      {points.map((point, index) => {
        const x = barX.get(index) ?? centerX(point.x);
        const y = yOf(point.y);
        return (
          <rect
            key={index}
            className={`chart-bar ${hover === index ? 'hover' : ''}`}
            x={x - barWidth / 2}
            y={y}
            width={barWidth}
            height={Math.max(0.5, padT + plotH - y)}
            rx={Math.min(3, barWidth / 3)}
            fill={color}
          />
        );
      })}

      {hp && (
        <g>
          <line x1={hx} x2={hx} y1={padT} y2={H - padB} className="chart-cross" />
          <rect
            x={hx - barWidth / 2}
            y={hy}
            width={barWidth}
            height={Math.max(0.5, padT + plotH - hy)}
            fill={color}
            stroke="#14171f"
            strokeWidth={1.5}
          />
          <g transform={`translate(${tipX},${tipY})`}>
            <rect width={tipW} height={tipH} rx={6} className="chart-tip" />
            <text x={8} y={14} className="chart-tip-date">
              {hp.label ?? fmtDay(hp.x)}
            </text>
            <text x={8} y={28} className="chart-tip-val">
              {fmtVal(hp.y)}
              {unit}
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}
