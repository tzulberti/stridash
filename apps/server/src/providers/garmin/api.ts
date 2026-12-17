/**
 * Authenticated Garmin Connect API (connectapi.garmin.com) client.
 *
 * Bearer-token transport mirrors python-garminconnect's ApiTransportMixin:
 * native Android UA + Accept, access token from the DI exchange, refresh via
 * the DI refresh grant when the JWT claims say it is (nearly) expired.
 */

import {
  CONNECTAPI_BASE,
  NATIVE_API_UA,
  NATIVE_X_GARMIN_UA,
  GarminError,
  peekJwtExpMs,
  refreshDiToken,
  type DiTokens,
} from './sso.js';

const VERIFY_PATH = '/userprofile-service/socialProfile';
const LIST_PATH = '/activitylist-service/activities/search/activities';
const FIT_PATH = '/download-service/files/activity';

function connectapiHeaders(bearer: string): Record<string, string> {
  return {
    Authorization: `Bearer ${bearer}`,
    Accept: 'application/json',
    'User-Agent': NATIVE_API_UA,
    'x-garmin-user-agent': NATIVE_X_GARMIN_UA,
    'DI-Backend': 'connectapi.garmin.com',
  };
}

async function connectapiGet(
  path: string,
  bearer: string,
): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`${CONNECTAPI_BASE}${path}`, {
    headers: connectapiHeaders(bearer),
    signal: AbortSignal.timeout(30_000),
  });
  return { status: res.status, json: res.status === 204 ? {} : await res.json().catch(() => null) };
}

async function connectapiPut(path: string, bearer: string): Promise<number> {
  const res = await fetch(`${CONNECTAPI_BASE}${path}`, {
    method: 'PUT',
    headers: connectapiHeaders(bearer),
    signal: AbortSignal.timeout(30_000),
  });
  return res.status;
}

export interface GarminProfile {
  displayName?: string;
  fullName?: string;
  userId?: number | string;
  userName?: string;
}

/** One-liner check that the API tier accepts the token (garth `_verify_token`). */
export async function verifyToken(bearer: string): Promise<boolean> {
  const { status } = await connectapiGet(VERIFY_PATH, bearer);
  // Only a 2xx proves the token works. 429/5xx mean "unknown", not "valid":
  // storing such a token would leave a connection that cannot sync.
  return status >= 200 && status < 300;
}

export async function getProfile(bearer: string): Promise<GarminProfile> {
  const { json } = await connectapiGet(VERIFY_PATH, bearer);
  return (typeof json === 'object' && json !== null ? json : {}) as GarminProfile;
}

/** One page of the activity list, newest first. */
export async function listActivities(
  bearer: string,
  start: number,
  limit: number,
): Promise<GarminActivityRow[]> {
  const { json } = await connectapiGet(`${LIST_PATH}?start=${start}&limit=${limit}`, bearer);
  if (!Array.isArray(json)) return [];
  return json as GarminActivityRow[];
}

// ─── Gear (verified live 2026-11 against gear-service v2) ───────────────────

/** One v2 gear object: uuid, gearType, status ACTIVE/RETIRED, brand (the
 * display name), usageType, maxUsageDistanceMeters, firstUseDate,
 * distanceUsedMeters/durationUsedSeconds/numActivitiesLinked. */
export interface GarminGearRow {
  uuid: string;
  gearType?: string; // "SHOES" | "BIKE" | …
  status?: string; // "ACTIVE" | "RETIRED"
  brand?: string;
  model?: string;
  usageType?: string; // "DISTANCE" | "TIME"
  maxUsageDistanceMeters?: number;
  firstUseDate?: string; // "YYYY-MM-DD"
  distanceUsedMeters?: number;
  durationUsedSeconds?: number;
  numActivitiesLinked?: number;
  createdDate?: string;
}

/** The user's whole gear list (gear-service v2 — the web app's endpoint). */
export async function listGear(bearer: string, limit = 100): Promise<GarminGearRow[]> {
  const { json } = await connectapiGet(`/gear-service/gear/v2/list?start=0&limit=${limit}`, bearer);
  if (!Array.isArray(json)) return [];
  return json as GarminGearRow[];
}

