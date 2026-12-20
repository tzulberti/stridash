import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConnectionsSection, type ConnectionRow } from './ConnectionsSection';
import { setLang } from '../lib/i18n/index';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../lib/api', () => ({ api: apiMock }));

const conns: ConnectionRow[] = [
  {
    id: 'c1',
    provider: 'GARMIN',
    providerUserId: 'rider@example.com',
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-20T08:00:00.000Z',
  },
  {
    id: 'c2',
    provider: 'ZWIFT',
    providerUserId: '',
    status: 'ERROR',
    lastSyncedAt: null,
  },
  {
    id: 'c3',
    provider: 'IGPSPORT',
    providerUserId: 'igps',
    status: 'PENDING',
    lastSyncedAt: null,
  },
];

const baseProps = {
  conn: conns,
  token: 'tok',
  syncingId: null as string | null,
  syncConnection: vi.fn(),
  reload: vi.fn(),
  navigate: vi.fn(),
};

function renderSection(over: Partial<typeof baseProps> = {}) {
  return render(<ConnectionsSection {...baseProps} {...over} />);
}

beforeEach(() => {
  setLang('en');
  baseProps.syncConnection.mockReset();
  baseProps.syncConnection.mockResolvedValue({ ok: true, text: 'queued' });
  baseProps.reload.mockReset();
  baseProps.navigate.mockReset();
  apiMock.mockReset();
  apiMock.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ConnectionsSection', () => {
  it('shows the empty state when no providers are linked', () => {
    renderSection({ conn: [] });
    expect(screen.getByText(/no providers linked yet/)).toBeTruthy();
  });

  it('renders provider cards with status, identity and last-sync lines', () => {
    renderSection();

    expect(screen.getByText('Garmin')).toBeTruthy();
    expect(screen.getByText('rider@example.com')).toBeTruthy();
    expect(screen.getByText('active')).toBeTruthy();
    expect(screen.getByText('error')).toBeTruthy();
    expect(screen.getByText('pending')).toBeTruthy();
    // ERROR card explains reconnecting
    expect(screen.getByText(/reconnect/i)).toBeTruthy();
    expect(screen.getAllByText(/last sync/).length).toBe(3);
  });

  it('surfaces the latest PARTIAL/ERROR sync log on the card', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/connections/c1/syncs') {
        return {
          items: [
            {
              status: 'PARTIAL',
              itemsPulled: 3,
              itemsCreated: 2,
              itemsUpdated: 0,
              errorDetail: { failed: ['r1', 'r2'] },
              startedAt: '2026-11-27T08:00:00.000Z',
            },
          ],
        };
      }
      return { items: [] };
    });
    renderSection();

    expect(await screen.findByText(/last sync partial — 3 pulled, 2 failed/)).toBeTruthy();
  });

  it('shows Garmin partial failure details, including sync type and failed items', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/connections/c1/syncs') {
        return {
          items: [
            {
              kind: 'MEASUREMENTS',
              status: 'PARTIAL',
              itemsPulled: 0,
              itemsCreated: 0,
              itemsUpdated: 0,
              errorDetail: { failed: ['bloodPressure'] },
              startedAt: '2026-12-20T06:53:28.880Z',
            },
          ],
        };
      }
      return { items: [] };
    });
    renderSection();

    expect(await screen.findByText(/last sync partial — 0 pulled, 1 failed/)).toBeTruthy();
    const summary = screen.getByText('view sync details');
    const details = summary.closest('details');
    expect(details).toBeTruthy();
    expect(details!.open).toBe(false);

    fireEvent.click(summary);
    expect(details!.open).toBe(true);
    expect(screen.getByText('sync type')).toBeTruthy();
    expect(screen.getByText('measurements')).toBeTruthy();
    expect(screen.getByText('failed items')).toBeTruthy();
    expect(screen.getByText('bloodPressure')).toBeTruthy();
  });

  it('lists failed activity and gear entries from a Garmin partial sync', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/connections/c1/syncs') {
        return {
          items: [
            {
              kind: 'ACTIVITIES',
              status: 'PARTIAL',
              itemsPulled: 5,
              itemsCreated: 2,
              itemsUpdated: 1,
              errorDetail: { failed: ['page:1', 'gear:list', '1234567890'] },
              startedAt: '2026-12-20T06:53:01.000Z',
            },
          ],
        };
      }
      return { items: [] };
    });
    renderSection();

    expect(await screen.findByText(/last sync partial — 5 pulled, 3 failed/)).toBeTruthy();
    expect(screen.getByText('page:1')).toBeTruthy();
    expect(screen.getByText('gear:list')).toBeTruthy();
    expect(screen.getByText('1234567890')).toBeTruthy();
  });

  it('renders failed chunks, provider errors and unknown detail shapes safely', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/connections/c1/syncs') {
        return {
          items: [
            {
              kind: 'WELLNESS',
              status: 'PARTIAL',
              itemsPulled: 12,
              itemsCreated: 10,
              itemsUpdated: 0,
              errorDetail: { failedChunks: 2 },
              startedAt: '2026-12-20T06:53:20.000Z',
            },
          ],
        };
      }
      if (path === '/connections/c2/syncs') {
        return {
          items: [
            {
              kind: 'ACTIVITIES',
              status: 'ERROR',
              itemsPulled: 0,
              itemsCreated: 0,
              itemsUpdated: 0,
              errorDetail: {
                error: 'token expired',
                providerDetail: { status: 401 },
              },
              startedAt: '2026-12-20T06:53:00.000Z',
            },
          ],
        };
      }
      if (path === '/connections/c3/syncs') {
        return {
          items: [
            {
              status: 'PARTIAL',
              itemsPulled: 0,
              itemsCreated: 0,
              itemsUpdated: 0,
              errorDetail: { custom: { nested: true } },
              startedAt: '2026-12-20T06:53:00.000Z',
            },
          ],
        };
      }
      return { items: [] };
    });
    renderSection();

    expect(await screen.findByText(/last sync partial — 12 pulled, 2 failed/)).toBeTruthy();
    expect(screen.getByText('failed chunks')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('token expired')).toBeTruthy();
    expect(screen.getByText('provider detail')).toBeTruthy();
    expect(screen.getByText(/"status": 401/)).toBeTruthy();
    expect(screen.getByText('custom')).toBeTruthy();
    expect(screen.getByText(/"nested": true/)).toBeTruthy();
  });

  it('shows a fallback when a non-OK sync has no error detail', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/connections/c1/syncs') {
        return {
          items: [
            {
              status: 'ERROR',
              itemsPulled: 0,
              itemsCreated: 0,
              itemsUpdated: 0,
              errorDetail: null,
              startedAt: '2026-12-20T06:53:00.000Z',
            },
          ],
        };
      }
      return { items: [] };
    });
    renderSection();

    expect(await screen.findByText(/last sync error — 0 pulled, 0 failed/)).toBeTruthy();
    expect(screen.getByText('no extra details were recorded for this sync')).toBeTruthy();
  });

  it('runs a sync and renders the result on that card', async () => {
    baseProps.syncConnection.mockResolvedValueOnce({ ok: false, text: 'boom' });
    renderSection();

    fireEvent.click(screen.getAllByRole('button', { name: '↻ sync now' })[0]!);

    await waitFor(() => expect(baseProps.syncConnection).toHaveBeenCalledWith('c1'));
    expect(await screen.findByText(/sync failed — boom/)).toBeTruthy();
  });

  it('disables sync while another sync runs and for pending connections', () => {
    renderSection();
    const buttons = screen.getAllByRole('button', { name: '↻ sync now' }) as HTMLButtonElement[];
    expect(buttons[0]!.disabled).toBe(false);
    expect(buttons[2]!.disabled).toBe(true); // PENDING

    cleanup();
    renderSection({ syncingId: 'c1' });
    const busy = screen.getAllByRole('button', { name: '↻ sync now' }) as HTMLButtonElement[];
    expect(busy[0]!.disabled).toBe(true);
    expect(screen.getByText(/syncing/)).toBeTruthy();
  });

  it('soft-deletes after confirmation and reloads', async () => {
    renderSection();

    fireEvent.click(screen.getAllByRole('button', { name: 'delete' })[0]!);
    expect(screen.getByText(/delete this connection/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'yes, delete' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/connections/c1', { method: 'DELETE', token: 'tok' }),
    );
    expect(baseProps.reload).toHaveBeenCalledTimes(1);
  });

  it('connects Omron with the country and clears the credentials', async () => {
    renderSection();

    fireEvent.change(screen.getByPlaceholderText('Omron email or username'), {
      target: { value: 'scale@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password (verified, never stored in clear)'), {
      target: { value: 'secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('AR'), { target: { value: 'br' } });
    fireEvent.click(screen.getByRole('button', { name: 'connect' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/connections', {
        method: 'POST',
        token: 'tok',
        body: {
          provider: 'OMRON',
          identifier: 'scale@example.com',
          password: 'secret',
          country: 'BR',
        },
      }),
    );
    expect(await screen.findByText(/Omron connected/)).toBeTruthy();
    expect(baseProps.reload).toHaveBeenCalled();
    expect((screen.getByPlaceholderText('Omron email or username') as HTMLInputElement).value).toBe(
      '',
    );
  });

  it('switches provider-specific body fields', async () => {
    renderSection();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'garmin' } });
    expect(screen.getByPlaceholderText('Garmin email')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Garmin email'), {
      target: { value: 'rider@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password (verified, never stored in clear)'), {
      target: { value: 'secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'connect' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/connections', {
        method: 'POST',
        token: 'tok',
        body: { provider: 'GARMIN', email: 'rider@example.com', password: 'secret' },
      }),
    );
  });

  it('starts the Strava OAuth flow and redirects to the consent URL', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/strava/authorize') {
        return { url: 'https://www.strava.com/oauth/authorize?state=s' };
      }
      return { items: [] };
    });
    renderSection();

    fireEvent.click(screen.getByRole('button', { name: /Strava/ }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/strava/authorize', { token: 'tok' }),
    );
    expect(baseProps.navigate).toHaveBeenCalledWith(
      'https://www.strava.com/oauth/authorize?state=s',
    );
  });

  it('shows the OAuth callback banner', () => {
    window.history.replaceState(null, '', '/connections?strava=connected');
    renderSection();
    expect(screen.getByText(/Strava connected/)).toBeTruthy();
    cleanup();

    window.history.replaceState(null, '', '/connections?strava=denied');
    renderSection();
    expect(screen.getByText(/sync failed/)).toBeTruthy();
    window.history.replaceState(null, '', '/');
  });

  it('parks Garmin MFA and verifies the code', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/connections') {
        return { mfaRequired: true, method: 'email', connection: { id: 'c9' } };
      }
      return {};
    });
    renderSection();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'garmin' } });
    fireEvent.change(screen.getByPlaceholderText('Garmin email'), {
      target: { value: 'rider@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password (verified, never stored in clear)'), {
      target: { value: 'secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'connect' }));

    expect(await screen.findByText(/second-factor code/)).toBeTruthy();
    const code = screen.getByPlaceholderText('123456');
    fireEvent.change(code, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'verify' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/connections/c9/mfa', {
        method: 'POST',
        token: 'tok',
        body: { code: '123456' },
      }),
    );
    expect(await screen.findByText(/Garmin connected/)).toBeTruthy();
  });

  it('surfaces connect and delete failures', async () => {
    let connectFails = true;
    apiMock.mockImplementation(
      async (path: string, opts?: { method?: string }): Promise<Record<string, unknown>> => {
        if (path.endsWith('/syncs')) return { items: [] };
        if (path === '/connections' && opts?.method === 'POST' && connectFails) {
          connectFails = false;
          throw new Error('bad credentials');
        }
        if (path.startsWith('/connections/') && opts?.method === 'DELETE') {
          throw new Error('delete failed');
        }
        return {};
      },
    );
    renderSection();
    fireEvent.change(screen.getByPlaceholderText('Omron email or username'), {
      target: { value: 'scale@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password (verified, never stored in clear)'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'connect' }));
    expect(await screen.findByText('bad credentials')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'delete' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'yes, delete' }));
    expect(await screen.findByText('delete failed')).toBeTruthy();
  });
});
