/** The HTML controls over the canvas. No 3D imports: every interaction here works without the pointer. */
import { useEffect, useRef, useState } from 'react';
import { TodoMark } from '../components/accessibility/Value.tsx';
import { Settings } from '../components/navigation/Settings.tsx';
import { BUILT_3D } from '../data/chapters.ts';
import { content } from '../data/content.ts';
import { linesFor } from '../data/companion.ts';
import { findProject, textOf } from '../data/select.ts';
import type { ChapterId } from '../data/types.ts';
import { experienceStore } from '../stores/experienceStore.ts';
import { ProjectLink } from '../features/projects/ProjectLink.tsx';
import { uiStore } from '../stores/uiStore.ts';
import { chapterHash } from '../utils/nav.ts';
import { EXHIBITS, keyCommand, STOPS, type CameraAction, type CardId } from './cameraStops.ts';
import { CARDS } from './StoryCard.tsx';

export type Panel = 'guide' | 'map' | 'menu' | CardId | null;

interface Props {
  stop: number;
  dispatch: (action: CameraAction) => void;
  panel: Panel;
  setPanel: (panel: Panel) => void;
  caseStudyOpen: boolean;
  onExit: () => void;
  /** The exhibit lit in the world; pointing at or focusing its button lights it. */
  highlight?: string | null;
  onHighlight?: (slug: string | null) => void;
}

const LINKS = [
  ['#projects', 'Projects'],
  ['#resume', 'Résumé'],
  ['#contact', 'Contact'],
] as const;

