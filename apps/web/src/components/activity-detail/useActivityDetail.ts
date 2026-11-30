import { useCallback, useEffect, useState } from 'react';
import type { ActivityWeather } from '@stridash/types';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n/index';
import type { ActivityDetailRow, ActivityDetailResponse, ActivitySeriesRow } from './types';

/**
 * Loads the detail row + streams and lazily fetches cached weather.
 * `refresh` is used by the provider re-sync action after a successful run.
 */
export function useActivityDetail({
  id,
  token,
  preview,
}: {
  id: string;
  token: string;
  preview: ActivityDetailRow | null;
}) {
  const [act, setAct] = useState<ActivityDetailRow | null>(preview);
  const [rows, setRows] = useState<ActivitySeriesRow[] | null>(null);
  const [weather, setWeather] = useState<ActivityWeather | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setError(null);
    setAct(preview);
    api<ActivityDetailResponse>(`/activities/${id}`, { token })
      .then((r) => {
        if (!alive) return;
        const item = r.items[0];
        if (!item) {
          setError(t('detail.notFound'));
          return;
        }
        setAct(item);
        setRows(item.series);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, [id, token, preview]);

  // Weather is fetched lazily and cached server-side; activities without GPS
  // return an empty sample list, which simply hides the section.
  useEffect(() => {
    let alive = true;
    setWeather(null);
    api<ActivityWeather>(`/activities/${id}/weather`, { token })
      .then((w) => {
        if (alive) setWeather(w);
      })
      .catch(() => {
        if (alive) setWeather(null);
      });
    return () => {
      alive = false;
    };
  }, [id, token]);

  /** Re-read the freshly written row without resetting the visible shell. */
  const refresh = useCallback(async (): Promise<void> => {
    const fresh = await api<ActivityDetailResponse>(`/activities/${id}`, { token });
    const item = fresh.items[0];
    if (item) {
      setAct(item);
      setRows(item.series);
    }
  }, [id, token]);

  return { act, rows, weather, error, refresh };
}
