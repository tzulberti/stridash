import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Activity } from '@stridash/types';
import { CompareActivityDialog } from './CompareActivityDialog';
import { setLocale, setUnit } from '../../lib/format';
import { setLang } from '../../lib/i18n/index';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: apiMock }));

const base: Activity = {
  id: 'a1',
  userId: 'u1',
  headline: 'Morning Ride',
  workoutName: null,
  type: 'RIDE',
  startTime: '2026-11-20T08:00:00.000Z',
  durationS: 3_600,
  movingTimeS: null,
  distanceM: 30_000,
  totalAscentM: null,
  totalDescentM: null,
  elevationHighM: null,
  elevationLowM: null,
  avgSpeedMs: 8.33,
  maxSpeedMs: null,
  avgHr: null,
  maxHr: null,
  avgPowerW: null,
  maxPowerW: null,
  avgCadence: null,
  maxCadence: null,
  caloriesKcal: null,
  trainingLoad: null,
  sweatLossMl: null,
  aerobicTe: null,
  anaerobicTe: null,
  aerobicTeMessage: null,
  anaerobicTeMessage: null,
  vo2max: null,
  recoveryMinutes: null,
  normalizedPowerW: null,
  performanceCondition: null,
  trainingStatus: null,
  providers: ['GARMIN'],
  indoor: false,
  gearId: null,
  createdAt: '2026-11-20T09:00:00.000Z',
};

const other: Activity = {
  ...base,
  id: 'a2',
  headline: 'Other Ride',
  startTime: '2026-11-21T08:00:00.000Z',
  distanceM: 31_000,
};

function renderDialog(overrides: Partial<Parameters<typeof CompareActivityDialog>[0]> = {}) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  const result = render(
    <CompareActivityDialog
      token="tok"
      baseId="a1"
      gear={[]}
      onSelect={onSelect}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { ...result, onSelect, onClose };
}

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
  apiMock.mockReset();
  apiMock.mockResolvedValue({ items: [base, other], nextCursor: null });
  window.history.replaceState(null, '', '/activity/a1');
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('CompareActivityDialog', () => {
  it('shows the shared advanced-search builder, excludes the base activity and selects a result', async () => {
    const { onSelect } = renderDialog();

    const dialog = screen.getByRole('dialog', { name: 'Compare with another activity' });
    expect(dialog).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Query builder' })).toBeTruthy();
    expect(screen.getByLabelText('Filter field 1')).toHaveProperty('value', 'date');

    expect(await screen.findByText('Other Ride')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Compare Morning Ride/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Compare Other Ride' })).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: expect.objectContaining({ limit: 25 }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Compare Other Ride' }));
    expect(onSelect).toHaveBeenCalledWith('a2');
  });

  it('keeps the activity URL intact when searching from the popup', async () => {
    window.history.replaceState(null, '', '/activity/a1?x=distance');
    renderDialog();
    await screen.findByText('Other Ride');

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
    expect(window.location.search).toBe('?x=distance');
  });

  it('loads more matching activities with the cursor', async () => {
    apiMock
      .mockResolvedValueOnce({ items: [base, other], nextCursor: 'cursor-1' })
      .mockResolvedValueOnce({
        items: [{ ...other, id: 'a3', headline: 'Third Ride' }],
        nextCursor: null,
      });
    renderDialog();
    await screen.findByText('Other Ride');

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Third Ride')).toBeTruthy();
    expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: expect.objectContaining({ limit: 25, cursor: 'cursor-1' }),
    });
  });

  it('closes from the close button, Escape or backdrop and shows query errors', async () => {
    const { onClose, unmount } = renderDialog();
    await screen.findByText('Other Ride');
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();

    const second = renderDialog();
    fireEvent.mouseDown(document.querySelector('.modal-backdrop')!);
    expect(second.onClose).toHaveBeenCalledTimes(1);
    second.unmount();

    apiMock.mockRejectedValueOnce(new Error('query down'));
    renderDialog();
    expect(await screen.findByText('query down')).toBeTruthy();
  });
});
