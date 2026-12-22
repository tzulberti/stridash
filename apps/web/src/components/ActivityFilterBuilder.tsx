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
  DEFAULT_ACTIVE_FILTERS,
  EMPTY_ACTIVITY_FILTERS,
  SEARCH_FILTERS,
  TRAINING_STATUS_OPTIONS,
  activityFiltersError,
  distanceFiltersError,
  durationFiltersError,
  readActivityFilters,
  syncActivityFiltersUrl,
  trainingEffectError,
  type ActivityFilterState,
  type ActivityFilters,
  type NumericOp,
  type SearchFilterId,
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
  duration: () => t('detail.duration'),
  distance: () => t('search.distance'),
};

type NumericFilter = 'aerobicTe' | 'anaerobicTe' | 'duration' | 'distance';

function isNumericFilter(id: SearchFilterId): id is NumericFilter {
  return id === 'aerobicTe' || id === 'anaerobicTe' || id === 'duration' || id === 'distance';
}

function clearFilterValues(filters: ActivityFilters, id: SearchFilterId): ActivityFilters {
  switch (id) {
    case 'date':
      return { ...filters, from: '', to: '' };
    case 'types':
      return { ...filters, types: [] };
    case 'gear':
      return { ...filters, gearIds: [], noGear: false };
    case 'aerobicBenefit':
      return { ...filters, aerobicBenefits: [] };
    case 'anaerobicBenefit':
      return { ...filters, anaerobicBenefits: [] };
    case 'trainingStatus':
      return { ...filters, trainingStatuses: [] };
    case 'aerobicTe':
      return {
        ...filters,
        aerobicTeOp: 'gte',
        aerobicTeValue: '',
        aerobicTeValue2: '',
      };
    case 'anaerobicTe':
      return {
        ...filters,
        anaerobicTeOp: 'gte',
        anaerobicTeValue: '',
        anaerobicTeValue2: '',
      };
    case 'duration':
      return {
        ...filters,
        durationOp: 'between',
        durationValue: '',
        durationValue2: '',
      };
    case 'distance':
      return {
        ...filters,
        distanceOp: 'between',
        distanceValue: '',
        distanceValue2: '',
      };
  }
}

function ErrorMessage({ children }: { children: ReactNode }) {
  return <p className="error">{children}</p>;
}

