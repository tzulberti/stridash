/**
 * Stridash shared domain + API types.
 *
 * Source of truth: docs/data-model.md — keep this file in sync with the
 * Prisma schema in apps/server/prisma/schema.prisma (types here are the
 * contract between server and apps until we generate them from Prisma).
 *
 * Naming mirrors the database columns (snake_case in DB, camelCase here) so
 * a future Prisma-generated type swap is mechanical.
 */

// ─── Users ───────────────────────────────────────────────────────────────────

export type Sex = 'MALE' | 'FEMALE' | 'OTHER' | 'UNDISCLOSED';

export interface User {
  id: string;
  email: string;
  displayName: string;
  heightCm: number | null;
  dateOfBirth: string | null; // ISO date
  sex: Sex | null;
  createdAt: string; // ISO datetime
}

export interface AuthIdentity {
  id: string;
  userId: string;
  kind: IdentityKind;
  updatedAt: string;
}

export type IdentityKind = 'PASSWORD';

/** Account preferences — one typed column per setting in `user_preferences`
 * (no jsonb). A new setting is a new column, not a new json key. */
export type PrefUnit = 'km' | 'mi';
export type PrefTheme = 'dark' | 'light';
/** UI languages shipped by the web dashboard (English default). */
export type PrefLanguage =
  'en' | 'es' | 'pt' | 'fr' | 'de' | 'it' | 'nl' | 'ru' | 'ja' | 'ko' | 'zh' | 'hi';

/** Stream channels chartable on the activity page (keys of the series
 * payload; latDeg/lngDeg feed the map, not charts). */
export type ChartChannelKey =
  | 'speedMs'
  | 'hrBpm'
  | 'powerW'
  | 'cadenceRpm'
  | 'altitudeM'
  | 'temperatureC'
  | 'respirationRate'
  | 'staminaPct'
  | 'stepLengthM'
  | 'verticalOscillationM'
  | 'stanceTimePct'
  | 'verticalRatioPct';

/** One configured chart slot: the channel plus whether its chart is shown.
 * The array order IS the display order. */
export interface ChartChannelConfig {
  key: ChartChannelKey;
  visible: boolean;
}

/** Providers whose activity charts are configurable (series-bearing; OMRON
 * stores measurements, MANUAL rows carry no series). */
export type ChartProvider = 'GARMIN' | 'ZWIFT' | 'IGPSPORT' | 'STRAVA';

export interface UserPreferences {
  units: PrefUnit;
  theme: PrefTheme;
  language: PrefLanguage;
  /** per-provider chart list; a provider without an entry shows every
   * channel it records, in the app's canonical order */
  chartChannels: Partial<Record<ChartProvider, ChartChannelConfig[]>>;
}

/** GET /api/me response: account + the preference pair. */
export interface MeResponse {
  email: string;
  displayName: string;
  createdAt: string;
  preferences: UserPreferences;
}

// ─── Connections (external providers) ────────────────────────────────────────

/** Providers Stridash can sync from. */
export type Provider = 'STRAVA' | 'GARMIN' | 'ZWIFT' | 'IGPSPORT' | 'OMRON' | 'MANUAL';

export type ConnectionStatus = 'PENDING' | 'ACTIVE' | 'ERROR' | 'REVOKED';

