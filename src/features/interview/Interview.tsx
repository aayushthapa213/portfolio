import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';
import { enterWorld } from '../../components/navigation/enterWorld.ts';
import { Atmosphere } from './Atmosphere.tsx';
import { Dock } from './Dock.tsx';
import { PRIVACY, ROLE, TITLE } from './facts.ts';
import { Icon } from './Icons.tsx';
import { useLandingLife } from './lifecycle.ts';
import { NOTICES } from './notices.ts';
import { reducedMotion } from './env.ts';
import { preloadWorldImages } from './preload.ts';
import type { Notice, SessionState } from './session.ts';
import type StageComponent from './stages/Stage.tsx';
import { safeStorage } from './storage.ts';
import { useEngine } from './useEngine.ts';
import { useSession } from './useSession.ts';
import './interview.css';
import './motion.css';

type StageView = ComponentType<ComponentProps<typeof StageComponent>>;
const STAGE_TITLES = { projects: 'Projects', skills: 'Skills', journey: 'Journey', contact: 'Contact' };
let stageView: StageView | undefined;
const loadStage = () => import('./stages/Stage.tsx').then((m) => (stageView = m.default));

/**
 * The stage's code comes on its own, before the first tap if it can. Not React.lazy: that suspends once even when the code is
 * here, and React fills the gap at low priority, so his words could keep the first topic empty for a long moment.
 */
