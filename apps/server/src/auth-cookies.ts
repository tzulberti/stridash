/**
 * Web session cookies.
 *
 * The web app authenticates with HttpOnly cookies so every tab shares the
 * session and JavaScript never sees the tokens. Mobile, MCP and automation
 * keep using the bearer/refresh-token body flow returned by /auth/login.
 */

import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Env } from './env.js';
import type { TokenPair } from './auth.js';

const ACCESS_COOKIE = 'stridash_at';
const REFRESH_COOKIE = 'stridash_rt';
const REMEMBER_COOKIE = 'stridash_rmb';

const ACCESS_MAX_AGE_S = 15 * 60;
const REFRESH_MAX_AGE_S = 30 * 24 * 60 * 60;

function secureCookies(c: Context, env: Env): boolean {
  if (env.STRIDASH_PUBLIC_URL) return env.STRIDASH_PUBLIC_URL.startsWith('https://');
  if (c.req.header('x-forwarded-proto') === 'https') return true;
  try {
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function setAuthCookies(c: Context, env: Env, tokens: TokenPair, remember: boolean): void {
  const base = {
    httpOnly: true,
    secure: secureCookies(c, env),
    sameSite: 'Lax' as const,
    path: '/',
  };
  setCookie(c, ACCESS_COOKIE, tokens.accessToken, {
    ...base,
    ...(remember ? { maxAge: ACCESS_MAX_AGE_S } : {}),
  });
  setCookie(c, REFRESH_COOKIE, tokens.refreshToken, {
    ...base,
    ...(remember ? { maxAge: REFRESH_MAX_AGE_S } : {}),
  });
  if (remember) {
    setCookie(c, REMEMBER_COOKIE, '1', {
      ...base,
      maxAge: REFRESH_MAX_AGE_S,
    });
  } else {
    deleteCookie(c, REMEMBER_COOKIE, { path: '/', secure: base.secure });
  }
}

export function clearAuthCookies(c: Context, env: Env): void {
  const secure = secureCookies(c, env);
  deleteCookie(c, ACCESS_COOKIE, { path: '/', secure });
  deleteCookie(c, REFRESH_COOKIE, { path: '/', secure });
  deleteCookie(c, REMEMBER_COOKIE, { path: '/', secure });
}

export function accessTokenFromCookie(c: Context): string | null {
  return getCookie(c, ACCESS_COOKIE) ?? null;
}

export function refreshTokenFromCookie(c: Context): string | null {
  return getCookie(c, REFRESH_COOKIE) ?? null;
}

export function rememberFromCookie(c: Context): boolean {
  return getCookie(c, REMEMBER_COOKIE) === '1';
}
