import type { ActivityDistancePoint, ActivityType } from '@stridash/types';

export type DistanceBucketId = '5k' | '10k' | '15k' | 'half' | 'overHalf' | 'marathon' | 'other';

export const DISTANCE_BUCKET_IDS: readonly DistanceBucketId[] = [
  '5k',
  '10k',
  '15k',
  'half',
  'overHalf',
  'marathon',
  'other',
];

const KM = 1000;

/** Classify an activity distance (meters) into the requested fixed marks. */
export function classifyDistance(distanceM: number | null | undefined): DistanceBucketId {
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM) || distanceM < 0) return 'other';
  if (distanceM >= 5 * KM && distanceM <= 5.1 * KM) return '5k';
  if (distanceM >= 10 * KM && distanceM <= 10.1 * KM) return '10k';
  if (distanceM >= 15 * KM && distanceM <= 15.2 * KM) return '15k';
  if (distanceM >= 21.1 * KM && distanceM <= 21.3 * KM) return 'half';
  if (distanceM > 21.3 * KM && distanceM < 42 * KM) return 'overHalf';
  if (distanceM >= 42 * KM && distanceM <= 43 * KM) return 'marathon';
  return 'other';
}

/** Count activities of one type in each distance bucket. */
export function countDistanceBuckets(
  points: readonly ActivityDistancePoint[],
  type: ActivityType,
): Record<DistanceBucketId, number> {
  const counts: Record<DistanceBucketId, number> = {
    '5k': 0,
    '10k': 0,
    '15k': 0,
    half: 0,
    overHalf: 0,
    marathon: 0,
    other: 0,
  };
  for (const point of points) {
    if (point.type !== type) continue;
    counts[classifyDistance(point.distanceM)] += 1;
  }
  return counts;
}
