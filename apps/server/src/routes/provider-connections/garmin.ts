import type { Context } from 'hono';
import { z } from 'zod';
import { encryptToken } from '../../crypto.js';
import {
  exchangeServiceTicket,
  garminSsoLogin,
  GarminError,
  peekJwtExpMs,
  type MfaContext,
  type ServiceTicket,
} from '../../providers/garmin/sso.js';
import { getProfile, verifyToken } from '../../providers/garmin/api.js';
import { upsertStableConnection } from '../../services/connection-identity.js';
import type { Env } from '../../env.js';
import type { AuthenticatedEnv } from '../types.js';
import { connectionSelect } from './shared.js';

const garminConnectSchema = z.object({
  provider: z.literal('GARMIN'),
  /** Garmin account email (the SSO `username` field). */
  email: z.string().min(1).max(254),
  /** Garmin account password — used once for the SSO login; only the session
   * tokens (DI access + refresh) are stored, both AES-256-GCM encrypted. */
  password: z.string().min(1).max(1024),
});

const pendingGarminSelect = {
  id: true,
  provider: true,
  providerUserId: true,
  status: true,
  config: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Run the SSO strategy chain once to verify the credentials and capture a DI
 * token pair.
 *
 * 202 (PENDING_MFA): second factor required — repeat with
 * `POST /connections/:id/mfa {code}` (state persists on the connection; the
 * password is not stored and not needed again for MFA retries).
 */
export async function connectGarmin(
  c: Context<AuthenticatedEnv>,
  env: Env,
  body: unknown,
): Promise<Response> {
  const parsed = garminConnectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
  }
  const { email, password } = parsed.data;

  let outcome: ServiceTicket | MfaContext;
  try {
    // Deliberately slow: 2–20 s of anti-WAF delay per strategy is part of the
    // protocol (Cloudflare deflects tight GET→POST sequences).
    outcome = await garminSsoLogin(email, password);
  } catch (err) {
    if (err instanceof GarminError) {
      const status = err.kind === 'CREDENTIALS' ? 401 : err.kind === 'RATE_LIMITED' ? 429 : 502;
      return c.json({ error: 'Garmin login failed', detail: err.message, kind: err.kind }, status);
    }
    throw err;
  }

  if ('flow' in outcome) {
    // MFA_REQUIRED — park the pending login (SSO session cookies, also secret)
    // encrypted; the caller completes it with the code.
    const connection = await upsertStableConnection({
      userId: c.get('userId'),
      provider: 'GARMIN',
      providerUserId: email, // placeholder until the login completes
      login: email,
      configKey: 'garmin',
      loginField: 'email',
      create: {
        status: 'PENDING',
        refreshTokenEnc: encryptToken(JSON.stringify(outcome), env),
        config: { garmin: { email, pendingMfaMethod: outcome.method } } as never,
      },
      update: {
        status: 'PENDING',
        refreshTokenEnc: encryptToken(JSON.stringify(outcome), env),
        accessTokenEnc: null,
        tokenExpiresAt: null,
        config: { garmin: { email, pendingMfaMethod: outcome.method } } as never,
      },
      select: pendingGarminSelect,
    });
    return c.json(
      {
        mfaRequired: true,
        method: outcome.method,
        message: 'Resend the code with POST /connections/:id/mfa {code}',
        connection,
      },
      202,
    );
  }

  // SUCCESSFUL — exchange the CAS ticket for the native DI token pair.
  let di;
  try {
    di = await exchangeServiceTicket(outcome.ticket, outcome.serviceUrl);
  } catch (err) {
    if (err instanceof GarminError) {
      return c.json({ error: 'Garmin token exchange failed', detail: err.message }, 502);
    }
    throw err;
  }

  // The API tier rejects some region/login combos with 401 — surface it
  // instead of storing a token that cannot sync (garth's _verify_token).
  if (!(await verifyToken(di.diToken))) {
    return c.json(
      {
        error: 'Garmin token rejected by API tier',
        detail:
          'The SSO login succeeded but connectapi.garmin.com refused the session (401/403). Try connecting again later — the strategy chain may pick a different flow.',
      },
      502,
    );
  }

  let providerUserId = email;
  try {
    const me = await getProfile(di.diToken);
    providerUserId = String(me.userId ?? me.userName ?? me.displayName ?? email);
  } catch {
    // identity endpoint is best-effort; don't block connecting
  }

  const connection = await upsertStableConnection({
    userId: c.get('userId'),
    provider: 'GARMIN',
    providerUserId,
    login: email,
    configKey: 'garmin',
    loginField: 'email',
    create: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(di.diToken, env),
      refreshTokenEnc: di.diRefreshToken ? encryptToken(di.diRefreshToken, env) : null,
      tokenExpiresAt: peekJwtExpMs(di.diToken) ? new Date(peekJwtExpMs(di.diToken)!) : null,
      scopes: ['activities'],
      config: { garmin: { email, diClientId: di.diClientId } } as never,
    },
    update: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(di.diToken, env),
      refreshTokenEnc: di.diRefreshToken ? encryptToken(di.diRefreshToken, env) : null,
      tokenExpiresAt: peekJwtExpMs(di.diToken) ? new Date(peekJwtExpMs(di.diToken)!) : null,
      config: { garmin: { email, diClientId: di.diClientId } } as never,
    },
    select: connectionSelect,
  });
  return c.json(connection, 201);
}
