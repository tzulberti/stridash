import { Hono } from 'hono';
import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../db.js';
import { uuidParam } from '../params.js';
import { safeErrorForLog } from '../redact.js';
import { serializeRow } from '../serialize.js';
import { resyncGarminActivity } from '../services/garmin-sync.js';
import { resyncIgpSportActivity } from '../services/igpsport-sync.js';
import { resyncZwiftActivity } from '../services/zwift-sync.js';
import { ACTIVITY_WEATHER_VERSION, fetchActivityWeather } from '../services/weather.js';
import type { Env } from '../env.js';
import {
  activityQuerySchema,
  countActivityBenefits,
  countTrainingStatuses,
  feedActivitySelect,
  listQuerySchema,
  type ActivityFilterValues,
} from './activity-query.js';
import type { AuthenticatedEnv } from './types.js';

export function activityRoutes(env: Env): Hono<AuthenticatedEnv> {
  const routes = new Hono<AuthenticatedEnv>();

  function activityWhere(userId: string, filters: ActivityFilterValues): Prisma.ActivityWhereInput {
    const and: Prisma.ActivityWhereInput[] = [];
    // Longer code bases that share a prefix with a selected base (e.g.
    // OVERREACHING_TEMPO_24 vs OVERREACHING_14) must not match the shorter one.
    const longerCodeBases: Record<string, readonly string[]> = {
      OVERREACHING: ['OVERREACHING_TEMPO'],
    };
    const codeFilter = (
      field: 'aerobicTeMessage' | 'anaerobicTeMessage' | 'trainingStatus',
      values: string[] | undefined,
    ): void => {
      if (!values?.length) return;
      const selected = new Set(values);
      const matches: Prisma.ActivityWhereInput[] = [];
      const exclusions: Prisma.ActivityWhereInput[] = [];
      for (const value of values) {
        matches.push({ [field]: value }, { [field]: { startsWith: `${value}_` } });
        for (const longer of longerCodeBases[value] ?? []) {
          if (selected.has(longer)) continue;
          exclusions.push({ [field]: longer }, { [field]: { startsWith: `${longer}_` } });
        }
      }
      and.push({
        OR: matches,
        ...(exclusions.length ? { NOT: { OR: exclusions } } : {}),
      });
    };
    codeFilter('aerobicTeMessage', filters.aerobicBenefit);
    codeFilter('anaerobicTeMessage', filters.anaerobicBenefit);
    codeFilter('trainingStatus', filters.trainingStatus);
    const addTeFilter = (
      field: 'aerobicTe' | 'anaerobicTe',
      gte: number | undefined,
      eq: number | undefined,
      lte: number | undefined,
    ): void => {
      if (gte === undefined && eq === undefined && lte === undefined) return;
      const range: Prisma.FloatNullableFilter = {};
      if (gte !== undefined) range.gte = gte;
      if (lte !== undefined) range.lte = lte;
      if (eq !== undefined) {
        // Colored/float values arrive with binary precision artifacts; equality
        // matches the canonical Garmin half-step window around the value.
        range.gte = Math.max(range.gte ?? -Infinity, eq - 0.05);
        range.lte = Math.min(range.lte ?? Infinity, eq + 0.05);
      }
      and.push(field === 'aerobicTe' ? { aerobicTe: range } : { anaerobicTe: range });
    };
    addTeFilter('aerobicTe', filters.aerobicTeGte, filters.aerobicTeEq, filters.aerobicTeLte);
    addTeFilter(
      'anaerobicTe',
      filters.anaerobicTeGte,
      filters.anaerobicTeEq,
      filters.anaerobicTeLte,
    );
    const gearIds = filters.gearIds?.length
      ? filters.gearIds
      : filters.gearId
        ? [filters.gearId]
        : [];
    return {
      userId,
      ...(filters.from || filters.to
        ? {
            startTime: {
              ...(filters.from ? { gte: new Date(filters.from) } : {}),
              ...(filters.to ? { lte: new Date(filters.to) } : {}),
            },
          }
        : {}),
      ...(filters.types ? { type: { in: filters.types } } : {}),
      ...(gearIds.length ? { gearId: { in: gearIds } } : {}),
      ...(filters.noGear ? { gearId: null } : {}),
      ...(filters.durationMinS !== undefined || filters.durationMaxS !== undefined
        ? {
            durationS: {
              ...(filters.durationMinS !== undefined ? { gte: filters.durationMinS } : {}),
              ...(filters.durationMaxS !== undefined ? { lte: filters.durationMaxS } : {}),
            },
          }
        : {}),
      ...(filters.distanceMinM !== undefined || filters.distanceMaxM !== undefined
        ? {
            distanceM: {
              ...(filters.distanceMinM !== undefined ? { gte: filters.distanceMinM } : {}),
              ...(filters.distanceMaxM !== undefined ? { lte: filters.distanceMaxM } : {}),
            },
          }
        : {}),
      ...(and.length ? { AND: and } : {}),
    };
  }

  /**
   * Shared activity-feed read used by GET /activities and QUERY
   * /activities/query. Keeps filtering, cursor semantics and provider
   * provenance identical across both transports.
   *
   * `summary` covers the whole filtered result set, not just the current page;
   * advanced search requests it once with the first page.
   */
  async function activityFeedPage(
    userId: string,
    filters: ActivityFilterValues,
    limit: number,
    cursor?: string,
    includeSummary = false,
  ) {
    const where = activityWhere(userId, filters);
    const [items, summaryRows, distanceRows] = await Promise.all([
      prisma.activity.findMany({
        where,
        select: feedActivitySelect,
        orderBy: { startTime: 'desc' },
        take: limit,
        // cursor semantics: without skip the cursor row itself is re-served
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      includeSummary
        ? prisma.activity.groupBy({
            where,
            by: ['type'],
            _sum: { distanceM: true, durationS: true },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      includeSummary
        ? prisma.activity.findMany({
            where,
            select: {
              id: true,
              headline: true,
              type: true,
              startTime: true,
              distanceM: true,
              durationS: true,
              aerobicTeMessage: true,
              anaerobicTeMessage: true,
              trainingStatus: true,
              trainingLoad: true,
              vo2max: true,
              aerobicTe: true,
              anaerobicTe: true,
            },
            orderBy: { startTime: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    // which providers delivered each row (for the feed's provider filter);
    // grouped from activity_sources → connection.provider, deduped
    const ids = items.map((a) => a.id);
    const sources = ids.length
      ? await prisma.activitySource.findMany({
          where: { activityId: { in: ids } },
          select: { activityId: true, connection: { select: { provider: true } } },
        })
      : [];
    const providersBy = new Map<string, string[]>();
    for (const s of sources) {
      const list = providersBy.get(s.activityId) ?? [];
      const prov = s.connection.provider;
      if (!list.includes(prov)) list.push(prov);
      providersBy.set(s.activityId, list);
    }

    return {
      items: items.map((a) => ({ ...serializeRow(a), providers: providersBy.get(a.id) ?? [] })),
      nextCursor: items.length === limit ? (items.at(-1)?.id ?? null) : null,
      ...(includeSummary
        ? {
            summary: summaryRows.map((row) => ({
              type: row.type,
              count: row._count._all,
              distanceM: Number(row._sum.distanceM ?? 0),
              durationS: row._sum.durationS ?? 0,
            })),
            distancePoints: distanceRows.map((row) => ({
              id: row.id,
              headline: row.headline,
              type: row.type,
              startTime: row.startTime.toISOString(),
              distanceM: row.distanceM === null ? null : Number(row.distanceM),
              durationS: row.durationS,
            })),
            benefitCounts: countActivityBenefits(distanceRows),
            trainingStatusCounts: countTrainingStatuses(distanceRows),
            performancePoints: distanceRows.map((row) => ({
              type: row.type,
              startTime: row.startTime.toISOString(),
              aerobicTeMessage: row.aerobicTeMessage,
              anaerobicTeMessage: row.anaerobicTeMessage,
              trainingStatus: row.trainingStatus,
              trainingLoad: row.trainingLoad,
              vo2max: row.vo2max,
              aerobicTe: row.aerobicTe,
              anaerobicTe: row.anaerobicTe,
            })),
          }
        : {}),
    };
  }

  routes.get('/activities', async (c) => {
    const q = listQuerySchema.safeParse(c.req.query());
    if (!q.success)
      return c.json({ error: 'Invalid query', detail: q.error.flatten().fieldErrors }, 400);

    return c.json(await activityFeedPage(c.get('userId'), q.data, q.data.limit, q.data.cursor));
  });

  /**
   * Structured activity search over HTTP QUERY (RFC 10008). Filters live in a
   * JSON body so future nested/complex criteria do not hit URL-length limits
   * or leak into access logs. GET /activities remains the compatible feed for
   * the dashboard, MCP and older clients.
   */
  routes.query('/activities/query', async (c) => {
    const q = activityQuerySchema.safeParse(await c.req.json().catch(() => null));
    if (!q.success)
      return c.json({ error: 'Invalid query', detail: q.error.flatten().fieldErrors }, 400);

    return c.json(
      await activityFeedPage(c.get('userId'), q.data, q.data.limit, q.data.cursor, !q.data.cursor),
    );
  });

  /** On-demand activity weather, cached on the activity row. No GPS means no
   * weather (indoor/pool/manual activities). */
  routes.get('/activities/:id/weather', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    const activity = await prisma.activity.findFirst({
      where: { id, userId: c.get('userId') },
      select: { id: true, startTime: true, durationS: true, weather: true },
    });
    if (!activity) return c.json({ error: 'Not found' }, 404);
    const cached = activity.weather as { version?: number } | null;
    if (cached?.version === ACTIVITY_WEATHER_VERSION) return c.json(cached);

    const points = await prisma.activityDataPoint.findMany({
      where: { activityId: id },
      select: { series: true },
    });
    let lat: number | undefined;
    let lng: number | undefined;
    for (const point of points) {
      const series = point.series as { latDeg?: unknown; lngDeg?: unknown };
      const lats = Array.isArray(series.latDeg) ? series.latDeg : [];
      const lngs = Array.isArray(series.lngDeg) ? series.lngDeg : [];
      for (let i = 0; i < Math.min(lats.length, lngs.length); i++) {
        if (Number.isFinite(lats[i]) && Number.isFinite(lngs[i])) {
          lat = lats[i] as number;
          lng = lngs[i] as number;
          break;
        }
      }
      if (lat !== undefined && lng !== undefined) break;
    }
    if (lat === undefined || lng === undefined) {
      return c.json({
        source: 'open-meteo',
        fetchedAt: new Date().toISOString(),
        latitude: 0,
        longitude: 0,
        intervalMinutes: 30,
        samples: [],
        reason: 'no GPS stream',
      });
    }

    try {
      const weather = await fetchActivityWeather(lat, lng, activity.startTime, activity.durationS);
      await prisma.activity.update({
        where: { id },
        data: { weather: weather as unknown as Prisma.InputJsonValue },
      });
      return c.json(weather);
    } catch (err) {
      console.error('[weather] activity fetch failed:', err);
      return c.json({ error: 'Weather unavailable' }, 502);
    }
  });

  routes.get('/activities/:id', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    const activity = await prisma.activity.findFirst({
      where: { id, userId: c.get('userId') },
      include: {
        device: true,
        sources: { select: { connection: { select: { provider: true } } } },
      },
    });
    if (!activity) return c.json({ error: 'Not found' }, 404);
    const points = await prisma.activityDataPoint.findMany({
      where: { activityId: id },
      select: { provider: true, sampleCount: true, series: true },
    });
    // device flattened to the display fields (+ raw as-received)
    const { device, sources, ...row } = activity;
    return c.json({
      items: [
        {
          ...serializeRow(row),
          // which providers delivered this row (list rows carry the same
          // field) — the detail page uses it for the re-sync action
          providers: [...new Set(sources.map((s) => s.connection.provider))],
          device: device ? serializeRow(device) : null,
          series: points,
        },
      ],
    });
  });

  /**
   * Force re-sync of ONE activity from the provider that owns it (the web
   * detail page's "Re-sync" action). The owning provider is the one whose
   * payload built this row (`raw.provider`) — provenance-only sources from
   * other providers must never rewrite the owner's authoritative scalars.
   * 404 for foreign/unknown rows, 409 when no ACTIVE connection provides it,
   * 501 for providers without a sync path (STRAVA), 200 with per-provider
   * outcomes otherwise (a provider failure is reported, not thrown).
   */
  routes.post('/activities/:id/resync', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    const activity = await prisma.activity.findFirst({
      where: { id, userId: c.get('userId') },
      select: {
        id: true,
        raw: true,
        sources: {
          select: {
            sourceActivityId: true,
            connection: {
              select: { id: true, userId: true, provider: true, status: true },
            },
          },
        },
      },
    });
    if (!activity) return c.json({ error: 'Not found' }, 404);

    const owner = (activity.raw as Record<string, unknown> | null)?.provider;
    const supportable = activity.sources.filter(
      (s) => s.connection.status === 'ACTIVE' && String(owner ?? '') === s.connection.provider,
    );
    if (!supportable.length) {
      return c.json(
        {
          error: owner
            ? `No active ${owner} connection provides this activity`
            : 'No active connection provides this activity',
        },
        409,
      );
    }
    if (supportable.some((s) => !['GARMIN', 'ZWIFT', 'IGPSPORT'].includes(s.connection.provider))) {
      return c.json({ error: 'Provider does not support sync yet' }, 501);
    }

    // full rows — the token-refreshing resyncers need the credential columns
    const connections = await prisma.connection.findMany({
      where: { id: { in: supportable.map((s) => s.connection.id) } },
    });
    const connById = new Map(connections.map((conn) => [conn.id, conn]));

    const results: Array<{ provider: string; status: 'ok' | 'error'; error?: string }> = [];
    for (const s of supportable) {
      const conn = connById.get(s.connection.id);
      if (!conn) continue; // connection vanished mid-request — next sync catches it
      try {
        if (s.connection.provider === 'GARMIN') {
          await resyncGarminActivity(env, conn, activity.id, s.sourceActivityId);
        } else if (s.connection.provider === 'ZWIFT') {
          await resyncZwiftActivity(env, conn, activity.id, s.sourceActivityId);
        } else {
          await resyncIgpSportActivity(env, conn, activity.id, s.sourceActivityId);
        }
        results.push({ provider: s.connection.provider, status: 'ok' });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          `[resync] ${s.connection.provider} ${s.sourceActivityId} failed:`,
          safeErrorForLog(err),
        );
        results.push({ provider: s.connection.provider, status: 'error', error: message });
      }
    }
    // GPS/start/duration may have changed; let the next detail view re-sample.
    if (results.some((r) => r.status === 'ok')) {
      await prisma.activity.update({ where: { id }, data: { weather: Prisma.DbNull } });
    }
    return c.json({ results });
  });

  /** Candidate activities worth comparing the base one against: same type
   * and roughly the same size — distance within ±25%, or duration within
   * ±40% when the base carries no distance (WORKOUT/OTHER rows). Newest
   * first; provider-lean rows (picker needs headline/date/distance/time). */
  routes.get('/activities/:id/similar', async (c) => {
    const id = uuidParam(c);
    if (!id) return c.json({ error: 'Invalid activity id' }, 400);
    const base = await prisma.activity.findFirst({
      where: { id, userId: c.get('userId') },
      select: { id: true, type: true, distanceM: true, durationS: true },
    });
    if (!base) return c.json({ error: 'Not found' }, 404);
    const baseDistance = base.distanceM == null ? null : Number(base.distanceM);
    const where: Prisma.ActivityWhereInput = {
      userId: c.get('userId'),
      type: base.type,
      id: { not: base.id },
      ...(baseDistance != null
        ? { distanceM: { gte: baseDistance * 0.75, lte: baseDistance * 1.25 } }
        : base.durationS != null
          ? {
              durationS: {
                gte: Math.round(base.durationS * 0.6),
                lte: Math.round(base.durationS * 1.67),
              },
            }
          : {}),
    };
    const items = await prisma.activity.findMany({
      where,
      orderBy: { startTime: 'desc' },
      take: 20,
      select: {
        id: true,
        headline: true,
        type: true,
        startTime: true,
        durationS: true,
        movingTimeS: true,
        distanceM: true,
        avgSpeedMs: true,
      },
    });
    return c.json({ items: items.map(serializeRow) });
  });

  return routes;
}
