import type { MsgKey } from './i18n/index';
import type { DailyWellnessRow, SleepRow } from '../components/DashboardView';

export type BodyMetricKey = 'weightKg' | 'bodyFatPct' | 'visceralFatLevel' | 'skeletalMusclePct';
export type SleepMetricKey = 'hours' | 'score' | 'hrv' | 'sleepHr' | 'battery';
export type DailyMetricKey =
  'steps' | 'restingHr' | 'stressAvg' | 'battery' | 'activeCal' | 'floors';

// Chart channel descriptors (labels are i18n KEYS — translated at render time
// so a language switch re-renders them). Kept outside DashboardView.tsx so the
// component module can hot-reload without changing its runtime export shape.
export const BODY_METRIC: Record<BodyMetricKey, { label: MsgKey; unit: string }> = {
  weightKg: { label: 'metric.weight', unit: ' kg' },
  bodyFatPct: { label: 'metric.bodyFat', unit: '%' },
  visceralFatLevel: { label: 'metric.visceralLevel', unit: '' },
  skeletalMusclePct: { label: 'metric.skeletalMuscle', unit: '%' },
};

export const SLEEP_METRIC: Record<
  SleepMetricKey,
  { fn: (s: SleepRow) => number | null; color: string; unit: string; label: MsgKey }
> = {
  hours: {
    fn: (s) => (s.totalSleepS !== null ? s.totalSleepS / 3600 : null),
    color: '#3b5bd6',
    unit: ' h',
    label: 'metric.sleepDuration',
  },
  score: { fn: (s) => s.sleepScore, color: '#9c6ade', unit: '', label: 'metric.sleepScore' },
  hrv: { fn: (s) => s.hrvAvg, color: '#d6409f', unit: ' ms', label: 'metric.overnightHrv' },
  sleepHr: { fn: (s) => s.avgHr, color: '#e5484d', unit: ' bpm', label: 'metric.avgSleepHr' },
  battery: {
    fn: (s) => s.bodyBatteryChange,
    color: '#30a46c',
    unit: '',
    label: 'metric.batteryChange',
  },
};

export const DAILY_METRIC: Record<
  DailyMetricKey,
  { fn: (w: DailyWellnessRow) => number | null; color: string; unit: string; label: MsgKey }
> = {
  steps: { fn: (w) => w.steps, color: '#6e56cf', unit: '', label: 'metric.steps' },
  restingHr: {
    fn: (w) => w.restingHr,
    color: '#e5484d',
    unit: ' bpm',
    label: 'metric.restingHeartRate',
  },
  stressAvg: { fn: (w) => w.stressAvg, color: '#d29922', unit: '', label: 'metric.avgStress' },
  battery: {
    fn: (w) => w.batteryLatest,
    color: '#30a46c',
    unit: '',
    label: 'metric.batteryLatest',
  },
  activeCal: {
    fn: (w) => w.activeCal,
    color: '#d6409f',
    unit: ' kcal',
    label: 'metric.activeCalories',
  },
  floors: {
    fn: (w) => (w.floorsAsc !== null ? w.floorsAsc : null),
    color: '#0091ff',
    unit: '',
    label: 'metric.floorsAscended',
  },
};
