import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AdvancedSearchBenefits } from './AdvancedSearchBenefits';
import { setLang } from '../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

describe('AdvancedSearchBenefits', () => {
  it('shows aerobic/anaerobic benefit counts and a breakdown table', () => {
    const { container } = render(
      <AdvancedSearchBenefits
        counts={{
          aerobic: [
            { code: 'RECOVERY_5', count: 3 },
            { code: 'IMPROVING_AEROBIC_BASE_8', count: 2 },
            { code: 'OVERREACHING_17', count: 1 },
            { code: 'OVERREACHING_14', count: 1 },
          ],
          anaerobic: [
            { code: 'NO_ANAEROBIC_BENEFIT_0', count: 4 },
            { code: 'MINOR_ANAEROBIC_BENEFIT_15', count: 1 },
          ],
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Training benefits' })).toBeTruthy();
    expect(container.textContent).toContain(
      'Counts use all activities matching this search, not just the loaded page.',
    );

    // two raw OVERREACHING_* codes display as the same human label and merge
    expect(screen.getAllByText('Overreaching')).toHaveLength(2);
    expect(screen.getAllByText('Recovery')).toHaveLength(2);
    expect(screen.getAllByText('Improving aerobic base')).toHaveLength(2);
    expect(screen.getAllByText('No anaerobic benefit')).toHaveLength(2);

    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers).toEqual(['Benefit type', 'Benefit', 'Activities', 'Share']);
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(1 + 5);
    expect(rows[1]!.textContent).toContain('Aerobic benefit');
    expect(rows[1]!.textContent).toContain('Recovery');
    expect(rows[1]!.textContent).toContain('3');
    expect(rows[1]!.textContent).toContain('43%');
    expect(rows[4]!.textContent).toContain('Anaerobic benefit');
    expect(rows[4]!.textContent).toContain('No anaerobic benefit');
    expect(rows[4]!.textContent).toContain('80%');
  });

  it('renders nothing when there are no reported benefits', () => {
    const { container } = render(
      <AdvancedSearchBenefits counts={{ aerobic: [], anaerobic: [] }} />,
    );
    expect(container.textContent).toBe('');
  });
});
