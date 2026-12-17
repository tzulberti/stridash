import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MultiSelect } from './MultiSelect';
import { setLang } from '../lib/i18n/index';

beforeEach(() => setLang('en'));
afterEach(() => cleanup());

const options = [
  { value: 'a', label: 'Alpha', color: '#111111' },
  { value: 'b', label: 'Beta', color: '#222222' },
  { value: 'c', label: 'Gamma' },
];

describe('MultiSelect', () => {
  it('opens a checkbox menu and toggles multiple values', () => {
    const onChange = vi.fn();
    render(
      <MultiSelect
        options={options}
        selected={['a']}
        onChange={onChange}
        placeholder="Any option"
        ariaLabel="Options"
      />,
    );

    const trigger = screen.getByLabelText('Options');
    expect(trigger.textContent).toContain('Alpha');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect((screen.getByRole('checkbox', { name: 'Alpha' }) as HTMLInputElement).checked).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }));
    expect(onChange).toHaveBeenLastCalledWith(['a', 'b']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alpha' }));
    expect(onChange).toHaveBeenLastCalledWith([]);

    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape or an outside click and shows a placeholder when empty', () => {
    render(
      <MultiSelect
        options={options}
        selected={[]}
        onChange={vi.fn()}
        placeholder="Any option"
        ariaLabel="Options"
      />,
    );
    const trigger = screen.getByLabelText('Options');
    expect(trigger.textContent).toContain('Any option');

    fireEvent.click(trigger);
    expect(screen.getByRole('checkbox', { name: 'Alpha' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('checkbox', { name: 'Alpha' })).toBeNull();

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('checkbox', { name: 'Alpha' })).toBeNull();
  });
});
