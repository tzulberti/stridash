/**
 * Garmin sync service: page the activity list, ingest each new activity via
 * its FIT download (scalars + series). Dedup goes through the shared
 * `activity-ingest` service: provider identity first, then a user-level
 * tolerance match (same type, start ±60 s, distance ±100 m). Every run writes
 * a sync_logs row.
 */

import { prisma } from '../db.js';
import { Prisma } from '../generated/prisma/client.js';
import { GarminError } from '../providers/garmin/sso.js';
import {
  listActivities,
  downloadFit,
  listGear,
  listGearActivities,
  listDevices,
  getActivityDetail,
  getActivityPerformanceCondition,
  getTrainingStatus,
  parseGarminTimestamp,
  type GarminActivityDetail,
  type GarminActivityRow,
  type GarminGearRow,
} from '../providers/garmin/api.js';
import {
  fitToActivity,
  rowToActivity,
  mapGearRow,
  type Series,
} from '../providers/garmin/normalize.js';
import { extractFitFromDownload } from '../providers/garmin/fitzip.js';
import { parseFitFile } from '../providers/igpsport/fit.js';
import { safeErrorForLog } from '../redact.js';
import { upsertDevice } from './devices.js';
import { ingestActivity as ingestActivityRow } from './activity-ingest.js';
import { upsertActivitySeries } from './activity-series.js';
import type { FitRecord, FitSession } from '../providers/igpsport/normalize.js';
import type { ActivityInput } from '../providers/garmin/normalize.js';
import {
  ensureGarminTokens,
  type GarminConnectionLike as ConnectionLike,
} from './garmin-tokens.js';
import type { Env } from '../env.js';

export type GarminSyncResult = {
  syncLogId: string;
  status: 'OK' | 'PARTIAL' | 'ERROR';
  itemsPulled: number;
  itemsCreated: number;
  itemsUpdated: number;
  failedActivities: string[];
};

