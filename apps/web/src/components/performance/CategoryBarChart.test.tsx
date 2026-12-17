import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CategoryBarChart } from './CategoryBarChart';
import { setLang } from '../../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

const colorFor = (category: string): string =>
  category === 'Recovery' ? '#111111' : category === 'Productive' ? '#222222' : '#333333';

describe('CategoryBarChart', () => {
  it('stacks dated bars with a color per category and a legend', () => {
    const { container } = render(
      <CategoryBarChart
        points={[
          { timeMs: Date.UTC(2026, 11, 1, 8), category: 'Recovery' },
          { timeMs: Date.UTC(2026, 11, 1, 9), category: 'Productive' },
          { timeMs: Date.UTC(2026, 11, 3, 8), category: 'Recovery' },
        ]}
        colorFor={colorFor}
        ariaLabel="Training status by date"
      />,
    );

    expect(screen.getByRole('img', { name: 'Training status by date' })).toBeTruthy();
    const segments = Array.from(container.querySelectorAll('.timeline-bar-segment'));
    expect(segments).toHaveLength(3);
    const fills = segments.map((segment) => segment.getAttribute('fill'));
    expect(fills).toContain('#111111');
    expect(fills).toContain('#222222');

    const legend = container.querySelector('.timeline-legend') as HTMLElement;
    expect(legend.textContent).toContain('Productive');
    expect(legend.textContent).toContain('Recovery');
  });

  it('shows the no-data message when empty', () => {
    render(
      <CategoryBarChart points={[]} colorFor={colorFor} ariaLabel="Training status by date" />,
    );
    expect(screen.getByText('not enough data')).toBeTruthy();
  });
});
