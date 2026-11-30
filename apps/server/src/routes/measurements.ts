import { Hono } from 'hono';
import { z } from 'zod';
import { prisma } from '../db.js';
import { serializeRow } from '../serialize.js';
import { listQuerySchema } from './activity-query.js';
import type { AuthenticatedEnv } from './types.js';

const manualMeasurementSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('WEIGH_IN'),
    measuredAt: z.string().datetime().optional(),
    weightKg: z.number().positive().max(500),
    bodyFatPct: z.number().min(0).max(80).optional(),
    muscleMassKg: z.number().positive().max(300).optional(),
    skeletalMusclePct: z.number().min(0).max(100).optional(),
    bmi: z.number().positive().max(100).optional(),
    visceralFatLevel: z.number().min(0).max(60).optional(),
    notes: z.string().max(1000).optional(),
  }),
  z.object({
    kind: z.literal('BLOOD_PRESSURE'),
    measuredAt: z.string().datetime().optional(),
    systolicMmhg: z.number().int().min(70).max(260),
    diastolicMmhg: z.number().int().min(40).max(150),
    pulseBpm: z.number().int().min(20).max(250).optional(),
    notes: z.string().max(1000).optional(),
  }),
]);

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === 'P2002'
  );
}

export function measurementRoutes(): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  routes.get('/measurements', async (c) => {
    const q = listQuerySchema.safeParse(c.req.query());
    if (!q.success)
      return c.json({ error: 'Invalid query', detail: q.error.flatten().fieldErrors }, 400);

    const items = await prisma.measurement.findMany({
      where: {
        userId: c.get('userId'),
        ...(q.data.from || q.data.to
          ? {
              measuredAt: {
                ...(q.data.from ? { gte: new Date(q.data.from) } : {}),
                ...(q.data.to ? { lte: new Date(q.data.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { measuredAt: 'desc' },
      take: q.data.limit,
      // cursor semantics: without skip the cursor row itself is re-served
      ...(q.data.cursor ? { cursor: { id: q.data.cursor }, skip: 1 } : {}),
    });

    return c.json({
      items: items.map((m) => serializeRow(m)),
      nextCursor: items.length === q.data.limit ? (items.at(-1)?.id ?? null) : null,
    });
  });

  /** Manual weigh-in / blood-pressure quick-add (M5). Provider MANUAL, no
   * connection; the same user+provider+kind+measuredAt unique key prevents
   * accidental double-submits. */
  routes.post('/measurements', async (c) => {
    const parsed = manualMeasurementSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid request', detail: parsed.error.flatten().fieldErrors }, 400);
    }
    const body = parsed.data;
    const measuredAt = body.measuredAt ? new Date(body.measuredAt) : new Date();
    const { kind, measuredAt: _ignored, notes, ...fields } = body;
    try {
      const row = await prisma.measurement.create({
        data: {
          userId: c.get('userId'),
          provider: 'MANUAL',
          kind,
          measuredAt,
          notes: notes?.trim() || null,
          ...fields,
          raw: { provider: 'MANUAL' },
        },
      });
      return c.json(serializeRow(row), 201);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return c.json({ error: 'A measurement already exists at that time' }, 409);
      }
      throw err;
    }
  });

  return routes;
}
