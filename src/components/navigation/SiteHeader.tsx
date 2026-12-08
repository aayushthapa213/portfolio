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

/** On the landing page the header floats over the hero and shows where I am instead of my name. */
export function SiteHeader({ route }: { route: Route }) {
  const open = useUi((s) => s.menuOpen);
  const button = useRef<HTMLButtonElement>(null);
  const home = route.view === 'home';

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

  const place = home ? 'absolute inset-x-0 top-0' : 'sticky top-0 border-b border-hairline bg-void';
  return (
    <header className={`site-header z-20 ${place} ${open ? 'max-lg:bg-void' : ''}`}>
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6">
        {home ? (
          <p className="meta flex min-h-16 min-w-0 flex-1 items-center">Kathmandu · BCA, final semester</p>
        ) : (
          <a href="#" className="mr-auto flex min-h-16 items-center font-display text-xl">
            Aayush Thapa
          </a>
        )}
        <button
          ref={button}
          type="button"
          className="-mr-3 min-h-11 cursor-pointer px-3 text-sm font-medium lg:hidden"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => uiStore.getState().setMenuOpen(!open)}
        >
          Menu
        </button>
        <nav id="site-nav" aria-label="Main" className={`${open ? 'block' : 'hidden'} w-full lg:block lg:w-auto`}>
          <ul className="-mx-3 flex flex-col pb-3 lg:flex-row lg:pb-0">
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
