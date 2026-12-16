import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';

const ACTIVITY_TYPES = [
  'RUN',
  'RIDE',
  'VIRTUAL_RIDE',
  'WALK',
  'HIKE',
  'SWIM',
  'WORKOUT',
  'OTHER',
] as const;

/** Comma-separated `types=RUN,RIDE`; absent/empty means every type. */
const activityTypesParam = z.preprocess(
  (value) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : value,
  z.array(z.enum(ACTIVITY_TYPES)).min(1).max(ACTIVITY_TYPES.length).optional(),
);

const activityFilterFields = {
  /** ISO date lower/upper bound on activities.start_time. */
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  /** Exact gear id; activities with no gear never match. */
  gearId: z.string().uuid().optional(),
  /** Only activities with no linked gear. Mutually exclusive with gearId. */
  noGear: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .transform((value) => value === true || value === 'true' || value === '1')
    .optional(),
  /** Distance range in meters; either bound may be omitted. */
  distanceMinM: z.coerce.number().finite().nonnegative().optional(),
  distanceMaxM: z.coerce.number().finite().nonnegative().optional(),
};

const validDistanceRange = (q: { distanceMinM?: number; distanceMaxM?: number }): boolean =>
  q.distanceMinM === undefined || q.distanceMaxM === undefined || q.distanceMinM <= q.distanceMaxM;

const validDateRange = (q: { from?: string; to?: string }): boolean =>
  !q.from || !q.to || new Date(q.from) <= new Date(q.to);

const validGearFilter = (q: { gearId?: string; noGear?: boolean }): boolean =>
  !(q.gearId && q.noGear);

const distanceRangeIssue = {
  message: 'distanceMinM must be <= distanceMaxM',
  path: ['distanceMinM'],
};

const dateRangeIssue = { message: 'from must be <= to', path: ['from'] };
const gearFilterIssue = {
  message: 'gearId and noGear cannot be combined',
  path: ['noGear'],
};

export const listQuerySchema = z
  .object({
    ...activityFilterFields,
    /** Activity type filter; repeated values are comma-separated. */
    types: activityTypesParam,
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().uuid().optional(),
  })
  .refine(validDistanceRange, distanceRangeIssue)
  .refine(validDateRange, dateRangeIssue)
  .refine(validGearFilter, gearFilterIssue);

/** Body of the QUERY /activities/query endpoint (structured, future-proof). */
export const activityQuerySchema = z
  .object({
    ...activityFilterFields,
    types: z.array(z.enum(ACTIVITY_TYPES)).min(1).max(ACTIVITY_TYPES.length).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().uuid().optional(),
  })
  .refine(validDistanceRange, distanceRangeIssue)
  .refine(validDateRange, dateRangeIssue)
  .refine(validGearFilter, gearFilterIssue);

export type ActivityFilterValues = {
  from?: string;
  to?: string;
  types?: (typeof ACTIVITY_TYPES)[number][];
  gearId?: string;
  noGear?: boolean;
  distanceMinM?: number;
  distanceMaxM?: number;
};

/** Feed rows: scalars the list actually renders. Raw/detail payloads, notes
 * and HR-zone arrays live only on `/activities/:id` (D6). */
export const feedActivitySelect = {
  id: true,
  userId: true,
  headline: true,
  workoutName: true,
  type: true,
  tags: true,
  startTime: true,
  durationS: true,
  movingTimeS: true,
  distanceM: true,
  avgSpeedMs: true,
  maxSpeedMs: true,
  totalAscentM: true,
  totalDescentM: true,
  elevationHighM: true,
  elevationLowM: true,
  avgHr: true,
  maxHr: true,
  avgPowerW: true,
  maxPowerW: true,
  avgCadence: true,
  maxCadence: true,
  caloriesKcal: true,
  trainingLoad: true,
  sweatLossMl: true,
  aerobicTe: true,
  anaerobicTe: true,
  aerobicTeMessage: true,
  anaerobicTeMessage: true,
  vo2max: true,
  recoveryMinutes: true,
  normalizedPowerW: true,
  performanceCondition: true,
  trainingStatus: true,
  indoor: true,
  gearId: true,
  deviceId: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ActivitySelect;
