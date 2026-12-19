import type { ActivityQueryRequest, ActivityType } from '@stridash/types';
import { datePresetRange } from './date-presets';
import { FEED_TYPES, metersPerUnit, teMessageHuman, trainingStatusHuman } from './format';
import { t } from './i18n/index';

/** Fields available in the dynamic filter builder, shared by Search and Performance. */
export const SEARCH_FILTERS = [
  'date',
  'types',
  'gear',
  'aerobicBenefit',
  'anaerobicBenefit',
  'trainingStatus',
  'aerobicTe',
  'anaerobicTe',
  'duration',
  'distance',
] as const;
export type SearchFilterId = (typeof SEARCH_FILTERS)[number];

/** The compact default: one date row, with more fields added on demand. */
export const DEFAULT_ACTIVE_FILTERS: SearchFilterId[] = ['date'];

export type NumericOp = 'gte' | 'eq' | 'lte' | 'between';

export interface ActivityFilters {
  from: string;
  to: string;
  types: ActivityType[];
  gearIds: string[];
  noGear: boolean;
  aerobicBenefits: string[];
  anaerobicBenefits: string[];
  trainingStatuses: string[];
  aerobicTeOp: NumericOp;
  aerobicTeValue: string;
  aerobicTeValue2: string;
  anaerobicTeOp: NumericOp;
  anaerobicTeValue: string;
  anaerobicTeValue2: string;
  durationOp: NumericOp;
  durationValue: string;
  durationValue2: string;
  distanceOp: NumericOp;
  distanceValue: string;
  distanceValue2: string;
}

export interface ActivityFilterState {
  filters: ActivityFilters;
  active: SearchFilterId[];
}

export const EMPTY_ACTIVITY_FILTERS: ActivityFilters = {
  from: '',
  to: '',
  types: [],
  gearIds: [],
  noGear: false,
  aerobicBenefits: [],
  anaerobicBenefits: [],
  trainingStatuses: [],
  aerobicTeOp: 'gte',
  aerobicTeValue: '',
  aerobicTeValue2: '',
  anaerobicTeOp: 'gte',
  anaerobicTeValue: '',
  anaerobicTeValue2: '',
  durationOp: 'between',
  durationValue: '',
  durationValue2: '',
  distanceOp: 'between',
  distanceValue: '',
  distanceValue2: '',
};

export interface ActivityFilterOption {
  value: string;
  label: string;
}

