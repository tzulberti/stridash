import { useEffect, useState } from 'react';
import type {
  ActivityBenefitCounts,
  ActivityPage,
  ActivityTrainingStatusCount,
} from '@stridash/types';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n/index';
import { TrainingBenefitsWidget } from './TrainingBenefitsWidget';
import { TrainingStatusWidget } from './TrainingStatusWidget';

/** Standalone Performance page: full-history training benefit/status widgets. */
export function PerformanceSection({ token, onBack }: { token: string; onBack: () => void }) {
  const [benefitCounts, setBenefitCounts] = useState<ActivityBenefitCounts | null>(null);
  const [trainingStatusCounts, setTrainingStatusCounts] = useState<ActivityTrainingStatusCount[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api<ActivityPage>('/activities/query', {
      method: 'QUERY',
      token,
      body: { limit: 1 },
    })
      .then((res) => {
        if (!alive) return;
        setBenefitCounts(res.benefitCounts ?? null);
        setTrainingStatusCounts(res.trainingStatusCounts ?? []);
      })
      .catch((err) => {
        if (alive) setError(String(err).replace(/^Error: /, ''));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const hasBenefits =
    (benefitCounts?.aerobic.length ?? 0) + (benefitCounts?.anaerobic.length ?? 0) > 0;
  const hasStatuses = trainingStatusCounts.length > 0;

  return (
    <section className="connections-page performance-page">
      <button type="button" className="btn ghost small" onClick={onBack}>
        {t('nav.backDashboard')}
      </button>
      <h2>{t('nav.performance')}</h2>
      <p className="muted">{t('performance.intro')}</p>
      {error && <p className="error">{error}</p>}
      {loading && <p>{t('common.loading')}</p>}
      {!loading && !error && benefitCounts && <TrainingBenefitsWidget counts={benefitCounts} />}
      {!loading && !error && <TrainingStatusWidget counts={trainingStatusCounts} />}
      {!loading && !error && !hasBenefits && !hasStatuses && (
        <p className="empty">{t('performance.empty')}</p>
      )}
    </section>
  );
}
