/**
 * One-time OAuth state nonces.
 *
 * The raw state is a 256-bit random opaque value; only its SHA-256 hash is
 * stored. Each state is bound to the refresh-token family that started the
 * flow and can be consumed exactly once. That prevents an attacker from
 * sending a consent URL generated in their session to another user's browser.
 */

import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../db.js';

const STATE_PREFIX = 'sdos_';
const STATE_TTL_MS = 10 * 60 * 1000;

function hashState(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export async function createOAuthState(userId: string, sessionId: string): Promise<string> {
  const now = new Date();
  // Opportunistic cleanup; the unique index is the actual safety boundary.
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } }).catch(() => undefined);

  const raw = STATE_PREFIX + randomBytes(32).toString('base64url');
  await prisma.oAuthState.create({
    data: {
      userId,
      sessionId,
      stateHash: hashState(raw),
      expiresAt: new Date(now.getTime() + STATE_TTL_MS),
    },
  });
  return raw;
}

/** Atomically consume a state; returns its user only for the same session. */
export async function consumeOAuthState(
  raw: string | null,
  sessionId: string,
): Promise<string | null> {
  if (!raw?.startsWith(STATE_PREFIX) || raw.length > 200) return null;
  const now = new Date();
  const row = await prisma.oAuthState.findUnique({
    where: { stateHash: hashState(raw) },
    select: { id: true, userId: true, sessionId: true, expiresAt: true, consumedAt: true },
  });
  if (!row || row.sessionId !== sessionId || row.expiresAt <= now || row.consumedAt) return null;

  const consumed = await prisma.oAuthState.updateMany({
    where: { id: row.id, consumedAt: null, expiresAt: { gt: now } },
    data: { consumedAt: now },
  });
  return consumed.count === 1 ? row.userId : null;
}
