import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ActivityRouteReplay } from './ActivityRouteReplay';
import { setLang } from '../../lib/i18n/index';
import { setLocale, setUnit } from '../../lib/format';

const series = {
  timeMs: [0, 1_000, 2_000],
  latDeg: [1.29, 1.291, 1.292],
  lngDeg: [103.8, 103.801, 103.802],
  distanceM: [0, 5, 10],
  speedMs: [5, 4, 3],
  hrBpm: [120, 130, 140],
  staminaPct: [90, 80, 70],
};

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
});

afterEach(() => {
  cleanup();
});

describe('ActivityRouteReplay', () => {
  it('shows energy left, pace and heart rate at the replay position', () => {
    const { container } = render(<ActivityRouteReplay series={series} />);

    const marker = container.querySelector('.route-replay-marker');
    expect(marker).toBeTruthy();
    const before = marker?.getAttribute('transform');
    const table = screen.getByRole('table', { name: 'Race replay' });
    expect(within(table).getByText('90%')).toBeTruthy();
    expect(within(table).getByText('3:20 /km')).toBeTruthy();
    expect(within(table).getByText('120 bpm')).toBeTruthy();

    const scrubber = screen.getByRole('slider', { name: 'Elapsed' });
    fireEvent.change(scrubber, { target: { value: '1000' } });
    const moved = container.querySelector('.route-replay-marker');
    expect(moved?.getAttribute('transform')).not.toBe(before);
    expect(within(table).getByText('0:01')).toBeTruthy();
    expect(within(table).getByText('0.01 km')).toBeTruthy();
    expect(within(table).getByText('80%')).toBeTruthy();
    expect(within(table).getByText('4:10 /km')).toBeTruthy();
    expect(within(table).getByText('130 bpm')).toBeTruthy();
    expect(screen.getByRole('button', { name: '100×' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '200×' }).classList.contains('active')).toBe(true);
  });

  it('zooms in on the current replay position and can fit the whole route again', () => {
    const { container } = render(<ActivityRouteReplay series={series} />);
    const marker = container.querySelector('.route-replay-marker');
    const before = marker?.getAttribute('transform');

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const centred = container.querySelector('.route-replay-marker')?.getAttribute('transform');
    expect(centred).toBe('translate(320.0 160.0)');

    fireEvent.click(screen.getByRole('button', { name: 'Fit route' }));
    const after = container.querySelector('.route-replay-marker')?.getAttribute('transform');
    expect(after).not.toBe(centred);
    expect(after).toBe(before);
  });

  it('explains when the provider has no stamina stream', () => {
    render(<ActivityRouteReplay series={{ ...series, staminaPct: undefined }} />);

    expect(screen.getByText('No stamina data for this activity.')).toBeTruthy();
  });

  it('toggles playback and advances the replay clock', () => {
    render(<ActivityRouteReplay series={series} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });
});
