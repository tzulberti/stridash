import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppHeader } from './AppHeader';
import { setLang } from '../lib/i18n/index';

const baseProps = {
  current: 'dashboard',
  goHome: vi.fn(),
  openSearch: vi.fn(),
  openPerformance: vi.fn(),
  openRecords: vi.fn(),
  openConnections: vi.fn(),
  openGear: vi.fn(),
  openShares: vi.fn(),
  openSettings: vi.fn(),
  signOut: vi.fn(),
};

beforeEach(() => {
  setLang('en');
  for (const fn of Object.values(baseProps)) if (typeof fn === 'function') fn.mockReset();
});

afterEach(() => cleanup());

describe('AppHeader', () => {
  it('opens the hamburger and routes to each page', () => {
    render(<AppHeader {...baseProps} />);

    const menu = screen.getByRole('button', { name: 'menu' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: 'Advanced search' })).toBeNull();

    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }));
    expect(baseProps.goHome).toHaveBeenCalledTimes(1);
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('link', { name: 'Advanced search' }));
    expect(baseProps.openSearch).toHaveBeenCalledTimes(1);
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('link', { name: 'Performance' }));
    expect(baseProps.openPerformance).toHaveBeenCalledTimes(1);

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('link', { name: 'Records' }));
    expect(baseProps.openRecords).toHaveBeenCalledTimes(1);

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('link', { name: 'Providers Sync' }));
    expect(baseProps.openConnections).toHaveBeenCalledTimes(1);

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('link', { name: 'Gear' }));
    expect(baseProps.openGear).toHaveBeenCalledTimes(1);

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('link', { name: 'Shared links' }));
    expect(baseProps.openShares).toHaveBeenCalledTimes(1);

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(baseProps.openSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    expect(baseProps.signOut).toHaveBeenCalledTimes(1);
  });

  it('marks the active page with aria-current inside the menu', () => {
    const { rerender } = render(<AppHeader {...baseProps} current="dashboard" />);
    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBe(
      'page',
    );

    rerender(<AppHeader {...baseProps} current="settings" />);
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('link', { name: 'Gear' }).getAttribute('aria-current')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Shared links' }).getAttribute('aria-current'),
    ).toBeNull();
    rerender(<AppHeader {...baseProps} current="shares" />);
    expect(screen.getByRole('link', { name: 'Shared links' }).getAttribute('aria-current')).toBe(
      'page',
    );

    rerender(<AppHeader {...baseProps} current="search" />);
    expect(screen.getByRole('link', { name: 'Advanced search' }).getAttribute('aria-current')).toBe(
      'page',
    );

    rerender(<AppHeader {...baseProps} current="performance" />);
    expect(screen.getByRole('link', { name: 'Performance' }).getAttribute('aria-current')).toBe(
      'page',
    );

    rerender(<AppHeader {...baseProps} current="records" />);
    expect(screen.getByRole('link', { name: 'Records' }).getAttribute('aria-current')).toBe('page');

    rerender(<AppHeader {...baseProps} current="gear" />);
    expect(screen.getByRole('link', { name: 'Gear' }).getAttribute('aria-current')).toBe('page');
  });

  it('closes the menu on an outside click or Escape', () => {
    render(<AppHeader {...baseProps} />);
    const menu = screen.getByRole('button', { name: 'menu' });

    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.mouseDown(document.body);
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(menu);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });

  it('goes home from the brand and closes the menu', () => {
    render(<AppHeader {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    fireEvent.click(screen.getByRole('link', { name: /Stridash/ }));
    expect(baseProps.goHome).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'menu' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
  });
});
