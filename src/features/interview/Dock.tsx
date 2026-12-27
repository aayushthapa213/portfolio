import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MutableRefObject } from 'react';
import { media } from './env.ts';
import { PRIVACY, PRIVACY_SHORT, TOPICS } from './facts.ts';
import { Icon } from './Icons.tsx';
import type { Session, SessionState } from './session.ts';
import { TalkDots } from './TalkDots.tsx';

interface Props {
  session: Session | null;
  state: SessionState;
  light: MutableRefObject<HTMLElement | null>;
  /** The privacy line stands under the controls: until Talk is used, and again when it is asked for. */
  privacy: boolean;
  onTalk: () => void;
}

/** What the talk button shows and does in each state. */
function talkFace({ phase, on }: SessionState): { icon: 'mic' | 'stop' | 'wait'; word: string; label: string } {
  if (phase === 'listening' || phase === 'asking') return { icon: 'stop', word: 'Stop', label: 'Stop listening' };
  if (phase === 'thinking') return { icon: 'wait', word: 'Thinking', label: 'Thinking. Press to stop' };
  if (phase === 'speaking') return on ? { icon: 'mic', word: 'Cut in', label: 'Cut in and talk' } : { icon: 'stop', word: 'Stop', label: 'Stop speaking' };
  return { icon: 'mic', word: 'Talk', label: 'Talk to Aayush' };
}

/** The controls: the talk button first, the text field beside it, and the four topic keys, always all four. */
export function Dock({ session, state, light, privacy, onTalk }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const face = talkFace(state);

  // A notice that points at the text field focuses it.
  useEffect(() => {
    if (state.focusField > 0) input.current?.focus({ preventScroll: true });
  }, [state.focusField]);

  const talk = () => {
    onTalk();
    session?.toggleMic();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || !session) return;
    setText('');
    // With a mouse and keys the field stays ready for the next question (focused before the send, as focusing cuts him off).
    // On touch it lets go, so the on-screen keyboard folds away from the answer.
    if (media('(pointer: fine)')) input.current?.focus({ preventScroll: true });
    else input.current?.blur();
    void session.submit(v);
  };
  const left = state.spokenLeft;

  return (
    <footer className="iv-dock">
      {state.on && (
        <div className="iv-session">
          {left !== null && state.voice !== false && <p className="iv-left">{`${left} voice question${left === 1 ? '' : 's'} left`}</p>}
          <button type="button" className="iv-textbtn" onClick={() => session?.stop()}>
            End session
          </button>
        </div>
      )}
      <div className="iv-row">
        <button type="button" className="iv-mic" ref={(el) => void (light.current = el)} data-icon={face.icon} aria-label={face.label} onClick={talk}>
          <span className="iv-mic-word">
            {face.icon === 'mic' && <Icon name="mic" />}
            {face.icon === 'stop' && <i className="iv-stop" aria-hidden="true" />}
            <span>{face.word}</span>
          </span>
          <TalkDots phase={state.phase} />
        </button>
        <form className="iv-ask" onSubmit={submit} autoComplete="off">
          <label className="iv-sr" htmlFor="iv-input">
            Type a question for Aayush
          </label>
          <input
            id="iv-input"
            ref={input}
            type="text"
            value={text}
            placeholder="Or type a question"
            enterKeyHint="send"
            maxLength={280}
            onChange={(e) => {
              setText(e.target.value);
              session?.cut();
            }}
            onFocus={() => session?.cut()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setText('');
                input.current?.blur();
              }
            }}
          />
          <button type="submit" className="send" aria-label="Send question" data-ready={text.trim() ? true : undefined} disabled={!text.trim()}>
            <Icon name="send" />
          </button>
        </form>
      </div>
      {privacy && <p id="iv-privacy" className="iv-privacy">{state.stage ? PRIVACY_SHORT : PRIVACY}</p>}
      <TopicKeys session={session} topic={state.topic} />
    </footer>
  );
}

function TopicKeys({ session, topic }: { session: Session | null; topic: SessionState['topic'] }) {
  const row = useRef<HTMLDivElement>(null);
  // The marker slides under the active key; it is measured, so it fits the word at any size.
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const place = () => {
      const key = el.querySelector<HTMLElement>('[aria-pressed="true"] span');
      el.toggleAttribute('data-marked', key !== null);
      if (!key) return;
      el.style.setProperty('--mx', `${key.getBoundingClientRect().left - el.getBoundingClientRect().left}px`);
      el.style.setProperty('--mw', String(key.offsetWidth));
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [topic]);
  return (
    <div ref={row} className="iv-keys" role="group" aria-label="Topics">
      {TOPICS.map((t) => (
        <button key={t.topic} type="button" className="iv-key" aria-pressed={topic === t.topic} onClick={() => void session?.showTopic(t.topic)}>
          <span>{t.label}</span>
        </button>
      ))}
      <i className="iv-marker" aria-hidden="true" />
    </div>
  );
}
