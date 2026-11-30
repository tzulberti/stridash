/**
 * App authentication: short-lived stateless JWT access tokens + opaque,
 * rotating refresh tokens persisted (hashed) in the database.
 *
 * Why the split:
 *  - The access token is a 15-minute HS256 JWT — no DB round-trip per request.
 *  - The refresh token is a 32-byte random string stored as SHA-256; it can be
 *    revoked, rotated on every use, and a replayed token revokes its whole
 *    session family (theft detection). A DB leak only exposes hashes.
 *
 * Refresh tokens live for 30 days from creation; every rotation issues a new
 * 30-day token (sliding window) in the same family.
 */

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { verify, sign } from 'hono/jwt';
import type { Context } from 'hono';
import { prisma } from './db.js';
import { isApiToken, verifyApiToken, type ApiTokenScope } from './services/api-tokens.js';
import { accessTokenFromCookie } from './auth-cookies.js';

const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Destructive account/token actions need a real login this recently. */
export const RECENT_AUTH_MAX_AGE_MS = 5 * 60 * 1000;

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'QUERY']);

export interface AuthContext {
  userId: string;
  kind: 'session' | 'api_token';
  scopes: ApiTokenScope[];
  /** Last interactive login for session tokens; null for API tokens. */
  authTime: Date | null;
  tokenId?: string;
}

/** Prefix makes a refresh token recognizable in logs/support without decoding. */
const REFRESH_PREFIX = 'sdrt_';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

function signAccessToken(userId: string, jwtSecret: string, authTime: Date): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    {
      sub: userId,
      typ: 'access',
      iat: now,
      auth_time: Math.floor(authTime.getTime() / 1000),
      exp: now + ACCESS_TTL_S,
    },
    jwtSecret,
    'HS256',
  );
}

/** SHA-256 of the opaque token — the raw value never touches the database. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface RefreshSession {
  userId: string;
  familyId: string;
  authTime: Date;
  expiresAt: Date;
}

/** Resolve the browser session's refresh cookie to its stable family id. */
export async function sessionFromRefreshToken(
  rawToken: string | null,
): Promise<RefreshSession | null> {
  if (!rawToken?.startsWith(REFRESH_PREFIX)) return null;
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
    select: {
      userId: true,
      familyId: true,
      authTime: true,
      expiresAt: true,
      revokedAt: true,
    },
  });
  if (!row || row.revokedAt || row.expiresAt <= new Date()) return null;
  return {
    userId: row.userId,
    familyId: row.familyId,
    authTime: row.authTime,
    expiresAt: row.expiresAt,
  };
}

function newRefreshToken(): string {
  return REFRESH_PREFIX + randomBytes(32).toString('base64url');
}

/** Insert one refresh token row and return the raw (never-persisted) value. */
async function createRefreshToken(
  userId: string,
  familyId: string,
  authTime: Date,
): Promise<string> {
  const raw = newRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId,
      familyId,
      authTime,
      tokenHash: hashRefreshToken(raw),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return raw;
}

/**
 * A new session (register/login): fresh family, access + refresh pair.
 */
export async function issueTokens(userId: string, jwtSecret: string): Promise<TokenPair> {
  const authTime = new Date();
  const accessToken = await signAccessToken(userId, jwtSecret, authTime);
  const refreshToken = await createRefreshToken(userId, randomUUID(), authTime);
  return { accessToken, refreshToken };
}

/**
 * Rotate a refresh token. Returns null when the token is unknown, expired,
 * revoked, or replayed (a replay also revokes the remaining family).
 */
