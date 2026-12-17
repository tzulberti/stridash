import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DurationPicker } from './DurationPicker';
import { setLang } from '../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DurationPicker value={value} onChange={setValue} placeholder="h:mm" ariaLabel="Duration" />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe('DurationPicker', () => {
  it('shows the placeholder and picks hours and minutes', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Duration' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent).toContain('h:mm');

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Duration' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Hours'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '30' } });
    expect(screen.getByTestId('value').textContent).toBe('1:30');
    expect(trigger.textContent).toContain('1:30');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('clears the selected duration and disables clear while empty', () => {
    render(<Harness initial="2:05" />);
    fireEvent.click(screen.getByRole('button', { name: 'Duration' }));
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(screen.getByTestId('value').textContent).toBe('');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Duration' }));
    expect((screen.getByRole('button', { name: 'clear' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('closes on Escape and outside click', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Duration' });
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
