import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { TOPICS } from './facts.ts';
import type { Session, SessionState } from './session.ts';

const LABEL = { asking: 'Allow mic', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' } as const;

interface Props {
  session: Session | null;
  state: SessionState;
  light: MutableRefObject<HTMLElement | null>;
  privacy: string;
  voiceTotal: number;
}

/** Status bar or topic keys, the talk button, and the quiet text field that grows when used. */
export function Dock({ session, state, light, privacy, voiceTotal }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [used, setUsed] = useState(() => sessionStorage.getItem('iv:used') === '1');
  const busy = state.phase !== 'idle';
  const label = busy ? LABEL[state.phase as keyof typeof LABEL] : null;

  // A notice that points at the text field opens it and focuses it.
  useEffect(() => {
    if (state.focusField > 0) {
      setOpen(true);
      input.current?.focus({ preventScroll: true });
    }
  }, [state.focusField]);

  const talk = () => {
    if (!used) {
      sessionStorage.setItem('iv:used', '1');
      setUsed(true);
    }
    session?.toggleMic();
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || !session) return;
    setText('');
    setOpen(false);
    input.current?.blur();
    void session.submit(v);
  };
  const left = state.spokenLeft;
  const showLeft = (state.on || busy) && left !== null && state.voice !== false;
  const active = state.stage ? state.stage.kind : null;

  return (
    <footer className="iv-dock">
      <div className="iv-slot">
        {label ? (
          <div className="iv-sbar" data-phase={state.phase}>
            <span className="pulse" aria-hidden="true" />
            <span className="sl">{label}</span>
            <button type="button" className="stop" data-cursor="End" onClick={() => session?.end()} aria-label="End conversation">
              End
            </button>
          </div>
        ) : (
          <div className="iv-chips" role="group" aria-label="Topics">
            {TOPICS.map((t, i) => (
              <button key={t.topic} type="button" className="iv-chip" data-cursor="Ask" aria-pressed={active === t.topic ? true : undefined} onClick={() => void session?.showTopic(t.topic)}>
                <b>{String(i + 1).padStart(2, '0')}</b>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="iv-left" aria-hidden={!showLeft} data-on={showLeft || undefined}>
        {showLeft ? `${left} of ${voiceTotal} voice question${left === 1 ? '' : 's'} left` : ''}
      </p>
      <div className="iv-micwrap" ref={(el) => void (light.current = el)}>
        <button type="button" className="iv-mic" data-cursor={state.on ? 'End' : 'Talk'} aria-pressed={state.on} aria-label={state.on ? 'End conversation' : 'Talk to Aayush'} onClick={talk}>
          <svg className="i-mic" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
            <rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <svg className="i-stop" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" />
          </svg>
        </button>
        <span className="iv-taphint" aria-hidden="true">
          <i />
          Tap to talk
        </span>
      </div>
      {!used && !busy && <p className="iv-privacy">{privacy}</p>}
      <form className={`iv-ask ${open || text ? 'open' : ''}`} onSubmit={submit} autoComplete="off">
        <label className="iv-sr" htmlFor="iv-input">
          Type a question for Aayush
        </label>
        <input
          id="iv-input"
          ref={input}
          type="text"
          value={text}
          placeholder="or type a question"
          enterKeyHint="send"
          maxLength={280}
          onChange={(e) => {
            setText(e.target.value);
            session?.cut();
          }}
          onFocus={() => {
            setOpen(true);
            session?.cut();
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setText('');
              input.current?.blur();
            }
          }}
        />
        <button type="submit" className="send" aria-label="Send question" data-cursor="Send" disabled={!text.trim()}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M4 12h15M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
    </footer>
  );
}
