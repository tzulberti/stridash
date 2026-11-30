import type { Activity, Device } from '@stridash/types';

export interface ActivitySeriesRow {
  provider: string;
  sampleCount: number;
  series: {
    timeMs?: number[];
    latDeg?: number[];
    lngDeg?: number[];
    distanceM?: number[];
    altitudeM?: number[];
    speedMs?: number[];
    hrBpm?: number[];
    cadenceRpm?: number[];
    powerW?: number[];
    verticalOscillationM?: number[];
    stanceTimePct?: number[];
    verticalRatioPct?: number[];
    stepLengthM?: number[];
    respirationRate?: number[];
    staminaPct?: number[];
    temperatureC?: number[];
  };
}

export type ActivityDetailRow = Activity & { device?: Device | null };
export type ActivityDetailResponse = {
  items: Array<ActivityDetailRow & { series: ActivitySeriesRow[] }>;
};

export interface SimilarRow {
  id: string;
  headline: string;
  type: string;
  startTime: string;
  durationS: number | null;
  movingTimeS: number | null;
  distanceM: number | null;
  avgSpeedMs: number | null;
}
