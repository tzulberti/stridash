import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ActivityType } from '@stridash/types';
import {
  activeDatePreset as datePresetForRange,
  datePresetRange,
  SEARCH_DATE_PRESETS,
  type DatePresetId,
} from '../lib/date-presets';
import {
  AEROBIC_BENEFIT_OPTIONS,
  ANAEROBIC_BENEFIT_OPTIONS,
  EMPTY_ACTIVITY_FILTERS,
  SEARCH_FILTERS,
  TRAINING_STATUS_OPTIONS,
  activityFiltersError,
  distanceFiltersError,
  readActivityFilters,
  syncActivityFiltersUrl,
  trainingEffectError,
  type ActivityFilters,
  type SearchFilterId,
  type TeOperator,
} from '../lib/activity-filters';
import { categoryColorMap } from '../lib/category-colors';
import { FEED_TYPES, TYPE_EMOJI, unitLabel } from '../lib/format';
import { t } from '../lib/i18n/index';
import { DatePicker } from './DatePicker';
import { MultiSelect, type MultiSelectOption } from './MultiSelect';

export interface GearOption {
  id: string;
  name: string;
}

const NO_GEAR_VALUE = '__none__';

const AEROBIC_COLORS = categoryColorMap(AEROBIC_BENEFIT_OPTIONS.map((option) => option.label));
const AEROBIC_OPTIONS: MultiSelectOption[] = AEROBIC_BENEFIT_OPTIONS.map((option) => ({
  ...option,
  color: AEROBIC_COLORS.get(option.label),
}));
const ANAEROBIC_COLORS = categoryColorMap(ANAEROBIC_BENEFIT_OPTIONS.map((option) => option.label));
const ANAEROBIC_OPTIONS: MultiSelectOption[] = ANAEROBIC_BENEFIT_OPTIONS.map((option) => ({
  ...option,
  color: ANAEROBIC_COLORS.get(option.label),
}));
const STATUS_COLORS = categoryColorMap(TRAINING_STATUS_OPTIONS.map((option) => option.label));
const STATUS_OPTIONS: MultiSelectOption[] = TRAINING_STATUS_OPTIONS.map((option) => ({
  ...option,
  color: STATUS_COLORS.get(option.label),
}));

function typeLabel(ty: ActivityType): string {
  return ty.toLowerCase().replaceAll('_', ' ');
}

const TYPE_OPTIONS: MultiSelectOption[] = FEED_TYPES.map((ty) => ({
  value: ty,
  label: `${TYPE_EMOJI[ty] ?? '⌚'} ${typeLabel(ty)}`,
}));

const FILTER_LABEL: Record<SearchFilterId, () => string> = {
  date: () => t('search.date'),
  types: () => t('feed.type'),
  gear: () => t('nav.gear'),
  aerobicBenefit: () => t('detail.aerobicBenefit'),
  anaerobicBenefit: () => t('detail.anaerobicBenefit'),
  trainingStatus: () => t('detail.trainingStatus'),
  aerobicTe: () => t('detail.aerobicTe'),
  anaerobicTe: () => t('detail.anaerobicTe'),
  distance: () => t('feed.distance'),
};

function FilterRow({
  id,
  onRemove,
  children,
}: {
  id: SearchFilterId;
  onRemove: (id: SearchFilterId) => void;
  children: ReactNode;
}) {
  const label = FILTER_LABEL[id]();
  return (
    <div className="filter-row">
      <div className="filter-row-head">
        <strong>{label}</strong>
        <button
          type="button"
          className="btn ghost small filter-remove"
          aria-label={`${t('search.removeFilter')} ${label}`}
          title={t('search.removeFilter')}
          onClick={() => onRemove(id)}
        >
          ×
        </button>
      </div>
      <div className="filter-row-body">{children}</div>
    </div>
  );
}

