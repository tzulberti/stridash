import type { Context } from 'hono';
import { z } from 'zod';
import { encryptToken } from '../../crypto.js';
import { OmronConnectError, OmronConnectV1 } from '../../providers/omron/client.js';
import { regionForCountry } from '../../providers/omron/regions.js';
import { upsertStableConnection } from '../../services/connection-identity.js';
import type { Env } from '../../env.js';
import type { AuthenticatedEnv } from '../types.js';
import { connectionSelect } from './shared.js';

const omronConnectSchema = z.object({
  provider: z.literal('OMRON'),
  /** Omron Connect account identifier — email OR username (the API's login
   * field is literally `username`; accounts register either way). */
  identifier: z.string().min(1).max(320),
  /** Verified against Omron immediately, never stored. */
  password: z.string().min(1).max(1024),
  /** ISO 3166-1 alpha-2 country of the Omron Connect account. */
  country: z.string().length(2),
});

export async function connectOmron(
  c: Context<AuthenticatedEnv>,
  env: Env,
  body: unknown,
): Promise<Response> {
  const parsed = omronConnectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid body', detail: parsed.error.flatten().fieldErrors }, 400);
  }
  const { identifier, password, country } = parsed.data;

  const region = regionForCountry(country);
  if (!region) {
    return c.json(
      {
        error: 'Unsupported Omron region',
        detail: `No OmronConnect API v1 server serves country ${country.toUpperCase()}. Regions with full-fidelity scale data: ${['AU', 'BD', 'ID', 'MM', 'MY', 'NZ', 'PH', 'SG', 'TH', 'VN', 'HK', 'JP', 'KR', 'TW', 'IN', 'AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'DO', 'EC', 'GT', 'HN', 'MX', 'NI', 'PA', 'PE', 'PY', 'SV', 'UY', 'VE'].join(', ')}`,
      },
      400,
    );
  }

  const client = new OmronConnectV1(region);
  let tokens;
  try {
    tokens = await client.login(identifier, password);
  } catch (err) {
    if (err instanceof OmronConnectError) {
      return c.json({ error: 'Omron login failed', detail: err.message }, 401);
    }
    throw err;
  }

  // Provider-side identity: stable per-account; fall back to the identifier.
  let providerUserId = identifier;
  try {
    const me = await client.withAccessToken(tokens.accessToken).getUser();
    providerUserId = String(me.userID ?? me.loginName ?? me.email ?? identifier);
  } catch {
    // identity endpoint is best-effort; don't block connecting
  }

  const connection = await upsertStableConnection({
    userId: c.get('userId'),
    provider: 'OMRON',
    providerUserId,
    login: identifier,
    configKey: 'omron',
    loginField: 'identifier',
    create: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(tokens.accessToken, env),
      refreshTokenEnc: encryptToken(tokens.refreshToken, env),
      scopes: ['WEIGHT', 'BPM'],
      config: { omron: { country: country.toUpperCase(), identifier } } as never,
    },
    update: {
      status: 'ACTIVE',
      accessTokenEnc: encryptToken(tokens.accessToken, env),
      refreshTokenEnc: encryptToken(tokens.refreshToken, env),
      config: { omron: { country: country.toUpperCase(), identifier } } as never,
    },
    select: connectionSelect,
  });

  return c.json(connection, 201);
}
