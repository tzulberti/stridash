import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PerformanceSection } from './PerformanceSection';
import { setLang } from '../../lib/i18n/index';
import { setLocale, setUnit } from '../../lib/format';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: apiMock }));

const gear = [{ id: 'g1', name: 'Road bike' }];

beforeEach(() => {
  setLang('en');
  setLocale('en');
  setUnit('km');
  window.history.replaceState(null, '', '/performance');
  apiMock.mockReset();
});
afterEach(() => cleanup());

function selectMulti(label: string, options: string | RegExp | Array<string | RegExp>): void {
  const names = Array.isArray(options) ? options : [options];
  const trigger = screen.getByLabelText(label);
  fireEvent.click(trigger);
  for (const name of names) {
    fireEvent.click(screen.getByRole('checkbox', { name }));
  }
  fireEvent.click(trigger);
}

function ensureFilter(field: string): void {
  const selects = screen.queryAllByLabelText(/^Filter field/);
  if (selects.some((element) => (element as HTMLSelectElement).value === field)) return;
  fireEvent.click(screen.getByRole('button', { name: /Add filter/ }));
  const allSelects = screen.getAllByLabelText(/^Filter field/);
  fireEvent.change(allSelects[allSelects.length - 1]!, { target: { value: field } });
}

function pickDuration(label: string, hours: string, minutes: string): void {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.change(screen.getByLabelText('Hours'), { target: { value: hours } });
  fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: minutes } });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
}

describe('PerformanceSection', () => {
  it('loads full-history benefit and Training Status counts', async () => {
    apiMock.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
      benefitCounts: {
        aerobic: [{ code: 'IMPROVING_AEROBIC_BASE_8', count: 3 }],
        anaerobic: [{ code: 'NO_ANAEROBIC_BENEFIT_0', count: 2 }],
      },
      trainingStatusCounts: [{ status: 'MAINTAINING_2', count: 5 }],
      performancePoints: [
        {
          type: 'RUN',
          startTime: '2026-12-01T08:00:00.000Z',
          aerobicTeMessage: 'IMPROVING_AEROBIC_BASE_8',
          anaerobicTeMessage: 'NO_ANAEROBIC_BENEFIT_0',
          trainingStatus: 'MAINTAINING_2',
        },
        {
          type: 'RUN',
          startTime: '2026-12-03T08:00:00.000Z',
          aerobicTeMessage: 'RECOVERY_5',
          anaerobicTeMessage: 'MINOR_ANAEROBIC_BENEFIT_15',
          trainingStatus: 'PRODUCTIVE_6',
        },
      ],
    });
    render(<PerformanceSection token="tok" gear={gear} onBack={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Performance' })).toBeTruthy();
    expect(await screen.findByText('Training benefits')).toBeTruthy();
    expect(screen.getAllByText('Improving aerobic base').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No anaerobic benefit').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Training status').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Maintaining').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Benefits by date' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Training status by date' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Aerobic benefit by date' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Anaerobic benefit by date' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Training status by date' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 1 },
    });
  });

  it('uses the shared filter builder and sends its filters to the query', async () => {
    apiMock.mockResolvedValue({
      items: [],
      nextCursor: null,
      benefitCounts: { aerobic: [], anaerobic: [] },
      trainingStatusCounts: [],
    });
    render(<PerformanceSection token="tok" gear={gear} onBack={vi.fn()} />);
    await screen.findByRole('heading', { name: 'Query builder' });
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(1));

    ensureFilter('types');
    ensureFilter('gear');
    ensureFilter('aerobicBenefit');
    ensureFilter('anaerobicBenefit');
    ensureFilter('trainingStatus');
    ensureFilter('aerobicTe');
    ensureFilter('anaerobicTe');
    ensureFilter('duration');
    ensureFilter('distance');
    selectMulti('Activity Type', /run/i);
    selectMulti('Gear', 'Road bike');
    selectMulti('Aerobic benefit', ['Improving aerobic base', 'Recovery']);
    selectMulti('Anaerobic benefit', 'No anaerobic benefit');
    selectMulti('Training status', ['Maintaining', 'Productive']);
    fireEvent.change(screen.getByLabelText('Aerobic TE'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Operator Anaerobic TE'), {
      target: { value: 'eq' },
    });
    fireEvent.change(screen.getByLabelText('Anaerobic TE'), { target: { value: '1.2' } });
    pickDuration('min Duration', '0', '15');
    pickDuration('max Duration', '0', '30');
    fireEvent.change(screen.getByLabelText('min distance'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/activities/query', {
        method: 'QUERY',
        token: 'tok',
        body: {
          limit: 1,
          types: ['RUN'],
          gearId: 'g1',
          aerobicBenefit: ['IMPROVING_AEROBIC_BASE', 'RECOVERY'],
          anaerobicBenefit: 'NO_ANAEROBIC_BENEFIT',
          trainingStatus: ['MAINTAINING', 'PRODUCTIVE'],
          aerobicTeGte: 3,
          anaerobicTeEq: 1.2,
          durationMinS: 900,
          durationMaxS: 1800,
          distanceMinM: 5000,
        },
      }),
    );
    expect(window.location.search).toContain('types=RUN');
    const params = new URLSearchParams(window.location.search);
    expect(params.get('gearId')).toBe('g1');
    expect(params.get('aerobicBenefit')).toBe('IMPROVING_AEROBIC_BASE,RECOVERY');
    expect(params.get('anaerobicBenefit')).toBe('NO_ANAEROBIC_BENEFIT');
    expect(params.get('trainingStatus')).toBe('MAINTAINING,PRODUCTIVE');
    expect(params.get('aerobicTeGte')).toBe('3');
    expect(params.get('anaerobicTeEq')).toBe('1.2');
    expect(params.get('durationMinS')).toBe('900');
    expect(params.get('durationMaxS')).toBe('1800');
    expect(params.get('dminM')).toBe('5000');
  });

  it('shows an empty state when there is no performance data', async () => {
    apiMock.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
      benefitCounts: { aerobic: [], anaerobic: [] },
      trainingStatusCounts: [],
    });
    render(<PerformanceSection token="tok" gear={gear} onBack={vi.fn()} />);

    expect(await screen.findByText('No performance data matches these filters.')).toBeTruthy();
  });

  it('surfaces load errors', async () => {
    apiMock.mockRejectedValueOnce(new Error('performance down'));
    render(<PerformanceSection token="tok" gear={gear} onBack={vi.fn()} />);

    expect(await screen.findByText('performance down')).toBeTruthy();
  });
});
