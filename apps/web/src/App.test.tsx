import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import { setLang } from './lib/i18n/index';
import { setLocale, setUnit } from './lib/format';

const {
  apiMock,
  readToken,
  saveTokens,
  clearTokens,
  storedRefreshToken,
  setTokenListener,
  tryRefresh,
} = vi.hoisted(() => ({
  apiMock: vi.fn(),
  readToken: vi.fn(),
  saveTokens: vi.fn(),
  clearTokens: vi.fn(),
  storedRefreshToken: vi.fn(),
  setTokenListener: vi.fn(),
  tryRefresh: vi.fn(),
}));

vi.mock('./lib/api', () => ({ api: apiMock, setTokenListener, tryRefresh }));
vi.mock('./lib/token-storage', () => ({
  readToken,
  saveTokens,
  clearTokens,
  storedRefreshToken,
}));

const fixtureDay = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);

const measurement = {
  measuredAt: `${fixtureDay}T07:00:00.000Z`,
  weightKg: 82.5,
  bodyFatPct: 18.2,
  visceralFatLevel: 7,
  skeletalMuscleMassKg: 36.4,
};

const activity = {
  id: 'a1',
  headline: 'Morning Ride',
  type: 'RIDE',
  startTime: `${fixtureDay}T08:00:00.000Z`,
  durationS: 3_600,
  distanceM: 30_000,
  avgSpeedMs: 8.33,
  avgHr: 140,
  avgPowerW: 200,
  providers: ['GARMIN'],
};

const sleepRow = {
  dateKey: fixtureDay,
  startAt: null,
  endAt: null,
  totalSleepS: 28_800,
  deepS: 7_000,
  lightS: 14_000,
  remS: 7_800,
  awakeS: 0,
  napS: null,
  awakeCount: 1,
  avgSleepStress: 20,
  avgHr: 55,
  avgRespiration: 14,
  restingHr: 50,
  hrvStatus: 'balanced',
  hrvAvg: 60,
  bodyBatteryChange: 40,
  sleepNeedMin: 480,
  sleepScore: 85,
};

const wellnessRow = {
  dateKey: fixtureDay,
  steps: 10_000,
  stepsGoal: 8_000,
  distanceM: 8_000,
  floorsAsc: 12,
  floorsDesc: 10,
  activeCal: 500,
  restingCal: 1_500,
  totalCal: 2_000,
  hrMin: 45,
  hrMax: 160,
  restingHr: 52,
  moderateMin: 20,
  vigorousMin: 10,
  intensityGoal: 150,
  stressAvg: 30,
  stressMax: 80,
  batteryMin: 20,
  batteryMax: 90,
  batteryLatest: 70,
};