/** Which activities a piece of gear was used in (activitylist-service; the
 * per-activity variant `/gear-service/activity/v2/:id` answers [] unreliably). */
export async function listGearActivities(
  bearer: string,
  gearUuid: string,
  limit = 1000,
): Promise<{ activityId: number | string }[]> {
  const { json } = await connectapiGet(
    `/activitylist-service/activities/${gearUuid}/gear?start=0&limit=${limit}`,
    bearer,
  );
  if (!Array.isArray(json)) return [];
  return (json as { activityId?: number | string }[])
    .filter((r) => r && r.activityId !== undefined)
    .map((r) => ({ activityId: r.activityId as number | string }));
}

/** Link one gear item to an activity (same endpoint the Connect web client
 * uses). Returns nothing; a non-2xx response becomes a provider error. */
export async function linkGearToActivity(
  bearer: string,
  gearUuid: string,
  activityId: string,
): Promise<void> {
  const status = await connectapiPut(
    `/gear-service/gear/link/${encodeURIComponent(gearUuid)}/activity/${encodeURIComponent(activityId)}`,
    bearer,
  );
  if (status < 200 || status >= 300) {
    throw new GarminError(
      'CONNECTION',
      `Garmin gear link for ${activityId} returned HTTP ${status}`,
    );
  }
}

/** The user's registered devices (watches, sensors, scales) from the
 * device-registration endpoint. Verified live 2026-11-12:
 * `deviceId` is the numeric serial that matches the FIT device message's
 * `serial_number`, and `productDisplayName` is the friendly model name
 * ("Forerunner 955 Solar"). */
export interface GarminDeviceRow {
  deviceId: number | string;
  productDisplayName?: string;
  deviceTypePk?: number;
  partNumber?: string;
}

export async function listDevices(bearer: string): Promise<GarminDeviceRow[]> {
  const { json } = await connectapiGet('/device-service/deviceregistration/devices', bearer);
  if (!Array.isArray(json)) return [];
  return (json as Record<string, unknown>[])
    .filter((r) => r && r.deviceId !== undefined)
    .map((r) => ({
      deviceId: r.deviceId as number | string,
      productDisplayName:
        typeof r.productDisplayName === 'string' ? r.productDisplayName : undefined,
      deviceTypePk: typeof r.deviceTypePk === 'number' ? r.deviceTypePk : undefined,
      partNumber: typeof r.partNumber === 'string' ? r.partNumber : undefined,
    }));
}

// ─── Health: weight/body composition + blood pressure ───────────────────────

/** One weigh-in / body-composition row from `/weight-service/weight/range`. */
export interface GarminWeightRow {
  samplePk?: number | string;
  calendarDate?: string;
  date?: number;
  timestampGMT?: number;
  /** grams in real Connect responses (the schema says kg) */
  weight?: number;
  bmi?: number;
  bodyFat?: number;
  bodyWater?: number;
  boneMass?: number;
  muscleMass?: number;
  physiqueRating?: number;
  visceralFat?: number;
  metabolicAge?: number;
  basalMet?: number;
  sourceType?: string;
  [key: string]: unknown;
}

export interface GarminWeightResponse {
  dateWeightList?: GarminWeightRow[];
  totalAverage?: GarminWeightRow;
  [key: string]: unknown;
}

/** All weigh-ins in a date range (the web app's Weight page endpoint). */
export async function getWeightRange(
  bearer: string,
  startDate: string,
  endDate: string,
): Promise<GarminWeightResponse> {
  const { status, json } = await connectapiGet(
    `/weight-service/weight/range/${startDate}/${endDate}?includeAll=true`,
    bearer,
  );
  if (status === 404) return { dateWeightList: [] };
  if (status < 200 || status >= 300) {
    throw new GarminError('CONNECTION', `Garmin weight range failed (HTTP ${status})`);
  }
  return (typeof json === 'object' && json !== null ? json : {}) as GarminWeightResponse;
}

