/** The HTML controls over the canvas. No 3D imports: every interaction here works without the pointer. */
import { useEffect, useRef } from 'react';
import { TodoMark } from '../components/accessibility/Value.tsx';
import { content } from '../data/content.ts';
import { kiriLines } from '../data/kiri.ts';
import { uiStore } from '../stores/uiStore.ts';
import { chapterHash } from '../utils/nav.ts';
import { keyCommand, STOPS, type CameraAction } from './cameraStops.ts';

export type Panel = 'kiri' | 'map' | null;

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
  const kiriButton = useRef<HTMLButtonElement>(null);
  const mapButton = useRef<HTMLButtonElement>(null);
  const shot = STOPS[stop]!;

  const close = () => {
    const opener = panel === 'kiri' ? kiriButton : mapButton;
    setPanel(null);
    opener.current?.focus({ preventScroll: true });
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
      <div className="hud-panel max-w-sm self-start" aria-live="polite">
        <p className="eyebrow">
          Prologue · view {stop + 1} of {STOPS.length}
        </p>
        <p className="font-display text-xl">{shot.title}</p>
        <p className="text-sm text-mist">{shot.caption}</p>
      </div>

      <div className="flex min-h-0 flex-col items-start gap-2">
        {/* The live region is always mounted, so Kiri's lines are announced when they appear. */}
        <div aria-live="polite" className="max-w-sm">
          {panel === 'kiri' && (
            <section aria-label="Kiri" className="hud-panel">
              <p className="eyebrow">Kiri</p>
              {kiriLines.map((line) => (
                <p key={line.text}>{line.text}</p>
              ))}
              {kiriLines.some((line) => !line.approved) && (
                <p>
                  <TodoMark />
                </p>
              )}
              <button type="button" className="btn mt-2" onClick={close}>
                Close Kiri
              </button>
            </section>
          )}
        </div>
        {panel === 'map' && (
          <nav aria-label="Journey map" className="hud-panel min-h-0 overflow-y-auto">
            <ol>
              {content.chapters.map((c) => (
                <li key={c.id}>
                  <a className="link inline-flex min-h-11 items-center" href={chapterHash(c.id)} onClick={() => setPanel(null)}>
                    {c.label}: {c.title}
                  </a>
                </li>
              ))}
            </ol>
            <button type="button" className="btn mt-2" onClick={close}>
              Close map
            </button>
          </nav>
        )}
        <div role="group" aria-label="Journey controls" className="flex flex-wrap gap-2">
          <button type="button" className="btn hud-btn" aria-disabled={stop === 0} onClick={() => dispatch({ type: 'previous' })}>
            <span aria-hidden="true">←&nbsp;</span>Previous view
          </button>
          <button type="button" className="btn hud-btn" aria-disabled={stop === STOPS.length - 1} onClick={() => dispatch({ type: 'next' })}>
            Next view<span aria-hidden="true">&nbsp;→</span>
          </button>
          <button ref={kiriButton} type="button" className="btn hud-btn" aria-expanded={panel === 'kiri'} onClick={() => setPanel('kiri')}>
            Talk to Kiri
          </button>
          <button ref={mapButton} type="button" className="btn hud-btn" aria-expanded={panel === 'map'} onClick={() => setPanel(panel === 'map' ? null : 'map')}>
            Map (M)
          </button>
        </div>
        <p className="hidden rounded-sm bg-void/85 px-2 text-sm text-mist sm:block">
          Keys while the 3D view is focused: ← → change view, M map. Esc closes a panel, then exits 3D.
        </p>
      </div>
    </div>
  );
}
