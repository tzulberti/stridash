import { useCallback, useEffect, useState } from 'react';
import type { Activity, FitnessAgeReading, Measurement, Vo2MaxReading } from '@stridash/types';
import { api } from '../lib/api';
import type { ConnectionRow } from '../components/ConnectionsSection';
import type { DailyWellnessRow, GearSummary, SleepRow } from '../components/DashboardView';

/**
 * Loads everything the dashboard/connections pages need. Pagination is
 * intentional: activities walk the 100-row cursor (max 50 pages) and the
 * date-keyed sleep/wellness feeds walk backwards 200 rows at a time.
 *
 * 401/Unauthorized clears the session via `onUnauthorized`; other failures
 * stay visible in `error` without unmounting the loaded data.
 */
export function useDashboardData(token: string | null, onUnauthorized: () => void) {
  const [connections, setConnections] = useState<ConnectionRow[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [sleep, setSleep] = useState<SleepRow[]>([]);
  const [wellness, setWellness] = useState<DailyWellnessRow[]>([]);
  const [gear, setGear] = useState<GearSummary[]>([]);
  const [vo2max, setVo2max] = useState<Vo2MaxReading[]>([]);
  const [fitnessAge, setFitnessAge] = useState<FitnessAgeReading[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (tok: string) => {
      setLoading(true);
      setError(null);
      try {
        // measurements newest-first already; charts want oldest-first
        const [conns, meas, gearRes] = await Promise.all([
          api<{ items: ConnectionRow[] }>('/connections', { token: tok }),
          api<{ items: Measurement[] }>('/measurements', { token: tok, body: undefined }),
          api<{ items: GearSummary[] }>('/gear', { token: tok }).catch(() => ({ items: [] })),
        ]);
        setConnections(conns.items);
        setMeasurements(meas.items);
        setGear(gearRes.items ?? []);

        // activities paginate server-side (max 100/page, cursor) — pull all
        // pages so the feed and the stat card cover the full history
        const acts: Activity[] = [];
        let cursor: string | undefined;
        for (let page = 0; page < 50; page++) {
          const r = await api<{ items: Activity[]; nextCursor: string | null }>('/activities', {
            token: tok,
            query: { limit: '100', ...(cursor ? { cursor } : {}) },
          });
          acts.push(...r.items);
          if (!r.nextCursor) break;
          cursor = r.nextCursor;
        }
        setActivities(acts);

        // sleep + daily wellness: newest-first pages of 200, walk back with
        // the `to` date filter (rows keyed by calendar date)
        const fetchDateKeyedAll = async <T extends { dateKey: string }>(
          path: string,
        ): Promise<T[]> => {
          const out: T[] = [];
          let to: string | undefined;
          for (let page = 0; page < 30; page++) {
            const r = await api<{ items: T[] }>(path, {
              token: tok,
              query: { limit: '200', ...(to ? { to } : {}) },
            });
            if (r.items.length === 0) break;
            const last = r.items[r.items.length - 1];
            if (!last) break;
            out.push(...r.items);
            const oldest = new Date(`${last.dateKey}T00:00:00.000Z`);
            to = new Date(oldest.getTime() - 86_400_000).toISOString().slice(0, 10);
          }
          return out.reverse(); // charts want oldest-first
        };
        const [sRows, wRows, fRows, vRes] = await Promise.all([
          fetchDateKeyedAll<SleepRow>('/sleeps'),
          fetchDateKeyedAll<DailyWellnessRow>('/wellness'),
          fetchDateKeyedAll<FitnessAgeReading>('/fitness-age'),
          api<{ items: Vo2MaxReading[] }>('/vo2max', {
            token: tok,
            query: { limit: '2000' },
          }),
        ]);
        const vRows = [...(vRes.items ?? [])].sort(
          (a, b) => a.dateKey.localeCompare(b.dateKey) || a.sport.localeCompare(b.sport),
        );
        setSleep(sRows);
        setWellness(wRows);
        setVo2max(vRows);
        setFitnessAge(fRows);
      } catch (e) {
        setError(String(e));
        if (String(e).includes('401') || String(e).includes('Unauthorized')) {
          onUnauthorized();
        }
      } finally {
        setLoading(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    if (token) void load(token);
  }, [token, load]);

  return {
    connections,
    measurements,
    activities,
    sleep,
    wellness,
    gear,
    vo2max,
    fitnessAge,
    error,
    setError,
    loading,
    load,
  };
}
