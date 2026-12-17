import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { TrainingStatusWidget } from './TrainingStatusWidget';
import { setLang } from '../../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

describe('TrainingStatusWidget', () => {
  it('shows merged Training Status counts as a bar list without a table', () => {
    const { container } = render(
      <TrainingStatusWidget
        counts={[
          { status: 'MAINTAINING_1', count: 2 },
          { status: 'MAINTAINING_2', count: 3 },
          { status: 'PRODUCTIVE_10', count: 4 },
          { status: 'RECOVERY_1', count: 1 },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Training status' })).toBeTruthy();
    expect(container.textContent).toContain('Counts cover all activities matching these filters.');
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

    const maintaining = within(list).getByRole('button', { name: /Maintaining/ });
    const productive = within(list).getByRole('button', { name: /Productive/ });
    fireEvent.click(maintaining);
    expect(maintaining.getAttribute('aria-pressed')).toBe('true');
    expect(productive.getAttribute('aria-pressed')).toBe('false');
    expect(productive.className).toContain('is-hidden');
    fireEvent.click(maintaining);
    expect(productive.getAttribute('aria-pressed')).toBe('true');
  });

  it('renders nothing when there are no reported statuses', () => {
    const { container } = render(<TrainingStatusWidget counts={[]} />);
    expect(container.textContent).toBe('');
  });
});
