/** The HTML controls over the canvas. No 3D imports: every interaction here works without the pointer. */
import { useEffect, useRef, useState } from 'react';
import { TodoMark } from '../components/accessibility/Value.tsx';
import { MuteToggle } from '../components/navigation/Settings.tsx';
import { BUILT_3D } from '../data/chapters.ts';
import { content } from '../data/content.ts';
import { linesFor } from '../data/kiri.ts';
import { textOf } from '../data/select.ts';
import { ProjectLink } from '../features/projects/ProjectLink.tsx';
import { uiStore } from '../stores/uiStore.ts';
import { chapterHash } from '../utils/nav.ts';
import { keyCommand, STOPS, stopForChapter, type CameraAction, type CardId } from './cameraStops.ts';
import { CARDS } from './StoryCard.tsx';

export type Panel = 'kiri' | 'map' | CardId | null;

interface Props {
  stop: number;
  dispatch: (action: CameraAction) => void;
  panel: Panel;
  setPanel: (panel: Panel) => void;
  caseStudyOpen: boolean;
  onExit: () => void;
}

export function JourneyHud({ stop, dispatch, panel, setPanel, caseStudyOpen, onExit }: Props) {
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
  const exhibit = content.projects[0]!;
  const open = panel && panel !== 'kiri' && panel !== 'map' ? CARDS[panel] : null;

  useEffect(() => {
    if (open) card.current?.focus({ preventScroll: true });
  }, [open]);

  const close = () => {
    const opener = root.current?.querySelector<HTMLElement>(`[data-opener="${panel}"]`);
    setPanel(null);
    opener?.focus({ preventScroll: true });
    if (document.activeElement !== opener) root.current?.querySelector<HTMLElement>('[data-more]')?.focus({ preventScroll: true });
  };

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

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-2 p-3 sm:p-5 [&>*]:pointer-events-auto">
      <div className="hud-panel max-w-sm self-start max-[479px]:max-w-[calc(100%-7.5rem)]" aria-live="polite">
        <p className="eyebrow">
          {chapter.label} · view {stop + 1} of {STOPS.length}
        </p>
        <p className="font-display text-xl">{shot.title}</p>
        <p className="text-sm text-mist max-[479px]:sr-only">{shot.caption}</p>
      </div>

      <div className="flex min-h-0 flex-col items-start gap-2">
        {/* The live region is always mounted, so Kiri's lines are announced when they appear. */}
        <div aria-live="polite" className="max-w-sm">
          {panel === 'kiri' && (
            <section aria-label="Kiri" className="hud-panel">
              <p className="eyebrow">Kiri</p>
              {linesFor(shot.id).map((line) => (
                <p key={line.text}>
                  {line.text} {!line.approved && <TodoMark />}
                </p>
              ))}
              <button type="button" className="btn mt-2" onClick={close}>
                Close Kiri
              </button>
            </section>
          )}
        </div>
        {open && (
          <section ref={card} tabIndex={-1} aria-label={open.title} className="hud-panel min-h-0 max-w-md overflow-y-auto">
            <p className="font-display text-xl">{open.title}</p>
            {open.body()}
            <button type="button" className="btn mt-2" onClick={close}>
              Close card
            </button>
          </section>
        )}
        {panel === 'map' && (
          <nav aria-label="Journey map" className="hud-panel min-h-0 overflow-y-auto">
            <ol>
              {content.chapters.map((c) => (
                <li key={c.id}>
                  <a
                    className="link inline-flex min-h-11 items-center"
                    href={chapterHash(c.id)}
                    onClick={() => {
                      setPanel(null);
                      // The hash may already name this chapter, so move the camera here too.
                      const index = stopForChapter(c.id);
                      if (index !== null) dispatch({ type: 'goto', index });
                    }}
                  >
                    {c.label}: {c.title}
                    {!BUILT_3D.includes(c.id) && ' (3D scene coming)'}
                  </a>
                </li>
              ))}
            </ol>
            <button type="button" className="btn mt-2" onClick={close}>
              Close map
            </button>
          </nav>
        )}
        {/* Under 480px the controls collapse to one short bar, so they stay clear of the focal object. */}
        <div role="group" aria-label="Journey controls" className="flex flex-wrap gap-2">
          <button type="button" className="btn hud-btn" aria-disabled={stop === 0} onClick={() => dispatch({ type: 'previous' })}>
            <span aria-hidden="true">←</span>
            <span className="max-[479px]:sr-only">&nbsp;Previous view</span>
          </button>
          <button type="button" className="btn hud-btn" aria-disabled={stop === STOPS.length - 1} onClick={() => dispatch({ type: 'next' })}>
            <span className="max-[479px]:sr-only">Next view&nbsp;</span>
            <span aria-hidden="true">→</span>
          </button>
          {/* The exhibit's action stays on the bar; on a phone its label is shortened to fit. */}
          {shot.id === 'pedestal' && (
            <ProjectLink slug={exhibit.slug} className="btn btn-primary" label={`Open case study: ${textOf(exhibit.name)}`}>
              <span className="min-[480px]:hidden">Case study</span>
              <span className="max-[479px]:hidden">Open case study: {textOf(exhibit.name)}</span>
            </ProjectLink>
          )}
          <button data-more type="button" className="btn hud-btn min-[480px]:hidden" aria-expanded={more} onClick={() => setMore(!more)}>
            More
          </button>
          <div className={`${more ? 'flex' : 'hidden'} order-first w-full flex-wrap gap-2 min-[480px]:order-none min-[480px]:contents`}>
            {shot.cards?.map((id) => (
              <button key={id} data-opener={id} type="button" className="btn hud-btn" aria-expanded={panel === id} onClick={() => choose(id)}>
                {CARDS[id].button}
              </button>
            ))}
            <button data-opener="kiri" type="button" className="btn hud-btn" aria-expanded={panel === 'kiri'} onClick={() => choose('kiri')}>
              Talk to Kiri
            </button>
            <button data-opener="map" type="button" className="btn hud-btn" aria-expanded={panel === 'map'} onClick={() => choose(panel === 'map' ? null : 'map')}>
              Map (M)
            </button>
            <MuteToggle className="hud-btn rounded-sm border border-stone px-3" />
          </div>
        </div>
        <p className="hidden rounded-sm bg-void/85 px-2 text-sm text-mist sm:block">
          Keys while the 3D view is focused: ← → change view, M map. Esc closes a panel, then exits 3D.
        </p>
      </div>
    </div>
  );
}
