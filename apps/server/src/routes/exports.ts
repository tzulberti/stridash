import { Hono } from 'hono';
import { exportFilename, exportWebStream } from '../services/account-export.js';
import { CSV_KINDS, csvFilename, csvWebStream, type CsvKind } from '../services/csv-export.js';
import type { AuthenticatedEnv } from './types.js';

export function exportRoutes(): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  /** CSV exports (activities / measurements / sleep / wellness) — streaming,
   * one flat table per request so it opens directly in a spreadsheet. */
  routes.get('/export/csv', (c) => {
    const kind = c.req.query('type') as CsvKind | undefined;
    if (!kind || !CSV_KINDS.includes(kind)) {
      return c.json({ error: `type must be one of: ${CSV_KINDS.join(', ')}` }, 400);
    }
    return new Response(csvWebStream(c.get('userId'), kind), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${csvFilename(kind)}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  /** Full JSON dump of everything this user's account holds ("raw payload is
   * the authority" — activities carry their raw/detail payloads as-received).
   * The response is streamed row-by-row via cursor pagination, including the
   * per-sample `activityDataPoints` series; peak memory is one page, not the
   * account's whole history. Tokens/secrets are never selected. */
  routes.get('/export', (c) => {
    return new Response(exportWebStream(c.get('userId')), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exportFilename()}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  return routes;
}
