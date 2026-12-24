import { useEffect, useRef } from 'react';
import { SoundSlot } from './SoundSlot.tsx';
import { uiStore, useUi } from '../../stores/uiStore.ts';
import { InterviewHeader } from '../../features/interview/InterviewHeader.tsx';
import { homeHref, type Route } from '../../utils/nav.ts';

const NAV_ITEMS = [
  { view: 'projects', label: 'Projects', section: 'home-projects' },
  { view: 'skills', label: 'Skills', section: 'home-skills' },
  { view: 'education', label: 'Education', section: 'home-education' },
  { view: 'contact', label: 'Contact', section: 'home-contact' },
  // No section on the landing page: it opens the résumé view.
  { view: 'resume', label: 'Résumé', section: '' },
] as const;

/** On the landing page the header floats over the hero, with the site's mark on the left. */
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

  /** On the landing page the links scroll to their section; elsewhere they are the usual routes. */
  const follow = (e: React.MouseEvent, section: string) => {
    uiStore.getState().setMenuOpen(false);
    const target = home && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey ? document.getElementById(section) : null;
    if (!target) return;
    e.preventDefault();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    target.focus({ preventScroll: true });
  };

  // The landing has its own, smaller header (aayush04, Projects, Résumé, Contact).
  if (home) return <InterviewHeader />;

  const place = home ? 'absolute inset-x-0 top-0' : 'sticky top-0 border-b border-hairline bg-void';
  return (
    <header className={`site-header z-30 ${place} ${open ? (home ? 'max-lg:bg-[#3a2414]' : 'max-lg:bg-void') : ''}`}>
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6">
        {home ? (
          <p className="landing-brand mr-auto">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2 2 7l10 5 10-5-10-5zM4.2 10.9 2 12l10 5 10-5-2.2-1.1L12 14.8l-7.8-3.9zM4.2 15.9 2 17l10 5 10-5-2.2-1.1L12 19.8l-7.8-3.9z" />
            </svg>
            <span>
              Aayush Thapa<span className="landing-brand-rest"> // 3D portfolio</span>
            </span>
          </p>
        ) : (
          <a href={homeHref()} aria-label="aayush04, home" className="site-mark mr-auto flex min-h-16 items-center">
            aayush04
          </a>
        )}
        <SoundSlot className="order-2 lg:order-3" word={home ? 'Audio' : 'Sound'} />
        <button
          ref={button}
          type="button"
          className="order-3 -mr-3 min-h-11 cursor-pointer px-3 text-body font-medium lg:hidden"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => uiStore.getState().setMenuOpen(!open)}
        >
          Menu
        </button>
        <nav id="site-nav" aria-label="Main" className={`order-4 lg:order-2 ${open ? 'block' : 'hidden'} w-full lg:block lg:w-auto`}>
          <ul className="-mx-3 flex flex-col pb-3 lg:flex-row lg:pb-0">
            {NAV_ITEMS.map((item) => (
              <li key={item.view}>
                <a
                  href={`#${item.view}`}
                  className="nav-link"
                  aria-current={route.view === item.view ? 'page' : undefined}
                  onClick={(e) => follow(e, item.section)}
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
