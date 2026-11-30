import { Hono } from 'hono';
import { z } from 'zod';
import { decryptToken, encryptToken } from '../../crypto.js';
import { prisma } from '../../db.js';
import { uuidParam } from '../../params.js';
import {
  completeMfa,
  exchangeServiceTicket,
  GarminError,
  peekJwtExpMs,
  type MfaContext,
  type ServiceTicket,
} from '../../providers/garmin/sso.js';
import { getProfile, verifyToken } from '../../providers/garmin/api.js';
import type { Env } from '../../env.js';
import type { AuthenticatedEnv } from '../types.js';
import { connectionSelect } from './shared.js';

const garminMfaSchema = z.object({
  /** Verification code from the second-factor channel (email/SMS/TOTP). */
  code: z.string().min(1).max(12),
});

/** Complete a pending Garmin MFA login with the verification code. */
export function garminMfaRoutes(env: Env): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  routes.post('/:id/mfa', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid connection id' }, 400);
    const parsed = garminMfaSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
    }
    const connection = await prisma.connection.findFirst({
      where: { id, userId: c.get('userId'), provider: 'GARMIN' },
    });
    if (!connection) return c.json({ error: 'Not found' }, 404);
    if (connection.status !== 'PENDING' || !connection.refreshTokenEnc) {
      return c.json({ error: 'Connection is not awaiting MFA' }, 409);
    }

    let ctx: MfaContext;
    try {
      ctx = JSON.parse(decryptToken(connection.refreshTokenEnc, env)) as MfaContext;
    } catch {
      return c.json({ error: 'Stored MFA state is invalid — reconnect the account' }, 409);
    }

    let ticket: ServiceTicket;
    try {
      ticket = await completeMfa(ctx, parsed.data.code);
    } catch (err) {
      if (err instanceof GarminError) {
        // RATE_LIMITED / retryable validation errors keep the pending state
        // (matching garth: a wrong code does not destroy the session).
        const status = err.kind === 'RATE_LIMITED' ? 429 : 401;
        return c.json({ error: 'Garmin MFA failed', detail: err.message }, status);
      }
      throw err;
    }

    let di;
    try {
      di = await exchangeServiceTicket(ticket.ticket, ticket.serviceUrl);
    } catch (err) {
      if (err instanceof GarminError) {
        return c.json({ error: 'Garmin token exchange failed', detail: err.message }, 502);
      }
      throw err;
    }
    if (!(await verifyToken(di.diToken))) {
      return c.json({ error: 'Garmin token rejected by API tier after MFA' }, 502);
    }

    let providerUserId =
      (connection.config as { garmin?: { email?: string } })?.garmin?.email ??
      connection.providerUserId;
    try {
      const me = await getProfile(di.diToken);
      providerUserId = String(me.userId ?? me.userName ?? me.displayName ?? providerUserId);
    } catch {
      // best-effort identity
    }

    const exp = peekJwtExpMs(di.diToken);
    const updated = await prisma.connection.update({
      where: { id: connection.id },
      data: {
        status: 'ACTIVE',
        providerUserId,
        accessTokenEnc: encryptToken(di.diToken, env),
        refreshTokenEnc: di.diRefreshToken ? encryptToken(di.diRefreshToken, env) : null,
        tokenExpiresAt: exp ? new Date(exp) : null,
        config: {
          garmin: {
            email: providerUserId,
            diClientId: di.diClientId,
          },
        } as never,
      },
      select: connectionSelect,
    });
    return c.json(updated, 200);
  });

  return routes;
}
