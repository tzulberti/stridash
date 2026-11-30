import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { isJsonContentType, isSameOriginRequest, isUnsafeMethod } from '../src/request-security.js';
import type { Env } from '../src/env.js';

const env = {
  STRIDASH_PUBLIC_URL: 'https://stridash.example',
  STRIDASH_TRUST_PROXY: false,
} as Env;

function originApp() {
  const app = new Hono();
  app.post('*', (c) =>
    isSameOriginRequest(c, env) ? c.json({ ok: true }) : c.json({ ok: false }, 403),
  );
  return app;
}

describe('request security', () => {
  it('classifies JSON media types and unsafe methods', () => {
    expect(isJsonContentType('application/json')).toBe(true);
    expect(isJsonContentType('Application/JSON; charset=utf-8')).toBe(true);
    expect(isJsonContentType('application/merge-patch+json')).toBe(true);
    for (const type of [
      'text/plain',
      'application/x-www-form-urlencoded',
      'multipart/form-data; boundary=x',
      'application/jsonp',
      '',
      undefined,
    ]) {
      expect(isJsonContentType(type)).toBe(false);
    }
    expect(isUnsafeMethod('POST')).toBe(true);
    expect(isUnsafeMethod('delete')).toBe(true);
    expect(isUnsafeMethod('GET')).toBe(false);
    expect(isUnsafeMethod('QUERY')).toBe(false);
  });

  it('accepts same-origin, the configured public origin and no Origin', async () => {
    const app = originApp();
    expect(
      (
        await app.request('http://localhost/api/x', {
          method: 'POST',
          headers: { origin: 'http://localhost' },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request('http://localhost/api/x', {
          method: 'POST',
          headers: { origin: 'https://stridash.example' },
        })
      ).status,
    ).toBe(200);
    expect((await app.request('http://localhost/api/x', { method: 'POST' })).status).toBe(200);
  });

  it('rejects cross-origin, null, cross-site metadata and foreign referers', async () => {
    const app = originApp();
    for (const headers of [
      { origin: 'https://evil.example' },
      { origin: 'null' },
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' },
      { referer: 'https://evil.example/attack' },
    ]) {
      const res = await app.request('http://localhost/api/x', { method: 'POST', headers });
      expect(res.status).toBe(403);
    }
  });

  it('rejects an invalid referer when no Origin is present', async () => {
    const app = originApp();
    const res = await app.request('http://localhost/api/x', {
      method: 'POST',
      headers: { referer: 'not a url' },
    });
    expect(res.status).toBe(403);
  });
});
