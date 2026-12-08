import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActivityShareControl } from './ActivityShareControl';
import { setLang } from '../../lib/i18n/index';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: apiMock }));

beforeEach(() => {
  setLang('en');
  apiMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ActivityShareControl', () => {
  it('creates, displays and revokes a public link', async () => {
    let share: Record<string, unknown> | null = null;
    apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/activities/a1/share' && !opts?.method) return { share };
      if (path === '/activities/a1/share' && opts?.method === 'POST') {
        share = { id: 's1', path: '/share/s1', createdAt: '2026-12-08T08:00:00.000Z' };
        return { share };
      }
      if (path === '/activities/a1/share' && opts?.method === 'DELETE') {
        share = null;
        return { ok: true };
      }
      return {};
    });

    render(<ActivityShareControl id="a1" token="tok" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create public link' }));

    const input = (await screen.findByLabelText('Public link')) as HTMLInputElement;
    expect(input.value).toContain('/share/s1');
    expect(apiMock).toHaveBeenCalledWith('/activities/a1/share', {
      method: 'POST',
      token: 'tok',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create public link' })).toBeTruthy(),
    );
    expect(apiMock).toHaveBeenCalledWith('/activities/a1/share', {
      method: 'DELETE',
      token: 'tok',
    });
  });
});
