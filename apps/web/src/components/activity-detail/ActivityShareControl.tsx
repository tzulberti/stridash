import { useEffect, useState } from 'react';
import type { ActivityShare } from '@stridash/types';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n/index';

function publicUrl(share: ActivityShare): string {
  return new URL(share.path, window.location.origin).toString();
}

/** Owner-only controls for the activity's revocable public link. */
export function ActivityShareControl({ id, token }: { id: string; token: string }) {
  const [share, setShare] = useState<ActivityShare | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setShare(undefined);
    setMessage(null);
    api<{ share: ActivityShare | null }>(`/activities/${id}/share`, { token })
      .then((r) => {
        if (alive) setShare(r.share);
      })
      .catch(() => {
        if (alive) setShare(null);
      });
    return () => {
      alive = false;
    };
  }, [id, token]);

  async function create(): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ share: ActivityShare }>(`/activities/${id}/share`, {
        method: 'POST',
        token,
      });
      setShare(r.share);
      setMessage(t('detail.shareReady'));
    } catch (e) {
      setMessage(String(e).replace(/^Error: /, ''));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      await api(`/activities/${id}/share`, { method: 'DELETE', token });
      setShare(null);
      setMessage(t('detail.shareRevoked'));
    } catch (e) {
      setMessage(String(e).replace(/^Error: /, ''));
    } finally {
      setBusy(false);
    }
  }

  async function copy(): Promise<void> {
    if (!share) return;
    try {
      await navigator.clipboard.writeText(publicUrl(share));
      setMessage(t('detail.linkCopied'));
    } catch {
      setMessage(t('detail.copyFailed'));
    }
  }

  if (share === undefined) return null;
  return (
    <section className="share-section">
      <h3>{t('detail.share')}</h3>
      {share ? (
        <>
          <div className="share-link-row">
            <input
              readOnly
              value={publicUrl(share)}
              aria-label={t('detail.publicLink')}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className="btn small" onClick={() => void copy()}>
              {t('detail.copyLink')}
            </button>
            <button
              type="button"
              className="btn ghost small"
              disabled={busy}
              onClick={() => void revoke()}
            >
              {t('detail.stopSharing')}
            </button>
          </div>
          <p className="conn-sub">{t('detail.shareHint')}</p>
        </>
      ) : (
        <>
          <button
            type="button"
            className="btn ghost small"
            disabled={busy}
            onClick={() => void create()}
          >
            {t('detail.shareCreate')}
          </button>
          <p className="conn-sub">{t('detail.shareHint')}</p>
        </>
      )}
      {message ? <p className="muted share-msg">{message}</p> : null}
    </section>
  );
}