/** Shared dynamic query builder for Advanced Search and Performance. */
export function ActivityFilterBuilder({
  basePath,
  gear,
  loading,
  onSearch,
  syncUrl = true,
  initialState,
}: {
  basePath: string;
  gear: readonly GearOption[];
  loading: boolean;
  /** Resolves true when the query succeeded (the builder then syncs the URL). */
  onSearch: (filters: ActivityFilters) => Promise<boolean>;
  /** Set false inside modal pickers that shouldn't rewrite the page URL. */
  syncUrl?: boolean;
  /** Prefilled filters/rows for embedded pickers (defaults to URL state). */
  initialState?: ActivityFilterState;
}) {
  const [initial] = useState<ActivityFilterState>(
    () => initialState ?? readActivityFilters(window.location.search),
  );
  const [filters, setFilters] = useState<ActivityFilters>(initial.filters);
  const [active, setActive] = useState<SearchFilterId[]>(initial.active);
  const [submitting, setSubmitting] = useState(false);
  const searchedInitial = useRef(false);

  const invalid = activityFiltersError(filters);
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
  const available = SEARCH_FILTERS.filter((id) => !active.includes(id));
  const busy = loading || submitting;

  useEffect(() => {
    if (searchedInitial.current) return;
    searchedInitial.current = true;
    void onSearch(initial.filters);
  }, [initial.filters, onSearch]);

  async function submit(
    nextFilters: ActivityFilters,
    nextActive: SearchFilterId[] = active,
  ): Promise<void> {
    if (activityFiltersError(nextFilters)) return;
    setSubmitting(true);
    try {
      const ok = await onSearch(nextFilters);
      if (ok && syncUrl) syncActivityFiltersUrl(basePath, nextFilters, nextActive);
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
    setFilters((prev) => clearFilterValues(prev, id));
  }

  function changeField(oldId: SearchFilterId, newId: SearchFilterId): void {
    if (oldId === newId) return;
    setActive((prev) => prev.map((id) => (id === oldId ? newId : id)));
    setFilters((prev) => clearFilterValues(prev, oldId));
  }

  function add(): void {
    if (available.length === 0) return;
    setActive((prev) => [...prev, available[0]!]);
  }

  function setNumericOp(field: NumericFilter, op: NumericOp): void {
    setFilters((prev) => {
      if (field === 'aerobicTe') {
        return {
          ...prev,
          aerobicTeOp: op,
          ...(op === 'between' ? {} : { aerobicTeValue2: '' }),
        };
      }
      if (field === 'anaerobicTe') {
        return {
          ...prev,
          anaerobicTeOp: op,
          ...(op === 'between' ? {} : { anaerobicTeValue2: '' }),
        };
      }
      if (field === 'duration') {
        return {
          ...prev,
          durationOp: op,
          ...(op === 'between' ? {} : { durationValue2: '' }),
        };
      }
      return {
        ...prev,
        distanceOp: op,
        ...(op === 'between' ? {} : { distanceValue2: '' }),
      };
    });
  }

  function setNumericValue(field: NumericFilter, which: 1 | 2, value: string): void {
    setFilters((prev) => {
      if (field === 'aerobicTe') {
        return which === 1
          ? { ...prev, aerobicTeValue: value }
          : { ...prev, aerobicTeValue2: value };
      }
      if (field === 'anaerobicTe') {
        return which === 1
          ? { ...prev, anaerobicTeValue: value }
          : { ...prev, anaerobicTeValue2: value };
      }
      if (field === 'duration') {
        return which === 1 ? { ...prev, durationValue: value } : { ...prev, durationValue2: value };
      }
      return which === 1 ? { ...prev, distanceValue: value } : { ...prev, distanceValue2: value };
    });
  }

  function run(): void {
    void submit(filters, active);
  }

  function clear(): void {
    const nextActive = [...DEFAULT_ACTIVE_FILTERS];
    setFilters(EMPTY_ACTIVITY_FILTERS);
    setActive(nextActive);
    void submit(EMPTY_ACTIVITY_FILTERS, nextActive);
  }

  function errorFor(id: SearchFilterId): string | null {
    if (id === 'aerobicTe') {
      return trainingEffectError(
        filters.aerobicTeOp,
        filters.aerobicTeValue,
        filters.aerobicTeValue2,
      );
    }
    if (id === 'anaerobicTe') {
      return trainingEffectError(
        filters.anaerobicTeOp,
        filters.anaerobicTeValue,
        filters.anaerobicTeValue2,
      );
    }
    if (id === 'duration') return durationFiltersError(filters);
    if (id === 'distance') return distanceFiltersError(filters);
    return null;
  }

  function operationSelect(id: SearchFilterId): ReactNode {
    const label = FILTER_LABEL[id]();
    if (isNumericFilter(id)) {
      const op =
        id === 'aerobicTe'
          ? filters.aerobicTeOp
          : id === 'anaerobicTe'
            ? filters.anaerobicTeOp
            : id === 'duration'
              ? filters.durationOp
              : filters.distanceOp;
      return (
        <select
          className="filter-op-select"
          value={op}
          onChange={(e) => setNumericOp(id, e.target.value as NumericOp)}
          aria-label={`${t('search.operator')} ${label}`}
        >
          <option value="gte">{'>='}</option>
          <option value="eq">{'=='}</option>
          <option value="lte">{'<='}</option>
          <option value="between">{t('search.opBetween')}</option>
        </select>
      );
    }
    return (
      <select
        className="filter-op-select"
        value={id === 'date' ? 'between' : 'anyOf'}
        onChange={() => undefined}
        aria-label={`${t('search.operator')} ${label}`}
      >
        <option value={id === 'date' ? 'between' : 'anyOf'}>
          {id === 'date' ? t('search.opBetween') : t('search.opAnyOf')}
        </option>
      </select>
    );
  }

  function durationControl(): ReactNode {
    const label = t('detail.duration');
    const input = (which: 1 | 2, current: string, ariaLabel: string) => (
      <input
        type="time"
        className="duration-input"
        step={60}
        value={current}
        onChange={(e) => setNumericValue('duration', which, e.target.value)}
        aria-label={ariaLabel}
      />
    );
    if (filters.durationOp === 'between') {
      return (
        <div className="filter-value-pair">
          {input(1, filters.durationValue, `${t('search.min')} ${label}`)}
          <span className="range-sep">→</span>
          {input(2, filters.durationValue2, `${t('search.max')} ${label}`)}
        </div>
      );
    }
    return <div className="filter-value-pair">{input(1, filters.durationValue, label)}</div>;
  }

  function numericControl(
    field: 'aerobicTe' | 'anaerobicTe' | 'distance',
    op: NumericOp,
    value: string,
    value2: string,
    label: string,
    min: string,
    max: string | undefined,
    step: string,
    unit?: string,
  ): ReactNode {
    const input = (which: 1 | 2, current: string, ariaLabel: string) => (
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => setNumericValue(field, which, e.target.value)}
        placeholder={which === 1 ? t('search.value') : t('search.max')}
        aria-label={ariaLabel}
      />
    );
    if (op === 'between') {
      return (
        <div className="filter-value-pair">
          {input(1, value, `${t('search.min')} ${label}`)}
          {unit && <span className="unit-suffix">{unit}</span>}
          <span className="range-sep">→</span>
          {input(2, value2, `${t('search.max')} ${label}`)}
          {unit && <span className="unit-suffix">{unit}</span>}
        </div>
      );
    }
    return (
      <div className="filter-value-pair">
        {input(1, value, label)}
        {unit && <span className="unit-suffix">{unit}</span>}
      </div>
    );
  }

  function valueControl(id: SearchFilterId): ReactNode {
    switch (id) {
      case 'date':
        return (
          <>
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
          </>
        );
      case 'types':
        return (
          <MultiSelect
            options={TYPE_OPTIONS}
            selected={filters.types}
            placeholder={t('search.anyActivityType')}
            ariaLabel={t('feed.type')}
            onChange={(next) => update('types', next as ActivityType[])}
          />
        );
      case 'gear':
        return (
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
        );
      case 'aerobicBenefit':
        return (
          <MultiSelect
            options={AEROBIC_OPTIONS}
            selected={filters.aerobicBenefits}
            placeholder={t('search.anyAerobicBenefit')}
            ariaLabel={t('detail.aerobicBenefit')}
            onChange={(next) => update('aerobicBenefits', next)}
          />
        );
      case 'anaerobicBenefit':
        return (
          <MultiSelect
            options={ANAEROBIC_OPTIONS}
            selected={filters.anaerobicBenefits}
            placeholder={t('search.anyAnaerobicBenefit')}
            ariaLabel={t('detail.anaerobicBenefit')}
            onChange={(next) => update('anaerobicBenefits', next)}
          />
        );
      case 'trainingStatus':
        return (
          <MultiSelect
            options={STATUS_OPTIONS}
            selected={filters.trainingStatuses}
            placeholder={t('search.anyTrainingStatus')}
            ariaLabel={t('detail.trainingStatus')}
            onChange={(next) => update('trainingStatuses', next)}
          />
        );
      case 'aerobicTe':
        return numericControl(
          'aerobicTe',
          filters.aerobicTeOp,
          filters.aerobicTeValue,
          filters.aerobicTeValue2,
          t('detail.aerobicTe'),
          '0',
          '5',
          '0.1',
        );
      case 'anaerobicTe':
        return numericControl(
          'anaerobicTe',
          filters.anaerobicTeOp,
          filters.anaerobicTeValue,
          filters.anaerobicTeValue2,
          t('detail.anaerobicTe'),
          '0',
          '5',
          '0.1',
        );
      case 'duration':
        return durationControl();
      case 'distance':
        return numericControl(
          'distance',
          filters.distanceOp,
          filters.distanceValue,
          filters.distanceValue2,
          t('feed.distance'),
          '0',
          undefined,
          'any',
          unitLabel(),
        );
    }
  }

  return (
    <div className="card query-builder">
      <div className="query-builder-head">
        <h3>{t('search.builder')}</h3>
        <span className="muted">{t('search.hint')}</span>
      </div>

      {active.map((id, index) => {
        const label = FILTER_LABEL[id]();
        const error = errorFor(id);
        const fieldOptions = [id, ...available];
        return (
          <div key={id} className="filter-condition">
            <div className="filter-condition-main">
              <select
                className="filter-field-select"
                value={id}
                onChange={(e) => changeField(id, e.target.value as SearchFilterId)}
                aria-label={`${t('search.filterField')} ${index + 1}`}
              >
                {fieldOptions.map((option) => (
                  <option key={option} value={option}>
                    {FILTER_LABEL[option]()}
                  </option>
                ))}
              </select>
              {operationSelect(id)}
              <div className={`filter-condition-values${id === 'date' ? ' date-values' : ''}`}>
                {valueControl(id)}
              </div>
              <button
                type="button"
                className="btn ghost small filter-remove"
                aria-label={`${t('search.removeFilter')} ${label}`}
                title={t('search.removeFilter')}
                onClick={() => remove(id)}
              >
                ×
              </button>
            </div>
            {error && <ErrorMessage>{error}</ErrorMessage>}
          </div>
        );
      })}

      {available.length > 0 && (
        <div className="add-filter">
          <button type="button" className="btn ghost" onClick={add}>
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