export function JourneyHud({ stop, dispatch, panel, setPanel, caseStudyOpen, onExit, highlight = null, onHighlight }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const shot = STOPS[stop]!;
  const [more, setMore] = useState(false);
  /** On a phone the extra controls fold away again once one is used. */
  const choose = (next: Panel) => {
    setMore(false);
    setPanel(next);
  };
  const chapter = content.chapters.find((c) => c.id === shot.chapter)!;
  const exhibit = shot.exhibit ? findProject(content.projects, shot.exhibit) : undefined;
  const title = exhibit ? textOf(exhibit.name) : shot.title;
  // The guide has an approved line for most stops; elsewhere in the gallery it repeats approved content.
  const lines = linesFor(shot.id);
  const aside = exhibit ? textOf(exhibit.summary) : chapter.title;
  const open = panel && panel !== 'guide' && panel !== 'map' && panel !== 'menu' ? CARDS[panel] : null;

  useEffect(() => {
    if (open) card.current?.focus({ preventScroll: true });
  }, [open]);

  const close = () => {
    const opener = root.current?.querySelector<HTMLElement>(`[data-opener="${panel}"]`);
    setPanel(null);
    opener?.focus({ preventScroll: true });
    if (document.activeElement !== opener) root.current?.querySelector<HTMLElement>('[data-more]')?.focus({ preventScroll: true });
  };

  const goToChapter = (id: ChapterId) => {
    experienceStore.getState().goToChapter(id);
    setPanel(null);
    root.current?.querySelector<HTMLElement>('[data-next]')?.focus({ preventScroll: true });
  };
  /** Back to the first shot, with focus on the control that walks forward from it. */
  const restart = () => goToChapter(content.chapters[0]!.id);

  const latest = useRef({ panel, close, caseStudyOpen, onExit, dispatch, setPanel });
  useEffect(() => {
    latest.current = { panel, close, caseStudyOpen, onExit, dispatch, setPanel };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = latest.current;
      const target = e.target instanceof Element ? e.target : null;
      const stage = root.current?.closest('[data-stage]') ?? root.current;
      const command = keyCommand(e, {
        inStage: !!target && !!stage?.contains(target),
        inField: !!target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]'),
        blocked: now.caseStudyOpen || uiStore.getState().menuOpen,
      });
      if (!command) return;
      e.preventDefault();
      if (command === 'next' || command === 'previous') now.dispatch({ type: command });
      else if (command === 'map') now.setPanel(now.panel === 'map' ? null : 'map');
      else if (now.panel) now.close(); // one layer per press
      else now.onExit();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const toggle = (id: Panel) => choose(panel === id ? null : id);
  const sheet = 'hud-panel pointer-events-auto min-h-0 w-full max-w-md overflow-y-auto';

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 flex flex-col">
      {/* Exit, top right, belongs to the host so that it is there while the world loads. */}
      <div className="absolute inset-0 z-10 flex flex-col items-start gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button data-opener="menu" type="button" className="btn hud-btn pointer-events-auto min-w-20 shrink-0" aria-expanded={panel === 'menu'} onClick={() => toggle('menu')}>
          Menu
        </button>
        {panel === 'menu' && (
          <div role="group" aria-label="Menu" className={sheet}>
            <ul className="mb-4 divide-y divide-hairline border-y border-hairline">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <a className="flex min-h-12 items-center font-display text-2xl" href={href}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
            <Settings mute />
          </div>
        )}
      </div>

      <div className="hud-scrim mt-auto flex min-h-0 flex-col items-center gap-3 px-3 pt-16 short:pt-8 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8">
        {/* The live region is always mounted, so the guide's lines are announced when they appear. */}
        <div aria-live="polite" className="flex w-full justify-center empty:hidden">
          {panel === 'guide' && (
            <section aria-label="Aayush Jr." className={sheet}>
              <p className="meta mb-2">Aayush Jr. says (stand-in robot)</p>
              {lines.length === 0 && <p>{aside}</p>}
              {lines.map((line) => (
                <p key={line.text}>
                  {line.text} {!line.approved && <TodoMark />}
                </p>
              ))}
              <button type="button" className="btn mt-3" onClick={close}>
                Close
              </button>
            </section>
          )}
        </div>
        {open && (
          <section ref={card} tabIndex={-1} aria-label={open.title} className={sheet}>
            <h2 className="mb-2 font-display text-2xl">{open.title}</h2>
            {open.body({ onChapter: goToChapter, onRestart: restart })}
            <button type="button" className="btn mt-3" onClick={close}>
              Close card
            </button>
          </section>
        )}
        {panel === 'map' && (
          <nav aria-label="Journey map" className={sheet}>
            <ol className="mb-3 divide-y divide-hairline">
              {content.chapters.map((c) => (
                <li key={c.id}>
                  {BUILT_3D.includes(c.id) ? (
                    <button
                      type="button"
                      className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left hover:underline"
                      onClick={() => {
                        experienceStore.getState().goToChapter(c.id);
                        close();
                      }}
                    >
                      <span className="meta w-24 shrink-0">{c.label}</span> {c.title}
                    </button>
                  ) : (
                    <a className="flex min-h-11 items-center gap-3 text-stone hover:underline" href={chapterHash(c.id)}>
                      <span className="meta w-24 shrink-0">{c.label}</span> {c.title} (text only)
                    </a>
                  )}
                </li>
              ))}
            </ol>
            <button type="button" className="btn" onClick={close}>
              Close map
            </button>
          </nav>
        )}

        {/* The lower third. It steps aside for a panel but stays readable to a screen reader. */}
        <div aria-live="polite" className={panel ? 'sr-only' : 'w-full max-w-6xl short:pr-2'}>
          <p className="font-mono text-xs text-ink/70">
            {chapter.label}, view {stop + 1} of {STOPS.length}
          </p>
          <p className="font-display text-4xl leading-none font-light sm:text-6xl short:text-3xl">{title}</p>
          <p className="mt-2 max-w-md text-sm text-ink/80 short:sr-only">{shot.caption}</p>
        </div>

        {/* One list in walking order. Under 480px it shows this bay only, and all of them while More is open. */}
        {shot.scene === 'gallery' && !panel && (
          <nav aria-label="Exhibits" className="pointer-events-auto max-h-[40dvh] w-full max-w-6xl shrink-0 overflow-y-auto">
            {more && <p className="meta mb-1 min-[480px]:hidden">All exhibits</p>}
            <ol className="grid gap-2 min-[480px]:grid-cols-3 lg:grid-cols-6">
              {EXHIBITS.map(({ slug }) => {
                const project = findProject(content.projects, slug)!;
                return (
                  <li
                    key={slug}
                    className={more || slug === shot.exhibit ? '' : 'max-[479px]:hidden'}
                    onPointerEnter={() => onHighlight?.(slug)}
                    onPointerLeave={() => onHighlight?.(null)}
                    onFocus={() => onHighlight?.(slug)}
                    onBlur={() => onHighlight?.(null)}
                  >
                    <ProjectLink
                      slug={slug}
                      className={`btn hud-btn flex h-full w-full flex-col items-start justify-center text-left text-sm leading-tight ${slug === highlight ? 'underline underline-offset-4' : ''}`}
                    >
                      <span>{textOf(project.name)}</span>
                      <span className="text-xs text-ink/70">Status: {textOf(project.status)}</span>
                    </ProjectLink>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        {/* Under 640px the extra controls fold behind More, so they stay clear of the focal object. */}
        <div role="group" aria-label="Journey controls" className="pointer-events-auto flex shrink-0 flex-wrap justify-center gap-2">
          <button type="button" className="btn hud-btn min-w-12" aria-disabled={stop === 0} onClick={() => dispatch({ type: 'previous' })}>
            <span aria-hidden="true">←</span>
            <span className="max-sm:sr-only">&nbsp;Previous view</span>
          </button>
          <button data-next type="button" className="btn hud-btn min-w-12" aria-disabled={stop === STOPS.length - 1} onClick={() => dispatch({ type: 'next' })}>
            <span className="max-sm:sr-only">Next view&nbsp;</span>
            <span aria-hidden="true">→</span>
          </button>
          <button data-more type="button" className="btn hud-btn sm:hidden" aria-expanded={more} onClick={() => setMore(!more)}>
            More
          </button>
          <div className={`${more ? 'flex' : 'hidden'} order-first w-full flex-wrap justify-center gap-2 sm:order-none sm:contents`}>
            {shot.cards?.map((id) => (
              <button key={id} data-opener={id} type="button" className="btn hud-btn" aria-expanded={panel === id} onClick={() => choose(id)}>
                {CARDS[id].button}
              </button>
            ))}
            <button data-opener="guide" type="button" className="btn hud-btn" aria-expanded={panel === 'guide'} onClick={() => choose('guide')}>
              Aayush Jr. says
            </button>
            <button data-opener="map" type="button" className="btn hud-btn" aria-expanded={panel === 'map'} onClick={() => toggle('map')}>
              Map (M)
            </button>
          </div>
        </div>
        <p className="meta hidden text-center md:block short:hidden">Scroll, swipe or use the arrow keys to change view. M map, Esc closes a panel then exits</p>
      </div>
    </div>
  );
}
