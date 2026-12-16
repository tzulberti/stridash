import {
  TYPE_EMOJI,
  fmtDateWeekday,
  fmtKm,
  fmtMin,
  fmtPace,
  fmtSignedScore,
  fmtSpeed,
  metersPerUnit,
  teMessageHuman,
  trainingStatusHuman,
} from '../../lib/format';
import { t } from '../../lib/i18n/index';
import { Card } from '../Card';
import type { ActivityDetailRow } from './types';

interface DetailStat {
  label: string;
  value: string;
  sub?: string;
}

const has = (v: unknown): boolean => v !== null && v !== undefined;

const tagLabel = (tag: string): string =>
  tag
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function ActivitySummary({
  act,
  canResync,
  resyncing,
  resyncMsg,
  onResync,
}: {
  act: ActivityDetailRow;
  canResync: boolean;
  resyncing: boolean;
  resyncMsg: { ok: boolean; text: string } | null;
  onResync: () => void;
}) {
  const deviceName = (() => {
    const d = act.device;
    if (!d) return null;
    return (
      d.model ??
      (d.manufacturer ? d.manufacturer[0]!.toUpperCase() + d.manufacturer.slice(1) : null)
    );
  })();
  const paceType = act.type === 'RUN' || act.type === 'WALK' || act.type === 'HIKE';
  const avgPaceSec =
    paceType && act.avgSpeedMs != null && act.avgSpeedMs > 0
      ? metersPerUnit() / act.avgSpeedMs
      : null;

  // Six headline numbers only: everything else lives behind "All stats".
  const heroStats: DetailStat[] = [];
  if (act.distanceM != null) {
    heroStats.push({ label: t('detail.distanceC'), value: fmtKm(act.distanceM) });
  }
  if (act.durationS != null) {
    heroStats.push({
      label: t('detail.duration'),
      value: fmtMin(act.durationS),
      sub:
        act.movingTimeS != null && act.movingTimeS !== act.durationS
          ? `${t('detail.moving')} ${fmtMin(act.movingTimeS)}`
          : undefined,
    });
  }
  if (act.avgSpeedMs != null && act.avgSpeedMs > 0) {
    heroStats.push({
      label: paceType ? t('detail.avgPace') : t('compare.avgSpeed'),
      value: paceType ? fmtPace(avgPaceSec) : fmtSpeed(act.avgSpeedMs),
    });
  }
  if (has(act.avgHr) || has(act.maxHr)) {
    heroStats.push({
      label: t('detail.avgMaxHr'),
      value: `${act.avgHr ?? '—'} / ${act.maxHr ?? '—'}`,
      sub: 'bpm',
    });
  }
  if (has(act.totalAscentM) || has(act.totalDescentM)) {
    heroStats.push({
      label: t('detail.ascent'),
      value: `${act.totalAscentM != null ? Math.round(act.totalAscentM) : '—'} / ${
        act.totalDescentM != null ? Math.round(act.totalDescentM) : '—'
      } m`,
    });
  }
  if (act.caloriesKcal != null) {
    heroStats.push({ label: t('detail.calories'), value: `${act.caloriesKcal} kcal` });
  }

  const secondaryStats: DetailStat[] = [];
  if (has(act.avgPowerW) || has(act.maxPowerW)) {
    secondaryStats.push({
      label: t('detail.avgMaxPower'),
      value: `${act.avgPowerW ?? '—'} / ${act.maxPowerW ?? '—'} W`,
    });
  }
  if (has(act.avgCadence) || has(act.maxCadence)) {
    secondaryStats.push({
      label: t('detail.avgMaxCadence'),
      value: `${act.avgCadence ?? '—'} / ${act.maxCadence ?? '—'} rpm`,
    });
  }
  if (act.maxSpeedMs != null) {
    secondaryStats.push({ label: t('detail.maxSpeed'), value: fmtSpeed(act.maxSpeedMs) });
  }
  if (has(act.elevationHighM) || has(act.elevationLowM)) {
    secondaryStats.push({
      label: t('detail.elevHigh'),
      value: `${act.elevationLowM ?? '—'} / ${act.elevationHighM ?? '—'} m`,
    });
  }
  if (act.trainingLoad != null) {
    secondaryStats.push({ label: t('detail.trainingLoad'), value: String(act.trainingLoad) });
  }
  if (act.performanceCondition != null) {
    secondaryStats.push({
      label: t('detail.performanceCondition'),
      value: fmtSignedScore(act.performanceCondition),
    });
  }
  if (act.trainingStatus) {
    secondaryStats.push({
      label: t('detail.trainingStatus'),
      value: trainingStatusHuman(act.trainingStatus) ?? act.trainingStatus,
    });
  }
  if (act.sweatLossMl != null) {
    secondaryStats.push({
      label: t('detail.sweat'),
      value: `${Math.round(act.sweatLossMl)} mL`,
    });
  }
  if (act.aerobicTe != null) {
    secondaryStats.push({ label: t('detail.aerobicTe'), value: act.aerobicTe.toFixed(1) });
  }
  if (act.anaerobicTe != null) {
    secondaryStats.push({ label: t('detail.anaerobicTe'), value: act.anaerobicTe.toFixed(1) });
  }
  if (act.vo2max != null) {
    secondaryStats.push({ label: t('detail.vo2max'), value: act.vo2max.toFixed(1) });
  }
  if (act.recoveryMinutes != null) {
    secondaryStats.push({
      label: t('detail.recovery'),
      value: `${(act.recoveryMinutes / 60).toFixed(1)} h`,
    });
  }
  if (act.normalizedPowerW != null) {
    secondaryStats.push({
      label: t('detail.np'),
      value: `${Math.round(act.normalizedPowerW)} W`,
    });
  }
  if (act.indoor) secondaryStats.push({ label: t('detail.mode'), value: t('detail.indoorVal') });

  const benefitNotes: DetailStat[] = [];
  const aerobicBenefit = teMessageHuman(act.aerobicTeMessage);
  if (aerobicBenefit) {
    benefitNotes.push({ label: t('detail.aerobicBenefit'), value: aerobicBenefit });
  }
  const anaerobicBenefit = teMessageHuman(act.anaerobicTeMessage);
  if (anaerobicBenefit) {
    benefitNotes.push({ label: t('detail.anaerobicBenefit'), value: anaerobicBenefit });
  }
  const detailCount = secondaryStats.length + benefitNotes.length;

  return (
    <section className="activity-hero">
      <div className="activity-hero-head">
        <div className="activity-hero-title">
          <h2>
            {TYPE_EMOJI[act.type] ?? '⌚'} {act.headline}
          </h2>
          <p className="activity-meta">
            <span>{fmtDateWeekday(act.startTime)}</span>
            {deviceName ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{deviceName}</span>
              </>
            ) : null}
          </p>
          {act.workoutName && (
            <p className="conn-sub">{t('detail.workout', { name: act.workoutName })}</p>
          )}
          {act.tags && act.tags.length > 0 ? (
            <div className="activity-tags" aria-label={t('detail.tags')}>
              {act.tags.map((tag) => (
                <span key={tag} className="pill">
                  {tagLabel(tag)}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        {canResync ? (
          <div className="activity-actions">
            <button
              type="button"
              className="btn ghost small"
              disabled={resyncing}
              onClick={onResync}
            >
              {resyncing ? t('detail.resyncBusy') : t('detail.resync')}
            </button>
            {resyncMsg ? (
              <span className={resyncMsg.ok ? 'resync-msg' : 'resync-msg error'}>
                {resyncMsg.text}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {heroStats.length > 0 ? (
        <div className="hero-stats">
          {heroStats.map((stat) => (
            <div className="hero-stat" key={stat.label}>
              <div className="hero-stat-label">{stat.label}</div>
              <div className="hero-stat-value">{stat.value}</div>
              {stat.sub ? <div className="hero-stat-sub">{stat.sub}</div> : null}
            </div>
          ))}
        </div>
      ) : null}
      {detailCount > 0 ? (
        <details className="activity-details">
          <summary>
            {t('detail.allStats')} <span className="details-count">{detailCount}</span>
          </summary>
          {benefitNotes.length > 0 ? (
            <div className="benefit-notes">
              {benefitNotes.map((note) => (
                <div className="benefit-note" key={note.label}>
                  <span className="benefit-note-label">{note.label}</span>
                  <span>{note.value}</span>
                </div>
              ))}
            </div>
          ) : null}
          {secondaryStats.length > 0 ? (
            <div className="cards detail-cards">
              {secondaryStats.map((stat) => (
                <Card key={stat.label} label={stat.label} value={stat.value} />
              ))}
            </div>
          ) : null}
        </details>
      ) : null}
    </section>
  );
}
