import { Hono } from 'hono';
import { authAllowsMethod, requireAuth } from '../auth.js';
import { prisma } from '../db.js';
import { uuidParam } from '../params.js';
import { FixedWindowLimiter } from '../rate-limit.js';
import { enqueueConnectionSync, releaseSyncLock, SYNC_STALE_MS } from '../services/sync-queue.js';
import type { Env } from '../env.js';
import { connectGarmin } from './provider-connections/garmin.js';
import { garminMfaRoutes } from './provider-connections/garmin-mfa.js';
import { connectIgpSport } from './provider-connections/igpsport.js';
import { connectOmron } from './provider-connections/omron.js';
import { connectionSelect } from './provider-connections/shared.js';
import { connectZwift } from './provider-connections/zwift.js';
import type { AuthenticatedEnv } from './types.js';

export function connectionRoutes(env: Env): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  routes.use('*', async (c, next) => {
    const auth = await requireAuth(c, env.STRIDASH_JWT_SECRET);
    c.set('userId', auth.userId);
    c.set('auth', auth);
    if (!authAllowsMethod(auth, c.req.method)) {
      return c.json(
        {
          error: 'Insufficient API token scope',
          detail: 'This token is read-only; create a write-scoped token for mutations.',
        },
        403,
      );
    }
    await next();
  });

  // Repeated provider logins can lock the user's Garmin/Zwift account, so cap
  // connection attempts per authenticated user. Only the create route counts.
  const createLimiter = new FixedWindowLimiter(
    env.STRIDASH_CONNECTION_RATE_LIMIT,
    env.STRIDASH_CONNECTION_RATE_WINDOW_MS,
  );
  const syncLimiter = new FixedWindowLimiter(
    env.STRIDASH_SYNC_RATE_LIMIT,
    env.STRIDASH_SYNC_RATE_WINDOW_MS,
  );
  routes.use('/', async (c, next) => {
    if (c.req.method !== 'POST') return next();
    const result = createLimiter.consume(`connection:create:${c.get('userId')}`);
    if (!result.allowed) {
      c.header('Retry-After', String(result.retryAfterS));
      return c.json({ error: 'Too many connection attempts — try again later' }, 429);
    }
    await next();
  });

  // ── List ───────────────────────────────────────────────────────────────────

  routes.get('/', async (c) => {
    const connections = await prisma.connection.findMany({
      where: { userId: c.get('userId') },
      orderBy: { createdAt: 'asc' },
      // tokens deliberately excluded — never leave the server
      select: connectionSelect,
    });
    return c.json({ items: connections, nextCursor: null });
  });

  // ── Connect (provider-specific handlers) ───────────────────────────────────

  routes.post('/', async (c) => {
    const body = await c.req.json().catch(() => null);
    if (body?.provider === 'IGPSPORT') return connectIgpSport(c, env, body);
    if (body?.provider === 'GARMIN') return connectGarmin(c, env, body);
    if (body?.provider === 'ZWIFT') return connectZwift(c, env, body);
    return connectOmron(c, env, body);
  });

  routes.route('/', garminMfaRoutes(env));

  // ── Revoke ─────────────────────────────────────────────────────────────────

  routes.delete('/:id', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid connection id' }, 400);
    const connection = await prisma.connection.findFirst({
      where: { id, userId: c.get('userId') },
    });
    if (!connection) return c.json({ error: 'Not found' }, 404);

    await prisma.connection.update({
      where: { id },
      data: {
        status: 'REVOKED',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        tokenExpiresAt: null,
      },
    });
    return c.json({ ok: true });
  });

  // ── Sync now ───────────────────────────────────────────────────────────────

  routes.post('/:id/sync', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid connection id' }, 400);
    const connection = await prisma.connection.findFirst({
      where: { id, userId: c.get('userId') },
    });
    if (!connection) return c.json({ error: 'Not found' }, 404);
    if (
      connection.provider !== 'OMRON' &&
      connection.provider !== 'IGPSPORT' &&
      connection.provider !== 'GARMIN' &&
      connection.provider !== 'ZWIFT' &&
      connection.provider !== 'STRAVA'
    ) {
      return c.json({ error: 'Provider does not support sync yet' }, 501);
    }
    if (connection.status !== 'ACTIVE') {
      return c.json(
        { error: 'Connection is not active — reconnect the account', status: connection.status },
        409,
      );
    }

    const rate = syncLimiter.consume(`connection-sync:${c.get('userId')}`);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterS));
      return c.json({ error: 'Too many sync requests — try again later' }, 429);
    }

    // Atomic per-connection claim: concurrent syncs would race token rotation
    // (Garmin/Zwift refresh tokens rotate) and can create duplicate rows.
    // A stale claim (crashed process) is taken over after SYNC_STALE_MS.
    const claimedAt = new Date();
    const claim = await prisma.connection.updateMany({
      where: {
        id,
        userId: c.get('userId'),
        status: 'ACTIVE',
        OR: [
          { syncStartedAt: null },
          { syncStartedAt: { lt: new Date(claimedAt.getTime() - SYNC_STALE_MS) } },
        ],
      },
      data: { syncStartedAt: claimedAt },
    });
    if (claim.count === 0) {
      const current = await prisma.connection.findFirst({
        where: { id, userId: c.get('userId') },
        select: { status: true, syncStartedAt: true },
      });
      if (!current) return c.json({ error: 'Not found' }, 404);
      if (current.status !== 'ACTIVE') {
        return c.json(
          { error: 'Connection is not active — reconnect the account', status: current.status },
          409,
        );
      }
      return c.json(
        {
          error: 'Sync already in progress',
          startedAt: current.syncStartedAt?.toISOString() ?? null,
        },
        409,
      );
    }

    // Queue the work after the claim so slow provider calls (Garmin pages can
    // take minutes) never sit in the HTTP request path. The DB lock remains
    // the cross-process mutex; the in-process queue dedupes workers.
    const queued = enqueueConnectionSync(env, { connectionId: id, claimedAt });
    if (!queued) {
      // A stale-takeover claim can race a worker that is still alive in this
      // process. Release the new claim and let the caller retry later.
      await releaseSyncLock(id, claimedAt);
      return c.json({ error: 'Sync already in progress' }, 409);
    }

    return c.json(
      {
        status: 'queued' as const,
        inProgress: true,
        syncStartedAt: claimedAt.toISOString(),
      },
      202,
    );
  });

  // ── Sync history ───────────────────────────────────────────────────────────

  routes.get('/:id/syncs', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid connection id' }, 400);
    const connection = await prisma.connection.findFirst({
      where: { id, userId: c.get('userId') },
      select: { id: true, status: true, syncStartedAt: true },
    });
    if (!connection) return c.json({ error: 'Not found' }, 404);

    const logs = await prisma.syncLog.findMany({
      where: { connectionId: id },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
    const inProgress =
      connection.syncStartedAt !== null &&
      Date.now() - connection.syncStartedAt.getTime() < SYNC_STALE_MS;
    return c.json({
      items: logs,
      nextCursor: null,
      inProgress,
      connectionStatus: connection.status,
      syncStartedAt: connection.syncStartedAt,
    });
  });

  return routes;
}
