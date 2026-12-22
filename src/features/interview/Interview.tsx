import { lazy, Suspense, useEffect, useRef } from 'react';
import { enterWorld } from '../../components/navigation/enterWorld.ts';
import { TITLE, ROLE, LABEL, GREETING, PRIVACY } from './facts.ts';
import { VOICE_QUESTIONS } from './contract.ts';
import { useLandingLife } from './lifecycle.ts';
import { NOTICES } from './notices.ts';
import { preloadWorldImages } from './preload.ts';
import type { Session, SessionState } from './session.ts';
import { useSession } from './useSession.ts';
import { Atmosphere } from './Atmosphere.tsx';
import { Dock } from './Dock.tsx';
import { useEngine } from './useEngine.ts';
import './interview.css';

const Stage = lazy(() => import('./stages/Stage.tsx'));

/**
 * The landing: his AI version. The shell (text, controls) is plain DOM and is there before the face loads. While the world or a
 * case study covers the page nothing in <Live> runs; the shell stays so focus has somewhere to come back to.
 */
export function Interview() {
  const suspended = useLandingLife((s) => s.suspended);
  const intro = useLandingLife((s) => s.intro);
  const { session, state } = useSession(!suspended);
  const root = useRef<HTMLDivElement>(null);
  const engine = useEngine(root, session, state, !suspended, intro);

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

  // Escape ends the session; hiding the tab stops the mic and the voice.
  useEffect(() => {
    if (suspended || !session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && (state.on || state.phase !== 'idle' || state.stage)) session.end();
    };
    const onHide = () => document.hidden && state.phase !== 'idle' && session.end();
    addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [suspended, session, state.on, state.phase, state.stage]);

  const notice = state.notice ? NOTICES[state.notice] : null;
  const live = notice ? `${notice.title}. ${notice.text}` : state.announce;
  const stageOpen = state.stage !== null;
  const talking = state.phase === 'thinking' || state.phase === 'speaking' || state.phase === 'listening' || state.phase === 'asking';
  const showCaption = state.caption !== '' || state.phase === 'listening' || state.phase === 'asking';

  return (
    <div ref={root} className="iv" data-phase={state.phase} data-mode={stageOpen ? 'stage' : 'idle'} data-notice={state.notice ?? undefined} data-intro={intro || undefined} data-suspended={suspended || undefined}>
      <Atmosphere active={!suspended} grain={engine.grain} />
      <canvas ref={engine.canvas} className="iv-face" aria-hidden="true" />
      <div ref={engine.box} className="iv-facebox" role="img" aria-label="Portrait of Aayush drawn with small dots" />
      <div className="iv-halo" aria-hidden="true" />
      <p className="iv-label">
        <i aria-hidden="true" />
        {LABEL}
      </p>

      <section className="iv-talk" aria-label="Conversation">
        <h1 className={`iv-greet ${talking || stageOpen ? 'iv-away' : ''}`}>{GREETING}</h1>
        <p className="iv-title">{TITLE}</p>
        <p className="iv-role">{ROLE}</p>
        {showCaption && <Caption key={captionKey(state)} state={state} />}
        {state.phase === 'idle' && state.heard && !state.caption && <p className="iv-heard">{state.heard}</p>}
        {notice && session && <NoticeCard state={state} session={session} />}
        {state.phase !== 'idle' && state.heard && state.caption && state.heard !== state.caption && <p className="iv-heard">You asked: {state.heard}</p>}
      </section>

      {stageOpen && session && (
        <Suspense fallback={<div className="iv-stage iv-stage-wait" />}>
          <Stage stage={state.stage!} session={session} />
        </Suspense>
      )}

      <Dock session={session} state={state} light={engine.light} privacy={PRIVACY} voiceTotal={VOICE_QUESTIONS} />

      <a className="iv-world" href="#journey" data-enter-world data-cursor="Open" onClick={enterWorld} onPointerEnter={preloadWorldImages} onFocus={preloadWorldImages} onTouchStart={preloadWorldImages}>
        Explore my world
      </a>
      {!suspended && (
        <div className="iv-sr" role="status" aria-live="polite">
          {live}
        </div>
      )}
      <div className="iv-cur" ref={engine.cursor} aria-hidden="true">
        <i className="iv-cur-dot" />
        <b className="iv-cur-ring">
          <span className="iv-cur-label" />
        </b>
      </div>
    </div>
  );
}

/** A new line of text swaps in with a small blur and rise; the words of one reply do not re-key it. */
const captionKey = (s: SessionState) => (s.phase === 'listening' || s.phase === 'asking' ? 'listen' : s.phase === 'thinking' ? 'think' : 'say');

function Caption({ state }: { state: SessionState }) {
  const listening = state.phase === 'listening' || state.phase === 'asking';
  const words = state.caption.trim().split(/\s+/).filter(Boolean);
  const text = listening && !state.heard ? (state.phase === 'asking' ? 'Waiting for your microphone' : 'Go ahead, I am listening') : null;
  return (
    <p className={`iv-caption ${listening ? 'iv-say' : ''} ${text ? 'iv-hint' : ''} ${words.length > 10 ? 'iv-long' : ''}`} aria-hidden="true">
      {text ??
        words.map((w, i) => (
          <span key={i} className={listening || i < state.revealed ? 'w on' : 'w'}>
            {w}{' '}
          </span>
        ))}
    </p>
  );
}

function NoticeCard({ state, session }: { state: SessionState; session: Session }) {
  const n = NOTICES[state.notice!];
  return (
    <aside className="iv-notice" data-notice={state.notice} aria-label={n.title}>
      <p className="iv-notice-title">{n.title}</p>
      <p>{n.text}</p>
      <div className="iv-notice-act">
        {n.action === 'retry' && (
          <button type="button" className="iv-btn" onClick={() => session.toggleMic()}>
            Try again
          </button>
        )}
        <button type="button" className="iv-btn iv-btn-quiet" onClick={() => session.dismissNotice()}>
          Dismiss
        </button>
      </div>
    </aside>
  );
}

