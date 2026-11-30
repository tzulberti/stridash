import { useCallback, useState } from 'react';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n/index';
import type { ActivityDetailRow } from './types';

/** The activity page's "Re-sync from provider" action. */
export function useActivityResync({
  id,
  token,
  act,
  preview,
  refresh,
}: {
  id: string;
  token: string;
  act: ActivityDetailRow | null;
  preview: ActivityDetailRow | null;
  refresh: () => Promise<void>;
}) {
  const canResync = (act?.providers ?? preview?.providers ?? []).some((p) =>
    ['GARMIN', 'ZWIFT', 'IGPSPORT'].includes(p),
  );
  const [resyncing, setResyncing] = useState(false);
  const [resyncMsg, setResyncMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const resyncActivity = useCallback(async (): Promise<void> => {
    if (resyncing) return;
    setResyncing(true);
    setResyncMsg(null);
    try {
      const r = await api<{ results: Array<{ provider: string; status: string; error?: string }> }>(
        `/activities/${id}/resync`,
        { method: 'POST', token },
      );
      const failed = r.results.filter((x) => x.status !== 'ok');
      if (failed.length) {
        setResyncMsg({
          ok: false,
          text: `${t('detail.resyncFail')}: ${failed
            .map((f) => `${f.provider}${f.error ? ` — ${f.error}` : ''}`)
            .join('; ')}`,
        });
      } else {
        setResyncMsg({
          ok: true,
          text: t('detail.resyncDone', { provider: r.results.map((x) => x.provider).join(', ') }),
        });
      }
      await refresh();
    } catch (e) {
      setResyncMsg({ ok: false, text: String(e) });
    } finally {
      setResyncing(false);
    }
  }, [id, token, resyncing, refresh]);

  return { canResync, resyncing, resyncMsg, resyncActivity };
}
