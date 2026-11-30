/** Long-lived per-user API tokens (`sdat_…`) for MCP/automation clients. */

import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../db.js';

const TOKEN_PREFIX = 'sdat_';
const TOKEN_BYTES = 32;
const LAST_USED_THROTTLE_MS = 5 * 60 * 1000;

export type ApiTokenScope = 'read' | 'write';

export interface ApiTokenMetadata {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiTokenScope[];
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface VerifiedApiToken {
  id: string;
  userId: string;
  scopes: ApiTokenScope[];
}

export function hashApiToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function isApiToken(raw: string): boolean {
  return raw.startsWith(TOKEN_PREFIX);
}

/** `read` is always included; `write` is a superset used by automation. */
export function normalizeApiTokenScopes(input?: readonly string[]): ApiTokenScope[] {
  if (!input?.includes('write')) return ['read'];
  return ['read', 'write'];
}

function asApiTokenScopes(input: string[]): ApiTokenScope[] {
  return normalizeApiTokenScopes(input);
}

export async function createApiToken(
  userId: string,
  name: string,
  expiresAt: Date | null,
  scopes: readonly ApiTokenScope[] = ['read'],
): Promise<{ token: string; item: ApiTokenMetadata }> {
  const token = TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString('base64url');
  const item = await prisma.apiToken.create({
    data: {
      userId,
      name,
      tokenHash: hashApiToken(token),
      prefix: token.slice(0, TOKEN_PREFIX.length + 4),
      scopes: normalizeApiTokenScopes(scopes),
      expiresAt,
    },
    select: {
      id: true,
      name: true,
      prefix: true,
      scopes: true,
      expiresAt: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });
  return { token, item: { ...item, scopes: asApiTokenScopes(item.scopes) } };
}

/** Resolve an API token to its user + granted scopes; throttles lastUsedAt. */
export async function verifyApiToken(raw: string): Promise<VerifiedApiToken | null> {
  if (!isApiToken(raw)) return null;
  const row = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(raw) },
    select: {
      id: true,
      userId: true,
      scopes: true,
      expiresAt: true,
      lastUsedAt: true,
    },
  });
  if (!row) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;

  const now = new Date();
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS) {
    await prisma.apiToken
      .updateMany({
        where: {
          id: row.id,
          OR: [
            { lastUsedAt: null },
            { lastUsedAt: { lt: new Date(now.getTime() - LAST_USED_THROTTLE_MS) } },
          ],
        },
        data: { lastUsedAt: now },
      })
      .catch(() => undefined);
  }
  return { id: row.id, userId: row.userId, scopes: asApiTokenScopes(row.scopes) };
}

export async function listApiTokens(userId: string): Promise<ApiTokenMetadata[]> {
  const rows = await prisma.apiToken.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      prefix: true,
      scopes: true,
      expiresAt: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });
  return rows.map((row) => ({ ...row, scopes: asApiTokenScopes(row.scopes) }));
}

export async function revokeApiToken(userId: string, id: string): Promise<boolean> {
  const result = await prisma.apiToken.deleteMany({ where: { id, userId } });
  return result.count > 0;
}
