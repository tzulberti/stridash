import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/format';
import { t, type MsgKey } from '../lib/i18n/index';

export interface ConnectionRow {
  id: string;
  provider: string;
  providerUserId: string;
  status: string;
  lastSyncedAt: string | null;
}

type SyncLogRow = {
  kind?: string;
  status: string;
  itemsPulled: number;
  itemsCreated: number;
  itemsUpdated: number;
  errorDetail?: unknown;
  startedAt: string;
  finishedAt?: string | null;
};

function failedCount(detail: unknown): number {
  if (!detail || typeof detail !== 'object') return 0;
  const record = detail as { failed?: unknown; failedChunks?: unknown };
  if (Array.isArray(record.failed)) return record.failed.length;
  if (typeof record.failedChunks === 'number') return record.failedChunks;
  return 1;
}

function detailText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null) return 'null';
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

type SyncDetailRow =
  | { kind: 'list'; labelKey: MsgKey; items: string[] }
  | { kind: 'value'; labelKey?: MsgKey; label?: string; value: string }
  | { kind: 'raw'; value: string };

function extractSyncDetails(detail: unknown): SyncDetailRow[] {
  if (detail === null || detail === undefined) return [];
  if (typeof detail !== 'object' || Array.isArray(detail)) {
    const value = detailText(detail);
    return value ? [{ kind: 'raw', value }] : [];
  }
  const record = detail as Record<string, unknown>;
  const rows: SyncDetailRow[] = [];
  const consumed = new Set<string>();
  if (Array.isArray(record.failed)) {
    const items = record.failed.map(detailText).filter((item) => item.length > 0);
    if (items.length) rows.push({ kind: 'list', labelKey: 'conn.syncFailedItems', items });
    consumed.add('failed');
  } else if (typeof record.failed === 'string' && record.failed) {
    rows.push({ kind: 'value', labelKey: 'conn.syncFailedItems', value: record.failed });
    consumed.add('failed');
  }
  if (typeof record.failedChunks === 'number') {
    rows.push({
      kind: 'value',
      labelKey: 'conn.syncFailedChunks',
      value: String(record.failedChunks),
    });
    consumed.add('failedChunks');
  }
  if (record.error !== undefined) {
    rows.push({ kind: 'value', labelKey: 'conn.syncError', value: detailText(record.error) });
    consumed.add('error');
  } else if (record.message !== undefined) {
    rows.push({ kind: 'value', labelKey: 'conn.syncError', value: detailText(record.message) });
    consumed.add('message');
  }
  for (const [key, value] of Object.entries(record)) {
    if (consumed.has(key) || value === undefined || value === null) continue;
    const labelKey: MsgKey | undefined =
      key === 'note'
        ? 'conn.syncNote'
        : key === 'providerDetail'
          ? 'conn.syncProviderDetail'
          : undefined;
    rows.push({ kind: 'value', labelKey, label: key, value: detailText(value) });
  }
  if (rows.length === 0) {
    const raw = detailText(record);
    if (raw && raw !== '{}') rows.push({ kind: 'raw', value: raw });
  }
  return rows;
}

