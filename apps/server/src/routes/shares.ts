import { Hono } from 'hono';
import { prisma } from '../db.js';
import { uuidParam } from '../params.js';
import { serializeRow } from '../serialize.js';
import type { AuthenticatedEnv } from './types.js';

function shareJson(share: { id: string; createdAt: Date }): {
  id: string;
  path: string;
  createdAt: string;
} {
  return {
    id: share.id,
    path: `/share/${share.id}`,
    createdAt: share.createdAt.toISOString(),
  };
}

/** Owner-facing management of public activity capability links. */
export function shareRoutes(): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  routes.get('/shares', async (c) => {
    const rows = await prisma.activityShare.findMany({
      where: { activity: { userId: c.get('userId') } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        activity: {
          select: {
            id: true,
            headline: true,
            type: true,
            startTime: true,
            distanceM: true,
            durationS: true,
          },
        },
      },
    });
    return c.json({
      items: rows.map((row) => ({
        ...shareJson(row),
        activity: serializeRow(row.activity),
      })),
    });
  });

  routes.get('/activities/:id/share', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    const share = await prisma.activityShare.findFirst({
      where: { activityId: id, activity: { userId: c.get('userId') } },
      select: { id: true, createdAt: true },
    });
    return c.json({ share: share ? shareJson(share) : null });
  });

  routes.post('/activities/:id/share', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    const activity = await prisma.activity.findFirst({
      where: { id, userId: c.get('userId') },
      select: { id: true },
    });
    if (!activity) return c.json({ error: 'Not found' }, 404);

    const share = await prisma.activityShare.upsert({
      where: { activityId: id },
      create: { activityId: id },
      update: {},
      select: { id: true, createdAt: true },
    });
    return c.json({ share: shareJson(share) });
  });

  routes.delete('/activities/:id/share', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    await prisma.activityShare.deleteMany({
      where: { activityId: id, activity: { userId: c.get('userId') } },
    });
    return c.json({ ok: true });
  });

  routes.delete('/shares/:id', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid share id' }, 400);
    const deleted = await prisma.activityShare.deleteMany({
      where: { id, activity: { userId: c.get('userId') } },
    });
    if (!deleted.count) return c.json({ error: 'Not found' }, 404);
    return c.json({ ok: true });
  });

  return routes;
}