function Stage(props: ComponentProps<StageView>) {
  const [View, setView] = useState<StageView | undefined>(() => stageView);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (View) return;
    let live = true;
    loadStage().then(
      (v) => {
        if (!live) return;
        // the retry button goes with the message: its focus moves to the stage's Close, not to the page body
        if (document.activeElement === again.current) close.current?.focus({ preventScroll: true });
        setView(() => v);
      },
      () => {
        if (!live) return;
        setFailed(true);
        setRetrying(false);
      },
    );
    return () => {
      live = false;
    };
  }, [View, tries]);
  // The message and its button stay while it tries again, so a keyboard keeps its place.
  const retry = () => {
    if (retrying) return;
    if (tries > 0) return location.reload();
    setRetrying(true);
    setTries(1);
  };
  // The frame is here at once: Close must not wait for the rest, which can take seconds on a slow start.
  const { stage, session } = props;
  const title = STAGE_TITLES[stage.kind];
  return (
    <section key={stage.kind} className="iv-stage" aria-label={title} aria-busy={(!View && (!failed || retrying)) || undefined} data-kind={stage.kind}>
      <header className="iv-stage-bar">
        <h2>{title}</h2>
        {stage.kind === 'projects' && (
          <a className="iv-link" href="#projects">
            All projects
          </a>
        )}
        <button ref={close} type="button" className="iv-round" onClick={() => session.closeStage()} aria-label={`Close ${title}`}>
          <Icon name="close" />
        </button>
      </header>
      {View && <View {...props} />}
      {!View && failed && (
        // A second failure is most likely a new release: the old file is gone, and only a fresh page knows the new one.
        <div className="iv-stage-failed" role="alert">
          <p>This part did not load.</p>
          <button ref={again} type="button" className="iv-btn" aria-disabled={retrying || undefined} onClick={retry}>
            {retrying ? 'Trying again' : tries > 0 ? 'Reload the page' : 'Try again'}
          </button>
        </div>
      )}
    </section>
  );
}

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
  const [used, setUsed] = useState(() => safeStorage.getItem('iv:used') === '1');
  const [reread, setReread] = useState(false);
  const engine = useEngine(session, state, !suspended, intro);

  // Once the face has settled and the page is quiet, get ready for the first tap: the stage's code and the audio engine.
  useEffect(() => {
    if (suspended || !session) return;
    let idle = 0;
    const ready = () => {
      loadStage().catch(() => {}); // the tap tries again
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
    // asked in the next frame: asked here, it would lay out the new page inside React's first long task
    const first = requestAnimationFrame(fit);
    vv.addEventListener('resize', fit);
    return () => {
      cancelAnimationFrame(first);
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
  // The first Talk puts the privacy line away; from then on a quiet button brings it back. A live session has no room for it.
  const canReread = used && !staged && !state.on;
  const onTalk = () => {
    safeStorage.setItem('iv:used', '1');
    setUsed(true);
    setReread(false);
  };
  const greeting = !staged && !saying && !blocking;

  return (
    <div ref={root} className="iv" data-phase={state.phase} data-mode={staged ? 'stage' : 'idle'} data-on={state.on || undefined} data-intro={intro || undefined} data-suspended={suspended || undefined}>
      <Atmosphere active={!suspended} grain={engine.grain} />
      {/* A new canvas each time the landing resumes: destroy() gives the GPU context back, and a canvas never gets a second one. */}
      <canvas key={suspended ? 'covered' : 'live'} ref={engine.canvas} className="iv-face" aria-hidden="true" />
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

      {state.stage && session && <Stage stage={state.stage} session={session} />}

      <Dock session={session} state={state} light={engine.light} privacy={used ? canReread && reread : !state.on} onTalk={onTalk} />

      {canReread && (
        <button type="button" className="iv-textbtn iv-reread" aria-expanded={reread} aria-controls="iv-privacy" onClick={() => setReread(!reread)}>
          Privacy
        </button>
      )}

      <a className="iv-world" href="#journey" data-enter-world onClick={enterWorld} onPointerEnter={preloadWorldImages} onFocus={preloadWorldImages} onTouchStart={preloadWorldImages}>
        Explore my world
      </a>
      {!suspended && (
        <>
          <div className="iv-sr" role="status" aria-live="polite">
            {notice ? `${notice.title} ${notice.text}` : canReread && reread && state.phase === 'idle' ? PRIVACY : ''}
          </div>
          {/* His answers have their own region: a notice (the offline one) must not take the answer's place. */}
          <div className="iv-sr" role="status" aria-live="polite" data-said>
            {state.announce}
          </div>
        </>
      )}
      <div className="iv-cur" ref={engine.cursor} aria-hidden="true">
        <i className="iv-cur-dot" />
        <b className="iv-cur-ring" />
      </div>
    </div>
  );
}

/** What he is saying, or what he hears. The question keeps one line from the moment it is sent until the answer is over. */
function Words({ state }: { state: SessionState }) {
  const { phase, heard, caption } = state;
  const live = useRef<HTMLParagraphElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const spoken = useRef<DOMRect | null>(null);
  // Where the live words stand while he listens: a spoken question leaves from there, a typed one from the text field.
  useLayoutEffect(() => {
    if (phase === 'listening' && heard) spoken.current = live.current?.getBoundingClientRect() ?? null;
    else if (phase !== 'thinking') spoken.current = null;
  });
  // Beside an open stage a phone gives his words a fixed height: a longer answer scrolls along with the word he is at.
  useEffect(() => {
    const box = said.current?.parentElement;
    if (!box || box.scrollHeight <= box.clientHeight + 1) return;
    const word = said.current?.querySelectorAll<HTMLElement>('.w')[Math.max(0, state.revealed - 1)];
    if (!word) return;
    const down = word.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
    const up = word.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (down > 0 || up < 0) box.scrollTop += down > 0 ? down + 4 : up - 4;
  }, [state.revealed, caption]);
  if (phase === 'asking' || (phase === 'listening' && !heard))
    return (
      <p key="wait" className="iv-caption iv-hint" aria-hidden="true">
        {phase === 'asking' ? 'Allow the microphone to talk to me.' : "I'm listening."}
      </p>
    );
  if (phase === 'listening')
    return (
      <p key="hear" ref={live} className={`iv-caption ${heard.split(/\s+/).length > 9 || state.stage ? 'iv-long' : ''}`} aria-hidden="true">
        {heard}
      </p>
    );
  const words = caption.trim().split(/\s+/).filter(Boolean);
  return (
    <div key="say" ref={said} className="iv-said">
      {heard && <Asked key={heard} text={heard} from={() => spoken.current ?? document.getElementById('iv-input')?.getBoundingClientRect()} />}
      {phase !== 'thinking' && (
        <p className={`iv-caption ${words.length > 9 || state.stage ? 'iv-long' : ''}`} aria-hidden="true">
          {words.map((w, i) => (
            <Fragment key={i}>
              <span className={i < state.revealed ? 'w on' : 'w'}>{w}</span>{' '}
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}

/** The question in its line. It travels there from where it was asked, and glides on when the answer makes room for itself. */
function Asked({ text, from }: { text: string; from: () => DOMRect | undefined }) {
  const line = useRef<HTMLParagraphElement>(null);
  const was = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = line.current;
    if (!el?.animate || reducedMotion()) return;
    // offsets, not the drawn place: a glide that is still running must not count as a move
    const home = el.getBoundingClientRect();
    const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    const now = { x: home.left - shift.e, y: home.top - shift.f };
    const first = was.current === null;
    const start = first ? from() : null;
    const before = first ? start && { x: start.left + (start === undefined ? 0 : 20), y: start.top + start.height / 2 - home.height / 2 } : was.current;
    was.current = now;
    if (!before) return;
    const dx = before.x - now.x + (first ? 0 : shift.e);
    const dy = before.y - now.y + (first ? 0 : shift.f);
    if (Math.abs(dx - shift.e) < 1.5 && Math.abs(dy - shift.f) < 1.5) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)`, opacity: first ? 0.35 : 1 }, { transform: 'none', opacity: 1 }], { duration: first ? 420 : 320, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  });
  return (
    <p ref={line} className="iv-heard">
      You asked: {text}
    </p>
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
