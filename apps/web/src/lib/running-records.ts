import type { ActivityDistancePoint } from '@stridash/types';
import { datePresetRange } from './date-presets';
import { classifyDistance, type DistanceBucketId } from './distance-buckets';

export const RECORD_BUCKET_IDS = ['5k', '10k', '15k', 'half', 'marathon'] as const;
export type RecordBucketId = (typeof RECORD_BUCKET_IDS)[number];

export interface RunningRecordPoint extends ActivityDistancePoint {
  id: string;
  headline: string;
  durationS: number;
}

export type RunningRecords = Record<RecordBucketId, RunningRecordPoint | null>;

function isRecordBucket(id: DistanceBucketId): id is RecordBucketId {
  return id !== 'other' && id !== 'overHalf';
}

function isRecordPoint(point: ActivityDistancePoint): point is RunningRecordPoint {
  return (
    point.type === 'RUN' &&
    typeof point.id === 'string' &&
    typeof point.headline === 'string' &&
    typeof point.durationS === 'number' &&
    Number.isFinite(point.durationS) &&
    point.durationS >= 0
  );
}

/** Fastest RUN duration per standard distance bucket; ties keep the earlier activity. */
export function findRunningRecords(points: readonly ActivityDistancePoint[]): RunningRecords {
  const records: RunningRecords = {
    '5k': null,
    '10k': null,
    '15k': null,
    half: null,
    marathon: null,
  };
  for (const point of points) {
    if (!isRecordPoint(point)) continue;
    const bucket = classifyDistance(point.distanceM);
    if (!isRecordBucket(bucket)) continue;
    const current = records[bucket];
    if (
      !current ||
      point.durationS < current.durationS ||
      (point.durationS === current.durationS &&
        Date.parse(point.startTime) < Date.parse(current.startTime))
    ) {
      records[bucket] = point;
    }
  }
  return records;
}

export interface RecordTimeRange {
  from: string;
  to: string;
}

/** Hydrate the Records time filter; a fresh load defaults to 1y like Search/Performance. */
export function readRecordTimeRange(search: string): RecordTimeRange {
  const q = new URLSearchParams(search);
  if (q.get('range') === 'all') return { from: '', to: '' };
  if (!q.has('from') && !q.has('to')) return datePresetRange('1y');
  return { from: q.get('from') ?? '', to: q.get('to') ?? '' };
}
