/**
 * Browser API client for the dashboard.
 *
 * Keeps auth refresh in one place: an access token that expires mid-session
 * triggers one refresh attempt (shared across concurrent failures) and a
 * replay of the original request. Login state is owned by App; the listener
 * below lets a refresh update React's in-memory token.
 */
import {
  clearTokens,
  readToken,
  remembering,
  saveTokens,
  storedRefreshToken,
} from './token-storage';

export type TokenListener = (token: string) => void;

let onTokenChanged: TokenListener = () => {};

// Long dashboard loads capture one access token and issue many requests with
// it. If that token expires mid-load, a refresh mints a new one but the
// captured token stays stale. Remember the refreshed token so later calls in
// the same load reuse it instead of triggering one refresh per request.
let staleAccessToken: string | null = null;
let refreshedAccessToken: string | null = null;

export function setTokenListener(listener: TokenListener): void {
  onTokenChanged = listener;
  staleAccessToken = null;
  refreshedAccessToken = null;
}

function effectiveToken(token: string | null): string | null {
  return refreshedAccessToken && token === staleAccessToken ? refreshedAccessToken : token;
}

/** Try to mint a fresh pair from the stored refresh token or HttpOnly cookie. */
let refreshInflight: Promise<boolean> | null = null;

async function performRefresh(): Promise<boolean> {
  const rt = storedRefreshToken();
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: rt ? { 'Content-Type': 'application/json' } : {},
      ...(rt ? { body: JSON.stringify({ refreshToken: rt }) } : {}),
    });
    if (res.status === 401) {
      // the refresh token is genuinely dead (expired, revoked, replayed)
      clearTokens();
      staleAccessToken = null;
      refreshedAccessToken = null;
      return false;
    }
    if (!res.ok) {
      // transient (429 rate limit, 5xx) — keep the tokens and try later
      return false;
    }
    const j = (await res.json()) as { accessToken: string; refreshToken: string };
    if (rt) saveTokens(j.accessToken, j.refreshToken, remembering());
    // A direct boot-time tryRefresh has no caller token to attach; remember
    // the current one so subsequent cookie-backed calls can pick it up.
    if (staleAccessToken === null) staleAccessToken = readToken();
    refreshedAccessToken = j.accessToken;
    onTokenChanged(j.accessToken);
    return true;
  } catch {
    return false;
  }
}

export async function tryRefresh(): Promise<boolean> {
  if (refreshInflight) return refreshInflight;
  refreshInflight = (async () => {
    try {
      // Cookie sessions are shared by every tab. Serialize refresh across
      // tabs so two simultaneous loads cannot race the rotating token.
      const locks =
        typeof navigator === 'undefined'
          ? undefined
          : (
              navigator as Navigator & {
                locks?: {
                  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
                };
              }
            ).locks;
      return locks
        ? await locks.request('stridash-auth-refresh', performRefresh)
        : await performRefresh();
    } finally {
      refreshInflight = null;
    }
  })();
  return refreshInflight;
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
  query?: Record<string, string>;
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const qs = opts.query ? `?${new URLSearchParams(opts.query).toString()}` : '';
  const call = (tok: string | null | undefined) =>
    fetch(`/api${path}${qs}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      },
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });

  const rawToken = opts.token !== undefined ? opts.token : readToken();
  const sentToken = effectiveToken(rawToken);
  const res = await call(sentToken);
  const json = (await res.json().catch(() => null)) as T & { error?: string; detail?: unknown };
  // A 401 mid-dashboard usually means the 15-minute access token ran out —
  // refresh once and replay before surfacing an error.
  if (res.status === 401 && !path.startsWith('/auth/')) {
    staleAccessToken = sentToken;
    if (await tryRefresh()) {
      const retryToken = effectiveToken(opts.token !== undefined ? opts.token : readToken());
      const retry = await call(retryToken);
      const json2 = (await retry.json().catch(() => null)) as T & {
        error?: string;
        detail?: unknown;
      };
      if (retry.ok) return json2;
      throw new Error(`${json2?.error ?? retry.statusText}`);
    }
  }
  if (!res.ok) {
    const detail = typeof json?.detail === 'string' ? ` — ${json.detail}` : '';
    throw new Error(`${json?.error ?? res.statusText}${detail}`);
  }
  return json;
}
