import { lazy, Suspense, useEffect, useRef } from 'react';
import { enterWorld } from '../../components/navigation/enterWorld.ts';
import { Atmosphere } from './Atmosphere.tsx';
import { Dock } from './Dock.tsx';
import { ROLE, TITLE } from './facts.ts';
import { useLandingLife } from './lifecycle.ts';
import { NOTICES } from './notices.ts';
import { preloadWorldImages } from './preload.ts';
import type { Notice, SessionState } from './session.ts';
import { useEngine } from './useEngine.ts';
import { useSession } from './useSession.ts';
import './interview.css';

const loadStage = () => import('./stages/Stage.tsx');
const Stage = lazy(loadStage);

/**
 * The landing: his AI version. One grid (interview.css) places the face, his words, the stage and the controls, so nothing
 * can lie on anything else. The shell is plain DOM and is there before the face loads. While the world or a case study
 * covers the page nothing here runs; the shell stays so focus has somewhere to come back to.
 */
export function Interview() {
  const suspended = useLandingLife((s) => s.suspended);
  const intro = useLandingLife((s) => s.intro);
  const { session, state } = useSession(!suspended);
  const root = useRef<HTMLDivElement>(null);
  const engine = useEngine(session, state, !suspended, intro);

  // Once the face has settled and the page is quiet, get ready for the first tap: the stage's code and the audio engine.
  useEffect(() => {
    if (suspended || !session) return;
    let idle = 0;
    const ready = () => {
      void loadStage();
      session.warm();
    };
    const timer = window.setTimeout(() => (window.requestIdleCallback ? (idle = window.requestIdleCallback(ready, { timeout: 1500 })) : ready()), 2200);
    return () => {
      window.clearTimeout(timer);
      window.cancelIdleCallback?.(idle);
    };
  }, [suspended, session]);

  // The keyboard must not cover the field: follow the visible viewport (iOS does not shrink the layout viewport).
  useEffect(() => {
    const vv = window.visualViewport;
    const el = root.current;
    if (suspended || !vv || !el) return;
    const fit = () => el.style.setProperty('--iv-vvh', vv.height + 'px');
    fit();
    vv.addEventListener('resize', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      el.style.removeProperty('--iv-vvh');
    };
  }, [suspended]);

  // Escape stops him or the mic first, then closes the stage; hiding the tab stops the mic and the voice.
  useEffect(() => {
    if (suspended || !session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (state.phase !== 'idle' || state.on) session.stop();
      else session.end();
    };
    const onHide = () => document.hidden && state.phase !== 'idle' && session.stop();
    addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [suspended, session, state.on, state.phase]);

  const notice = state.notice ? NOTICES[state.notice] : null;
  const staged = state.stage !== null;
  const saying = state.phase !== 'idle' || state.caption !== '';
  // A notice that needs a decision takes the headline's place; "offline" sits under the answer it explains.
  const blocking = notice !== null && state.notice !== 'offline' && state.phase === 'idle';
  const greeting = !staged && !saying && !blocking;

  return (
    <div ref={root} className="iv" data-phase={state.phase} data-mode={staged ? 'stage' : 'idle'} data-on={state.on || undefined} data-intro={intro || undefined} data-suspended={suspended || undefined}>
      <Atmosphere active={!suspended} grain={engine.grain} />
      <canvas ref={engine.canvas} className="iv-face" aria-hidden="true" />
      <div ref={engine.box} className="iv-facebox" role="img" aria-label="Portrait of Aayush drawn with small dots" />

      <section className="iv-talk" aria-label="Conversation">
        <h1 className={greeting ? 'iv-greet' : 'iv-sr'}>
          <span>Hi, I&apos;m Aayush.</span> <span>Ask me anything.</span>
        </h1>
        {greeting && (
          <div className="iv-intro">
            <p className="iv-title">{TITLE}</p>
            <p className="iv-role">{ROLE}</p>
          </div>
        )}
        {!blocking && saying && <Words state={state} />}
        {state.notice && (blocking || state.notice === 'offline') && <NoticeText kind={state.notice} />}
      </section>

      {state.stage && session && (
        <Suspense fallback={<div className="iv-stage" />}>
          <Stage stage={state.stage} session={session} />
        </Suspense>
      )}

      <Dock session={session} state={state} light={engine.light} />

      <a className="iv-world" href="#journey" data-enter-world onClick={enterWorld} onPointerEnter={preloadWorldImages} onFocus={preloadWorldImages} onTouchStart={preloadWorldImages}>
        Explore my world
      </a>
      {!suspended && (
        <div className="iv-sr" role="status" aria-live="polite">
          {notice ? `${notice.title} ${notice.text}` : state.announce}
        </div>
      )}
      <div className="iv-cur" ref={engine.cursor} aria-hidden="true">
        <i className="iv-cur-dot" />
        <b className="iv-cur-ring" />
      </div>
    </div>
  );
}

/** What he is saying, or what he hears. A new kind of line swaps in with a small blur and rise; words of one reply do not. */
function Words({ state }: { state: SessionState }) {
  const { phase, heard, caption } = state;
  if (phase === 'asking' || (phase === 'listening' && !heard))
    return (
      <p key="wait" className="iv-caption iv-hint" aria-hidden="true">
        {phase === 'asking' ? 'Allow the microphone to talk to me.' : "I'm listening."}
      </p>
    );
  if (phase === 'thinking')
    return (
      <p key="think" className="iv-caption iv-long iv-hint" aria-hidden="true">
        {heard}
      </p>
    );
  const words = caption.trim().split(/\s+/).filter(Boolean);
  return (
    <div key={phase === 'listening' ? 'hear' : 'say'} className="iv-said">
      {heard && phase !== 'listening' && <p className="iv-heard">You asked: {heard}</p>}
      <p className={`iv-caption ${words.length > 9 || state.stage ? 'iv-long' : ''}`} aria-hidden="true">
        {words.map((w, i) => (
          <span key={i} className={phase === 'listening' || i < state.revealed ? 'w on' : 'w'}>
            {w}{' '}
          </span>
        ))}
      </p>
    </div>
  );
}

function NoticeText({ kind }: { kind: Notice }) {
  const n = NOTICES[kind];
  return (
    <aside className="iv-notice" data-notice={kind} aria-label={n.title}>
      <p className="iv-notice-title">{n.title}</p>
      {n.text && <p>{n.text}</p>}
    </aside>
  );
}
