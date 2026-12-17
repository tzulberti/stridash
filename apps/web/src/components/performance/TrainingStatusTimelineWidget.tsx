import type { ActivityPerformancePoint } from '@stridash/types';
import { TRAINING_STATUS_OPTIONS } from '../../lib/activity-filters';
import { categoryColorMap } from '../../lib/category-colors';
import { trainingStatusHuman } from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { CategoryBarChart, type CategoryTimelinePoint } from './CategoryBarChart';

/** Date-stacked bar chart of Training Status values with category colors. */
export function TrainingStatusTimelineWidget({
  points,
}: {
  points: readonly ActivityPerformancePoint[];
}) {
  const timeline: CategoryTimelinePoint[] = [];
  for (const point of points) {
    if (!point.trainingStatus) continue;
    const category = trainingStatusHuman(point.trainingStatus) ?? point.trainingStatus;
    timeline.push({ timeMs: Date.parse(point.startTime), category });
  }
  if (timeline.length === 0) return null;

  const colors = categoryColorMap([
    ...TRAINING_STATUS_OPTIONS.map((option) => option.label),
    ...timeline.map((point) => point.category),
  ]);
  const colorFor = (category: string): string => colors.get(category) ?? '#9aa4b2';
  const title = t('detail.trainingStatus');

  return (
    <section className="card performance-widget performance-timeline">
      <div className="performance-widget-head">
        <div>
          <h3>{t('performance.statusTimeline')}</h3>
          <p className="muted">{t('performance.timelineHint')}</p>
        </div>
      </div>
      <section className="performance-timeline-section">
        <h4>{title}</h4>
        <CategoryBarChart
          points={timeline}
          colorFor={colorFor}
          ariaLabel={`${title} ${t('performance.byDate')}`}
        />
      </section>
    </section>
  );
}
