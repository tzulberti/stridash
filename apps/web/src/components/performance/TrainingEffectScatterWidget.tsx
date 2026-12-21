import { useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { ActivityPerformancePoint, ActivityType } from '@stridash/types';
import { categoryColorMap } from '../../lib/category-colors';
import { fmtDay, fmtVal } from '../../lib/chart';
import { FEED_TYPES, TYPE_EMOJI } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { useSeriesVisibility } from './useSeriesVisibility';

const W = 900;
const H = 340;
const PAD_L = 54;
const PAD_R = 18;
const PAD_T = 16;
const PAD_B = 52;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;
const TE_TICKS = [0, 1, 2, 3, 4, 5] as const;
const TIP_W = 210;
const TIP_H = 68;

type ScatterPoint = {
  type: ActivityType;
  startTime: string;
  dateMs: number;
  aerobicTe: number;
  anaerobicTe: number;
};

function typeLabel(type: ActivityType): string {
  return type.toLowerCase().replaceAll('_', ' ');
}

function clampTe(value: number): number {
  return Math.max(0, Math.min(5, value));
}

function xOf(aerobicTe: number): number {
  return PAD_L + (clampTe(aerobicTe) / 5) * PLOT_W;
}

function yOf(anaerobicTe: number): number {
  return PAD_T + (1 - clampTe(anaerobicTe) / 5) * PLOT_H;
}

/** Scatter plot of activity aerobic vs anaerobic Training Effect scores. */
export function TrainingEffectScatterWidget({
  points,
}: {
  points: readonly ActivityPerformancePoint[];
}) {
  const scatter = useMemo<ScatterPoint[]>(() => {
    const out: ScatterPoint[] = [];
    for (const point of points) {
      const aerobicTe = point.aerobicTe;
      const anaerobicTe = point.anaerobicTe;
      if (
        aerobicTe == null ||
        anaerobicTe == null ||
        !Number.isFinite(aerobicTe) ||
        !Number.isFinite(anaerobicTe)
      ) {
        continue;
      }
      const dateMs = Date.parse(point.startTime);
      if (!Number.isFinite(dateMs)) continue;
      out.push({
        type: point.type,
        startTime: point.startTime,
        dateMs,
        aerobicTe,
        anaerobicTe,
      });
    }
    return out;
  }, [points]);

  const types = useMemo(
    () => FEED_TYPES.filter((type) => scatter.some((point) => point.type === type)),
    [scatter],
  );
  const colors = useMemo(() => categoryColorMap(types.map(typeLabel)), [types]);
  const visibility = useSeriesVisibility(types);
  const [hover, setHover] = useState<number | null>(null);

  if (scatter.length === 0) return null;

  const visible = scatter.filter((point) => visibility.isVisible(point.type));
  const colorFor = (type: ActivityType): string => colors.get(typeLabel(type)) ?? '#9aa4b2';

  function handleMove(event: ReactMouseEvent<SVGSVGElement>): void {
    if (visible.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const mx = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * W : event.clientX;
    const my = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * H : event.clientY;
    let best = 0;
    let bestDistance = Infinity;
    visible.forEach((point, index) => {
      const dx = xOf(point.aerobicTe) - mx;
      const dy = yOf(point.anaerobicTe) - my;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    setHover(bestDistance <= 24 * 24 ? best : null);
  }

  const hovered = hover !== null ? visible[hover] : undefined;
  const hx = hovered ? xOf(hovered.aerobicTe) : 0;
  const hy = hovered ? yOf(hovered.anaerobicTe) : 0;
  const tipX = hx + 12 + TIP_W > W - PAD_R ? hx - TIP_W - 12 : hx + 12;
  const tipY = Math.max(PAD_T, Math.min(H - PAD_B - TIP_H, hy - TIP_H / 2));

  return (
    <section className="card performance-widget performance-te-scatter">
      <div className="performance-widget-head">
        <div>
          <h3>{t('performance.teScatterTitle')}</h3>
          <p className="muted">{t('performance.teScatterHint')}</p>
        </div>
      </div>
      <div className="timeline-chart">
        <div className="timeline-legend">
          {types.map((type) => {
            const visibleType = visibility.isVisible(type);
            return (
              <button
                type="button"
                key={type}
                className={`timeline-legend-item ${visibleType ? '' : 'is-hidden'}`}
                aria-pressed={visibleType}
                onClick={() => {
                  setHover(null);
                  visibility.toggle(type);
                }}
              >
                <span className="timeline-swatch" style={{ background: colorFor(type) }} />
                {TYPE_EMOJI[type] ?? '⌚'} {typeLabel(type)}
              </button>
            );
          })}
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="chart scatter-chart"
          role="img"
          aria-label={t('performance.teScatterTitle')}
          onMouseMove={handleMove}
          onMouseLeave={() => setHover(null)}
        >
          {TE_TICKS.map((tick) => (
            <g key={`grid-${tick}`}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={yOf(tick)}
                y2={yOf(tick)}
                className="chart-grid"
              />
              <line
                x1={xOf(tick)}
                x2={xOf(tick)}
                y1={PAD_T}
                y2={PAD_T + PLOT_H}
                className="chart-grid"
              />
              <text x={PAD_L - 8} y={yOf(tick) + 3.5} textAnchor="end" className="chart-axis">
                {fmtVal(tick)}
              </text>
              <text
                x={xOf(tick)}
                y={PAD_T + PLOT_H + 16}
                textAnchor="middle"
                className="chart-axis"
              >
                {fmtVal(tick)}
              </text>
            </g>
          ))}
          <text
            transform={`rotate(-90 14 ${PAD_T + PLOT_H / 2})`}
            x={14}
            y={PAD_T + PLOT_H / 2}
            textAnchor="middle"
            className="chart-axis-title"
          >
            {t('detail.anaerobicTe')}
          </text>
          <text x={PAD_L + PLOT_W / 2} y={H - 8} textAnchor="middle" className="chart-axis-title">
            {t('detail.aerobicTe')}
          </text>

          {visible.map((point, index) => (
            <circle
              key={`${point.type}-${point.startTime}-${index}`}
              className={`scatter-point ${hover === index ? 'hover' : ''}`}
              cx={xOf(point.aerobicTe)}
              cy={yOf(point.anaerobicTe)}
              r={4.5}
              fill={colorFor(point.type)}
            />
          ))}

          {hovered && (
            <>
              <circle
                cx={hx}
                cy={hy}
                r={8}
                fill="none"
                stroke={colorFor(hovered.type)}
                strokeWidth={1.5}
                pointerEvents="none"
              />
              <g transform={`translate(${tipX},${tipY})`} pointerEvents="none">
                <rect width={TIP_W} height={TIP_H} rx={6} className="chart-tip" />
                <text x={8} y={14} className="chart-tip-date">
                  {fmtDay(hovered.dateMs)}
                </text>
                <text x={8} y={28} className="scatter-tip-type">
                  {TYPE_EMOJI[hovered.type] ?? '⌚'} {typeLabel(hovered.type)}
                </text>
                <text x={8} y={44} className="chart-tip-val">
                  {t('detail.aerobicTe')}: {fmtVal(hovered.aerobicTe)}
                </text>
                <text x={8} y={59} className="chart-tip-val">
                  {t('detail.anaerobicTe')}: {fmtVal(hovered.anaerobicTe)}
                </text>
              </g>
            </>
          )}
        </svg>
      </div>
    </section>
  );
}
