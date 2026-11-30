/**
 * Browser request hardening for cookie-authenticated mutations.
 *
 * SameSite=Lax prevents most cross-site POSTs, but it is site-scoped: a
 * sibling subdomain (same site, different origin) can still make credentialed
 * requests. Unsafe methods therefore also require an Origin (or Referer) that
 * matches this API's origin / `STRIDASH_PUBLIC_URL`. Non-browser clients
 * (mobile/MCP/curl) have no Origin and remain unaffected.
 */

import type { Context } from 'hono';
import type { Env } from './env.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function isUnsafeMethod(method: string): boolean {
  return UNSAFE_METHODS.has(method.toUpperCase());
}

/** `application/json` and structured-suffix `application/*+json`. */
export function isJsonContentType(value: string | undefined): boolean {
  if (!value) return false;
  const mediaType = value.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json' || mediaType.endsWith('+json');
}

function addOrigin(origins: Set<string>, value: string | undefined): void {
  if (!value) return;
  try {
    origins.add(new URL(value).origin);
  } catch {
    // malformed config/header — ignore it rather than allowing it
  }
}

function allowedOrigins(c: Context, env: Env): Set<string> {
  const origins = new Set<string>();
  try {
    origins.add(new URL(c.req.url).origin);
  } catch {
    // relative/opaque request URL — public URL will have to cover it
  }
  addOrigin(origins, env.STRIDASH_PUBLIC_URL);
  if (env.STRIDASH_TRUST_PROXY) {
    const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
    const host = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
    if (host) addOrigin(origins, `${proto ?? 'https'}://${host}`);
  }
  return origins;
}

/**
 * True when a browser-originated unsafe request targets this app. A missing
 * Origin is accepted for non-browser clients; `Sec-Fetch-Site`/`Referer` still
 * reject a browser that omitted it. `Origin: null` (sandboxed/file contexts)
 * is never accepted.
 */
export function isSameOriginRequest(c: Context, env: Env): boolean {
  const origin = c.req.header('origin')?.trim();
  if (origin) return origin !== 'null' && allowedOrigins(c, env).has(origin.replace(/\/$/, ''));

  const referer = c.req.header('referer');
  if (referer) {
    try {
      return allowedOrigins(c, env).has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  const site = c.req.header('sec-fetch-site')?.trim().toLowerCase();
  return site !== 'cross-site' && site !== 'same-site';
}
