import { useEffect, useMemo, useState } from 'react';
import type { ChartChannelConfig, ChartProvider } from '@stridash/types';
import { api } from '../../lib/api';
import {
  fmtDeltaSecs,
  fmtKm,
  fmtMin,
  fmtPace,
  fmtSpeed,
  numDelta,
  pctDelta,
} from '../../lib/format';
import type { MsgKey } from '../../lib/i18n/index';
import { buildKmSplits, COMPARE_A, COMPARE_B, type KmSplit, type Point } from '../../lib/chart';
import { orderedChannels } from '../../lib/chart-config';
import type { ActivityDetailRow, ActivitySeriesRow, SimilarRow } from './types';

export function useActivityComparison({
  id,
  token,
  act,
  rows,
  splits,
  chartChannels,
}: {
  id: string;
  token: string;
  act: ActivityDetailRow | null;
  rows: ActivitySeriesRow[] | null;
  splits: KmSplit[] | null;
  chartChannels: Partial<Record<ChartProvider, ChartChannelConfig[]>>;
}) {
  const [similar, setSimilar] = useState<SimilarRow[] | null>(null);
  const [compareId, setCompareId] = useState('');
  const [compareAct, setCompareAct] = useState<
    (ActivityDetailRow & { series: ActivitySeriesRow[] }) | null
  >(null);

  // candidates refresh with the activity; picking one resets the old compare
  useEffect(() => {
    let alive = true;
    setSimilar(null);
    setCompareId('');
    setCompareAct(null);
    api<{ items: SimilarRow[] }>(`/activities/${id}/similar`, { token })
      .then((r) => {
        if (alive) setSimilar(r.items);
      })
      .catch(() => {
        if (alive) setSimilar([]);
      });
    return () => {
      alive = false;
    };
  }, [id, token]);

  useEffect(() => {
    if (!compareId) {
      setCompareAct(null);
      return;
    }
    let alive = true;
    setCompareAct(null);
    api<{ items: Array<ActivityDetailRow & { series: ActivitySeriesRow[] }> }>(
      `/activities/${compareId}`,
      { token },
    )
      .then((r) => {
        if (alive) setCompareAct(r.items[0] ?? null);
      })
      .catch(() => {
        if (alive) setCompareAct(null);
      });
    return () => {
      alive = false;
    };
  }, [compareId, token]);

  /** side-by-side stat rows: only metrics at least one side reports */
  const compareRows = useMemo(() => {
    const b = compareAct;
    if (!act || !b) return [];
    type Row = { key: string; label: MsgKey; av: string; bv: string; delta: string | null };
    const out: Row[] = [];
    const push = (
      key: string,
      label: MsgKey,
      av: number | null | undefined,
      bv: number | null | undefined,
      fmt: (v: number) => string,
      deltaOf: (x: number | null, y: number | null) => string | null,
    ): void => {
      if (av == null && bv == null) return;
      out.push({
        key,
        label,
        av: av == null ? '—' : fmt(av),
        bv: bv == null ? '—' : fmt(bv),
        delta: deltaOf(av ?? null, bv ?? null),
      });
    };
    const bpm = (v: number): string => `${Math.round(v)}`;
    const watts = (v: number): string => `${Math.round(v)} W`;
    push('distance', 'detail.distanceC', act.distanceM, b.distanceM, fmtKm, pctDelta);
    push('duration', 'detail.duration', act.durationS, b.durationS, fmtMin, fmtDeltaSecs);
    push('moving', 'detail.moving', act.movingTimeS, b.movingTimeS, fmtMin, fmtDeltaSecs);
    push('avgSpeed', 'compare.avgSpeed', act.avgSpeedMs, b.avgSpeedMs, fmtSpeed, pctDelta);
    push('maxSpeed', 'compare.maxSpeed', act.maxSpeedMs, b.maxSpeedMs, fmtSpeed, pctDelta);
    push('avgHr', 'split.avgHr', act.avgHr, b.avgHr, bpm, pctDelta);
    push('maxHr', 'split.maxHr', act.maxHr, b.maxHr, bpm, pctDelta);
    push('avgPower', 'compare.avgPower', act.avgPowerW, b.avgPowerW, watts, pctDelta);
    push('maxPower', 'compare.maxPower', act.maxPowerW, b.maxPowerW, watts, pctDelta);
    push('np', 'detail.np', act.normalizedPowerW, b.normalizedPowerW, watts, pctDelta);
    push(
      'sweat',
      'detail.sweat',
      act.sweatLossMl,
      b.sweatLossMl,
      (v) => `${Math.round(v)} mL`,
      pctDelta,
    );
    push(
      'aerobicTe',
      'detail.aerobicTe',
      act.aerobicTe,
      b.aerobicTe,
      (v) => v.toFixed(1),
      pctDelta,
    );
    push(
      'anaerobicTe',
      'detail.anaerobicTe',
      act.anaerobicTe,
      b.anaerobicTe,
      (v) => v.toFixed(1),
      pctDelta,
    );
    push('vo2max', 'detail.vo2max', act.vo2max, b.vo2max, (v) => v.toFixed(1), pctDelta);
    push(
      'recovery',
      'detail.recovery',
      act.recoveryMinutes,
      b.recoveryMinutes,
      (v) => `${(v / 60).toFixed(1)} h`,
      pctDelta,
    );
    push('calories', 'detail.calories', act.caloriesKcal, b.caloriesKcal, bpm, pctDelta);
    push('ascent', 'detail.ascent', act.totalAscentM, b.totalAscentM, bpm, pctDelta);
    return out;
  }, [act, compareAct]);

  /** overlaid charts for channels BOTH sides recorded; distance x-axis only
   * when both series carry a full distance stream (else elapsed time) */
  const compareCharts = useMemo(() => {
    const sa = rows?.[0]?.series;
    const sb = compareAct?.series?.[0]?.series;
    if (!sa || !sb)
      return {
        xMode: 'time' as const,
        charts: [] as Array<{
          key: string;
          titleKey: MsgKey;
          pointsA: Point[];
          pointsB: Point[];
          unit: string;
        }>,
      };
    const aligned = (s: ActivitySeriesRow['series']): boolean =>
      (s.distanceM?.length ?? 0) >= 2 && s.distanceM?.length === s.timeMs?.length;
    const xMode = aligned(sa) && aligned(sb) ? ('distance' as const) : ('time' as const);
    const pts = (s: ActivitySeriesRow['series'], vals: number[]): Point[] =>
      vals.map((v, i) => ({
        x: (xMode === 'distance' ? s.distanceM?.[i] : s.timeMs?.[i]) ?? i,
        y: v,
      }));
    const charts: Array<{
      key: string;
      titleKey: MsgKey;
      pointsA: Point[];
      pointsB: Point[];
      unit: string;
    }> = [];
    for (const [key, titleKey, , unit] of orderedChannels(rows?.[0]?.provider, chartChannels)) {
      const va = (sa as Record<string, number[] | undefined>)[key];
      const vb = (sb as Record<string, number[] | undefined>)[key];
      if (!va || !vb || va.length < 2 || vb.length < 2) continue;
      charts.push({ key, titleKey, pointsA: pts(sa, va), pointsB: pts(sb, vb), unit });
    }
    return { xMode, charts };
  }, [rows, compareAct, chartChannels]);

  /** short identities for the compare tooltip lines; when both activities
   * share a headline (the same ride delivered by two providers) the name
   * alone can't tell them apart, so tag each with its series provider */
  const cmpNames = useMemo(() => {
    if (!compareAct) return null;
    const trunc = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}…` : s);
    const provA = rows?.[0]?.provider;
    const provB = compareAct.series?.[0]?.provider;
    const same = act?.headline === compareAct.headline;
    return {
      a: same
        ? `${trunc(act?.headline ?? '', 14)} (${provA ?? 'A'})`
        : trunc(act?.headline ?? '', 24),
      b: same
        ? `${trunc(compareAct.headline, 14)} (${provB ?? 'B'})`
        : trunc(compareAct.headline, 24),
      provA,
      provB,
      same,
    };
  }, [act, compareAct, rows]);

  /** the compared activity's per-unit splits — same builder, same display
   * unit as the base activity's table */
  const compareSplits = useMemo(() => {
    const s = compareAct?.series?.[0]?.series;
    if (!s) return null;
    return buildKmSplits(s);
  }, [compareAct]);

  /** paired split rows: same unit index on both activities (1, 2, 3…, plus
   * the tail row only when both activities have one) */
  const compareSplitRows = useMemo(() => {
    if (!splits || !compareSplits) return [];
    const byKm = new Map(compareSplits.map((r) => [r.km, r]));
    return splits
      .filter((r) => byKm.has(r.km))
      .map((r) => ({ a: r, b: byKm.get(r.km) as KmSplit }));
  }, [splits, compareSplits]);

  /** compare-splits column groups: a metric shows up only when at least one
   * paired row has the value on BOTH sides — otherwise the A/B columns are
   * just dashes and the Δ column is noise */
  const compareSplitGroups = useMemo(() => {
    const paired = compareSplitRows;
    if (paired.length === 0) return [];
    const both = (pick: (r: KmSplit) => number | null): boolean =>
      paired.some(({ a, b }) => pick(a) != null && pick(b) != null);
    type Group = {
      key: string;
      labelKey: MsgKey;
      cell: (r: KmSplit) => string | null;
      delta: (a: KmSplit, b: KmSplit) => string | null;
    };
    const groups: Group[] = [];
    if (both((r) => r.paceSec))
      groups.push({
        key: 'pace',
        labelKey: 'split.pace',
        cell: (r) => fmtPace(r.paceSec),
        // signed seconds per unit — the tangible number for runners
        delta: (a, b) => fmtDeltaSecs(a.paceSec, b.paceSec),
      });
    if (both((r) => r.avgHr))
      groups.push({
        key: 'hr',
        labelKey: 'split.avgHr',
        cell: (r) => (r.avgHr != null ? `${Math.round(r.avgHr)} bpm` : null),
        delta: (a, b) => pctDelta(a.avgHr, b.avgHr),
      });
    if (both((r) => r.maxHr))
      groups.push({
        key: 'hrm',
        labelKey: 'split.maxHr',
        cell: (r) => (r.maxHr != null ? `${Math.round(r.maxHr)} bpm` : null),
        delta: (a, b) => pctDelta(a.maxHr, b.maxHr),
      });
    if (both((r) => r.avgPowerW))
      groups.push({
        key: 'pw',
        labelKey: 'split.power',
        cell: (r) => (r.avgPowerW != null ? `${Math.round(r.avgPowerW)} W` : null),
        delta: (a, b) => pctDelta(a.avgPowerW, b.avgPowerW),
      });
    if (both((r) => r.elevM))
      groups.push({
        key: 'el',
        labelKey: 'split.elev',
        cell: (r) => (r.elevM != null ? `${Math.round(r.elevM)} m` : null),
        // meters climbed — absolute steps, not percent
        delta: (a, b) => numDelta(a.elevM, b.elevM, ' m'),
      });
    return groups;
  }, [compareSplitRows]);

  return {
    similar,
    compareId,
    setCompareId,
    compareAct,
    compareRows,
    compareCharts,
    cmpNames,
    compareSplitRows,
    compareSplitGroups,
    colors: { a: COMPARE_A, b: COMPARE_B },
  };
}
