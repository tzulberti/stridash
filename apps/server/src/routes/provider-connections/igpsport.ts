import type { Context } from 'hono';
import { z } from 'zod';
import { encryptToken } from '../../crypto.js';
import { IgpSportClient, IgpSportError, peekJwtClaims } from '../../providers/igpsport/client.js';
import { regionForKey } from '../../providers/igpsport/regions.js';
import { upsertStableConnection } from '../../services/connection-identity.js';
import type { Env } from '../../env.js';
import type { AuthenticatedEnv } from '../types.js';
import { connectionSelect } from './shared.js';

const igpsportConnectSchema = z.object({
  provider: z.literal('IGPSPORT'),
  /** iGPSPORT account username (the web client login). */
  username: z.string().min(1).max(320),
  /** Account password — verified against iGPSPORT, then kept AES-256-GCM
   * encrypted server-side because the API has no refresh-token grant. */
  password: z.string().min(1).max(1024),
  /** Deployment: "intl" (default) or "cn" (unsupported — rejected). */
  region: z.enum(['intl', 'cn']).default('intl'),
});

/** Log in once to verify credentials, persist tokens + identity. */
export async function connectIgpSport(
  c: Context<AuthenticatedEnv>,
  env: Env,
  body: unknown,
): Promise<Response> {
  const parsed = igpsportConnectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
  }
  const { username, password, region } = parsed.data;
  const regionProfile = regionForKey(region);
  if (!regionProfile || regionProfile.signing) {
    return c.json(
      {
        error: 'Unsupported iGPSPORT region',
        detail:
          "Only international (app.igpsport.com) accounts are supported; CN accounts require the web client's WASM request signer.",
      },
      400,
    );
  }

  const client = new IgpSportClient(regionProfile);
  try {
    await client.login(username, password);
  } catch (err) {
    if (err instanceof IgpSportError) {
      return c.json({ error: 'iGPSPORT login failed', detail: err.message }, 401);
    }
    throw err;
  }
  const token = client.currentToken();
  const claims = peekJwtClaims(token);
  const providerUserId = claims.memberId || username;
  const expiresAt = claims.exp ? new Date(claims.exp * 1000) : new Date(Date.now() + 3600 * 1000);

  const connection = await upsertStableConnection({
    userId: c.get('userId'),
    provider: 'IGPSPORT',
    providerUserId,
    login: username,
    configKey: 'igpsport',
    loginField: 'username',
    create: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(token, env),
      // NOTE: the iGPSPORT API has no usable refresh-token grant; the
      // account password (AES-256-GCM encrypted) re-authenticates on expiry.
      refreshTokenEnc: encryptToken(password, env),
      tokenExpiresAt: expiresAt,
      scopes: ['activities'],
      config: { igpsport: { region, username } } as never,
    },
    update: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(token, env),
      refreshTokenEnc: encryptToken(password, env),
      tokenExpiresAt: expiresAt,
      config: { igpsport: { region, username } } as never,
    },
    select: connectionSelect,
  });
  return c.json(connection, 201);
}
