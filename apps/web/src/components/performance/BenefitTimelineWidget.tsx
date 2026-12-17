import type { ActivityPerformancePoint } from '@stridash/types';
import { AEROBIC_BENEFIT_OPTIONS, ANAEROBIC_BENEFIT_OPTIONS } from '../../lib/activity-filters';
import { categoryColorMap } from '../../lib/category-colors';
import { teMessageHuman } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { CategoryBarChart, type CategoryTimelinePoint } from './CategoryBarChart';

function benefitPoints(
  points: readonly ActivityPerformancePoint[],
  pick: (point: ActivityPerformancePoint) => string | null,
): CategoryTimelinePoint[] {
  const out: CategoryTimelinePoint[] = [];
  for (const point of points) {
    const code = pick(point);
    if (!code) continue;
    const category = teMessageHuman(code) ?? code;
    out.push({ timeMs: Date.parse(point.startTime), category });
  }
  return out;
}

/** Date-stacked bar charts of aerobic/anaerobic benefits with category colors. */
export function BenefitTimelineWidget({ points }: { points: readonly ActivityPerformancePoint[] }) {
  const aerobic = benefitPoints(points, (point) => point.aerobicTeMessage);
  const anaerobic = benefitPoints(points, (point) => point.anaerobicTeMessage);
  if (aerobic.length === 0 && anaerobic.length === 0) return null;

  const aerobicColors = categoryColorMap([
    ...AEROBIC_BENEFIT_OPTIONS.map((option) => option.label),
    ...aerobic.map((point) => point.category),
  ]);
  const anaerobicColors = categoryColorMap([
    ...ANAEROBIC_BENEFIT_OPTIONS.map((option) => option.label),
    ...anaerobic.map((point) => point.category),
  ]);
  const colorFor =
    (colors: Map<string, string>) =>
    (category: string): string =>
      colors.get(category) ?? '#9aa4b2';

  return (
    <section className="card performance-widget performance-timeline">
      <div className="performance-widget-head">
        <div>
          <h3>{t('performance.benefitsTimeline')}</h3>
          <p className="muted">{t('performance.timelineHint')}</p>
        </div>
      </div>
      <section className="performance-timeline-section">
        <h4>{t('detail.aerobicBenefit')}</h4>
        <CategoryBarChart
          points={aerobic}
          colorFor={colorFor(aerobicColors)}
          ariaLabel={`${t('detail.aerobicBenefit')} ${t('performance.byDate')}`}
        />
      </section>
      <section className="performance-timeline-section">
        <h4>{t('detail.anaerobicBenefit')}</h4>
        <CategoryBarChart
          points={anaerobic}
          colorFor={colorFor(anaerobicColors)}
          ariaLabel={`${t('detail.anaerobicBenefit')} ${t('performance.byDate')}`}
        />
      </section>
    </section>
  );
}
