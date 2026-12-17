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

    fireEvent.click(screen.getByRole('button', { name: /run/i }));
    fireEvent.change(screen.getByLabelText('Gear'), { target: { value: 'g1' } });
    fireEvent.change(screen.getByLabelText('Aerobic benefit'), {
      target: { value: 'IMPROVING_AEROBIC_BASE' },
    });
    fireEvent.change(screen.getByLabelText('Anaerobic benefit'), {
      target: { value: 'NO_ANAEROBIC_BENEFIT' },
    });
    fireEvent.change(screen.getByLabelText('Training status'), {
      target: { value: 'MAINTAINING' },
    });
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
          aerobicBenefit: 'IMPROVING_AEROBIC_BASE',
          anaerobicBenefit: 'NO_ANAEROBIC_BENEFIT',
          trainingStatus: 'MAINTAINING',
          distanceMinM: 5000,
        },
      }),
    );
    expect(window.location.search).toContain('types=RUN');
    expect(window.location.search).toContain('gearId=g1');
    expect(window.location.search).toContain('aerobicBenefit=IMPROVING_AEROBIC_BASE');
    expect(window.location.search).toContain('anaerobicBenefit=NO_ANAEROBIC_BENEFIT');
    expect(window.location.search).toContain('trainingStatus=MAINTAINING');
    expect(window.location.search).toContain('dminM=5000');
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
