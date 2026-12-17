import { useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { fmtDay, fmtVal, monthShort, niceTicks } from '../../lib/chart';
import { t } from '../../lib/i18n/index';
import { useSeriesVisibility } from './useSeriesVisibility';

export interface CategoryTimelinePoint {
  timeMs: number;
  category: string;
}

interface DayBar {
  day: number;
  total: number;
  counts: Map<string, number>;
  segments: Array<{ category: string; count: number; y: number; height: number }>;
}

function dateTickLabel(ms: number, spanDays: number): string {
  const d = new Date(ms);
  if (spanDays >= 545) return `${monthShort(d)} ${d.getUTCFullYear()}`;
  if (spanDays >= 60) return `${monthShort(d)} '${String(d.getUTCFullYear() % 100)}`;
  return `${monthShort(d)} ${d.getUTCDate()}`;
}

function truncateLabel(label: string, max = 27): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/** Stacked vertical bar chart: one bar per UTC date, segments per category. */
export function CategoryBarChart({
  points,
  colorFor,
  ariaLabel,
  height = 220,
}: {
  points: readonly CategoryTimelinePoint[];
  colorFor: (category: string) => string;
  ariaLabel: string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const rawBars = useMemo(() => {
    const byDay = new Map<number, Map<string, number>>();
    for (const point of points) {
      if (!Number.isFinite(point.timeMs) || !point.category) continue;
      const day = Math.floor(point.timeMs / 86_400_000) * 86_400_000;
      const counts = byDay.get(day) ?? new Map<string, number>();
      counts.set(point.category, (counts.get(point.category) ?? 0) + 1);
      byDay.set(day, counts);
    }
    return [...byDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([day, counts]) => ({
        day,
        total: [...counts.values()].reduce((sum, count) => sum + count, 0),
        counts,
      }));
  }, [points]);
  const categories = useMemo(() => {
    const unique = new Set<string>();
    for (const bar of rawBars) for (const category of bar.counts.keys()) unique.add(category);
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [rawBars]);
  const visibility = useSeriesVisibility(categories);

  if (rawBars.length === 0) return <div className="empty">{t('chart.noData')}</div>;

  const W = 900;
  const H = height;
  const padL = 46;
  const padR = 16;
  const padT = 14;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const x0 = rawBars[0]!.day;
  const x1 = rawBars.at(-1)!.day;
  const spanX = x1 - x0;
  const spanDays = spanX / 86_400_000;
  const centerX = (day: number): number =>
    spanX > 0 ? padL + ((day - x0) / spanX) * plotW : padL + plotW / 2;
  const centers = rawBars.map((bar) => centerX(bar.day));
  const minGap = centers
    .slice(1)
    .reduce((min, x, index) => Math.min(min, x - centers[index]!), Infinity);
  const fitWidth = plotW / (rawBars.length + 1);
  const barWidth = Math.max(
    2,
    Math.min(32, fitWidth * 0.72, Number.isFinite(minGap) ? minGap * 0.65 : 32),
  );

  const visibleTotal = (bar: (typeof rawBars)[number]): number => {
    let total = 0;
    for (const [category, count] of bar.counts) {
      if (visibility.isVisible(category)) total += count;
    }
    return total;
  };
  const maxTotal = Math.max(...rawBars.map(visibleTotal), 1);
  const yTicks =
    maxTotal <= 6
      ? Array.from({ length: maxTotal + 1 }, (_, i) => i)
      : [...new Set([0, ...niceTicks(0, maxTotal, 4).map((v) => Math.round(v)), maxTotal])].sort(
          (a, b) => a - b,
        );
  const yMax = Math.max(maxTotal, ...yTicks);
  const yOf = (value: number): number => padT + (1 - value / yMax) * plotH;

  const bars: DayBar[] = rawBars.map((bar) => {
    let yBottom = padT + plotH;
    const segments = categories
      .filter((category) => visibility.isVisible(category) && bar.counts.has(category))
      .map((category) => {
        const count = bar.counts.get(category)!;
        const segHeight = (count / yMax) * plotH;
        const y = yBottom - segHeight;
        yBottom = y;
        return { category, count, y, height: segHeight };
      });
    return { ...bar, segments };
  });

  const tickCount = spanX > 0 ? Math.max(2, Math.round(plotW / 160)) : 1;
  const xTicks =
    spanX > 0
      ? Array.from({ length: tickCount }, (_, i) => {
          const value = x0 + (spanX * i) / (tickCount - 1);
          return { x: value, label: dateTickLabel(value, spanDays) };
        })
      : [{ x: x0, label: fmtDay(x0) }];

  const svgMove = (e: ReactMouseEvent<SVGSVGElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestD = Infinity;
    centers.forEach((x, index) => {
      const d = Math.abs(x - mx);
      if (d < bestD) {
        bestD = d;
        best = index;
      }
    });
    setHover(best);
  };

  const hoveredBar = hover !== null ? bars[hover] : undefined;
  const hoveredCounts = hoveredBar
    ? [...hoveredBar.counts.entries()]
        .filter(([category]) => visibility.isVisible(category))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    : [];
  const hovered = hoveredBar && hoveredCounts.length > 0 ? hoveredBar : undefined;
  const tipW = 232;
  const lineH = 14;
  const tipH = 24 + hoveredCounts.length * lineH + 8;
  const hx = hover !== null ? (centers[hover] ?? 0) : 0;
  const tipX = Math.max(
    padL,
    Math.min(W - padR - tipW, hx + 12 + tipW > W - padR ? hx - tipW - 12 : hx + 12),
  );
  const tipY = Math.max(padT, Math.min(H - padB - tipH, padT + 6));

  return (
    <div className="timeline-chart">
      <div className="timeline-legend">
        {categories.map((category) => {
          const visible = visibility.isVisible(category);
          return (
            <button
              type="button"
              key={category}
              className={`timeline-legend-item ${visible ? '' : 'is-hidden'}`}
              aria-pressed={visible}
              onClick={() => visibility.toggle(category)}
            >
              <span className="timeline-swatch" style={{ background: colorFor(category) }} />
              {category}
            </button>
          );
        })}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart timeline-chart-svg"
        role="img"
        aria-label={ariaLabel}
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
            x={spanX > 0 ? padL + ((tick.x - x0) / spanX) * plotW : padL + plotW / 2}
            y={H - padB + 16}
            textAnchor="middle"
            className="chart-axis"
          >
            {tick.label}
          </text>
        ))}
        <text x={W - padR} y={H - 6} textAnchor="end" className="chart-axis-title">
          {t('chart.axis.date')}
        </text>

        {bars.map((bar, index) => {
          const x = centers[index]!;
          const active = hover === index;
          return (
            <g key={bar.day}>
              {bar.segments.map((segment) => (
                <rect
                  key={segment.category}
                  className="timeline-bar-segment"
                  x={x - barWidth / 2}
                  y={segment.y}
                  width={barWidth}
                  height={Math.max(1, segment.height)}
                  fill={colorFor(segment.category)}
                  fillOpacity={hover === null || active ? 1 : 0.4}
                />
              ))}
            </g>
          );
        })}

        {hovered && (
          <g transform={`translate(${tipX},${tipY})`} pointerEvents="none">
            <rect width={tipW} height={tipH} rx={6} className="chart-tip" />
            <text x={8} y={15} className="chart-tip-date">
              {fmtDay(hovered.day)}
            </text>
            {hoveredCounts.map(([category, count], index) => (
              <g key={category} transform={`translate(8, ${28 + index * lineH})`}>
                <rect x={0} y={-7} width={8} height={8} rx={2} fill={colorFor(category)} />
                <text x={13} y={0} className="timeline-tip-label">
                  {truncateLabel(category)}
                </text>
                <text x={tipW - 16} y={0} textAnchor="end" className="timeline-tip-count">
                  {count}
                </text>
              </g>
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}