export interface GarminBloodPressureMeasurement {
  version?: string;
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  measurementTimestampLocal?: number | string;
  measurementTimestampGMT?: number | string;
  measurementTime?: number | string;
  notes?: string;
  [key: string]: unknown;
}

export interface GarminBloodPressureSummary {
  calendarDate?: string;
  measurements?: GarminBloodPressureMeasurement[];
  [key: string]: unknown;
}

export interface GarminBloodPressureResponse {
  measurementSummaries?: GarminBloodPressureSummary[];
  [key: string]: unknown;
}

/** All blood-pressure readings in a date range. */
export async function getBloodPressureRange(
  bearer: string,
  startDate: string,
  endDate: string,
): Promise<GarminBloodPressureResponse> {
  const { status, json } = await connectapiGet(
    `/bloodpressure-service/bloodpressure/${startDate}/${endDate}?includeAll=true`,
    bearer,
  );
  if (status === 404) return { measurementSummaries: [] };
  if (status < 200 || status >= 300) {
    throw new GarminError('CONNECTION', `Garmin blood-pressure range failed (HTTP ${status})`);
  }
  return (typeof json === 'object' && json !== null ? json : {}) as GarminBloodPressureResponse;
}

/** The recording device for one activity, from the activity detail's
 * metadataDTO (verified live 2026-11-12: `deviceMetaDataDTO.deviceId` is the
 * numeric serial matching the device-registration rows and the FIT creator
 * message; `manufacturer` is an upper-case enum like "GARMIN"). null when
 * the activity reports no recorder (manual entries). */
export interface GarminActivityDevice {
  deviceId: string;
  deviceTypePk?: number;
  manufacturer?: string;
}

/**
 * Per-activity detail — also the change-detection source (verified live
 * 2026-11-12): `metadataDTO.lastUpdateDate` ("2026-11-11T11:13:12.0", GMT)
 * is the provider-side edit timestamp. The list rows carry NO update field
 * and there is no updated-since listing (probed: every candidate path 404s
 * and the old list-activities endpoint 403s without a web session), so
 * edits are detected by polling details over a bounded recent window.
 * `summaryDTO` + `activityTypeDTO` carry enough to rebuild the list row,
 * so an edited activity can be re-ingested without a list re-scan.
 */
export interface GarminActivityDetail {
  /// provider-side edit timestamp as-received (may be null)
  lastUpdateDate: string | null;
  device: GarminActivityDevice | null;
  /// synthesized from summaryDTO/activityTypeDTO — shaped like a list row
  row: GarminActivityRow;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** Garmin DTO timestamps are "2026-11-11T10:49:26.0" — GMT, no zone suffix,
 * 1-digit fractional seconds. Strict UTC parse (unit-tested) so edit
 * detection compares real instants, not strings. */
export function parseGarminTimestamp(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, frac] = m;
  const Y = Number(y);
  const MO = Number(mo);
  const D = Number(d);
  const H = Number(h);
  const MI = Number(mi);
  const S = Number(sec);
  // reject rollover values (99h etc.) instead of letting Date.UTC wrap them
  if (MO < 1 || MO > 12 || D < 1 || D > 31 || H > 23 || MI > 59 || S > 59) return null;
  const ms = frac ? Math.round(Number(`0.${frac}`) * 1000) : 0;
  return new Date(Date.UTC(Y, MO - 1, D, H, MI, S, ms));
}

/** summaryDTO/activityTypeDTO → the list-row shape fitToActivity/rowToActivity
 * expect (unit-tested — this is what makes detail-based re-ingest possible). */
