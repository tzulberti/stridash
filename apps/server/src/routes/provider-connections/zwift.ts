import type { Context } from 'hono';
import { z } from 'zod';
import { encryptToken } from '../../crypto.js';
import { redactProviderDetail } from '../../redact.js';
import { ZwiftClient, ZwiftError, zwiftSignIn } from '../../providers/zwift/client.js';
import { upsertStableConnection } from '../../services/connection-identity.js';
import type { Env } from '../../env.js';
import type { AuthenticatedEnv } from '../types.js';
import { connectionSelect } from './shared.js';

const zwiftConnectSchema = z.object({
  provider: z.literal('ZWIFT'),
  /** Zwift account identifier — the rider's email. */
  username: z.string().min(1).max(320),
  /** Account password — verified once via the password grant, never stored.
   * Sessions live on via the ROTATING refresh-token grant ("Zwift Game
   * Client" client_id must match the token audience). */
  password: z.string().min(1).max(1024),
});

/**
 * One password-grant handshake, then the athlete id is read from
 * /api/profiles/me. The password is used once (never stored); the returned
 * REFRESH token carries every future session, rotating on each use.
 */
export async function connectZwift(
  c: Context<AuthenticatedEnv>,
  env: Env,
  body: unknown,
): Promise<Response> {
  const parsed = zwiftConnectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
  }
  const { username, password } = parsed.data;

  // password grant — Zwift answers bad credentials with 400/401 invalid_grant
  const tokens = await zwiftSignIn(username, password).catch((err: unknown) => {
    if (err instanceof ZwiftError) {
      return c.json(
        {
          error: `Zwift login failed — ${err.message}`,
          kind: err.kind,
          providerDetail: redactProviderDetail(err.detail),
        },
        err.kind === 'CREDENTIALS' ? 401 : 502,
      );
    }
    throw err;
  });
  if (!('accessToken' in tokens)) return tokens; // the guard above returned a c.json response

  const bootstrap = new ZwiftClient('').withAccessToken(tokens.accessToken);
  let providerUserId = username;
  try {
    const me = await bootstrap.getMe();
    if (me.id != null) providerUserId = String(me.id);
  } catch {
    // identity endpoint is best-effort; the connector falls back to the username
  }

  const connection = await upsertStableConnection({
    userId: c.get('userId'),
    provider: 'ZWIFT',
    providerUserId,
    login: username,
    configKey: 'zwift',
    loginField: 'username',
    create: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(tokens.accessToken, env),
      refreshTokenEnc: tokens.refreshToken ? encryptToken(tokens.refreshToken, env) : null,
      tokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
      scopes: ['activities'],
      config: { zwift: { username } } as never,
    },
    update: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(tokens.accessToken, env),
      refreshTokenEnc: tokens.refreshToken ? encryptToken(tokens.refreshToken, env) : null,
      tokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
      config: { zwift: { username } } as never,
    },
    select: connectionSelect,
  });
  return c.json(connection, 201);
}
