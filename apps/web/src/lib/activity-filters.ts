import type { ActivityQueryRequest, ActivityType } from '@stridash/types';
import { FEED_TYPES, metersPerUnit } from './format';
import { t } from './i18n/index';

/** Ordered filter rows shared by Advanced Search and Performance. */
export const SEARCH_FILTERS = ['date', 'types', 'gear', 'distance'] as const;
export type SearchFilterId = (typeof SEARCH_FILTERS)[number];

export interface ActivityFilters {
  from: string;
  to: string;
  types: ActivityType[];
  gearId: string;
  noGear: boolean;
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
  gearId: '',
  noGear: false,
  minDistance: '',
  maxDistance: '',
};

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

export function activityFiltersError(filters: ActivityFilters): string | null {
  const min = parseDistance(filters.minDistance);
  const max = parseDistance(filters.maxDistance);
  if (filters.minDistance.trim() && min === null) return t('search.invalidDistance');
  if (filters.maxDistance.trim() && max === null) return t('search.invalidDistance');
  if (min !== null && max !== null && min > max) return t('search.invalidDistance');
  return null;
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
  const gearId = q.get('gearId') ?? '';
  return {
    filters: {
      from: q.get('from') ?? '',
      to: q.get('to') ?? '',
      types,
      gearId,
      noGear: q.get('noGear') === '1' && !gearId,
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
  else if (filters.gearId) body.gearId = filters.gearId;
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
  else if (filters.gearId) q.set('gearId', filters.gearId);
  const min = metersParam(filters.minDistance);
  const max = metersParam(filters.maxDistance);
  if (min !== null) q.set('dminM', min);
  if (max !== null) q.set('dmaxM', max);
  if (active.length !== SEARCH_FILTERS.length) q.set('show', active.join(','));
  const s = q.toString();
  window.history.replaceState(null, '', `${basePath}${s ? `?${s}` : ''}`);
}