export function detailToRow(detail: Record<string, unknown>): GarminActivityRow {
  const s = (detail.summaryDTO ?? {}) as Record<string, unknown>;
  const type = detail.activityTypeDTO as { typeKey?: string } | undefined;
  const eventType = detail.eventTypeDTO as { typeKey?: string } | undefined;
  const name = detail.activityName;
  const deviceId = (detail.metadataDTO as Record<string, unknown> | undefined)
    ?.deviceMetaDataDTO as { deviceId?: unknown } | undefined;
  return {
    activityId: (detail.activityId as number | string | undefined) ?? 0,
    activityName: typeof name === 'string' ? name : undefined,
    startTimeGMT: typeof s.startTimeGMT === 'string' ? s.startTimeGMT : undefined,
    startTimeLocal: typeof s.startTimeLocal === 'string' ? s.startTimeLocal : undefined,
    distance: num(s.distance),
    duration: num(s.duration),
    movingDuration: num(s.movingDuration),
    averageSpeed: num(s.averageSpeed),
    maxSpeed: num(s.maxSpeed),
    elevationGain: num(s.elevationGain),
    elevationLoss: num(s.elevationLoss),
    averageHR: num(s.averageHR),
    maxHR: num(s.maxHR),
    averagePower: num(s.averagePower),
    maxPower: num(s.maxPower),
    calories: num(s.calories),
    deviceId: typeof deviceId?.deviceId === 'number' ? deviceId.deviceId : undefined,
    activityType: { typeKey: typeof type?.typeKey === 'string' ? type.typeKey : undefined },
    eventType: {
      typeKey: typeof eventType?.typeKey === 'string' ? eventType.typeKey : undefined,
    },
    // the detail payload names the aerobic TE just "trainingEffect" and
    // normalized power "normalizedPower" — same values, different keys
    waterEstimated: num(s.waterEstimated),
    aerobicTrainingEffect: num(s.trainingEffect),
    anaerobicTrainingEffect: num(s.anaerobicTrainingEffect),
    aerobicTrainingEffectMessage: str(s.aerobicTrainingEffectMessage),
    anaerobicTrainingEffectMessage: str(s.anaerobicTrainingEffectMessage),
    vO2MaxValue: num(s.vO2MaxValue),
    normPower: num(s.normalizedPower),
  };
}

export async function getActivityDetail(
  bearer: string,
  activityId: string,
): Promise<GarminActivityDetail | null> {
  const { status, json } = await connectapiGet(`/activity-service/activity/${activityId}`, bearer);
  if (status !== 200 || typeof json !== 'object' || json === null) return null;
  const detail = json as Record<string, unknown>;
  const meta = (detail.metadataDTO ?? {}) as Record<string, unknown>;
  const dmd = meta.deviceMetaDataDTO as { deviceId?: unknown; deviceTypePk?: unknown } | undefined;
  return {
    lastUpdateDate: typeof meta.lastUpdateDate === 'string' ? meta.lastUpdateDate : null,
    device:
      dmd && dmd.deviceId !== undefined && dmd.deviceId !== null
        ? {
            deviceId: String(dmd.deviceId),
            deviceTypePk: typeof dmd.deviceTypePk === 'number' ? dmd.deviceTypePk : undefined,
            manufacturer: typeof meta.manufacturer === 'string' ? meta.manufacturer : undefined,
          }
        : null,
    row: detailToRow(detail),
  };
}

/**
 * First non-null `directPerformanceCondition` sample from the activity's
 * chart payload. Garmin records this on the activity detail chart (not in the
 * activity summary or the API FIT file), starting a few minutes into the
 * activity — the same number the watch shows shortly after starting.
 * `maxChartSize=200` keeps the payload small while preserving that first
 * reading (verified live 2026-12-16 against runs up to 2.4 h).
 */