function codeOptions(
  values: readonly string[],
  humanize: (code: string) => string | null,
): ActivityFilterOption[] {
  return values
    .map((value) => ({ value, label: humanize(`${value}_0`) ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value));
}

/** Garmin Firstbeat aerobic benefit code bases (ordinal suffix stripped). */
export const AEROBIC_BENEFIT_OPTIONS = codeOptions(
  [
    'MINOR_AEROBIC_BENEFIT',
    'IMPROVING_AEROBIC_BASE',
    'IMPROVING_AEROBIC_ENDURANCE',
    'IMPROVING_AEROBIC_FITNESS',
    'IMPROVING_LACTATE_THRESHOLD',
    'IMPROVING_VO2_MAX',
    'MAINTAINING_AEROBIC_BASE',
    'MAINTAINING_AEROBIC_FITNESS',
    'MAINTAINING_TEMPO',
    'IMPACTING_TEMPO',
    'HIGHLY_IMPACTING_TEMPO',
    'HIGHLY_IMPROVING_AEROBIC_ENDURANCE',
    'HIGHLY_IMPROVING_AEROBIC_FITNESS',
    'HIGHLY_IMPROVING_LACTATE_THRESHOLD',
    'HIGHLY_IMPROVING_VO2_MAX',
    'OVERREACHING',
    'OVERREACHING_TEMPO',
    'RECOVERY',
    'NO_AEROBIC_BENEFIT',
  ],
  teMessageHuman,
);

/** Garmin Firstbeat anaerobic benefit code bases. */
export const ANAEROBIC_BENEFIT_OPTIONS = codeOptions(
  [
    'NO_ANAEROBIC_BENEFIT',
    'MINOR_ANAEROBIC_BENEFIT',
    'MAINTAINING_ANAEROBIC_BASE',
    'MAINTAINING_ANAEROBIC_POWER',
    'MAINTAINING_FAST_FORCE_PRODUCTION',
    'IMPROVING_ANAEROBIC_BASE',
    'IMPROVING_ANAEROBIC_CAPACITY_AND_POWER',
    'IMPROVING_ANAEROBIC_CAPACITY_AND_SPEED',
    'IMPROVING_ECONOMY_AND_ANAEROBIC_BASE',
  ],
  teMessageHuman,
);

/** Garmin Training Status code bases. */
export const TRAINING_STATUS_OPTIONS = codeOptions(
  [
    'DETRAINING',
    'OVERREACHING',
    'UNPRODUCTIVE',
    'MAINTAINING',
    'RECOVERY',
    'PEAKING',
    'PRODUCTIVE',
    'STRAINED',
  ],
  trainingStatusHuman,
);

export function isSearchFilter(value: string): value is SearchFilterId {
  return (SEARCH_FILTERS as readonly string[]).includes(value);
}

export function isActivityType(value: string): value is ActivityType {
  return (FEED_TYPES as readonly string[]).includes(value);
}

function parseDistance(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseTe(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 5 ? n : null;
}

/** Parse native time-input `HH:MM` duration into whole seconds. */
function parseDuration(value: string): number | null {
  const text = value.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || hours < 0 || hours > 23 || minutes > 59) return null;
  return hours * 3600 + minutes * 60;
}

function durationDisplay(seconds: string | null): string {
  if (!seconds) return '';
  const n = Number(seconds);
  if (!Number.isFinite(n) || n < 0) return '';
  const totalMinutes = Math.min(23 * 60 + 59, Math.round(n / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function distanceFiltersError(
  filters: Pick<ActivityFilters, 'distanceOp' | 'distanceValue' | 'distanceValue2'>,
): string | null {
  const primary = parseDistance(filters.distanceValue);
  if (filters.distanceValue.trim() && primary === null) return t('search.invalidDistance');
  if (filters.distanceOp !== 'between') return null;
  const secondary = parseDistance(filters.distanceValue2);
  if (filters.distanceValue2.trim() && secondary === null) return t('search.invalidDistance');
  if (primary !== null && secondary !== null && primary > secondary) {
    return t('search.invalidDistance');
  }
  return null;
}

export function durationFiltersError(
  filters: Pick<ActivityFilters, 'durationOp' | 'durationValue' | 'durationValue2'>,
): string | null {
  const primary = parseDuration(filters.durationValue);
  if (filters.durationValue.trim() && primary === null) return t('search.invalidDuration');
  if (filters.durationOp !== 'between') return null;
  const secondary = parseDuration(filters.durationValue2);
  if (filters.durationValue2.trim() && secondary === null) return t('search.invalidDuration');
  if (primary !== null && secondary !== null && primary > secondary) {
    return t('search.invalidDurationRange');
  }
  return null;
}

export function trainingEffectError(op: NumericOp, value: string, value2: string): string | null {
  const primary = parseTe(value);
  if (value.trim() && primary === null) return t('search.invalidTe');
  if (op !== 'between') return null;
  const secondary = parseTe(value2);
  if (value2.trim() && secondary === null) return t('search.invalidTe');
  if (primary !== null && secondary !== null && primary > secondary) {
    return t('search.invalidTeRange');
  }
  return null;
}

export function activityFiltersError(filters: ActivityFilters): string | null {
  return (
    distanceFiltersError(filters) ??
    durationFiltersError(filters) ??
    trainingEffectError(filters.aerobicTeOp, filters.aerobicTeValue, filters.aerobicTeValue2) ??
    trainingEffectError(
      filters.anaerobicTeOp,
      filters.anaerobicTeValue,
      filters.anaerobicTeValue2,
    ) ??
    null
  );
}

export function metersParam(value: string): string | null {
  const n = parseDistance(value);
  return n === null ? null : String(Math.round(n * metersPerUnit()));
}

/** Hydrate filter state from the page's URL query string (shared by both pages). */
export function readActivityFilters(search: string): ActivityFilterState {
  const q = new URLSearchParams(search);
  const types = (q.get('types') ?? '').split(',').filter(isActivityType);
  const toDisplay = (meters: string | null): string => {
    if (!meters) return '';
    const n = Number(meters);
    return Number.isFinite(n) ? String(Number((n / metersPerUnit()).toFixed(2))) : '';
  };
  const listParam = (key: string): string[] =>
    (q.get(key) ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  const gearIdParam = q.get('gearId');
  const gearIdsParam = listParam('gearIds');
  const gearIds = gearIdsParam.length ? gearIdsParam : gearIdParam ? [gearIdParam] : [];

  const hasValue = (key: string): boolean => {
    const value = q.get(key);
    return value !== null && value.trim() !== '';
  };

  const readTe = (
    base: 'aerobicTe' | 'anaerobicTe',
  ): { op: NumericOp; value: string; value2: string } => {
    const gte = q.get(`${base}Gte`);
    const eq = q.get(`${base}Eq`);
    const lte = q.get(`${base}Lte`);
    const hasGte = gte !== null && gte.trim() !== '';
    const hasEq = eq !== null && eq.trim() !== '';
    const hasLte = lte !== null && lte.trim() !== '';
    if (hasGte && hasLte) return { op: 'between', value: gte, value2: lte };
    if (hasEq) return { op: 'eq', value: eq, value2: '' };
    if (hasGte) return { op: 'gte', value: gte, value2: '' };
    if (hasLte) return { op: 'lte', value: lte, value2: '' };
    return { op: 'gte', value: '', value2: '' };
  };

  const readDuration = (): { op: NumericOp; value: string; value2: string } => {
    const dmin = q.get('durationMinS');
    const dmax = q.get('durationMaxS');
    const hasMin = dmin !== null && dmin.trim() !== '';
    const hasMax = dmax !== null && dmax.trim() !== '';
    if (hasMin && hasMax) {
      if (Number(dmin) === Number(dmax)) {
        return { op: 'eq', value: durationDisplay(dmin), value2: '' };
      }
      return { op: 'between', value: durationDisplay(dmin), value2: durationDisplay(dmax) };
    }
    if (hasMin) return { op: 'gte', value: durationDisplay(dmin), value2: '' };
    if (hasMax) return { op: 'lte', value: durationDisplay(dmax), value2: '' };
    return { op: 'between', value: '', value2: '' };
  };

  const readDistance = (): { op: NumericOp; value: string; value2: string } => {
    const dmin = q.get('dminM');
    const dmax = q.get('dmaxM');
    const hasMin = dmin !== null && dmin.trim() !== '';
    const hasMax = dmax !== null && dmax.trim() !== '';
    if (hasMin && hasMax) {
      if (Number(dmin) === Number(dmax)) {
        return { op: 'eq', value: toDisplay(dmin), value2: '' };
      }
      return { op: 'between', value: toDisplay(dmin), value2: toDisplay(dmax) };
    }
    if (hasMin) return { op: 'gte', value: toDisplay(dmin), value2: '' };
    if (hasMax) return { op: 'lte', value: toDisplay(dmax), value2: '' };
    return { op: 'between', value: '', value2: '' };
  };

  const aerobicTe = readTe('aerobicTe');
  const anaerobicTe = readTe('anaerobicTe');
  const duration = readDuration();
  const distance = readDistance();

  const inferredActive = SEARCH_FILTERS.filter((id) => {
    if (id === 'date') return hasValue('from') || hasValue('to');
    if (id === 'types') return hasValue('types');
    if (id === 'gear') return hasValue('gearId') || hasValue('gearIds') || q.get('noGear') === '1';
    if (id === 'aerobicBenefit') return hasValue('aerobicBenefit');
    if (id === 'anaerobicBenefit') return hasValue('anaerobicBenefit');
    if (id === 'trainingStatus') return hasValue('trainingStatus');
    if (id === 'aerobicTe') {
      return hasValue('aerobicTeGte') || hasValue('aerobicTeEq') || hasValue('aerobicTeLte');
    }
    if (id === 'anaerobicTe') {
      return hasValue('anaerobicTeGte') || hasValue('anaerobicTeEq') || hasValue('anaerobicTeLte');
    }
    if (id === 'duration') return hasValue('durationMinS') || hasValue('durationMaxS');
    return hasValue('dminM') || hasValue('dmaxM');
  });
  const show = q.get('show');
  const active =
    show !== null
      ? [...new Set(show.split(',').filter(isSearchFilter))]
      : inferredActive.length
        ? inferredActive
        : [...DEFAULT_ACTIVE_FILTERS];
  const explicitAll = q.get('range') === 'all';
  const useDefaultRange = active.includes('date') && !explicitAll && !q.has('from') && !q.has('to');
  const defaultRange = useDefaultRange ? datePresetRange('1y') : null;

  return {
    filters: {
      from: defaultRange?.from ?? q.get('from') ?? '',
      to: defaultRange?.to ?? q.get('to') ?? '',
      types,
      gearIds,
      noGear: q.get('noGear') === '1' && gearIds.length === 0,
      aerobicBenefits: listParam('aerobicBenefit'),
      anaerobicBenefits: listParam('anaerobicBenefit'),
      trainingStatuses: listParam('trainingStatus'),
      aerobicTeOp: aerobicTe.op,
      aerobicTeValue: aerobicTe.value,
      aerobicTeValue2: aerobicTe.value2,
      anaerobicTeOp: anaerobicTe.op,
      anaerobicTeValue: anaerobicTe.value,
      anaerobicTeValue2: anaerobicTe.value2,
      durationOp: duration.op,
      durationValue: duration.value,
      durationValue2: duration.value2,
      distanceOp: distance.op,
      distanceValue: distance.value,
      distanceValue2: distance.value2,
    },
    active,
  };
}

/** Build the structured QUERY body shared by both pages. */
export function activityQueryBody(
  filters: ActivityFilters,
  options: { limit?: number; cursor?: string | null } = {},
): ActivityQueryRequest {
  const body: ActivityQueryRequest = { limit: options.limit ?? 100 };
  if (filters.from) body.from = `${filters.from}T00:00:00.000Z`;
  if (filters.to) body.to = `${filters.to}T23:59:59.999Z`;
  if (filters.types.length) body.types = filters.types;
  if (filters.noGear) body.noGear = true;
  else if (filters.gearIds.length === 1) body.gearId = filters.gearIds[0];
  else if (filters.gearIds.length > 1) body.gearIds = filters.gearIds;
  const addCodeFilter = (
    key: 'aerobicBenefit' | 'anaerobicBenefit' | 'trainingStatus',
    values: string[],
  ): void => {
    if (values.length === 1) body[key] = values[0];
    else if (values.length > 1) body[key] = values;
  };
  addCodeFilter('aerobicBenefit', filters.aerobicBenefits);
  addCodeFilter('anaerobicBenefit', filters.anaerobicBenefits);
  addCodeFilter('trainingStatus', filters.trainingStatuses);
  const addTeFilter = (
    base: 'aerobicTe' | 'anaerobicTe',
    op: NumericOp,
    value: string,
    value2: string,
  ): void => {
    const primary = value.trim() ? Number(value) : null;
    const secondary = value2.trim() ? Number(value2) : null;
    const setTe = (kind: 'Gte' | 'Eq' | 'Lte', n: number): void => {
      if (base === 'aerobicTe') {
        if (kind === 'Gte') body.aerobicTeGte = n;
        else if (kind === 'Eq') body.aerobicTeEq = n;
        else body.aerobicTeLte = n;
      } else if (kind === 'Gte') body.anaerobicTeGte = n;
      else if (kind === 'Eq') body.anaerobicTeEq = n;
      else body.anaerobicTeLte = n;
    };
    if (op === 'between') {
      if (primary !== null && Number.isFinite(primary)) setTe('Gte', primary);
      if (secondary !== null && Number.isFinite(secondary)) setTe('Lte', secondary);
      return;
    }
    if (primary === null || !Number.isFinite(primary)) return;
    if (op === 'gte') setTe('Gte', primary);
    else if (op === 'eq') setTe('Eq', primary);
    else setTe('Lte', primary);
  };
  addTeFilter('aerobicTe', filters.aerobicTeOp, filters.aerobicTeValue, filters.aerobicTeValue2);
  addTeFilter(
    'anaerobicTe',
    filters.anaerobicTeOp,
    filters.anaerobicTeValue,
    filters.anaerobicTeValue2,
  );
  const durationPrimary = parseDuration(filters.durationValue);
  const durationSecondary =
    filters.durationOp === 'between' ? parseDuration(filters.durationValue2) : null;
  const setDuration = (min: number | null, max: number | null): void => {
    if (min !== null) body.durationMinS = min;
    if (max !== null) body.durationMaxS = max;
  };
  if (filters.durationOp === 'between') {
    setDuration(durationPrimary, durationSecondary);
  } else if (filters.durationOp === 'gte') {
    setDuration(durationPrimary, null);
  } else if (filters.durationOp === 'lte') {
    setDuration(null, durationPrimary);
  } else if (durationPrimary !== null) {
    setDuration(durationPrimary, durationPrimary);
  }
  const distancePrimary = metersParam(filters.distanceValue);
  const distanceSecondary =
    filters.distanceOp === 'between' ? metersParam(filters.distanceValue2) : null;
  const setDistance = (min: string | null, max: string | null): void => {
    if (min !== null) body.distanceMinM = Number(min);
    if (max !== null) body.distanceMaxM = Number(max);
  };
  if (filters.distanceOp === 'between') {
    setDistance(distancePrimary, distanceSecondary);
  } else if (filters.distanceOp === 'gte') {
    setDistance(distancePrimary, null);
  } else if (filters.distanceOp === 'lte') {
    setDistance(null, distancePrimary);
  } else if (distancePrimary !== null) {
    setDistance(distancePrimary, distancePrimary);
  }
  if (options.cursor) body.cursor = options.cursor;
  return body;
}

/** Build an Advanced Search URL for a known breakdown bucket. */
export function distanceSearchPath(input: {
  type: ActivityType;
  from?: string;
  to?: string;
  minM: number;
  maxM: number;
}): string {
  const q = new URLSearchParams();
  if (input.from) q.set('from', input.from);
  if (input.to) q.set('to', input.to);
  q.set('types', input.type);
  q.set('dminM', String(Math.round(input.minM)));
  q.set('dmaxM', String(Math.round(input.maxM)));
  q.set('show', 'date,types,distance');
  if (!input.from && !input.to) q.set('range', 'all');
  return `/search?${q.toString()}`;
}

/** Write the current filter state to the shared URL parameter shape. */
export function syncActivityFiltersUrl(
  basePath: string,
  filters: ActivityFilters,
  active: SearchFilterId[],
): void {
  const q = new URLSearchParams();
  if (filters.from) q.set('from', filters.from);
  if (filters.to) q.set('to', filters.to);
  if (filters.types.length) q.set('types', filters.types.join(','));
  if (filters.noGear) q.set('noGear', '1');
  else if (filters.gearIds.length === 1) q.set('gearId', filters.gearIds[0]!);
  else if (filters.gearIds.length > 1) q.set('gearIds', filters.gearIds.join(','));
  if (filters.aerobicBenefits.length) q.set('aerobicBenefit', filters.aerobicBenefits.join(','));
  if (filters.anaerobicBenefits.length)
    q.set('anaerobicBenefit', filters.anaerobicBenefits.join(','));
  if (filters.trainingStatuses.length) q.set('trainingStatus', filters.trainingStatuses.join(','));
  const setTe = (
    base: 'aerobicTe' | 'anaerobicTe',
    op: NumericOp,
    value: string,
    value2: string,
  ): void => {
    const write = (kind: 'Gte' | 'Eq' | 'Lte', raw: string): void => {
      if (!raw.trim()) return;
      const n = Number(raw);
      if (Number.isFinite(n)) q.set(`${base}${kind}`, String(n));
    };
    if (op === 'between') {
      write('Gte', value);
      write('Lte', value2);
      return;
    }
    if (op === 'gte') write('Gte', value);
    else if (op === 'eq') write('Eq', value);
    else write('Lte', value);
  };
  setTe('aerobicTe', filters.aerobicTeOp, filters.aerobicTeValue, filters.aerobicTeValue2);
  setTe('anaerobicTe', filters.anaerobicTeOp, filters.anaerobicTeValue, filters.anaerobicTeValue2);
  const durationPrimary = parseDuration(filters.durationValue);
  const durationSecondary =
    filters.durationOp === 'between' ? parseDuration(filters.durationValue2) : null;
  if (filters.durationOp === 'between') {
    if (durationPrimary !== null) q.set('durationMinS', String(durationPrimary));
    if (durationSecondary !== null) q.set('durationMaxS', String(durationSecondary));
  } else if (filters.durationOp === 'gte') {
    if (durationPrimary !== null) q.set('durationMinS', String(durationPrimary));
  } else if (filters.durationOp === 'lte') {
    if (durationPrimary !== null) q.set('durationMaxS', String(durationPrimary));
  } else if (durationPrimary !== null) {
    q.set('durationMinS', String(durationPrimary));
    q.set('durationMaxS', String(durationPrimary));
  }
  const distancePrimary = metersParam(filters.distanceValue);
  const distanceSecondary =
    filters.distanceOp === 'between' ? metersParam(filters.distanceValue2) : null;
  if (filters.distanceOp === 'between') {
    if (distancePrimary !== null) q.set('dminM', distancePrimary);
    if (distanceSecondary !== null) q.set('dmaxM', distanceSecondary);
  } else if (filters.distanceOp === 'gte') {
    if (distancePrimary !== null) q.set('dminM', distancePrimary);
  } else if (filters.distanceOp === 'lte') {
    if (distancePrimary !== null) q.set('dmaxM', distancePrimary);
  } else if (distancePrimary !== null) {
    q.set('dminM', distancePrimary);
    q.set('dmaxM', distancePrimary);
  }
  const isDefaultActive =
    active.length === DEFAULT_ACTIVE_FILTERS.length &&
    active.every((id, index) => id === DEFAULT_ACTIVE_FILTERS[index]);
  if (!isDefaultActive) q.set('show', active.join(','));
  if (active.includes('date') && !filters.from && !filters.to) q.set('range', 'all');
  const s = q.toString();
  window.history.replaceState(null, '', `${basePath}${s ? `?${s}` : ''}`);
}