/** A (user, external account) pair. Tokens live server-side only. */
export interface Connection {
  id: string;
  userId: string;
  provider: Provider;
  providerUserId: string;
  status: ConnectionStatus;
  scopes: string[];
  /** provider-specific non-secret config (e.g. { omron: { country } }) */
  config: Record<string, unknown> | null;
  lastSyncedAt: string | null;
  /** manual-sync claim timestamp; non-null while a sync is running */
  syncStartedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Connect an Omron account (server verifies credentials; password never stored). */
export interface OmronConnectRequest {
  provider: 'OMRON';
  /** Omron Connect account identifier — email or username. */
  identifier: string;
  /** Omron Connect account password — sent over TLS once, never persisted. */
  password: string;
  /** ISO 3166-1 alpha-2 country the account was registered under. */
  country: string;
}

/** Connect a Garmin account (SSO credential login; only DI tokens are stored). */
export interface GarminConnectRequest {
  provider: 'GARMIN';
  /** Garmin account email (SSO login field). */
  email: string;
  /** Garmin account password — used once over TLS, never persisted. */
  password: string;
}

/** Complete a pending Garmin MFA login. */
export interface GarminMfaRequest {
  /** Verification code from the second-factor channel. */
  code: string;
}

export type SyncKind = 'ACTIVITIES' | 'MEASUREMENTS' | 'WELLNESS' | 'TOKEN_REFRESH';
export type SyncStatus = 'OK' | 'PARTIAL' | 'ERROR';

export interface SyncLog {
  id: string;
  connectionId: string;
  kind: SyncKind;
  status: SyncStatus;
  itemsPulled: number;
  itemsCreated: number;
  itemsUpdated: number;
  errorDetail: Record<string, unknown> | null;
  startedAt: string;
  finishedAt: string | null;
}

// ─── Activities ──────────────────────────────────────────────────────────────

export type ActivityType =
  'RUN' | 'RIDE' | 'VIRTUAL_RIDE' | 'WALK' | 'HIKE' | 'SWIM' | 'WORKOUT' | 'OTHER';

/** One 30-minute weather sample for an activity. Times are UTC ISO strings;
 * clients render them in the viewer's local timezone. */
export interface ActivityWeatherSample {
  time: string;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  /** Normalised to millimetres per hour regardless of source resolution. */
  precipitationMm: number | null;
  /** Normalised to millimetres per hour regardless of source resolution. */
  rainMm: number | null;
  weatherCode: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  humidityPct: number | null;
  cloudCoverPct: number | null;
  isDay: boolean | null;
}

/** A revocable public capability link for one activity. */
export interface ActivityShare {
  id: string;
  path: string;
  createdAt: string;
}

export interface ActivityWeather {
  /** Cache schema version; older cached payloads are refetched. */
  version: number;
  source: 'open-meteo';
  /** archive = reanalysis (preferred for past days); forecast = model history. */
  model: 'archive' | 'forecast';
  /** Source resolution behind the 30-minute sample labels. */
  resolution: 'hourly' | 'minutely_15';
  fetchedAt: string;
  latitude: number;
  longitude: number;
  intervalMinutes: number;
  samples: ActivityWeatherSample[];
  /** Set when weather cannot be derived (e.g. an activity with no GPS stream). */
  reason?: string;
}

export interface Activity {
  id: string;
  userId: string;
  headline: string;
  /** workout identity for virtual platforms (Zwift "Zwift - <workout>"); null otherwise */
  workoutName?: string | null;
  type: ActivityType;
  /** provider activity classifications/tags (Garmin eventType such as "race") */
  tags?: string[];
  /** cached on-demand weather samples; detail endpoint only */
  weather?: ActivityWeather | null;
  startTime: string; // ISO datetime — dedup key component
  durationS: number;
  movingTimeS: number | null;
  distanceM: number | null;
  totalAscentM: number | null;
  totalDescentM: number | null;
  elevationHighM: number | null;
  elevationLowM: number | null;
  avgSpeedMs: number | null;
  maxSpeedMs: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** minutes per HR zone, index 0 = zone 1 — source-reported when available;
   * omitted from the feed list and present on the detail endpoint */
  hrZonesMin?: number[] | null;
  avgPowerW: number | null;
  maxPowerW: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  caloriesKcal: number | null;
  /** source-reported training load / stress (TSS-like); semantics vary by provider */
  trainingLoad: number | null;
  // — physiology (Garmin Connect + FIT session; null for other providers) —
  /** estimated sweat loss, mL (Garmin "waterEstimated") */
  sweatLossMl: number | null;
  /** Firstbeat aerobic / anaerobic training effect (0–5) */
  aerobicTe: number | null;
  anaerobicTe: number | null;
  /** benefit codes as-received ("IMPROVING_LACTATE_THRESHOLD_12"); beautified client-side */
  aerobicTeMessage: string | null;
  anaerobicTeMessage: string | null;
  /** session-detected VO2max estimate (mL/kg/min) */
  vo2max: number | null;
  /** FIT recovery_time — minutes until the next hard effort is sensible */
  recoveryMinutes: number | null;
  /** FIT/Connect normalized power (W) */
  normalizedPowerW: number | null;
  /** Garmin Performance Condition (first reading shown shortly after starting) */
  performanceCondition: number | null;
  /** Garmin Training Status feedback phrase as-received (e.g. MAINTAINING_2) */
  trainingStatus: string | null;
  /** providers that delivered this row (a length-2 list = same ride arrived twice) */
  providers?: string[];
  /** provider detail-endpoint payload as-received (Zwift carries ~45 fields
   * beyond the list row); absent where no detail endpoint exists */
  detailRaw?: unknown;
  indoor: boolean;
  gearId: string | null;
  /** feed rows omit free-text notes; the detail endpoint includes them */
  notes?: string | null;
  createdAt: string;
}

/** Body for the HTTP QUERY activity-search endpoint. */
export interface ActivityQueryRequest {
  from?: string;
  to?: string;
  types?: ActivityType[];
  gearId?: string;
  /** Multiple gear ids; combined with OR. */
  gearIds?: string[];
  /** Only activities with no linked gear (cannot be combined with gear filters). */
  noGear?: boolean;
  /** Garmin benefit code bases (e.g. IMPROVING_AEROBIC_BASE; suffix ignored). */
  aerobicBenefit?: string | string[];
  /** Garmin benefit code bases (e.g. NO_ANAEROBIC_BENEFIT; suffix ignored). */
  anaerobicBenefit?: string | string[];
  /** Garmin Training Status code bases (e.g. MAINTAINING; suffix ignored). */
  trainingStatus?: string | string[];
  /** Garmin Training Effect comparisons (0–5); equality uses float tolerance. */
  aerobicTeGte?: number;
  aerobicTeEq?: number;
  aerobicTeLte?: number;
  anaerobicTeGte?: number;
  anaerobicTeEq?: number;
  anaerobicTeLte?: number;
  /** Activity duration bounds in seconds. */
  durationMinS?: number;
  durationMaxS?: number;
  distanceMinM?: number;
  distanceMaxM?: number;
  limit?: number;
  cursor?: string;
}

/** Totals for one activity type across the whole filtered result set. */
export interface ActivityTypeSummary {
  type: ActivityType;
  count: number;
  distanceM: number;
  durationS: number;
}

/** One matching activity's distance for the advanced-search charts. */
export interface ActivityDistancePoint {
  /** Activity id/headline/duration are included on QUERY full-result rows. */
  id?: string;
  headline?: string;
  type: ActivityType;
  startTime: string;
  distanceM: number | null;
  durationS?: number;
}

/** One activity's date/type and Garmin training categories for timeline charts. */
export interface ActivityPerformancePoint {
  type: ActivityType;
  startTime: string;
  aerobicTeMessage: string | null;
  anaerobicTeMessage: string | null;
  trainingStatus: string | null;
  /** Garmin activity training load (null when the provider did not report one). */
  trainingLoad?: number | null;
  /** Garmin activity VO2 max in mL/kg/min (0 means unavailable for that activity). */
  vo2max?: number | null;
  /** Garmin aerobic Training Effect score (0–5). */
  aerobicTe?: number | null;
  /** Garmin anaerobic Training Effect score (0–5). */
  anaerobicTe?: number | null;
}

/** One Garmin training-effect benefit code and how many matching activities carry it. */
export interface ActivityBenefitCount {
  /** raw benefit code as-received, e.g. IMPROVING_LACTATE_THRESHOLD_12 */
  code: string;
  count: number;
}

/** Full-result benefit distributions on advanced-search responses. */
export interface ActivityBenefitCounts {
  aerobic: ActivityBenefitCount[];
  anaerobic: ActivityBenefitCount[];
}

/** One Garmin Training Status code and how many matching activities carry it. */
export interface ActivityTrainingStatusCount {
  /** raw feedback phrase as-received, e.g. MAINTAINING_2 */
  status: string;
  count: number;
}

/** Cursor-paginated activity results (GET feed and QUERY search). */
export interface ActivityPage {
  items: Activity[];
  nextCursor: string | null;
  /** Present on advanced-search responses; covers all matching rows. */
  summary?: ActivityTypeSummary[];
  /** Present on advanced-search responses; chronological full result set. */
  distancePoints?: ActivityDistancePoint[];
  /** Present on advanced-search responses; counts across all matching rows. */
  benefitCounts?: ActivityBenefitCounts;
  /** Present on advanced-search responses; Training Status counts across all matching rows. */
  trainingStatusCounts?: ActivityTrainingStatusCount[];
  /** Present on advanced-search responses; chronological benefit/status rows. */
  performancePoints?: ActivityPerformancePoint[];
}

/** One Garmin daily VO2 max reading for a sport/date. */
export interface Vo2MaxReading {
  id: string;
  userId: string;
  dateKey: string;
  sport: string;
  subSport: string | null;
  /** precise Garmin estimate (mL/kg/min) */
  vo2maxPrecise: number | null;
  /** rounded Garmin value */
  vo2max: number | null;
  fitnessAge: number | null;
  fitnessAgeDescription: string | null;
  maxMetCategory: number | null;
  provider: Provider;
  createdAt: string;
  updatedAt: string;
}

/** One daily Garmin Fitness Age snapshot. */
export interface FitnessAgeReading {
  id: string;
  userId: string;
  dateKey: string;
  chronologicalAge: number | null;
  fitnessAge: number | null;
  achievableFitnessAge: number | null;
  previousFitnessAge: number | null;
  lastUpdatedAt: string | null;
  components: Record<string, unknown> | null;
  provider: Provider;
  createdAt: string;
  updatedAt: string;
}

/** Recording device — the physical hardware that produced activities
 * (Garmin watch, iGPSPORT head unit). `sourceDeviceId` is the FIT device
 * message's serial; `model` is the friendly name when the provider resolves
 * it ("Forerunner 955 Solar"). Zwift/Omron report no per-activity device. */
export interface Device {
  id: string;
  provider: Provider;
  sourceDeviceId: string;
  manufacturer: string | null;
  model: string | null;
  productCode: number | null;
  softwareVersion: string | null;
  hardwareVersion: string | null;
  /** the FIT device message / provider payload as-received */
  raw?: unknown;
  createdAt: string;
}

/**
 * A named numeric series array. Only the keys the provider delivered are
 * present; unrelated streams are absent (not null-filled).
 */
export type ActivitySeriesArray = {
  timeMs: number[]; // always present — sample clock in ms since epoch
  latDeg?: number[];
  lngDeg?: number[];
  distanceM?: number[];
  altitudeM?: number[];
  speedMs?: number[];
  hrBpm?: number[];
  cadenceRpm?: number[];
  powerW?: number[];
  /** FIT "vertical_oscillation" (Garmin running dynamics), meters */
  verticalOscillationM?: number[];
  /** FIT "stance_time_percent" — ground-contact % of stride cycle */
  stanceTimePct?: number[];
  /** FIT "vertical_ratio" — vertical oscillation ÷ step length, % */
  verticalRatioPct?: number[];
  /** FIT "step_length", meters */
  stepLengthM?: number[];
  /** breaths/min (FIT "enhanced_respiration_rate") */
  respirationRate?: number[];
  /** Garmin stamina — % of potential remaining */
  staminaPct?: number[];
  temperatureC?: number[];
};

/** Per-sample performance series for an activity ("stream"). */
export interface ActivityDataPoint {
  id: string;
  activityId: string;
  /** which provider delivered this series (one row per activity+provider) */
  provider: Provider;
  sampleCount: number;
  series: ActivitySeriesArray;
  createdAt: string;
}

/** Which connection(s) produced an activity (same ride via Strava AND Garmin). */
export interface ActivitySource {
  activityId: string;
  connectionId: string;
  sourceActivityId: string;
  sourceUpdatedAt: string;
}

export type GearKind = 'BIKE' | 'SHOES' | 'OTHER';
export interface Gear {
  id: string;
  userId: string;
  name: string;
  kind: GearKind;
  brand: string | null;
  model: string | null;
  /** which provider this row came from (null = added manually in Stridash) */
  provider: Provider | null;
  /** provider's gear id (e.g. Garmin's dashed gear uuid); null for manual gear */
  sourceGearId: string | null;
  firstUsedAt: string | null;
  /** null = still in use */
  retiredAt: string | null;
  /** how the provider counts usage ("DISTANCE" / "TIME") */
  usageType: string | null;
  /** provider-reported retirement threshold, meters */
  thresholdM: number | null;
  createdAt: string;
}

export type GearComponentKind =
  | 'CHAIN'
  | 'CASSETTE'
  | 'CHAINRING'
  | 'BRAKE_PADS'
  | 'TIRES'
  | 'TUBES'
  | 'PEDALS'
  | 'BATTERY'
  | 'OTHER';

/** A wear item mounted on a piece of gear, managed in Stridash (Garmin has
 * no component concept); usage is computed from linked activities. */
export interface GearComponent {
  id: string;
  gearId: string;
  name: string;
  kind: GearComponentKind;
  /** usage counts activities starting on/after this date; null → usage 0 */
  installedAt: string | null;
  /** null = still mounted */
  retiredAt: string | null;
  /** user's own replacement threshold, meters (advisory) */
  thresholdM: number | null;
  notes: string | null;
  createdAt: string;
}

/** Usage aggregated from the activities linked to the gear. */
export interface GearUsage {
  /** sum of activities.distance_m, meters */
  distanceM: number;
  /** sum of activities.duration_s, seconds */
  durationS: number;
  count: number;
}

export interface GearWithUsage extends Gear {
  usage: GearUsage;
  components: (GearComponent & { usage: GearUsage })[];
}

// ─── Measurements ────────────────────────────────────────────────────────────

/**
 * Point-in-time health reading. One table, discriminated by `kind`.
 * Metrics that don't apply to a kind are null — see docs/data-model.md
 * for the Omron field mapping.
 */
export type MeasurementKind = 'WEIGH_IN' | 'BLOOD_PRESSURE';

/** Segmental body composition (Omron codes 275–288): body part × metric. */
export interface BodySegmentMetrics {
  musclePct: number;
  subcutaneousFatPct: number;
}

export interface BodySegments {
  arms?: BodySegmentMetrics;
  trunk?: BodySegmentMetrics;
  legs?: BodySegmentMetrics;
}

export interface Measurement {
  id: string;
  userId: string;
  /** null = manual entry in Stridash */
  connectionId: string | null;
  kind: MeasurementKind;
  measuredAt: string; // ISO datetime — dedup key component
  // — WEIGH_IN —
  weightKg: number;
  bodyFatPct: number | null;
  muscleMassKg: number | null;
  skeletalMusclePct: number | null;
  bmi: number | null;
  visceralFatLevel: number | null;
  restingMetabolismKcal: number | null;
  metabolicAge: number | null;
  subcutaneousFatPct: number | null;
  fatFreeMassKg: number | null;
  fatMassKg: number | null;
  skeletalMuscleMassKg: number | null;
  impedanceOhm: number | null;
  bodyWaterPct: number | null;
  boneMassKg: number | null;
  // — BLOOD_PRESSURE —
  systolicMmhg: number | null;
  diastolicMmhg: number | null;
  pulseBpm: number | null;
  meanArterialPressure: number | null;
  // — meta —
  notes: string | null;
  segments: BodySegments | null;
}

// ─── API contracts (v1) ──────────────────────────────────────────────────────

export interface HealthResponse {
  status: 'ok';
  version: string;
}

export interface CredentialsRequest {
  email: string;
  password: string;
}

export interface RegisterRequest extends CredentialsRequest {
  displayName: string;
}

export interface AuthTokens {
  /** Short-lived (15 min) JWT. */
  accessToken: string;
  /** Long-lived (30 d) JWT. M1: stateless; rotation lands post-M1. */
  refreshToken: string;
}

export interface AuthResponse extends AuthTokens {
  user: User;
}

export interface ApiError {
  error: string;
  detail?: string | Record<string, string>;
}

export type PaginatedResponse<T> = {
  items: T[];
  nextCursor: string | null;
};

/** Generated OpenAPI 3.2 path/component types (see docs/openapi.json). */
export type * from './openapi.js';