export async function syncGarminConnection(
  env: Env,
  connection: ConnectionLike,
): Promise<GarminSyncResult> {
  const log = await prisma.syncLog.create({
    data: { connectionId: connection.id, kind: 'ACTIVITIES', status: 'OK' },
  });
  const result: GarminSyncResult = {
    syncLogId: log.id,
    status: 'OK',
    itemsPulled: 0,
    itemsCreated: 0,
    itemsUpdated: 0,
    failedActivities: [],
  };

  try {
    const bearer = await ensureGarminTokens(env, connection);
    const known = await prisma.activitySource.findMany({
      where: { connectionId: connection.id },
      select: { sourceActivityId: true },
    });
    const knownIds = new Set(known.map((s) => s.sourceActivityId));

    // Garmin is the only provider that carries gear: the v2 gear list (bikes,
    // shoes, usage counters, ACTIVE/RETIRED) plus which activities each gear
    // was used in. Failures here degrade to PARTIAL — activities still sync.
    const gearByActivityId = await syncGear(bearer, connection.userId, result);

    // Device model names come from the registration endpoint (deviceId ==
    // the FIT device message's serial). One call per sync; failure only
    // costs the friendly name, never the device row itself.
    const deviceNames = await syncDeviceNames(bearer, result);

    // Garmin pages of 20; a years-deep account needs a few thousand rows of
    // headroom (each page costs ~1 list request; FIT downloads only happen for
    // fresh ids, so rerun sweeps re-paging the list are cheap thanks to dedup)
    const NEW_PAGE_SCAN_LIMIT = Number(process.env.GARMIN_SYNC_MAX_PAGES ?? 150);
    for (let page = 0; page < NEW_PAGE_SCAN_LIMIT; page++) {
      let rows: GarminActivityRow[];
      try {
        rows = await listActivities(bearer, page * 20, 20);
      } catch (err) {
        result.status = 'PARTIAL';
        result.failedActivities.push(`page:${page}`);
        console.error(`[garmin] list page ${page} failed:`, err);
        break;
      }
      if (!rows.length) break;

      for (const row of rows) {
        result.itemsPulled++;
        const id = String(row.activityId);
        if (knownIds.has(id)) continue;
        try {
          await ingestActivity(
            bearer,
            connection,
            row,
            gearByActivityId.get(id) ?? null,
            deviceNames,
            result,
          );
          result.itemsCreated++;
        } catch (err) {
          result.status = 'PARTIAL';
          result.failedActivities.push(id);
          console.error(`[garmin] activity ${id} ingest failed:`, err);
        }
      }

      // Stale pages (already-ingested ids) are expected on reruns and deep
      // backfills — Garmin's list is newest-first, so pages long before the
      // account's oldest activity can be stale. Only an EMPTY page means done.
    }

    // Self-healing gear backfill: activities ingested before gear sync
    // existed carry gear_id null. The gear→activity map fixes them bounded
    // per pass (converges over repeated syncs, same pattern as Zwift's
    // upgrade pass). Activities with genuinely no gear stay null forever —
    // cheap re-scan of their provenance rows each run.
    if (gearByActivityId.size > 0) {
      const unassigned = await prisma.activitySource.findMany({
        where: { connectionId: connection.id, activity: { gearId: null } },
        select: { activityId: true, sourceActivityId: true },
        take: 500,
      });
      for (const s of unassigned) {
        const gearId = gearByActivityId.get(s.sourceActivityId);
        if (!gearId) continue;
        await prisma.activity.update({ where: { id: s.activityId }, data: { gearId } });
        result.itemsUpdated++;
      }
    }
    // Self-healing device backfill: activities ingested before devices were
    // tracked have device_id null. The activity detail endpoint names the
    // recorder cheaply (one JSON GET, no FIT re-download); bounded per pass
    // like the gear pass — converges over repeated syncs.
    {
      const missing = await prisma.activitySource.findMany({
        where: { connectionId: connection.id, activity: { deviceId: null } },
        select: { activityId: true, sourceActivityId: true },
        take: 50,
        orderBy: { activity: { startTime: 'desc' } },
      });
      for (const s of missing) {
        try {
          const detail = await getActivityDetail(bearer, s.sourceActivityId);
          if (!detail?.device) continue; // no recorder reported (manual entries) — stays null
          const deviceId = await upsertDevice(connection.userId, {
            provider: 'GARMIN',
            sourceDeviceId: detail.device.deviceId,
            manufacturer: detail.device.manufacturer
              ? detail.device.manufacturer.toLowerCase()
              : null,
            model: deviceNames.get(detail.device.deviceId) || null,
            raw: detail.device as unknown as never,
          });
          await prisma.activity.update({ where: { id: s.activityId }, data: { deviceId } });
          result.itemsUpdated++;
        } catch (err) {
          result.status = 'PARTIAL';
          result.failedActivities.push(`device:${s.sourceActivityId}`);
          console.error(`[garmin] device backfill for ${s.sourceActivityId} failed:`, err);
        }
      }
    }

    // Physiology backfill: rows ingested before Performance Condition and
    // Training Status were tracked have both columns null. Fill bounded recent
    // rows once; once Training Status lands the row no longer qualifies (so
    // activities Garmin has no Performance Condition for are not retried).
    {
      const since = new Date(Date.now() - 180 * 86_400_000);
      const missing = await prisma.activitySource.findMany({
        where: {
          connectionId: connection.id,
          activity: {
            startTime: { gte: since },
            performanceCondition: null,
            trainingStatus: null,
          },
        },
        select: {
          activityId: true,
          sourceActivityId: true,
          activity: { select: { startTime: true, raw: true } },
        },
        orderBy: { activity: { startTime: 'desc' } },
        take: 30,
      });
      for (const s of missing) {
        const raw = s.activity.raw as { listRow?: GarminActivityRow } | null;
        const row = raw?.listRow;
        const localDate = garminLocalDate(row, s.activity.startTime);
        const preferredDeviceId =
          row?.deviceId !== undefined && row?.deviceId !== null ? String(row.deviceId) : undefined;
        const physiology = await fetchGarminPhysiology(
          bearer,
          s.sourceActivityId,
          localDate,
          preferredDeviceId,
          result,
        );
        const data: Record<string, unknown> = {};
        if (physiology.performanceCondition !== undefined) {
          data.performanceCondition = physiology.performanceCondition;
        }
        if (physiology.trainingStatus !== undefined) {
          data.trainingStatus = physiology.trainingStatus;
        }
        if (Object.keys(data).length === 0) continue;
        try {
          await prisma.activity.update({ where: { id: s.activityId }, data: data as never });
          result.itemsUpdated++;
        } catch (err) {
          result.status = 'PARTIAL';
          result.failedActivities.push(`physiology:${s.sourceActivityId}`);
          console.error(`[garmin] physiology backfill for ${s.sourceActivityId} failed:`, err);
        }
      }
    }

    // Edit detection: Garmin offers no listing keyed by update time (list
    // rows carry no update field; probed 2026-11-12 — every updated-since
    // path 404s), but the activity detail carries
    // metadataDTO.lastUpdateDate. Poll details over a bounded recent window
    // and compare against source_updated_at (which this pass keeps equal to
    // the provider's timestamp). An edited activity is re-ingested: scalars
    // + series rebuilt from its FIT, and the current gear→activity map
    // applied unconditionally (the edit is provider-confirmed, so it may
    // override a previously-filled gear slot). Bounded: the 100 most recent
    // activities per pass.
    {
      const windowStart = new Date(Date.now() - 45 * 86_400_000);
      const recent = await prisma.activitySource.findMany({
        where: { connectionId: connection.id, activity: { startTime: { gte: windowStart } } },
        select: { activityId: true, sourceActivityId: true, sourceUpdatedAt: true },
        orderBy: { activity: { startTime: 'desc' } },
        take: 100,
      });
      for (const s of recent) {
        try {
          const detail = await getActivityDetail(bearer, s.sourceActivityId);
          const lastUpdate = detail?.lastUpdateDate
            ? parseGarminTimestamp(detail.lastUpdateDate)
            : null;
          if (!lastUpdate) continue; // nothing to compare — never re-ingest blind
          if (s.sourceUpdatedAt && s.sourceUpdatedAt >= lastUpdate) continue; // unchanged
          await reingestActivity(
            bearer,
            connection,
            s.activityId,
            s.sourceActivityId,
            detail as GarminActivityDetail,
            lastUpdate,
            gearByActivityId,
            deviceNames,
            result,
          );
          result.itemsUpdated++;
        } catch (err) {
          result.status = 'PARTIAL';
          result.failedActivities.push(`edit:${s.sourceActivityId}`);
          console.error(`[garmin] edit detection for ${s.sourceActivityId} failed:`, err);
        }
      }
    }
  } catch (err) {
    const detail = safeErrorForLog(
      err instanceof GarminError
        ? { error: err.message, providerDetail: err.detail }
        : { error: String(err) },
    );
    await prisma.syncLog.update({
      where: { id: result.syncLogId },
      data: { status: 'ERROR', errorDetail: detail as never, finishedAt: new Date() },
    });
    console.error('[garmin] sync failed:', detail);
    throw err;
  }

  await prisma.syncLog.update({
    where: { id: result.syncLogId },
    data: {
      status: result.status,
      itemsPulled: result.itemsPulled,
      itemsCreated: result.itemsCreated,
      itemsUpdated: result.itemsUpdated,
      errorDetail: (result.failedActivities.length
        ? { failed: result.failedActivities }
        : null) as never,
      finishedAt: new Date(),
    },
  });
  await prisma.connection.update({
    where: { id: connection.id },
    data: { lastSyncedAt: new Date() },
  });
  return result;
}