export async function getActivityPerformanceCondition(
  bearer: string,
  activityId: string,
): Promise<number | null> {
  const { status, json } = await connectapiGet(
    `/activity-service/activity/${activityId}/details?maxChartSize=200&maxPolylineSize=0`,
    bearer,
  );
  if (status !== 200 || typeof json !== 'object' || json === null) return null;
  const payload = json as {
    metricDescriptors?: unknown;
    activityDetailMetrics?: unknown;
  };
  const descriptors = Array.isArray(payload.metricDescriptors) ? payload.metricDescriptors : [];
  const descriptor = descriptors.find(
    (d): d is { key: string; metricsIndex?: unknown } =>
      typeof d === 'object' &&
      d !== null &&
      (d as { key?: unknown }).key === 'directPerformanceCondition',
  );
  const index = typeof descriptor?.metricsIndex === 'number' ? descriptor.metricsIndex : -1;
  if (index < 0) return null;
  const rows = Array.isArray(payload.activityDetailMetrics) ? payload.activityDetailMetrics : [];
  for (const row of rows) {
    const metrics =
      typeof row === 'object' && row !== null ? (row as { metrics?: unknown }).metrics : undefined;
    if (!Array.isArray(metrics)) continue;
    const value = metrics[index];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

/** Daily Garmin Training Status selected for one activity's local date. */
export interface GarminTrainingStatus {
  calendarDate: string | null;
  deviceId: string | null;
  trainingStatus: number | null;
  /** raw phrase as-received, e.g. "MAINTAINING_2" / "PRODUCTIVE_10" */
  trainingStatusFeedbackPhrase: string | null;
  fitnessTrend: number | null;
}

/**
 * Training Status for one calendar date. The aggregated endpoint returns a
 * per-device map under `mostRecentTrainingStatus.latestTrainingStatusData`
 * (verified live 2026-12-16). Prefer the activity's recording device, then
 * the account's primary training device. Dates with no data (e.g. before the
 * watch was used) answer without `mostRecentTrainingStatus` → null.
 */
export async function getTrainingStatus(
  bearer: string,
  date: string,
  preferredDeviceId?: string,
): Promise<GarminTrainingStatus | null> {
  const { status, json } = await connectapiGet(
    `/metrics-service/metrics/trainingstatus/aggregated/${date}`,
    bearer,
  );
  if (status !== 200 || typeof json !== 'object' || json === null) return null;
  const mostRecent = (json as { mostRecentTrainingStatus?: unknown }).mostRecentTrainingStatus;
  if (typeof mostRecent !== 'object' || mostRecent === null) return null;
  const latest = (mostRecent as { latestTrainingStatusData?: unknown }).latestTrainingStatusData;
  if (typeof latest !== 'object' || latest === null || Array.isArray(latest)) return null;
  const entries = Object.entries(latest as Record<string, unknown>).filter(
    (entry): entry is [string, Record<string, unknown>] =>
      typeof entry[1] === 'object' && entry[1] !== null && !Array.isArray(entry[1]),
  );
  if (entries.length === 0) return null;
  const preferred = preferredDeviceId
    ? entries.find(([deviceId]) => deviceId === String(preferredDeviceId))
    : undefined;
  const primary = entries.find(([, entry]) => entry.primaryTrainingDevice === true);
  const [deviceId, chosen] = preferred ?? primary ?? entries[0]!;
  return {
    calendarDate: typeof chosen.calendarDate === 'string' ? chosen.calendarDate : null,
    deviceId,
    trainingStatus:
      typeof chosen.trainingStatus === 'number' && Number.isFinite(chosen.trainingStatus)
        ? chosen.trainingStatus
        : null,
    trainingStatusFeedbackPhrase: str(chosen.trainingStatusFeedbackPhrase) ?? null,
    fitnessTrend:
      typeof chosen.fitnessTrend === 'number' && Number.isFinite(chosen.fitnessTrend)
        ? chosen.fitnessTrend
        : null,
  };
}

export async function downloadFit(bearer: string, activityId: string): Promise<Buffer> {
  const res = await fetch(`${CONNECTAPI_BASE}${FIT_PATH}/${activityId}`, {
    headers: {
      Authorization: `Bearer ${bearer}`,
      Accept: '*/*',
      'User-Agent': NATIVE_API_UA,
      'x-garmin-user-agent': NATIVE_X_GARMIN_UA,
      'DI-Backend': 'connectapi.garmin.com',
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    throw new GarminError(
      'CONNECTION',
      `FIT download for ${activityId} returned HTTP ${res.status}`,
    );
  }
  const arr = new Uint8Array(await res.arrayBuffer());
  return Buffer.from(arr);
}

/** One page of the activity list chunk into a pageful of raw rows. */
export interface GarminActivityRow {
  activityId: number | string;
  activityName?: string;
  startTimeGMT?: string; // "2026-01-05 12:34:56"
  startTimeLocal?: string; // local wall-clock time, used for Garmin's daily training status
  distance?: number; // meters
  duration?: number; // seconds (total, incl. pauses)
  movingDuration?: number;
  averageSpeed?: number; // m/s
  maxSpeed?: number;
  elevationGain?: number;
  elevationLoss?: number;
  averageHR?: number;
  maxHR?: number;
  averagePower?: number;
  maxPower?: number;
  calories?: number;
  deviceId?: number;
  activityType?: { typeId?: number; typeKey?: string };
  /** Garmin's single event classification ("race", "training", …). The list
   * row uses `eventType`; the detail endpoint names it `eventTypeDTO`. */
  eventType?: { typeId?: number; typeKey?: string };
  // — Connect-computed physiology (verified live 2026-11: the list rows carry
  // these outright; detailToRow synthesizes them from summaryDTO names) —
  waterEstimated?: number; // estimated sweat loss, mL
  aerobicTrainingEffect?: number; // 0–5
  anaerobicTrainingEffect?: number;
  /// benefit codes as-received ("IMPROVING_LACTATE_THRESHOLD_12")
  aerobicTrainingEffectMessage?: string;
  anaerobicTrainingEffectMessage?: string;
  vO2MaxValue?: number;
  normPower?: number;
}

/** One Garmin VO2 max reading from `/metrics-service/metrics/maxmet/daily`. */
export interface GarminMaxMetReading {
  dateKey: string;
  /** Garmin sport as-received: RUNNING / CYCLING / ... */
  sport: string;
  subSport: string | null;
  vo2maxPrecise: number | null;
  vo2max: number | null;
  fitnessAge: number | null;
  fitnessAgeDescription: string | null;
  maxMetCategory: number | null;
  raw: Record<string, unknown>;
}

/** Daily VO2 max range (verified live 2026-12-17; returns only update days). */
export async function getMaxMetRange(
  bearer: string,
  start: string,
  end: string,
): Promise<GarminMaxMetReading[]> {
  const { status, json } = await connectapiGet(
    `/metrics-service/metrics/maxmet/daily/${start}/${end}`,
    bearer,
  );
  if (status === 404 || status === 204) return [];
  if (status !== 200) {
    throw new GarminError('CONNECTION', `Garmin maxmet ${start}→${end} returned HTTP ${status}`);
  }
  if (!Array.isArray(json)) return [];
  const out: GarminMaxMetReading[] = [];
  for (const rawItem of json) {
    if (typeof rawItem !== 'object' || rawItem === null) continue;
    const item = rawItem as Record<string, unknown>;
    for (const [key, rawEntry] of Object.entries(item)) {
      if (key === 'userId' || key === 'heatAltitudeAcclimation') continue;
      if (typeof rawEntry !== 'object' || rawEntry === null || Array.isArray(rawEntry)) continue;
      const entry = rawEntry as Record<string, unknown>;
      const dateKey = str(entry.calendarDate);
      if (!dateKey) continue;
      out.push({
        dateKey,
        sport: str(entry.sport) ?? key.toUpperCase(),
        subSport: str(entry.subSport) ?? null,
        vo2maxPrecise: num(entry.vo2MaxPreciseValue) ?? null,
        vo2max: num(entry.vo2MaxValue) ?? null,
        fitnessAge: num(entry.fitnessAge) ?? null,
        fitnessAgeDescription: str(entry.fitnessAgeDescription) ?? null,
        maxMetCategory: num(entry.maxMetCategory) ?? null,
        raw: entry,
      });
    }
  }
  return out;
}

/** Daily Garmin Fitness Age snapshot for a calendar date. */
export interface GarminFitnessAge {
  dateKey: string;
  chronologicalAge: number | null;
  fitnessAge: number | null;
  achievableFitnessAge: number | null;
  previousFitnessAge: number | null;
  lastUpdatedAt: Date | null;
  components: Record<string, unknown> | null;
  raw: Record<string, unknown>;
}

/** Fitness Age endpoint (verified live 2026-12-17, historical dates work). */
export async function getFitnessAge(
  bearer: string,
  date: string,
): Promise<GarminFitnessAge | null> {
  const { status, json } = await connectapiGet(`/fitnessage-service/fitnessage/v2/${date}`, bearer);
  if (status === 404 || status === 204) return null;
  if (status !== 200) {
    throw new GarminError('CONNECTION', `Garmin fitness age ${date} returned HTTP ${status}`);
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return null;
  const body = json as Record<string, unknown>;
  const lastUpdated = str(body.lastUpdated);
  const components =
    typeof body.components === 'object' &&
    body.components !== null &&
    !Array.isArray(body.components)
      ? (body.components as Record<string, unknown>)
      : null;
  return {
    dateKey: date,
    chronologicalAge: num(body.chronologicalAge) ?? null,
    fitnessAge: num(body.fitnessAge) ?? null,
    achievableFitnessAge: num(body.achievableFitnessAge) ?? null,
    previousFitnessAge: num(body.previousFitnessAge) ?? null,
    lastUpdatedAt: lastUpdated ? parseGarminTimestamp(lastUpdated) : null,
    components,
    raw: body,
  };
}

export function tokenExpiryMs(token: string): number | null {
  return peekJwtExpMs(token);
}

// ─── Wellness endpoints (verified live 2026-11 with a DI bearer) ────────────

/** Range-capped daily sleep summaries (≤ 28 days per request — 400 beyond).
 * Rows carry stage minutes, score, resting HR, HRV status/avg, sleep need. */
export async function getSleepStatsRange(
  bearer: string,
  start: string,
  end: string,
): Promise<Record<string, unknown>[]> {
  const { status, json } = await connectapiGet(
    `/sleep-service/stats/sleep/daily/${start}/${end}`,
    bearer,
  );
  if (status !== 200)
    throw new GarminError('CONNECTION', `sleep stats ${start}→${end} returned HTTP ${status}`);
  return (json as { individualStats?: Record<string, unknown>[] })?.individualStats ?? [];
}

/** One day of full sleep detail (stages percentages, naps, sleep need,
 * feedback phrases...) — one request per date. */
export async function getSleepDay(
  bearer: string,
  date: string,
): Promise<Record<string, unknown> | null> {
  const { status, json } = await connectapiGet(
    `/sleep-service/sleep/dailySleepData?date=${date}&nonSleepBufferMinutes=60`,
    bearer,
  );
  if (status !== 200)
    throw new GarminError('CONNECTION', `sleep day ${date} returned HTTP ${status}`);
  const dto = (json as { dailySleepDTO?: Record<string, unknown> })?.dailySleepDTO;
  return typeof dto === 'object' && dto !== null ? dto : null;
}

/** Daily summaries for a date range (steps, floors, calories, HR, IM,
 * stress, body battery in ONE call — larger than 28 days still answers). */
export async function getDailySummaries(
  bearer: string,
  start: string,
  end: string,
): Promise<Record<string, unknown>[]> {
  const { status, json } = await connectapiGet(
    `/usersummary-service/v2/dailysummaries?startDate=${start}&endDate=${end}`,
    bearer,
  );
  if (status !== 200)
    throw new GarminError('CONNECTION', `daily summaries ${start}→${end} returned HTTP ${status}`);
  return (json as { data?: Record<string, unknown>[] })?.data ?? [];
}

/** Re-authenticate a Garmin connection with the DI refresh grant. */
export async function maybeRefresh(
  tokens: DiTokens,
): Promise<{ fresh: boolean; tokens: DiTokens }> {
  const exp = peekJwtExpMs(tokens.diToken);
  if (exp !== null && Date.now() < exp - 900_000 && tokens.diRefreshToken) {
    return { fresh: true, tokens };
  }
  if (!tokens.diRefreshToken) {
    throw new GarminError(
      'CONNECTION',
      'Garmin session expired and no refresh token was stored — reconnect the account',
    );
  }
  return { fresh: false, tokens: await refreshDiToken(tokens.diRefreshToken, tokens.diClientId) };
}
