import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AdvancedSearchTrainingStatus } from './AdvancedSearchTrainingStatus';
import { setLang } from '../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

describe('AdvancedSearchTrainingStatus', () => {
  it('shows merged Training Status counts as a bar list without a table', () => {
    const { container } = render(
      <AdvancedSearchTrainingStatus
        counts={[
          { status: 'MAINTAINING_1', count: 2 },
          { status: 'MAINTAINING_2', count: 3 },
          { status: 'PRODUCTIVE_10', count: 4 },
          { status: 'RECOVERY_1', count: 1 },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Training status' })).toBeTruthy();
    expect(container.textContent).toContain(
      'Counts use all activities matching this search, not just the loaded page.',
    );
    expect(screen.queryByRole('table')).toBeNull();

    const list = screen.getByRole('list', { name: 'Training status' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain('Maintaining');
    expect(rows[0]!.textContent).toContain('5');
    expect(rows[1]!.textContent).toContain('Productive');
    expect(rows[1]!.textContent).toContain('4');
    expect(rows[2]!.textContent).toContain('Recovery');
    expect(rows[2]!.textContent).toContain('1');
  });

  it('renders nothing when there are no reported statuses', () => {
    const { container } = render(<AdvancedSearchTrainingStatus counts={[]} />);
    expect(container.textContent).toBe('');
  });
});