interface GarminPhysiology {
  /** undefined = provider call failed (preserve any existing value on re-ingest) */
  performanceCondition?: number | null;
  trainingStatus?: string | null;
}

/** Garmin's daily Training Status uses the wearer's local calendar date. */
function garminLocalDate(row: GarminActivityRow | undefined, fallback?: Date): string {
  for (const candidate of [row?.startTimeLocal, row?.startTimeGMT]) {
    const date = candidate?.trim().slice(0, 10);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  }
  return (fallback ?? new Date()).toISOString().slice(0, 10);
}

async function fetchGarminPhysiology(
  bearer: string,
  sourceActivityId: string,
  localDate: string,
  preferredDeviceId: string | undefined,
  result?: GarminSyncResult,
): Promise<GarminPhysiology> {
  const out: GarminPhysiology = {};
  try {
    out.performanceCondition = await getActivityPerformanceCondition(bearer, sourceActivityId);
  } catch (err) {
    console.error(`[garmin] performance condition for ${sourceActivityId} failed:`, err);
    if (result) {
      result.status = 'PARTIAL';
      result.failedActivities.push(`performance:${sourceActivityId}`);
    }
  }
  try {
    const status = await getTrainingStatus(bearer, localDate, preferredDeviceId);
    out.trainingStatus = status?.trainingStatusFeedbackPhrase ?? null;
  } catch (err) {
    console.error(`[garmin] training status for ${sourceActivityId} (${localDate}) failed:`, err);
    if (result) {
      result.status = 'PARTIAL';
      result.failedActivities.push(`training-status:${sourceActivityId}`);
    }
  }
  return out;
}

