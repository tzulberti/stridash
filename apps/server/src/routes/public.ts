import { Hono } from 'hono';
import { prisma } from '../db.js';
import { uuidParam } from '../params.js';
import { serializeRow } from '../serialize.js';

/** Unauthenticated, read-only endpoints for capability links. */
export function publicRoutes(): Hono {
  const routes = new Hono();

  routes.get('/activities/:id', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Not found' }, 404);

    const share = await prisma.activityShare.findUnique({
      where: { id },
      select: {
        createdAt: true,
        activity: {
          include: {
            device: true,
            dataPoints: {
              select: { provider: true, sampleCount: true, series: true },
            },
          },
        },
      },
    });
    if (!share) return c.json({ error: 'Not found' }, 404);

    const { device, dataPoints, ...activity } = share.activity;
    for (const privateField of [
      'id',
      'userId',
      'notes',
      'raw',
      'detailRaw',
      'deviceId',
      'gearId',
    ]) {
      delete (activity as Record<string, unknown>)[privateField];
    }
    c.header('Cache-Control', 'no-store');
    c.header('X-Robots-Tag', 'noindex');
    return c.json({
      sharedAt: share.createdAt.toISOString(),
      activity: {
        ...serializeRow(activity),
        // The public page only renders the device label; keep the full
        // device row (and its raw payload) server-side.
        device: device ? { model: device.model, manufacturer: device.manufacturer } : null,
      },
      series: dataPoints.map((point) => ({
        provider: point.provider,
        sampleCount: point.sampleCount,
        series: point.series,
      })),
    });
  });

  return routes;
}
