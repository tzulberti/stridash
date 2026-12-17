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

const codeListParam = z.preprocess(
  (value) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : value,
  z
    .array(
      z
        .string()
        .regex(/^[A-Z0-9_]+$/)
        .max(80),
    )
    .min(1)
    .max(50)
    .optional(),
);

const gearIdListParam = z.preprocess(
  (value) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : value,
  z.array(z.string().uuid()).min(1).max(100).optional(),
);

const activityFilterFields = {
  /** ISO date lower/upper bound on activities.start_time. */
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  /** Exact gear id; activities with no gear never match. */
  gearId: z.string().uuid().optional(),
  /** Multiple gear ids (OR); activities with no gear never match. */
  gearIds: gearIdListParam,
  /** Only activities with no linked gear. Mutually exclusive with gear filters. */
  noGear: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .transform((value) => value === true || value === 'true' || value === '1')
    .optional(),
  /** Garmin benefit/status code bases; ordinal suffix is matched on the server. */
  aerobicBenefit: codeListParam,
  anaerobicBenefit: codeListParam,
  trainingStatus: codeListParam,
  /** Garmin aerobic/anaerobic Training Effect comparisons (0–5). */
  aerobicTeGte: z.coerce.number().finite().min(0).max(5).optional(),
  aerobicTeEq: z.coerce.number().finite().min(0).max(5).optional(),
  aerobicTeLte: z.coerce.number().finite().min(0).max(5).optional(),
  anaerobicTeGte: z.coerce.number().finite().min(0).max(5).optional(),
  anaerobicTeEq: z.coerce.number().finite().min(0).max(5).optional(),
  anaerobicTeLte: z.coerce.number().finite().min(0).max(5).optional(),
  /** Activity duration bounds in seconds; either bound may be omitted. */
  durationMinS: z.coerce.number().int().min(0).max(2_147_483_647).optional(),
  durationMaxS: z.coerce.number().int().min(0).max(2_147_483_647).optional(),
  /** Distance range in meters; either bound may be omitted. */
  distanceMinM: z.coerce.number().finite().nonnegative().optional(),
  distanceMaxM: z.coerce.number().finite().nonnegative().optional(),
};

const validDistanceRange = (q: { distanceMinM?: number; distanceMaxM?: number }): boolean =>
  q.distanceMinM === undefined || q.distanceMaxM === undefined || q.distanceMinM <= q.distanceMaxM;

const validDurationRange = (q: { durationMinS?: number; durationMaxS?: number }): boolean =>
  q.durationMinS === undefined || q.durationMaxS === undefined || q.durationMinS <= q.durationMaxS;

const validDateRange = (q: { from?: string; to?: string }): boolean =>
  !q.from || !q.to || new Date(q.from) <= new Date(q.to);

const validGearFilter = (q: { gearId?: string; gearIds?: string[]; noGear?: boolean }): boolean =>
  !(q.noGear && (q.gearId || (q.gearIds?.length ?? 0) > 0));

const distanceRangeIssue = {
  message: 'distanceMinM must be <= distanceMaxM',
  path: ['distanceMinM'],
};
const durationRangeIssue = {
  message: 'durationMinS must be <= durationMaxS',
  path: ['durationMinS'],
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
  .refine(validDurationRange, durationRangeIssue)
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
  .refine(validDurationRange, durationRangeIssue)
  .refine(validDateRange, dateRangeIssue)
  .refine(validGearFilter, gearFilterIssue);

export interface BenefitCount {
  code: string;
  count: number;
}

/** Group non-empty Garmin benefit codes across the full matching result set. */
export function countActivityBenefits(
  rows: readonly { aerobicTeMessage: string | null; anaerobicTeMessage: string | null }[],
): { aerobic: BenefitCount[]; anaerobic: BenefitCount[] } {
  const tally = (pick: (row: (typeof rows)[number]) => string | null): BenefitCount[] => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const code = pick(row)?.trim();
      if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  };
  return {
    aerobic: tally((row) => row.aerobicTeMessage),
    anaerobic: tally((row) => row.anaerobicTeMessage),
  };
}

export interface TrainingStatusCount {
  status: string;
  count: number;
}

/** Group non-empty Garmin training-status codes across the full matching set. */
export function countTrainingStatuses(
  rows: readonly { trainingStatus: string | null }[],
): TrainingStatusCount[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const status = row.trainingStatus?.trim();
    if (status) counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
}

export type ActivityFilterValues = {
  from?: string;
  to?: string;
  types?: (typeof ACTIVITY_TYPES)[number][];
  gearId?: string;
  gearIds?: string[];
  noGear?: boolean;
  aerobicBenefit?: string[];
  anaerobicBenefit?: string[];
  trainingStatus?: string[];
  aerobicTeGte?: number;
  aerobicTeEq?: number;
  aerobicTeLte?: number;
  anaerobicTeGte?: number;
  anaerobicTeEq?: number;
  anaerobicTeLte?: number;
  durationMinS?: number;
  durationMaxS?: number;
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
