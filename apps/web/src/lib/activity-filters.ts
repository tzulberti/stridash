import type { ActivityQueryRequest, ActivityType } from '@stridash/types';
import { FEED_TYPES, metersPerUnit, teMessageHuman, trainingStatusHuman } from './format';
import { t } from './i18n/index';

/** Ordered filter rows shared by Advanced Search and Performance. */
export const SEARCH_FILTERS = [
  'date',
  'types',
  'gear',
  'aerobicBenefit',
  'anaerobicBenefit',
  'trainingStatus',
  'aerobicTe',
  'anaerobicTe',
  'distance',
] as const;
export type SearchFilterId = (typeof SEARCH_FILTERS)[number];

export type TeOperator = 'gte' | 'eq' | 'lte';

export interface ActivityFilters {
  from: string;
  to: string;
  types: ActivityType[];
  gearIds: string[];
  noGear: boolean;
  aerobicBenefits: string[];
  anaerobicBenefits: string[];
  trainingStatuses: string[];
  aerobicTeOp: TeOperator;
  aerobicTeValue: string;
  anaerobicTeOp: TeOperator;
  anaerobicTeValue: string;
  minDistance: string;
  maxDistance: string;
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
  anaerobicTeOp: 'gte',
  anaerobicTeValue: '',
  minDistance: '',
  maxDistance: '',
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

export function distanceFiltersError(
  filters: Pick<ActivityFilters, 'minDistance' | 'maxDistance'>,
): string | null {
  const min = parseDistance(filters.minDistance);
  const max = parseDistance(filters.maxDistance);
  if (filters.minDistance.trim() && min === null) return t('search.invalidDistance');
  if (filters.maxDistance.trim() && max === null) return t('search.invalidDistance');
  if (min !== null && max !== null && min > max) return t('search.invalidDistance');
  return null;
}

export function trainingEffectError(value: string): string | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 5 ? null : t('search.invalidTe');
}

export function activityFiltersError(filters: ActivityFilters): string | null {
  return (
    distanceFiltersError(filters) ??
    trainingEffectError(filters.aerobicTeValue) ??
    trainingEffectError(filters.anaerobicTeValue) ??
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
  const show = q.get('show');
  const active = show === null ? [...SEARCH_FILTERS] : show.split(',').filter(isSearchFilter);
  const listParam = (key: string): string[] =>
    (q.get(key) ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  const gearIdParam = q.get('gearId');
  const gearIdsParam = listParam('gearIds');
  const gearIds = gearIdsParam.length ? gearIdsParam : gearIdParam ? [gearIdParam] : [];
  const readTe = (base: 'aerobicTe' | 'anaerobicTe'): { op: TeOperator; value: string } => {
    for (const [suffix, op] of [
      ['Gte', 'gte'],
      ['Eq', 'eq'],
      ['Lte', 'lte'],
    ] as const) {
      const value = q.get(`${base}${suffix}`);
      if (value !== null && value.trim() !== '') return { op, value };
    }
    return { op: 'gte', value: '' };
  };
  const aerobicTe = readTe('aerobicTe');
  const anaerobicTe = readTe('anaerobicTe');
  return {
    filters: {
      from: q.get('from') ?? '',
      to: q.get('to') ?? '',
      types,
      gearIds,
      noGear: q.get('noGear') === '1' && gearIds.length === 0,
      aerobicBenefits: listParam('aerobicBenefit'),
      anaerobicBenefits: listParam('anaerobicBenefit'),
      trainingStatuses: listParam('trainingStatus'),
      aerobicTeOp: aerobicTe.op,
      aerobicTeValue: aerobicTe.value,
      anaerobicTeOp: anaerobicTe.op,
      anaerobicTeValue: anaerobicTe.value,
      minDistance: toDisplay(q.get('dminM')),
      maxDistance: toDisplay(q.get('dmaxM')),
    },
    active: active.length ? active : show === null ? [...SEARCH_FILTERS] : [],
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
  const addTeFilter = (base: 'aerobicTe' | 'anaerobicTe', op: TeOperator, value: string): void => {
    if (!value.trim()) return;
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    if (base === 'aerobicTe') {
      if (op === 'gte') body.aerobicTeGte = n;
      else if (op === 'eq') body.aerobicTeEq = n;
      else body.aerobicTeLte = n;
    } else if (op === 'gte') body.anaerobicTeGte = n;
    else if (op === 'eq') body.anaerobicTeEq = n;
    else body.anaerobicTeLte = n;
  };
  addTeFilter('aerobicTe', filters.aerobicTeOp, filters.aerobicTeValue);
  addTeFilter('anaerobicTe', filters.anaerobicTeOp, filters.anaerobicTeValue);
  const min = metersParam(filters.minDistance);
  const max = metersParam(filters.maxDistance);
  if (min !== null) body.distanceMinM = Number(min);
  if (max !== null) body.distanceMaxM = Number(max);
  if (options.cursor) body.cursor = options.cursor;
  return body;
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
  const setTeFilter = (base: 'aerobicTe' | 'anaerobicTe', op: TeOperator, value: string): void => {
    if (!value.trim()) return;
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    const suffix = op === 'gte' ? 'Gte' : op === 'eq' ? 'Eq' : 'Lte';
    q.set(`${base}${suffix}`, String(n));
  };
  setTeFilter('aerobicTe', filters.aerobicTeOp, filters.aerobicTeValue);
  setTeFilter('anaerobicTe', filters.anaerobicTeOp, filters.anaerobicTeValue);
  const min = metersParam(filters.minDistance);
  const max = metersParam(filters.maxDistance);
  if (min !== null) q.set('dminM', min);
  if (max !== null) q.set('dmaxM', max);
  if (active.length !== SEARCH_FILTERS.length) q.set('show', active.join(','));
  const s = q.toString();
  window.history.replaceState(null, '', `${basePath}${s ? `?${s}` : ''}`);
}