/**
 * Sync the user's Garmin gear (gear-service v2) and build the
 * garminActivityId → gear.id map. Gear failures degrade to PARTIAL entries
 * in failedActivities ("gear:list", "gear:<uuid>") — never fatal, activities
 * keep syncing without gear attribution.
 */
async function syncGear(
  bearer: string,
  userId: string,
  result: GarminSyncResult,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let rows: GarminGearRow[];
  try {
    rows = await listGear(bearer);
  } catch (err) {
    result.status = 'PARTIAL';
    result.failedActivities.push('gear:list');
    console.error('[garmin] gear list failed:', err);
    return map;
  }

  const gearIdByUuid = new Map<string, string>();
  for (const row of rows) {
    const input = mapGearRow(userId, row);
    if (!input) continue;
    try {
      const existing = await prisma.gear.findFirst({
        where: { userId, provider: 'GARMIN', sourceGearId: row.uuid },
        select: { id: true, retiredAt: true },
      });
      const gear = existing
        ? await prisma.gear.update({
            where: { id: existing.id },
            data: {
              name: input.name,
              kind: input.kind,
              brand: input.brand,
              model: input.model,
              firstUsedAt: input.firstUsedAt,
              usageType: input.usageType,
              thresholdM: input.thresholdM,
              raw: input.raw as never,
              // RETIRED is a status, not a date — first observed retired wins;
              // a re-activated gear clears it
              retiredAt: row.status === 'RETIRED' ? (existing.retiredAt ?? new Date()) : null,
            },
          })
        : await prisma.gear.create({ data: { ...input, raw: input.raw as never } });
      gearIdByUuid.set(row.uuid, gear.id);
    } catch (err) {
      result.status = 'PARTIAL';
      result.failedActivities.push(`gear:${row.uuid}`);
      console.error(`[garmin] gear ${row.uuid} upsert failed:`, err);
    }
  }

  for (const row of rows) {
    const gearId = gearIdByUuid.get(row.uuid);
    if (!gearId) continue;
    try {
      for (const a of await listGearActivities(bearer, row.uuid)) {
        map.set(String(a.activityId), gearId);
      }
    } catch (err) {
      result.status = 'PARTIAL';
      result.failedActivities.push(`gear:${row.uuid}`);
      console.error(`[garmin] gear ${row.uuid} activity listing failed:`, err);
    }
  }
  return map;
}