/** Shared query builder for Advanced Search and Performance. */
export function ActivityFilterBuilder({
  basePath,
  gear,
  loading,
  onSearch,
}: {
  basePath: string;
  gear: readonly GearOption[];
  loading: boolean;
  /** Resolves true when the query succeeded (the builder then syncs the URL). */
  onSearch: (filters: ActivityFilters) => Promise<boolean>;
}) {
  const [initial] = useState(() => readActivityFilters(window.location.search));
  const [filters, setFilters] = useState<ActivityFilters>(initial.filters);
  const [active, setActive] = useState<SearchFilterId[]>(initial.active);
  const [addFilter, setAddFilter] = useState<SearchFilterId | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const searchedInitial = useRef(false);

  const invalid = activityFiltersError(filters);
  const invalidDistance = distanceFiltersError(filters);
  const invalidAerobicTe = trainingEffectError(filters.aerobicTeValue);
  const invalidAnaerobicTe = trainingEffectError(filters.anaerobicTeValue);
  const available = useMemo(() => SEARCH_FILTERS.filter((f) => !active.includes(f)), [active]);
  const activeDatePreset = useMemo(
    () => datePresetForRange(filters.from, filters.to, SEARCH_DATE_PRESETS),
    [filters.from, filters.to],
  );
  const gearOptions = useMemo<MultiSelectOption[]>(
    () => [
      { value: NO_GEAR_VALUE, label: t('search.noGear') },
      ...gear.map((item) => ({ value: item.id, label: item.name })),
    ],
    [gear],
  );
  const busy = loading || submitting;

  useEffect(() => {
    if (searchedInitial.current) return;
    searchedInitial.current = true;
    void onSearch(initial.filters);
  }, [initial.filters, onSearch]);

  async function submit(nextFilters: ActivityFilters): Promise<void> {
    if (activityFiltersError(nextFilters)) return;
    setSubmitting(true);
    try {
      const ok = await onSearch(nextFilters);
      if (ok) syncActivityFiltersUrl(basePath, nextFilters, active);
    } finally {
      setSubmitting(false);
    }
  }

  function update<K extends keyof ActivityFilters>(key: K, value: ActivityFilters[K]): void {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function applyDatePreset(preset: DatePresetId | null): void {
    if (preset === null) {
      setFilters((prev) => ({ ...prev, from: '', to: '' }));
      return;
    }
    const next = datePresetRange(preset);
    setFilters((prev) => ({ ...prev, from: next.from, to: next.to }));
  }

  function remove(id: SearchFilterId): void {
    setActive((prev) => prev.filter((f) => f !== id));
    if (id === 'date') setFilters((prev) => ({ ...prev, from: '', to: '' }));
    if (id === 'types') setFilters((prev) => ({ ...prev, types: [] }));
    if (id === 'gear') setFilters((prev) => ({ ...prev, gearIds: [], noGear: false }));
    if (id === 'aerobicBenefit') setFilters((prev) => ({ ...prev, aerobicBenefits: [] }));
    if (id === 'anaerobicBenefit') setFilters((prev) => ({ ...prev, anaerobicBenefits: [] }));
    if (id === 'trainingStatus') setFilters((prev) => ({ ...prev, trainingStatuses: [] }));
    if (id === 'aerobicTe')
      setFilters((prev) => ({ ...prev, aerobicTeOp: 'gte', aerobicTeValue: '' }));
    if (id === 'anaerobicTe')
      setFilters((prev) => ({ ...prev, anaerobicTeOp: 'gte', anaerobicTeValue: '' }));
    if (id === 'distance') setFilters((prev) => ({ ...prev, minDistance: '', maxDistance: '' }));
  }

  function add(): void {
    if (!addFilter) return;
    const id = addFilter;
    setActive((prev) => SEARCH_FILTERS.filter((f) => prev.includes(f) || f === id));
    setAddFilter('');
  }

  function run(): void {
    void submit(filters);
  }

  function clear(): void {
    setFilters(EMPTY_ACTIVITY_FILTERS);
    void submit(EMPTY_ACTIVITY_FILTERS);
  }

  return (
    <div className="card query-builder">
      <div className="query-builder-head">
        <h3>{t('search.builder')}</h3>
        <span className="muted">{t('search.hint')}</span>
      </div>

      {active.includes('date') && (
        <FilterRow id="date" onRemove={remove}>
          <div className="date-presets">
            {SEARCH_DATE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`btn ghost small ${activeDatePreset === preset ? 'active' : ''}`}
                onClick={() => applyDatePreset(preset)}
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              className={`btn ghost small ${activeDatePreset === null ? 'active' : ''}`}
              onClick={() => applyDatePreset(null)}
            >
              {t('dash.all')}
            </button>
          </div>
          <DatePicker
            value={filters.from}
            onChange={(v) => update('from', v)}
            placeholder={t('dash.fromDate')}
            max={filters.to || undefined}
          />
          <span className="range-sep">→</span>
          <DatePicker
            value={filters.to}
            onChange={(v) => update('to', v)}
            placeholder={t('dash.toDate')}
            min={filters.from || undefined}
          />
        </FilterRow>
      )}

      {active.includes('types') && (
        <FilterRow id="types" onRemove={remove}>
          <MultiSelect
            options={TYPE_OPTIONS}
            selected={filters.types}
            placeholder={t('search.anyActivityType')}
            ariaLabel={t('feed.type')}
            onChange={(next) => update('types', next as ActivityType[])}
          />
        </FilterRow>
      )}

      {active.includes('gear') && (
        <FilterRow id="gear" onRemove={remove}>
          <MultiSelect
            options={gearOptions}
            selected={filters.noGear ? [NO_GEAR_VALUE] : filters.gearIds}
            placeholder={t('search.anyGear')}
            ariaLabel={t('nav.gear')}
            onChange={(next) => {
              const hadNone = filters.noGear;
              const hasNone = next.includes(NO_GEAR_VALUE);
              if (hasNone && hadNone && next.length > 1) {
                setFilters((prev) => ({
                  ...prev,
                  noGear: false,
                  gearIds: next.filter((value) => value !== NO_GEAR_VALUE),
                }));
              } else if (hasNone) {
                setFilters((prev) => ({ ...prev, noGear: true, gearIds: [] }));
              } else {
                setFilters((prev) => ({
                  ...prev,
                  noGear: false,
                  gearIds: next.filter((value) => value !== NO_GEAR_VALUE),
                }));
              }
            }}
          />
        </FilterRow>
      )}

      {active.includes('aerobicBenefit') && (
        <FilterRow id="aerobicBenefit" onRemove={remove}>
          <MultiSelect
            options={AEROBIC_OPTIONS}
            selected={filters.aerobicBenefits}
            placeholder={t('search.anyAerobicBenefit')}
            ariaLabel={t('detail.aerobicBenefit')}
            onChange={(next) => update('aerobicBenefits', next)}
          />
        </FilterRow>
      )}

      {active.includes('anaerobicBenefit') && (
        <FilterRow id="anaerobicBenefit" onRemove={remove}>
          <MultiSelect
            options={ANAEROBIC_OPTIONS}
            selected={filters.anaerobicBenefits}
            placeholder={t('search.anyAnaerobicBenefit')}
            ariaLabel={t('detail.anaerobicBenefit')}
            onChange={(next) => update('anaerobicBenefits', next)}
          />
        </FilterRow>
      )}

      {active.includes('trainingStatus') && (
        <FilterRow id="trainingStatus" onRemove={remove}>
          <MultiSelect
            options={STATUS_OPTIONS}
            selected={filters.trainingStatuses}
            placeholder={t('search.anyTrainingStatus')}
            ariaLabel={t('detail.trainingStatus')}
            onChange={(next) => update('trainingStatuses', next)}
          />
        </FilterRow>
      )}

      {active.includes('aerobicTe') && (
        <FilterRow id="aerobicTe" onRemove={remove}>
          <div className="te-filter">
            <select
              value={filters.aerobicTeOp}
              onChange={(e) => update('aerobicTeOp', e.target.value as TeOperator)}
              aria-label={`${t('search.operator')} ${t('detail.aerobicTe')}`}
            >
              <option value="gte">&gt;=</option>
              <option value="eq">==</option>
              <option value="lte">&lt;=</option>
            </select>
            <input
              type="number"
              min="0"
              max="5"
              step="0.1"
              value={filters.aerobicTeValue}
              onChange={(e) => update('aerobicTeValue', e.target.value)}
              placeholder={t('search.value')}
              aria-label={t('detail.aerobicTe')}
            />
          </div>
          {invalidAerobicTe && <p className="error">{invalidAerobicTe}</p>}
        </FilterRow>
      )}

      {active.includes('anaerobicTe') && (
        <FilterRow id="anaerobicTe" onRemove={remove}>
          <div className="te-filter">
            <select
              value={filters.anaerobicTeOp}
              onChange={(e) => update('anaerobicTeOp', e.target.value as TeOperator)}
              aria-label={`${t('search.operator')} ${t('detail.anaerobicTe')}`}
            >
              <option value="gte">&gt;=</option>
              <option value="eq">==</option>
              <option value="lte">&lt;=</option>
            </select>
            <input
              type="number"
              min="0"
              max="5"
              step="0.1"
              value={filters.anaerobicTeValue}
              onChange={(e) => update('anaerobicTeValue', e.target.value)}
              placeholder={t('search.value')}
              aria-label={t('detail.anaerobicTe')}
            />
          </div>
          {invalidAnaerobicTe && <p className="error">{invalidAnaerobicTe}</p>}
        </FilterRow>
      )}

      {active.includes('distance') && (
        <FilterRow id="distance" onRemove={remove}>
          <div className="distance-range">
            <label>
              <span>{t('search.min')}</span>
              <input
                type="number"
                min="0"
                step="any"
                value={filters.minDistance}
                onChange={(e) => update('minDistance', e.target.value)}
                aria-label={`${t('search.min')} ${t('feed.distance')}`}
              />
            </label>
            <span className="unit-suffix">{unitLabel()}</span>
            <span className="range-sep">→</span>
            <label>
              <span>{t('search.max')}</span>
              <input
                type="number"
                min="0"
                step="any"
                value={filters.maxDistance}
                onChange={(e) => update('maxDistance', e.target.value)}
                aria-label={`${t('search.max')} ${t('feed.distance')}`}
              />
            </label>
            <span className="unit-suffix">{unitLabel()}</span>
          </div>
          {invalidDistance && <p className="error">{invalidDistance}</p>}
        </FilterRow>
      )}

      {available.length > 0 && (
        <div className="add-filter">
          <select
            value={addFilter}
            onChange={(e) => setAddFilter(e.target.value as SearchFilterId | '')}
            aria-label={t('search.addFilter')}
          >
            <option value="">{t('search.addFilter')}…</option>
            {available.map((id) => (
              <option key={id} value={id}>
                {FILTER_LABEL[id]()}
              </option>
            ))}
          </select>
          <button type="button" className="btn ghost small" onClick={add} disabled={!addFilter}>
            {t('search.addFilter')}
          </button>
        </div>
      )}

      <div className="search-actions">
        <button type="button" className="btn" onClick={run} disabled={busy || !!invalid}>
          {t('search.run')}
        </button>
        <button type="button" className="btn ghost" onClick={clear} disabled={busy}>
          {t('search.clear')}
        </button>
      </div>
    </div>
  );
}