export async function rotateRefreshToken(
  rawToken: string,
  jwtSecret: string,
): Promise<TokenPair | null> {
  if (!rawToken.startsWith(REFRESH_PREFIX)) return null; // e.g. an old JWT-based token

  const tokenHash = hashRefreshToken(rawToken);
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!row) return null;

  const now = new Date();

  if (row.revokedAt) {
    // Replay of a token that was already rotated/revoked: assume theft and
    // kill the whole family so the attacker (and the victim) must re-login.
    await revokeFamily(row.familyId).catch(() => undefined);
    return null;
  }

  if (row.expiresAt <= now) return null;

  const nextId = randomUUID();
  const nextRaw = newRefreshToken();

  const rotated = await prisma
    .$transaction(async (tx) => {
      // Conditional update: only one concurrent request can consume the token.
      const consumed = await tx.refreshToken.updateMany({
        where: { id: row.id, revokedAt: null },
        data: { revokedAt: now, lastUsedAt: now, replacedBy: nextId },
      });
      if (consumed.count !== 1) return false;

      // Account might have been deleted between mint and refresh — the FK
      // would reject the insert anyway; answer 401 instead of a 500.
      const user = await tx.user.findUnique({ where: { id: row.userId }, select: { id: true } });
      if (!user) return false;

      await tx.refreshToken.create({
        data: {
          id: nextId,
          userId: row.userId,
          familyId: row.familyId,
          authTime: row.authTime,
          tokenHash: hashRefreshToken(nextRaw),
          expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
        },
      });
      return true;
    })
    .catch(() => false);

  if (!rotated) return null;

  return {
    accessToken: await signAccessToken(row.userId, jwtSecret, row.authTime),
    refreshToken: nextRaw,
  };
}

/** Revoke every live token in a session family. */
export async function revokeFamily(familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Logout: revoke the family that the presented token belongs to. Unknown or
 * malformed tokens are a no-op (idempotent, no oracle).
 */
export async function revokeRefreshToken(rawToken: string): Promise<void> {
  if (!rawToken.startsWith(REFRESH_PREFIX)) return;
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
    select: { familyId: true },
  });
  if (!row) return;
  await revokeFamily(row.familyId);
}

export async function requireAuth(c: Context, jwtSecret: string): Promise<AuthContext> {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const bearer = match?.[1];
  const raw = bearer ?? accessTokenFromCookie(c);
  if (!raw) throw new UnauthorizedError();

  if (bearer && isApiToken(bearer)) {
    const token = await verifyApiToken(bearer);
    if (!token) throw new UnauthorizedError();
    return {
      userId: token.userId,
      kind: 'api_token',
      scopes: token.scopes,
      authTime: null,
      tokenId: token.id,
    };
  }

  let payload: Record<string, unknown>;
  try {
    payload = await verify(raw, jwtSecret, 'HS256');
  } catch {
    throw new UnauthorizedError();
  }

  const userId = payload.sub;
  if (typeof userId !== 'string' || payload.typ !== 'access') {
    throw new UnauthorizedError();
  }
  const authSeconds = typeof payload.auth_time === 'number' ? payload.auth_time : null;
  return {
    userId,
    kind: 'session',
    scopes: ['read', 'write'],
    authTime: authSeconds === null ? null : new Date(authSeconds * 1000),
  };
}

/** Backwards-compatible user id helper for routes that only need identity. */
export async function requireUserId(c: Context, jwtSecret: string): Promise<string> {
  return (await requireAuth(c, jwtSecret)).userId;
}

/** API tokens are read-only unless they carry the explicit `write` scope. */
export function authAllowsMethod(auth: AuthContext, method: string): boolean {
  if (auth.kind === 'session' || auth.scopes.includes('write')) return true;
  return READ_METHODS.has(method.toUpperCase());
}

/**
 * Account deletion and token management are deliberately out of reach for
 * long-lived credentials: require a session minted by a login in the last
 * five minutes. Refreshing an access token does not reset this clock.
 */
export function requireRecentInteractiveAuth(auth: AuthContext): void {
  if (auth.kind !== 'session') {
    throw new ForbiddenError('This action requires a browser session, not an API token');
  }
  if (!auth.authTime || Date.now() - auth.authTime.getTime() > RECENT_AUTH_MAX_AGE_MS) {
    throw new ForbiddenError('Recent login required — sign in again to continue');
  }
}

export class UnauthorizedError extends Error {
  constructor() {
    super('Unauthorized');
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends Error {
  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}