async function ingestActivity(
  bearer: string,
  connection: ConnectionLike,
  row: GarminActivityRow,
  gearId: string | null,
  deviceNames: Map<string, string>,
  result?: GarminSyncResult,
): Promise<void> {
  const id = String(row.activityId);
  const localDate = garminLocalDate(row);
  const preferredDeviceId =
    row.deviceId !== undefined && row.deviceId !== null ? String(row.deviceId) : undefined;
  const physiology = await fetchGarminPhysiology(bearer, id, localDate, preferredDeviceId, result);

  let records: FitRecord[] = [];
  let session: FitSession | null = null;
  let device: Awaited<ReturnType<typeof parseFitFile>>['device'] = null;
  try {
    const fit = await downloadFit(bearer, id);
    ({ records, session, device } = await parseFitFile(extractFitFromDownload(fit)));
  } catch (err) {
    // NOTE: surfaces in sync logs as PARTIAL for that id — never fatal
    console.error(`[garmin] FIT unavailable/failed for activity ${id} — using list summary`, err);
  }

  if (records.length === 0) {
    console.warn(`[garmin] activity ${id} ingested WITHOUT a series (FIT empty/unparsed)`);
  }

  // the FIT's creator device_info message = the recording watch; the model
  // name resolves through the registration list (serial → display name)
  let deviceId: string | null = null;
  if (device) {
    try {
      deviceId = await upsertDevice(connection.userId, {
        provider: 'GARMIN',
        sourceDeviceId: device.serialNumber,
        manufacturer: device.manufacturer,
        model: deviceNames.get(device.serialNumber) || null,
        productCode: device.productCode,
        softwareVersion: device.softwareVersion,
        hardwareVersion: device.hardwareVersion,
        raw: device.raw,
      });
    } catch (err) {
      // device attribution is metadata — never fail the activity ingest
      console.error(`[garmin] device upsert failed for activity ${id}:`, err);
    }
  }

  const typeKey = (row.activityType?.typeKey ?? '').toLowerCase();
  const extraIndoor =
    /virtual|indoor|treadmill/.test(typeKey) ||
    (typeKey === 'cycling' && !records.some((r) => r.latDeg !== undefined));

  const parsed = records.length
    ? fitToActivity(row, records, { indoor: extraIndoor, session })
    : null;
  if (parsed) {
    parsed.activity.performanceCondition = physiology.performanceCondition;
    parsed.activity.trainingStatus = physiology.trainingStatus;
    await upsertActivity(connection, id, parsed.activity, parsed.series, gearId, deviceId);
    return;
  }
  if (!row.startTimeGMT) {
    throw new GarminError(
      'CONNECTION',
      `Garmin activity ${id} has neither FIT data nor a start time`,
    );
  }
  const fallback = rowToActivity(row);
  fallback.performanceCondition = physiology.performanceCondition;
  fallback.trainingStatus = physiology.trainingStatus;
  await upsertActivity(connection, id, fallback, null, gearId, deviceId);
}

/**
 * Re-ingest one EDITED activity in place: scalars + series rebuilt from a
 * fresh FIT (falling back to the detail summary when the FIT is gone),
 * current gear/device attribution applied, and `source_updated_at` set to
 * the provider's edit timestamp so the next pass sees no change.
 */
