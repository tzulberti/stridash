import { useEffect, useRef, useState } from 'react';
import { t } from '../lib/i18n/index';

export function AppHeader(props: {
  current?: string;
  goHome: () => void;
  openSearch: () => void;
  openPerformance: () => void;
  openRecords: () => void;
  openConnections: () => void;
  openGear: () => void;
  openShares: () => void;
  openSettings: () => void;
  signOut: () => void;
}) {
  const {
    current,
    goHome,
    openSearch,
    openPerformance,
    openRecords,
    openConnections,
    openGear,
    openShares,
    openSettings,
    signOut,
  } = props;
  const active = (name: string) => (current === name ? 'active' : undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the hamburger on an outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const navigate = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  return (
    <header>
      <a
        className="brand"
        href="/"
        title={t('nav.brandTitle')}
        onClick={(e) => {
          e.preventDefault();
          navigate(goHome);
        }}
      >
        <h1>🦾 Stridash</h1>
      </a>
      <div className="menu-wrap" ref={menuRef}>
        <button
          type="button"
          className="hamburger"
          aria-label={t('nav.menu')}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((open) => !open);
          }}
        >
          ☰
        </button>
        {menuOpen && (
          <nav id="primary-navigation" className="menu" aria-label="Primary">
            <a
              href="/"
              className={active('dashboard')}
              aria-current={current === 'dashboard' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(goHome);
              }}
            >
              {t('nav.dashboard')}
            </a>
            <a
              href="/search"
              className={active('search')}
              aria-current={current === 'search' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openSearch);
              }}
            >
              {t('nav.search')}
            </a>
            <a
              href="/performance"
              className={active('performance')}
              aria-current={current === 'performance' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openPerformance);
              }}
            >
              {t('nav.performance')}
            </a>
            <a
              href="/records"
              className={active('records')}
              aria-current={current === 'records' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openRecords);
              }}
            >
              {t('nav.records')}
            </a>
            <a
              href="/connections"
              className={active('connections')}
              aria-current={current === 'connections' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openConnections);
              }}
            >
              {t('nav.providers')}
            </a>
            <a
              href="/gear"
              className={active('gear')}
              aria-current={current === 'gear' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openGear);
              }}
            >
              {t('nav.gear')}
            </a>
            <a
              href="/shares"
              className={active('shares')}
              aria-current={current === 'shares' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openShares);
              }}
            >
              {t('nav.shares')}
            </a>
            <a
              href="/settings"
              className={active('settings')}
              aria-current={current === 'settings' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(openSettings);
              }}
            >
              {t('nav.settings')}
            </a>
            <button type="button" className="menu-signout" onClick={() => navigate(signOut)}>
              {t('nav.signOut')}
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
