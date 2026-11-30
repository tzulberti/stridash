import { Hono } from 'hono';
import { z } from 'zod';
import { requireRecentInteractiveAuth } from '../auth.js';
import { prisma } from '../db.js';
import { uuidParam } from '../params.js';
import { createApiToken, listApiTokens, revokeApiToken } from '../services/api-tokens.js';
import type { Env } from '../env.js';
import type { AuthenticatedEnv } from './types.js';

const apiTokenCreateSchema = z.object({
  name: z.string().min(1).max(80),
  /** read-only by default; `write` must be requested explicitly. */
  scopes: z
    .array(z.enum(['read', 'write']))
    .min(1)
    .max(2)
    .optional(),
  /** Optional lifetime; omitted = non-expiring until revoked. */
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});

const pushTokenSchema = z.object({
  token: z
    .string()
    .min(10)
    .max(512)
    .regex(/^(ExponentPushToken|ExpoPushToken)\[.+\]$/, 'Must be an Expo push token'),
  platform: z.enum(['ios', 'android', 'web']),
});

export function tokenRoutes(env: Env): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  // ─── API tokens (MCP/automation, long-lived) ──────────────────────────────

  routes.get('/tokens', async (c) => {
    requireRecentInteractiveAuth(c.get('auth'));
    const items = await listApiTokens(c.get('userId'));
    return c.json({ items, nextCursor: null });
  });

  routes.post('/tokens', async (c) => {
    requireRecentInteractiveAuth(c.get('auth'));
    const body = apiTokenCreateSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: 'Invalid request', detail: body.error.flatten().fieldErrors }, 400);
    }
    const active = await prisma.apiToken.count({
      where: {
        userId: c.get('userId'),
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    if (active >= env.STRIDASH_MAX_API_TOKENS) {
      return c.json(
        {
          error: `API token limit reached (${env.STRIDASH_MAX_API_TOKENS}) — revoke an old token first`,
        },
        409,
      );
    }
    const expiresAt = body.data.expiresInDays
      ? new Date(Date.now() + body.data.expiresInDays * 86_400_000)
      : null;
    const created = await createApiToken(
      c.get('userId'),
      body.data.name.trim(),
      expiresAt,
      body.data.scopes ?? ['read'],
    );
    return c.json({ token: created.token, ...created.item }, 201);
  });

  routes.delete('/tokens/:id', async (c) => {
    requireRecentInteractiveAuth(c.get('auth'));
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid token id' }, 400);
    const revoked = await revokeApiToken(c.get('userId'), id);
    if (!revoked) return c.json({ error: 'Not found' }, 404);
    return c.json({ ok: true });
  });

  // ─── Push tokens (mobile "new activity synced") ───────────────────────────

  routes.post('/push-tokens', async (c) => {
    const body = pushTokenSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: 'Invalid request', detail: body.error.flatten().fieldErrors }, 400);
    }
    const row = await prisma.pushToken.upsert({
      where: { token: body.data.token },
      create: {
        userId: c.get('userId'),
        token: body.data.token,
        platform: body.data.platform,
      },
      update: {
        userId: c.get('userId'),
        platform: body.data.platform,
        lastSeenAt: new Date(),
      },
      select: { id: true, token: true, platform: true, createdAt: true, lastSeenAt: true },
    });
    return c.json(row, 201);
  });

  routes.delete('/push-tokens', async (c) => {
    const body = await c.req.json().catch(() => null);
    if (typeof body?.token !== 'string') return c.json({ error: 'Invalid request' }, 400);
    await prisma.pushToken.deleteMany({
      where: { userId: c.get('userId'), token: body.token },
    });
    return c.json({ ok: true });
  });

  return routes;
}