function mockApi() {
  apiMock.mockImplementation(async (path: string, opts?: { query?: Record<string, string> }) => {
    if (path === '/me') return { email: 'alice@example.com', preferences: {} };
    if (path === '/connections') return { items: [] };
    if (path === '/measurements') return { items: [measurement] };
    if (path === '/gear') return { items: [] };
    if (path === '/shares') return { items: [] };
    if (path === '/activities') return { items: [activity], nextCursor: null };
    if (path === '/activities/query')
      return {
        items: [activity],
        nextCursor: null,
        summary: [{ type: 'RUN', count: 1, distanceM: 5_050, durationS: 1_800 }],
        distancePoints: [
          {
            id: 'a1',
            headline: 'Morning run',
            type: 'RUN',
            startTime: '2026-12-01T08:00:00.000Z',
            distanceM: 5_050,
            durationS: 1_800,
          },
        ],
        benefitCounts: {
          aerobic: [{ code: 'IMPROVING_AEROBIC_BASE_8', count: 3 }],
          anaerobic: [{ code: 'NO_ANAEROBIC_BENEFIT_0', count: 2 }],
        },
        trainingStatusCounts: [{ status: 'MAINTAINING_2', count: 5 }],
        performancePoints: [
          {
            type: 'RIDE',
            startTime: '2026-12-01T08:00:00.000Z',
            aerobicTeMessage: 'IMPROVING_AEROBIC_BASE_8',
            anaerobicTeMessage: 'NO_ANAEROBIC_BENEFIT_0',
            trainingStatus: 'MAINTAINING_2',
          },
        ],
      };
    if (path === '/sleeps') return { items: opts?.query?.to ? [] : [sleepRow] };
    if (path === '/wellness') return { items: opts?.query?.to ? [] : [wellnessRow] };
    if (path === '/vo2max') return { items: [] };
    if (path === '/fitness-age') return { items: opts?.query?.to ? [] : [] };
    if (path === '/auth/login') return { accessToken: 'at', refreshToken: 'rt' };
    if (path === '/auth/register') return { accessToken: 'at', refreshToken: 'rt' };
    return {};
  });
}

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
  localStorage.clear();
  readToken.mockReset();
  readToken.mockReturnValue(null);
  saveTokens.mockReset();
  clearTokens.mockReset();
  storedRefreshToken.mockReset();
  storedRefreshToken.mockReturnValue(null);
  setTokenListener.mockReset();
  tryRefresh.mockReset();
  tryRefresh.mockResolvedValue(false);
  apiMock.mockReset();
  mockApi();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('App auth flow', () => {
  it('restores an HttpOnly cookie session on boot', async () => {
    tryRefresh.mockImplementation(async () => {
      const listener = setTokenListener.mock.calls[0]?.[0] as ((token: string) => void) | undefined;
      listener?.('restored-token');
      return true;
    });
    render(<App />);

    expect(await screen.findByText('Latest weight')).toBeTruthy();
    expect(tryRefresh).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith('/connections', { token: 'restored-token' });
  });

  it('shows the login form and enters the dashboard after signing in', async () => {
    render(<App />);
    expect(await screen.findByText('One dashboard for every stride.')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('email'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Latest weight')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'secret', remember: true },
    });
  });

  it('shows a login failure and stays on the form', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/auth/login') throw new Error('bad credentials');
      return {};
    });
    render(<App />);
    await screen.findByText('One dashboard for every stride.');

    fireEvent.change(screen.getByPlaceholderText('email'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/bad credentials/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
  });

  it('registers a new account and lands on the connections onboarding page', async () => {
    render(<App />);
    await screen.findByText('One dashboard for every stride.');
    fireEvent.click(screen.getByRole('button', { name: 'Need an account? Create one' }));

    fireEvent.change(screen.getByPlaceholderText('display name'), {
      target: { value: 'Alice' },
    });
    fireEvent.change(screen.getByPlaceholderText('email'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('password'), {
      target: { value: 'long-enough-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));

    expect(apiMock).toHaveBeenCalledWith('/auth/register', {
      method: 'POST',
      body: {
        email: 'new@example.com',
        password: 'long-enough-password',
        displayName: 'Alice',
        remember: true,
      },
    });
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeTruthy();
  });

  it('boots from a stored token, loads the dashboard and signs out', async () => {
    readToken.mockReturnValue('tok');
    render(<App />);

    expect(await screen.findByText('Latest weight')).toBeTruthy();
    expect(screen.getByText('82.5 kg')).toBeTruthy();
    expect(screen.getByText('10,000')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/connections', { token: 'tok' });
    expect(apiMock).toHaveBeenCalledWith('/activities', {
      token: 'tok',
      query: { limit: '100' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));

    expect(clearTokens).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('One dashboard for every stride.')).toBeTruthy();
  });

  it('opens advanced search from a deep link and applies URL filters', async () => {
    readToken.mockReturnValue('tok');
    window.history.replaceState(null, '', '/search?types=RUN&show=types');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Advanced search' })).toBeTruthy();
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: { limit: 100, types: ['RUN'] },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    expect(screen.getByRole('link', { name: 'Advanced search' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('opens the performance page from the hamburger menu', async () => {
    readToken.mockReturnValue('tok');
    render(<App />);
    await screen.findByText('Latest weight');

    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    fireEvent.click(screen.getByRole('link', { name: 'Performance' }));

    expect(await screen.findByRole('heading', { name: 'Performance' })).toBeTruthy();
    expect(await screen.findByText('Training benefits')).toBeTruthy();
    expect(screen.getAllByText('Maintaining').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Benefits by date' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    expect(screen.getByRole('link', { name: 'Performance' }).getAttribute('aria-current')).toBe(
      'page',
    );
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: {
        limit: 1,
        from: `${yearStart}T00:00:00.000Z`,
        to: `${today}T23:59:59.999Z`,
      },
    });
  });

  it('drills from a Performance distance bucket into filtered Advanced Search', async () => {
    readToken.mockReturnValue('tok');
    window.history.replaceState(null, '', '/performance');
    render(<App />);

    const summaryHeading = await screen.findByRole('heading', { name: 'Summary by type' });
    const summaryCard = summaryHeading.closest('.search-summary') as HTMLElement;
    fireEvent.click(within(summaryCard).getByRole('button', { name: /run/i }));
    fireEvent.click(screen.getByRole('button', { name: /^5 km/i }));

    expect(await screen.findByRole('heading', { name: 'Advanced search' })).toBeTruthy();
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
    const params = new URLSearchParams(window.location.search);
    expect(params.get('from')).toBe(yearStart);
    expect(params.get('to')).toBe(today);
    expect(params.get('types')).toBe('RUN');
    expect(params.get('dminM')).toBe('5000');
    expect(params.get('dmaxM')).toBe('5100');
    expect(params.get('show')).toBe('date,types,distance');
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 100,
          from: `${yearStart}T00:00:00.000Z`,
          to: `${today}T23:59:59.999Z`,
          types: ['RUN'],
          distanceMinM: 5000,
          distanceMaxM: 5100,
        },
      }),
    );
  });

  it('opens the records page from the hamburger menu', async () => {
    readToken.mockReturnValue('tok');
    render(<App />);
    await screen.findByText('Latest weight');

    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    fireEvent.click(screen.getByRole('link', { name: 'Records' }));

    expect(await screen.findByRole('heading', { name: 'Records' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Running records' })).toBeTruthy();
    expect((await screen.findAllByText('Morning run')).length).toBeGreaterThan(0);
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 1,
          types: ['RUN'],
          from: `${yearStart}T00:00:00.000Z`,
          to: `${today}T23:59:59.999Z`,
        },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    expect(screen.getByRole('link', { name: 'Records' }).getAttribute('aria-current')).toBe('page');
  });

  it('opens the shared-links page from the hamburger menu', async () => {
    readToken.mockReturnValue('tok');
    render(<App />);
    await screen.findByText('Latest weight');

    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    fireEvent.click(screen.getByRole('link', { name: 'Shared links' }));

    expect(await screen.findByRole('heading', { name: 'Shared links' })).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/shares', { token: 'tok' });
  });

  it('clears a dead session when the first load gets a 401', async () => {
    readToken.mockReturnValue('tok');
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/me') return { preferences: {} };
      throw new Error('401 Unauthorized');
    });
    render(<App />);

    await waitFor(() => expect(clearTokens).toHaveBeenCalled());
    expect(await screen.findByText('One dashboard for every stride.')).toBeTruthy();
  });
});