async function reingestActivity(
  bearer: string,
  connection: ConnectionLike,
  activityId: string,
  sourceActivityId: string,
  detail: GarminActivityDetail,
  lastUpdate: Date,
  gearByActivityId: Map<string, string>,
  deviceNames: Map<string, string>,
  result?: GarminSyncResult,
): Promise<void> {
  const localDate = garminLocalDate(detail.row);
  const preferredDeviceId =
    detail.device?.deviceId ??
    (detail.row.deviceId !== undefined && detail.row.deviceId !== null
      ? String(detail.row.deviceId)
      : undefined);
  const physiology = await fetchGarminPhysiology(
    bearer,
    sourceActivityId,
    localDate,
    preferredDeviceId,
    result,
  );
  let parsed: { activity: ActivityInput; series: Series } | null = null;
  let deviceId: string | null = null;
  try {
    const fit = await downloadFit(bearer, sourceActivityId);
    const { records, session, device } = await parseFitFile(extractFitFromDownload(fit));
    if (device) {
      try {
        deviceId = await upsertDevice(connection.userId, {
          provider: 'GARMIN',
          sourceDeviceId: device.serialNumber,
          manufacturer: device.manufacturer,
          model: deviceNames.get(device.serialNumber) || null,
          productCode: device.productCode,
          softwareVersion: device.softwareVersion,
          hardwareVersion: device.hardwareVersion,
          raw: device.raw,
        });
      } catch (err) {
        console.error(`[garmin] device upsert failed for edit ${sourceActivityId}:`, err);
      }
    }
    if (records.length) {
      const typeKey = (detail.row.activityType?.typeKey ?? '').toLowerCase();
      const extraIndoor =
        /virtual|indoor|treadmill/.test(typeKey) ||
        (typeKey === 'cycling' && !records.some((r) => r.latDeg !== undefined));
      parsed = fitToActivity(detail.row, records, { indoor: extraIndoor, session });
    }
  } catch (err) {
    // FIT gone/unparseable — the detail summary still updates the scalars
    console.error(`[garmin] FIT re-download failed for edit ${sourceActivityId}:`, err);
  }

  const input = parsed?.activity ?? rowToActivity(detail.row);
  // the activity was EDITED at the provider: their values win, including
  // gear attribution (only when the gear map still lists this activity)
  const gearId = gearByActivityId.get(sourceActivityId) ?? null;
  const deviceFill = deviceId ? { deviceId } : {};
  const gearFill = gearId ? { gearId } : {};
  await prisma.$transaction(async (tx) => {
    await tx.activity.update({
      where: { id: activityId },
      data: {
        headline: input.headline,
        type: input.type,
        tags: input.tags,
        durationS: input.durationS,
        movingTimeS: input.movingTimeS,
        distanceM: input.distanceM ?? null,
        avgSpeedMs: input.avgSpeedMs ?? null,
        maxSpeedMs: input.maxSpeedMs ?? null,
        totalAscentM: input.totalAscentM ?? null,
        totalDescentM: input.totalDescentM ?? null,
        elevationHighM: input.elevationHighM ?? null,
        elevationLowM: input.elevationLowM ?? null,
        avgHr: input.avgHr,
        maxHr: input.maxHr,
        avgPowerW: input.avgPowerW,
        maxPowerW: input.maxPowerW,
        avgCadence: input.avgCadence,
        maxCadence: input.maxCadence,
        trainingLoad: input.trainingLoad ?? null,
        sweatLossMl: input.sweatLossMl ?? null,
        aerobicTe: input.aerobicTe ?? null,
        anaerobicTe: input.anaerobicTe ?? null,
        aerobicTeMessage: input.aerobicTeMessage ?? null,
        anaerobicTeMessage: input.anaerobicTeMessage ?? null,
        vo2max: input.vo2max ?? null,
        recoveryMinutes: input.recoveryMinutes ?? null,
        normalizedPowerW: input.normalizedPowerW ?? null,
        ...(physiology.performanceCondition !== undefined
          ? { performanceCondition: physiology.performanceCondition }
          : {}),
        ...(physiology.trainingStatus !== undefined
          ? { trainingStatus: physiology.trainingStatus }
          : {}),
        caloriesKcal: input.caloriesKcal,
        indoor: input.indoor,
        hrZonesMin: (input.hrZonesMin as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        raw: input.raw as unknown as Prisma.InputJsonValue,
        ...deviceFill,
        ...gearFill,
      },
    });
    if (parsed?.series) {
      await upsertActivitySeries(activityId, 'GARMIN', parsed.series, tx);
    }
    // store the provider's edit timestamp — the "unchanged?" comparison
    // for every future pass (this is what the column was designed for)
    await tx.activitySource.update({
      where: { activityId_connectionId: { activityId, connectionId: connection.id } },
      data: { sourceUpdatedAt: lastUpdate },
    });
  });
}

/** One device-registration call per sync → serial → model-name map. */ async function syncDeviceNames(
  bearer: string,
  result: { status: 'OK' | 'PARTIAL' | 'ERROR'; failedActivities: string[] },
): Promise<Map<string, string>> {
  try {
    return new Map(
      (await listDevices(bearer))
        .filter((d) => d.productDisplayName)
        .map((d) => [String(d.deviceId), d.productDisplayName as string]),
    );
  } catch (err) {
    result.status = 'PARTIAL';
    result.failedActivities.push('devices:list');
    console.error('[garmin] device registration list failed:', err);
    return new Map();
  }
}

/**
 * Force re-ingest of ONE activity from Garmin (the web detail page's
 * "re-sync" action): fresh detail + FIT download, scalars + series rebuilt,
 * device refreshed, and source_updated_at anchored to the provider's edit
 * timestamp so the next edit pass sees no change. Gear attribution is left
 * untouched (the full sync's gear→activity map owns it; a single-activity
 * pass can't know whether the gear list still links this activity).
 * Throws GarminError when tokens fail or the activity is gone from Garmin
 * (deleted rows keep their local copy — nothing is removed).
 */
export async function resyncGarminActivity(
  env: Env,
  connection: ConnectionLike,
  activityId: string,
  sourceActivityId: string,
): Promise<void> {
  const bearer = await ensureGarminTokens(env, connection);
  const detail = await getActivityDetail(bearer, sourceActivityId);
  if (!detail) {
    throw new GarminError('CONNECTION', `Garmin activity ${sourceActivityId} not found`);
  }
  // scratch result — a force-sync surfaces failures by throwing, not by
  // mutating a sync-log shape
  const deviceNames = await syncDeviceNames(bearer, { status: 'OK', failedActivities: [] });
  const lastUpdate = detail.lastUpdateDate
    ? (parseGarminTimestamp(detail.lastUpdateDate) ?? new Date())
    : new Date();
  await reingestActivity(
    bearer,
    connection,
    activityId,
    sourceActivityId,
    detail,
    lastUpdate,
    new Map(),
    deviceNames,
  );
}

export async function upsertActivity(
  connection: ConnectionLike,
  garminId: string,
  activity: ActivityInput,
  series: Series | null,
  gearId: string | null,
  deviceId: string | null = null,
): Promise<void> {
  await ingestActivityRow(
    {
      userId: connection.userId,
      connectionId: connection.id,
      sourceActivityId: garminId,
      type: activity.type,
      startTime: activity.startTime,
      distanceM: activity.distanceM,
    },
    {
      create: async (tx) => {
        const created = await tx.activity.create({
          data: { ...toActivityCreate(connection.userId, activity, deviceId), gearId },
          select: { id: true },
        });

        if (series) await upsertActivitySeries(created.id, 'GARMIN', series, tx);
        return created;
      },
      // provider-sourced fills fill empty slots — never override a value
      // another provider (or the user) already set
      onMatch: async (tx, existing) => {
        const fill: { gearId?: string; deviceId?: string; tags?: string[] } = {};
        if (gearId && !existing.gearId) fill.gearId = gearId;
        if (deviceId && !existing.deviceId) fill.deviceId = deviceId;
        if (activity.tags.length > 0 && existing.tags.length === 0) fill.tags = activity.tags;
        if (Object.keys(fill).length > 0) {
          await tx.activity.update({ where: { id: existing.id }, data: fill });
        }
      },
    },
  );
}

function toActivityCreate(userId: string, input: ActivityInput, deviceId: string | null = null) {
  return {
    userId,
    headline: input.headline,
    type: input.type,
    tags: input.tags,
    startTime: input.startTime,
    durationS: input.durationS,
    movingTimeS: input.movingTimeS,
    distanceM: input.distanceM ?? null,
    avgSpeedMs: input.avgSpeedMs ?? null,
    maxSpeedMs: input.maxSpeedMs ?? null,
    totalAscentM: input.totalAscentM ?? null,
    totalDescentM: input.totalDescentM ?? null,
    elevationHighM: input.elevationHighM ?? null,
    elevationLowM: input.elevationLowM ?? null,
    avgHr: input.avgHr,
    maxHr: input.maxHr,
    avgPowerW: input.avgPowerW,
    maxPowerW: input.maxPowerW,
    avgCadence: input.avgCadence,
    maxCadence: input.maxCadence,
    trainingLoad: input.trainingLoad ?? null,
    sweatLossMl: input.sweatLossMl ?? null,
    aerobicTe: input.aerobicTe ?? null,
    anaerobicTe: input.anaerobicTe ?? null,
    aerobicTeMessage: input.aerobicTeMessage ?? null,
    anaerobicTeMessage: input.anaerobicTeMessage ?? null,
    vo2max: input.vo2max ?? null,
    recoveryMinutes: input.recoveryMinutes ?? null,
    normalizedPowerW: input.normalizedPowerW ?? null,
    performanceCondition: input.performanceCondition ?? null,
    trainingStatus: input.trainingStatus ?? null,
    caloriesKcal: input.caloriesKcal,
    indoor: input.indoor,
    deviceId,
    hrZonesMin: (input.hrZonesMin as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull,
    raw: input.raw as unknown as Prisma.InputJsonValue,
  };
}

// series-from-records builder lives in providers/garmin/normalize.js
