/** Everything drawn over the world2 canvas: letterbox, title card, subtitles, the controls, lists and the info card. */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { QUALITIES } from '../components/navigation/Settings.tsx';
import { useCaption } from '../stores/captionStore.ts';
import { experienceStore, useExperience } from '../stores/experienceStore.ts';
import { useBubble } from '../features/bubble/bubbleStore.ts';
import { audio } from './audio/index.ts';
import { Icon } from './Icon.tsx';
import { SongCard } from './SongCard.tsx';
import { ControlsHint, GoBar, GoList, MiniMap, WIDE, useMedia } from './Navigate.tsx';
import type { BoardContent, Chapter } from './contracts.ts';
import { ui, useUi, type Runtime } from './runtime.ts';
import type { Session } from './session.ts';

const MapPanel = lazy(() => import('./MapPanel.tsx'));
const ReplyBubble = lazy(() => import('../features/bubble/ReplyBubble.tsx').then((m) => ({ default: m.ReplyBubble })));

/** The talk bar brings its own speech bubble; until it is open, the world shows the robot's lines itself. */
function useChatOpen(): boolean {
  const [open, setOpen] = useState(() => document.querySelector('.aj-talk') !== null);
  useEffect(() => {
    const seen = new MutationObserver(() => setOpen(document.querySelector('.aj-talk') !== null));
    seen.observe(document.body, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, []);
  return open;
}

function Joystick({ rt }: { rt: Runtime }) {
  const knob = useRef<HTMLSpanElement>(null);
  const end = () => {
    rt.input.stickX = rt.input.stickY = 0;
    if (knob.current) knob.current.style.transform = '';
  };
  return (
    <div
      role="group"
      aria-label="Left thumb movement joystick"
      className="w2-stick hud-stick"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.buttons) return;
        const r = e.currentTarget.getBoundingClientRect(), max = r.width * 0.36;
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        const s = Math.min(1, max / (Math.hypot(dx, dy) || 1));
        rt.input.stickX = (dx * s) / max;
        rt.input.stickY = (dy * s) / max;
        if (knob.current) knob.current.style.transform = `translate(${dx * s}px, ${dy * s}px)`;
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span ref={knob} aria-hidden="true" className="w2-stick-knob hud-stick-knob" />
    </div>
  );
}

function SoundButton() {
  const [muted, setMuted] = useState(audio.muted);
  return (
    <button
      type="button"
      className="btn hud-btn"
      aria-pressed={!muted}
      onClick={() => {
        audio.unlock();
        audio.setMuted(!muted);
        setMuted(!muted);
      }}
    >
      <Icon name={muted ? 'muted' : 'sound'} />
      {muted ? 'Sound off' : 'Sound on'}
    </button>
  );
}

function Subtitle() {
  const caption = useCaption((s) => s.caption);
  return (
    <div className="w2-caption-slot" aria-live="polite">
      {caption && (
        <p key={caption.id} className="w2-caption" data-w2-caption>
          {caption.speaker && <span className="w2-speaker">{caption.speaker}: </span>}
          {caption.text}
        </p>
      )}
    </div>
  );
}

function InfoCard() {
  const card = useUi((s) => s.card);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (card) close.current?.focus({ preventScroll: true });
  }, [card]);
  if (!card) return null;
  return (
    <section className="w2-card hud-panel" role="dialog" aria-labelledby="w2-card-title" data-bubble-avoid>
      <h2 id="w2-card-title" className="font-display text-heading">
        {card.title}
      </h2>
      {card.line && <p>{card.line}</p>}
      <div className="w2-card-actions">
        {card.link && (
          <a className="btn" href={card.link} {...(card.link.startsWith('#') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            {card.link.startsWith('#') ? 'Open' : 'Open live site'}
          </a>
        )}
        <button ref={close} type="button" className="btn" onClick={() => ui.setState({ card: null })}>
          Close
        </button>
      </div>
    </section>
  );
}

type List = 'chapters' | 'go' | 'quality' | null;

function Controls({ rt, session, chapters, boards, wide }: { rt: Runtime; session: Session; chapters: readonly Chapter[]; boards: readonly BoardContent[]; wide: boolean }) {
  const map = useUi((s) => s.map);
  const [list, setList] = useState<List>(null);
  const seen = useUi((s) => s.seen);
  const guiding = useUi((s) => s.guiding);
  const ready = useUi((s) => s.ready);
  const quality = useExperience((s) => s.quality);
  const touch = useMedia('(pointer: coarse)');
  const opener = useRef<HTMLButtonElement | null>(null);
  const close = () => {
    setList(null);
    opener.current?.focus({ preventScroll: true });
  };
  const toggle = (which: Exclude<List, null>) => (e: React.MouseEvent<HTMLButtonElement>) => {
    opener.current = e.currentTarget;
    setList(list === which ? null : which);
  };
  return (
    <>
      {list && <div aria-hidden="true" className="w2-outside" onClick={close} />}
      <div
        className="w2-controls"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && list) {
            e.stopPropagation();
            close();
          }
        }}
      >
        {list === 'chapters' && (
          <ul className="hud-list w2-list" id="w2-list" aria-label="Chapters">
            {chapters.length === 0 && <li className="w2-empty">No chapters yet.</li>}
            {[...chapters].sort((a, b) => a.n - b.n).map((chapter) => (
              <li key={chapter.id}>
                <button
                  type="button"
                  className="hud-list-item"
                  onClick={() => {
                    close();
                    void session.replay(chapter);
                  }}
                >
                  {chapter.n}. {chapter.title}
                  {seen.includes(chapter.id) && <span className="w2-seen">Seen</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {list === 'quality' && (
          <ul className="hud-list w2-list" id="w2-list" aria-label="Quality">
            {QUALITIES.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  className="hud-list-item"
                  aria-pressed={quality === q.id}
                  onClick={() => {
                    close();
                    experienceStore.getState().setQuality(q.id);
                  }}
                >
                  {q.label}
                  {quality === q.id && <span className="w2-seen">On</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {list === 'go' && <GoList rt={rt} session={session} boards={boards} onPick={close} />}
        <SoundButton />
        {/* A phone always gets the light village, so there is nothing to choose there. */}
        {!touch && (
          <button type="button" className="btn hud-btn" aria-expanded={list === 'quality'} aria-controls="w2-list" onClick={toggle('quality')}>
            <Icon name="quality" />
            Quality
          </button>
        )}
        <button
          type="button"
          className="btn hud-btn"
          aria-haspopup="dialog"
          aria-expanded={map}
          onClick={() => {
            setList(null);
            ui.setState({ map: !map });
          }}
        >
          <Icon name="map" />
          Map
        </button>
        {!wide && (
          <button type="button" className="btn hud-btn" aria-expanded={list === 'go'} aria-controls="w2-list" onClick={toggle('go')}>
            <Icon name="pin" />
            Go to
          </button>
        )}
        <button type="button" className="btn hud-btn" aria-expanded={list === 'chapters'} aria-controls="w2-list" onClick={toggle('chapters')}>
          <Icon name="book" />
          Chapters
        </button>
        <button
          type="button"
          className="btn w2-guide"
          disabled={guiding || !ready}
          onClick={() => {
            audio.unlock();
            setList(null);
            void session.guideMe();
          }}
        >
          <Icon name="spark" />
          {guiding ? 'Guiding' : 'Guide me'}
        </button>
      </div>
    </>
  );
}

export function Hud({ rt, session, chapters, boards, tier }: { rt: Runtime; session: Session; chapters: readonly Chapter[]; boards: readonly BoardContent[]; tier: 1 | 2 }) {
  const playing = useUi((s) => s.chapter);
  const riding = useUi((s) => s.riding);
  const note = useUi((s) => s.note);
  const fade = useUi((s) => s.fade);
  const effects = useUi((s) => s.effects);
  const chatOpen = useChatOpen();
  const speaking = useBubble((s) => s.reply !== null);
  const wide = useMedia(WIDE);
  const touch = useMedia('(pointer: coarse)');
  const map = useUi((s) => s.map);
  return (
    <div className="w2-hud" data-letterbox={playing !== null} data-riding={riding} data-tier={tier}>
      {(tier === 1 || !effects?.composer) && <div className="w2-vignette" aria-hidden="true" />}
      <div id="w2-chevron" className="w2-chevron" aria-hidden="true" />
      <div className="w2-bar w2-bar-top" aria-hidden="true" />
      <div className="w2-bar w2-bar-bottom" aria-hidden="true" />
      {playing?.phase === 'title' && (
        <div className="w2-title" data-w2-title aria-hidden="true">
          <p className="w2-title-label">Chapter {playing.chapter.n}</p>
          <p className="w2-title-name font-display">{playing.chapter.title}</p>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {playing ? `Chapter ${playing.chapter.n}: ${playing.chapter.title}` : ''}
      </p>
      <Subtitle />
      <SongCard />
      {playing ? (
        <div className="w2-chapter-controls">
          <div className="w2-chapter-skip">
            <button type="button" className="btn hud-btn" onClick={() => session.director.advance()}>
              Next
            </button>
            <button type="button" className="btn hud-btn" onClick={() => (session.director.skip(), void audio.narrate(''))}>
              Skip
            </button>
          </div>
          <SoundButton />
        </div>
      ) : riding ? null : (
        <>
          <Joystick rt={rt} />
          <Controls rt={rt} session={session} chapters={chapters} boards={boards} wide={wide} />
          {wide && <GoBar rt={rt} session={session} boards={boards} />}
          {wide && !map && <MiniMap rt={rt} session={session} />}
          {!map && <ControlsHint touch={touch} />}
          {map && (
            <Suspense fallback={null}>
              <MapPanel rt={rt} session={session} boards={boards} />
            </Suspense>
          )}
          <InfoCard />
        </>
      )}
      <p className="w2-note hud-hint" role="status" data-shown={note !== null}>
        {note}
      </p>
      {!chatOpen && speaking && !riding && (
        <Suspense fallback={null}>
          <ReplyBubble />
        </Suspense>
      )}
      <div className="w2-fade" data-on={fade} aria-hidden="true" />
    </div>
  );
}
