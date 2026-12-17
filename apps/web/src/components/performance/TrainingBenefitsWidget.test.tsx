import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { TrainingBenefitsWidget } from './TrainingBenefitsWidget';
import { setLang } from '../../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

describe('TrainingBenefitsWidget', () => {
  it('shows aerobic/anaerobic benefit counts as bar lists', () => {
    const { container } = render(
      <TrainingBenefitsWidget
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
    expect(container.textContent).toContain('Counts cover all activities matching these filters.');

    // two raw OVERREACHING_* codes display as the same human label and merge
    expect(screen.getAllByText('Overreaching')).toHaveLength(1);
    expect(screen.getAllByText('Recovery')).toHaveLength(1);
    expect(screen.getAllByText('Improving aerobic base')).toHaveLength(1);
    expect(screen.getAllByText('No anaerobic benefit')).toHaveLength(1);
    expect(screen.queryByRole('table')).toBeNull();

    const aerobicList = screen.getByRole('list', { name: 'Aerobic benefit' });
    const aerobicRows = within(aerobicList).getAllByRole('listitem');
    expect(aerobicRows).toHaveLength(3);
    expect(aerobicRows[0]!.textContent).toContain('Recovery');
    expect(aerobicRows[0]!.textContent).toContain('3');

    const anaerobicList = screen.getByRole('list', { name: 'Anaerobic benefit' });
    const anaerobicRows = within(anaerobicList).getAllByRole('listitem');
    expect(anaerobicRows).toHaveLength(2);
    expect(anaerobicRows[0]!.textContent).toContain('No anaerobic benefit');
    expect(anaerobicRows[0]!.textContent).toContain('4');

    // clicking a series isolates it like a Datadog legend; clicking again restores all
    const recovery = within(aerobicList).getByRole('button', { name: /Recovery/ });
    const improving = within(aerobicList).getByRole('button', { name: /Improving aerobic base/ });
    fireEvent.click(recovery);
    expect(recovery.getAttribute('aria-pressed')).toBe('true');
    expect(improving.getAttribute('aria-pressed')).toBe('false');
    expect(improving.className).toContain('is-hidden');
    fireEvent.click(recovery);
    expect(improving.getAttribute('aria-pressed')).toBe('true');
  });

  it('renders nothing when there are no reported benefits', () => {
    const { container } = render(
      <TrainingBenefitsWidget counts={{ aerobic: [], anaerobic: [] }} />,
    );
    expect(container.textContent).toBe('');
  });
});