function SyncIssueDetails({ log }: { log: SyncLogRow }) {
  const rows = extractSyncDetails(log.errorDetail);
  const kindLabel = log.kind ? log.kind.replaceAll('_', ' ').toLowerCase() : null;
  return (
    <details className="conn-sync-details">
      <summary>{t('conn.syncDetails')}</summary>
      <div className="conn-sync-detail-body">
        {kindLabel || rows.length > 0 ? (
          <dl className="conn-sync-detail-list">
            {kindLabel && (
              <div className="conn-sync-detail-row">
                <dt>{t('conn.syncKind')}</dt>
                <dd>{kindLabel}</dd>
              </div>
            )}
            {rows.map((row, index) => (
              <div className="conn-sync-detail-row" key={`${row.kind}-${index}`}>
                {row.kind === 'list' ? (
                  <>
                    <dt>{t(row.labelKey)}</dt>
                    <dd>
                      <ul className="conn-sync-failed-list">
                        {row.items.map((item, itemIndex) => (
                          <li key={`${item}-${itemIndex}`}>
                            <code>{item}</code>
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </>
                ) : row.kind === 'value' ? (
                  <>
                    <dt>{row.labelKey ? t(row.labelKey) : row.label}</dt>
                    <dd className="conn-sync-detail-value">{row.value}</dd>
                  </>
                ) : (
                  <>
                    <dt>{t('conn.syncDetails')}</dt>
                    <dd>
                      <pre className="conn-sync-raw">{row.value}</pre>
                    </dd>
                  </>
                )}
              </div>
            ))}
          </dl>
        ) : null}
        {rows.length === 0 && <p className="conn-sync-no-details">{t('conn.syncNoDetails')}</p>}
      </div>
    </details>
  );
}

const PROVIDER_LABEL: Record<string, string> = {
  OMRON: 'Omron',
  IGPSPORT: 'iGPSPORT',
  GARMIN: 'Garmin',
  ZWIFT: 'Zwift',
  STRAVA: 'Strava',
};
type ProviderKey = 'omron' | 'igpsport' | 'garmin' | 'zwift';

type ConnectResponseJson = {
  mfaRequired?: boolean;
  method?: string;
  connection?: { id: string };
};

export function ConnectionsSection(props: {
  conn: ConnectionRow[];
  token: string;
  syncingId: string | null;
  syncConnection: (id: string) => Promise<{ ok: boolean; text: string }>;
  reload: () => void;
  /** OAuth navigation is injectable so DOM tests never touch jsdom's Location. */
  navigate?: (url: string) => void;
}) {
  const {
    conn,
    token,
    syncingId,
    syncConnection,
    reload,
    navigate = (url: string) => window.location.assign(url),
  } = props;
  // add-connection form
  const [provider, setProvider] = useState<ProviderKey>('omron');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState('AR');
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectMsg, setConnectMsg] = useState<string | null>(null);
  const [stravaBusy, setStravaBusy] = useState(false);
  // OAuth returns to /connections?strava=…; show a one-line result banner.
  const oauthResult = new URLSearchParams(window.location.search).get('strava');
  // garmin second factor: the connect call answers 202 when the code step is due
  const [mfa, setMfa] = useState<{ id: string; method: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  // delete confirmation + per-card sync result lines (ok flag kept separately
  // so the "sync failed — " prefix re-translates on a language switch)
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  // Last sync_logs row per connection: surfaces PARTIAL/ERROR even when the
  // failure happened on a scheduler/manual run this browser did not start.
  const [history, setHistory] = useState<Record<string, SyncLogRow>>({});

  useEffect(() => {
    let alive = true;
    if (conn.length === 0) {
      setHistory({});
      return;
    }
    void Promise.all(
      conn.map(async (c) => {
        try {
          const res = await api<{ items?: SyncLogRow[] }>(`/connections/${c.id}/syncs`, { token });
          return [c.id, res.items?.[0]] as const;
        } catch {
          return [c.id, undefined] as const;
        }
      }),
    ).then((rows) => {
      if (!alive) return;
      const next: Record<string, SyncLogRow> = {};
      for (const [id, log] of rows) if (log) next[id] = log;
      setHistory(next);
    });
    return () => {
      alive = false;
    };
  }, [conn, token]);

  async function runSync(id: string): Promise<void> {
    const out = await syncConnection(id);
    setSyncMsg((m) => ({ ...m, [id]: { ok: out.ok, text: out.text } }));
  }

  async function del(id: string): Promise<void> {
    try {
      await api(`/connections/${id}`, { method: 'DELETE', token });
      setConfirmDel(null);
      reload();
    } catch (err) {
      setConnectMsg(String(err).replace(/^Error: /, ''));
    }
  }

  async function connect(): Promise<void> {
    setConnectBusy(true);
    setConnectMsg(null);
    try {
      const body =
        provider === 'omron'
          ? { provider: 'OMRON', identifier, password, country }
          : provider === 'igpsport'
            ? { provider: 'IGPSPORT', username: identifier, password, region: 'intl' }
            : provider === 'zwift'
              ? { provider: 'ZWIFT', username: identifier, password }
              : { provider: 'GARMIN', email: identifier, password };
      const res = await api<ConnectResponseJson>('/connections', { method: 'POST', body, token });
      if (res.mfaRequired) {
        setMfa({ id: res.connection?.id ?? '', method: res.method ?? 'code' });
        setConnectMsg(t('conn.mfaNeeded', { method: res.method ?? t('conn.trustedDevice') }));
        reload(); // the pending connection shows up in the list
        return;
      }
      setIdentifier('');
      setPassword('');
      setMfa(null);
      setConnectMsg(
        t('conn.connected', { provider: PROVIDER_LABEL[provider.toUpperCase()] ?? provider }),
      );
      reload();
    } catch (err) {
      setConnectMsg(String(err).replace(/^Error: /, ''));
    } finally {
      setConnectBusy(false);
    }
  }

  async function connectStrava(): Promise<void> {
    setStravaBusy(true);
    setConnectMsg(null);
    try {
      const res = await api<{ url: string }>('/strava/authorize', { token });
      if (!res.url) throw new Error('Strava authorization URL missing');
      navigate(res.url);
    } catch (err) {
      setConnectMsg(String(err).replace(/^Error: /, ''));
      setStravaBusy(false);
    }
  }

  async function verifyMfa(): Promise<void> {
    if (!mfa) return;
    setConnectBusy(true);
    setConnectMsg(null);
    try {
      await api(`/connections/${mfa.id}/mfa`, { method: 'POST', body: { code: mfaCode }, token });
      setMfa(null);
      setMfaCode('');
      setConnectMsg(t('conn.connected', { provider: 'Garmin' }));
      reload();
    } catch (err) {
      setConnectMsg(String(err).replace(/^Error: /, ''));
    } finally {
      setConnectBusy(false);
    }
  }

  const identifierLabel =
    provider === 'omron'
      ? t('conn.identifierOmron')
      : provider === 'igpsport'
        ? t('conn.identifierIgpsport')
        : provider === 'zwift'
          ? t('conn.identifierZwift')
          : t('conn.identifierGarmin');

  return (
    <section className="connections-page">
      <h2>{t('conn.heading')}</h2>
      <p className="page-hint">{t('conn.hint')}</p>
      {oauthResult === 'connected' ? (
        <p className="conn-msg">{t('conn.connected', { provider: 'Strava' })}</p>
      ) : oauthResult ? (
        <p className="conn-msg err">{t('conn.syncFailedCheck')}</p>
      ) : null}

      <div className="conn-list">
        {conn.map((c) => {
          const busy = syncingId === c.id;
          return (
            <div
              key={c.id}
              className={`conn-card ${c.status.toLowerCase()} ${busy ? 'syncing' : ''}`}
            >
              <div className="conn-head">
                <span className="conn-provider">{PROVIDER_LABEL[c.provider] ?? c.provider}</span>
                <span className="conn-status">{c.status.toLowerCase()}</span>
                {busy && (
                  <span className="conn-spin">
                    <span className="spin">↻</span> {t('conn.syncing')}
                  </span>
                )}
              </div>
              <div className="conn-sub">{c.providerUserId || '—'}</div>
              <div className="conn-sub">
                {t('conn.lastSync', {
                  date: c.lastSyncedAt ? fmtDate(c.lastSyncedAt) : t('conn.never'),
                })}
              </div>
              {history[c.id] && history[c.id]?.status !== 'OK' ? (
                <>
                  <p className="conn-msg err">
                    {t('conn.lastSyncIssue', {
                      status: history[c.id]!.status.toLowerCase(),
                      pulled: history[c.id]!.itemsPulled,
                      failed: failedCount(history[c.id]!.errorDetail),
                    })}
                  </p>
                  <SyncIssueDetails log={history[c.id]!} />
                </>
              ) : null}
              {(() => {
                const msg = syncMsg[c.id];
                return msg ? (
                  <p className={msg.ok ? 'conn-msg' : 'conn-msg err'}>
                    {msg.ok ? '' : t('conn.syncFailed')}
                    {msg.text}
                  </p>
                ) : null;
              })()}
              {c.status === 'ERROR' && <p className="conn-msg err">{t('conn.tokenRejected')}</p>}
              {c.status === 'REVOKED' && <p className="conn-msg err">{t('conn.revoked')}</p>}
              <div className="conn-actions">
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => void runSync(c.id)}
                  disabled={syncingId != null || c.status === 'PENDING' || c.status === 'REVOKED'}
                  title={c.status === 'PENDING' ? t('conn.pendingTitle') : t('conn.syncTitle')}
                >
                  ↻ {t('conn.syncNow')}
                </button>
                <button
                  type="button"
                  className="btn ghost small danger"
                  onClick={() => setConfirmDel(confirmDel === c.id ? null : c.id)}
                  disabled={busy}
                >
                  {t('conn.delete')}
                </button>
              </div>
              {confirmDel === c.id && (
                <div className="conn-confirm">
                  <span>{t('conn.confirmDelete')}</span>
                  <button
                    type="button"
                    className="btn ghost small danger"
                    onClick={() => void del(c.id)}
                  >
                    {t('conn.yesDelete')}
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setConfirmDel(null)}
                  >
                    {t('conn.keep')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {conn.length === 0 && <p className="conn-sub">{t('conn.noLinks')}</p>}
      </div>

      <h2>{t('conn.addHeading')}</h2>
      <div className="strava-connect">
        <button
          type="button"
          className="btn"
          onClick={() => void connectStrava()}
          disabled={stravaBusy}
        >
          Strava · {stravaBusy ? t('conn.connecting') : t('conn.connect')}
        </button>
        <span className="muted">OAuth</span>
      </div>
      <form
        className="conn-form"
        onSubmit={(e) => {
          e.preventDefault();
          void connect();
        }}
      >
        <select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as ProviderKey);
            setMfa(null);
            setConnectMsg(null);
          }}
        >
          <option value="omron">{t('conn.providerOmron')}</option>
          <option value="igpsport">{t('conn.providerIgpsport')}</option>
          <option value="garmin">{t('conn.providerGarmin')}</option>
          <option value="zwift">{t('conn.providerZwift')}</option>
        </select>
        <input
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder={identifierLabel}
          autoComplete="off"
          required
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t('conn.password')}
          autoComplete="off"
          required
        />
        {provider === 'omron' && (
          <label className="conn-field-hint">
            {t('conn.countryHint')}
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value.toUpperCase().slice(0, 2))}
              placeholder="AR"
              size={4}
              maxLength={2}
              required
            />
          </label>
        )}
        <button className="btn" type="submit" disabled={connectBusy}>
          {connectBusy ? t('conn.connecting') : t('conn.connect')}
        </button>
        {mfa && (
          <div className="mfa-row">
            <label>
              {t('conn.mfaCode', { method: mfa.method })}
              <input
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                inputMode="numeric"
                placeholder="123456"
              />
            </label>
            <button
              className="btn"
              type="button"
              onClick={async () => {
                await verifyMfa();
              }}
              disabled={connectBusy || !mfaCode.trim()}
            >
              {t('conn.verify')}
            </button>
          </div>
        )}
        {connectMsg && (
          <p
            className={
              /failed|rejected|invalid|error/i.test(connectMsg) ? 'conn-msg err' : 'conn-msg'
            }
          >
            {connectMsg}
          </p>
        )}
      </form>
    </section>
  );
}
