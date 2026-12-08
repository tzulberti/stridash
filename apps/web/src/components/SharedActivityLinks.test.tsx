import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SharedActivityLinks } from './SharedActivityLinks';
import { setLang } from '../lib/i18n/index';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../lib/api', () => ({ api: apiMock }));

beforeEach(() => {
  setLang('en');
  apiMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SharedActivityLinks', () => {
  it('lists and revokes public links', async () => {
    let items = [
      {
        id: 's1',
        path: '/share/s1',
        createdAt: '2026-12-08T08:00:00.000Z',
        activity: {
          id: 'a1',
          headline: 'Shared marathon',
          startTime: '2026-12-06T20:36:06.000Z',
          distanceM: 42_776.48,
          durationS: 19_773,
        },
      },
    ];
    apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/shares' && !opts?.method) return { items };
      if (path === '/shares/s1' && opts?.method === 'DELETE') {
        items = [];
        return { ok: true };
      }
      return {};
    });

    render(<SharedActivityLinks token="tok" />);
    expect(await screen.findByText('Shared marathon')).toBeTruthy();
    expect(screen.getByText(/42.78 km/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    await waitFor(() => expect(screen.queryByText('Shared marathon')).toBeNull());
    expect(apiMock).toHaveBeenCalledWith('/shares/s1', { method: 'DELETE', token: 'tok' });
  });
});
