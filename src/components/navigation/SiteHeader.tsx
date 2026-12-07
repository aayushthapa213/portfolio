import { useEffect, useRef } from 'react';
import { uiStore, useUi } from '../../stores/uiStore.ts';
import type { Route } from '../../utils/nav.ts';

const NAV_ITEMS = [
  { view: 'projects', label: 'Projects' },
  { view: 'skills', label: 'Skills & Background' },
  { view: 'chapters', label: 'Chapter Map' },
  { view: 'resume', label: 'Résumé' },
  { view: 'contact', label: 'Contact' },
] as const;

export function SiteHeader({ route }: { route: Route }) {
  const open = useUi((s) => s.menuOpen);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      uiStore.getState().setMenuOpen(false);
      button.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="site-header sticky top-0 z-20 border-b border-line bg-void/95">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6">
        <a href="#" className="flex min-h-14 items-center gap-2 font-display text-lg">
          <span aria-hidden="true" className="size-2 rounded-full bg-signal" />
          Aayush Thapa
        </a>
        <button
          ref={button}
          type="button"
          className="btn lg:hidden"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => uiStore.getState().setMenuOpen(!open)}
        >
          Menu
        </button>
        <nav id="site-nav" aria-label="Main" className={`${open ? 'block' : 'hidden'} w-full lg:block lg:w-auto`}>
          <ul className="flex flex-col pb-3 lg:flex-row lg:gap-1 lg:pb-0">
            {NAV_ITEMS.map((item) => (
              <li key={item.view}>
                <a
                  href={`#${item.view}`}
                  className="nav-link"
                  aria-current={route.view === item.view ? 'page' : undefined}
                  onClick={() => uiStore.getState().setMenuOpen(false)}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
