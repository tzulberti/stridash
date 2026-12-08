import { useEffect, useState } from 'react';
import type { ActivityShare } from '@stridash/types';
import { api } from '../lib/api';
import { fmtDate, fmtKm } from '../lib/format';
import { t } from '../lib/i18n/index';

interface ShareListItem extends ActivityShare {
  activity: {
    id: string;
    headline: string;
    startTime: string;
    distanceM: number | null;
    durationS: number;
  };
}

/** Settings card listing and revoking public activity links. */
export function SharedActivityLinks({ token }: { token: string }) {
  const [items, setItems] = useState<ShareListItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ items: ShareListItem[] }>('/shares', { token })
      .then((r) => {
        if (alive) setItems(r.items);
      })
      .catch((e) => {
        if (alive) setError(String(e).replace(/^Error: /, ''));
      });
    return () => {
      alive = false;
    };
  }, [token]);

  async function copy(item: ShareListItem): Promise<void> {
    try {
      await navigator.clipboard.writeText(new URL(item.path, window.location.origin).toString());
      setMessage(t('detail.linkCopied'));
    } catch {
      setMessage(t('detail.copyFailed'));
    }
  }

  async function revoke(item: ShareListItem): Promise<void> {
    setBusy(item.id);
    setError(null);
    try {
      await api(`/shares/${item.id}`, { method: 'DELETE', token });
      setItems((current) => current?.filter((row) => row.id !== item.id) ?? []);
      setMessage(t('detail.shareRevoked'));
    } catch (e) {
      setError(String(e).replace(/^Error: /, ''));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="card settings-card">
      <h3>{t('settings.publicLinks')}</h3>
      <p className="muted">{t('settings.publicLinksHint')}</p>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="muted">{message}</p> : null}
      {items === null && !error ? <p className="muted">{t('common.loading')}</p> : null}
      {items !== null && items.length === 0 ? (
        <p className="empty">{t('settings.noPublicLinks')}</p>
      ) : null}
      {items !== null && items.length > 0 ? (
        <div className="share-list">
          {items.map((item) => (
            <div className="share-list-row" key={item.id}>
              <div className="share-list-main">
                <strong>{item.activity.headline}</strong>
                <span className="muted">
                  {fmtDate(item.activity.startTime)}
                  {item.activity.distanceM != null ? ` · ${fmtKm(item.activity.distanceM)}` : ''}
                </span>
              </div>
              <div className="share-list-actions">
                <button type="button" className="btn ghost small" onClick={() => void copy(item)}>
                  {t('detail.copyLink')}
                </button>
                <button
                  type="button"
                  className="btn ghost small danger-text"
                  disabled={busy === item.id}
                  onClick={() => void revoke(item)}
                >
                  {t('settings.revokeLink')}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
