import { useCallback, useRef, useState } from 'react';
import type {
  ActivityBenefitCounts,
  ActivityDistancePoint,
  ActivityPage,
  ActivityPerformancePoint,
  ActivityTrainingStatusCount,
  ActivityType,
  ActivityTypeSummary,
} from '@stridash/types';
import { api } from '../../lib/api';
import { ActivityFilterBuilder, type GearOption } from '../ActivityFilterBuilder';
import { AdvancedSearchCharts } from '../AdvancedSearchCharts';
import { activityQueryBody, type ActivityFilters } from '../../lib/activity-filters';
import { DISTANCE_BUCKET_RANGES, type KnownDistanceBucketId } from '../../lib/distance-buckets';
import { t } from '../../lib/i18n/index';
import { ActivityTypeSummaryWidget } from './ActivityTypeSummaryWidget';
import { BenefitTimelineWidget } from './BenefitTimelineWidget';
import { PerformanceMetricsWidget } from './PerformanceMetricsWidget';
import { TrainingEffectScatterWidget } from './TrainingEffectScatterWidget';
import { TrainingBenefitsWidget } from './TrainingBenefitsWidget';
import { TrainingStatusTimelineWidget } from './TrainingStatusTimelineWidget';
import { TrainingStatusWidget } from './TrainingStatusWidget';

/** Standalone Performance page: filtered training benefit/status widgets. */
export function PerformanceSection({
  token,
  gear,
  onOpenDistanceSearch,
}: {
  token: string;
  gear: readonly GearOption[];
  onOpenDistanceSearch?: (
    type: ActivityType,
    range: { from: string; to: string; minM: number; maxM: number },
  ) => void;
}) {
  const [benefitCounts, setBenefitCounts] = useState<ActivityBenefitCounts | null>(null);
  const [trainingStatusCounts, setTrainingStatusCounts] = useState<ActivityTrainingStatusCount[]>(
    [],
  );
  const [performancePoints, setPerformancePoints] = useState<ActivityPerformancePoint[]>([]);
  const [summary, setSummary] = useState<ActivityTypeSummary[]>([]);
  const [distancePoints, setDistancePoints] = useState<ActivityDistancePoint[]>([]);
  const [applied, setApplied] = useState<ActivityFilters | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const handleSearch = useCallback(
    async (filters: ActivityFilters): Promise<boolean> => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);
      try {
        const res = await api<ActivityPage>('/activities/query', {
          method: 'QUERY',
          token,
          body: activityQueryBody(filters, { limit: 1 }),
        });
        if (seq !== requestSeq.current) return false;
        setSummary(res.summary ?? []);
        setDistancePoints(res.distancePoints ?? []);
        setBenefitCounts(res.benefitCounts ?? null);
        setTrainingStatusCounts(res.trainingStatusCounts ?? []);
        setPerformancePoints(res.performancePoints ?? []);
        setApplied(filters);
        return true;
      } catch (err) {
        if (seq !== requestSeq.current) return false;
        setError(String(err).replace(/^Error: /, ''));
        return false;
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [token],
  );

  function handleDistanceClick(type: ActivityType, bucket: KnownDistanceBucketId): void {
    const range = DISTANCE_BUCKET_RANGES[bucket];
    onOpenDistanceSearch?.(type, {
      from: applied?.from ?? '',
      to: applied?.to ?? '',
      ...range,
    });
  }

  const hasBenefits =
    (benefitCounts?.aerobic.length ?? 0) + (benefitCounts?.anaerobic.length ?? 0) > 0;
  const hasStatuses = trainingStatusCounts.length > 0;
  const hasSummary = summary.length > 0;

  return (
    <section className="connections-page performance-page">
      <h2>{t('nav.performance')}</h2>
      <p className="muted">{t('performance.intro')}</p>
      <ActivityFilterBuilder
        basePath="/performance"
        gear={gear}
        loading={loading}
        onSearch={handleSearch}
      />
      {error && <p className="error">{error}</p>}
      {loading && <p>{t('common.loading')}</p>}
      {!loading && !error && (
        <ActivityTypeSummaryWidget
          summary={summary}
          points={distancePoints}
          onDistanceClick={handleDistanceClick}
        />
      )}
      {!loading && !error && distancePoints.length > 0 && (
        <AdvancedSearchCharts
          points={distancePoints}
          from={applied?.from ?? ''}
          to={applied?.to ?? ''}
        />
      )}
      {!loading && !error && performancePoints.length > 0 && (
        <PerformanceMetricsWidget
          points={performancePoints}
          from={applied?.from ?? ''}
          to={applied?.to ?? ''}
        />
      )}
      {!loading && !error && performancePoints.length > 0 && (
        <TrainingEffectScatterWidget points={performancePoints} />
      )}
      {!loading && !error && benefitCounts && <TrainingBenefitsWidget counts={benefitCounts} />}
      {!loading && !error && <TrainingStatusWidget counts={trainingStatusCounts} />}
      {!loading && !error && performancePoints.length > 0 && (
        <>
          <BenefitTimelineWidget points={performancePoints} />
          <TrainingStatusTimelineWidget points={performancePoints} />
        </>
      )}
      {!loading && !error && !hasBenefits && !hasStatuses && !hasSummary && (
        <p className="empty">{t('performance.empty')}</p>
      )}
    </section>
  );
}
