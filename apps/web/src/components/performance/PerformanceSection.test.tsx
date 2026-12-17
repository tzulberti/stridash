import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PerformanceSection } from './PerformanceSection';
import { setLang } from '../../lib/i18n/index';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: apiMock }));

beforeEach(() => {
  setLang('en');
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
    });
    render(<PerformanceSection token="tok" onBack={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Performance' })).toBeTruthy();
    expect(await screen.findByText('Training benefits')).toBeTruthy();
    expect(screen.getByText('Improving aerobic base')).toBeTruthy();
    expect(screen.getByText('No anaerobic benefit')).toBeTruthy();
    expect(screen.getByText('Training status')).toBeTruthy();
    expect(screen.getByText('Maintaining')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(apiMock).toHaveBeenCalledWith('/activities/query', {
      method: 'QUERY',
      token: 'tok',
      body: { limit: 1 },
    });
  });

  it('shows an empty state when there is no performance data', async () => {
    apiMock.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
      benefitCounts: { aerobic: [], anaerobic: [] },
      trainingStatusCounts: [],
    });
    render(<PerformanceSection token="tok" onBack={vi.fn()} />);

    expect(await screen.findByText('No performance data yet.')).toBeTruthy();
  });

  it('surfaces load errors', async () => {
    apiMock.mockRejectedValueOnce(new Error('performance down'));
    render(<PerformanceSection token="tok" onBack={vi.fn()} />);

    expect(await screen.findByText('performance down')).toBeTruthy();
  });
});
