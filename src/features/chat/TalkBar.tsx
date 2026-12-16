/**
 * How the visitor talks to Aayush Jr.: one compact bar (field and mic) with a small menu. The answer is not shown here;
 * it goes to the speech bubble at the robot's mouth. Lazy chunk.
 */
import { useEffect, useRef, useState } from 'react';
import { robotStore } from '../../stores/robotStore.ts';
import { bubbleStore } from '../bubble/bubbleStore.ts';
import { ask, type Turn } from './client.ts';
import { FIXED_LINES } from './intents.ts';
import { currentLandmark } from './landmark.ts';
import { canListen, listen } from './listen.ts';
import { forgetHistory, loadHistory, saveHistory } from './memory.ts';
import { goToPlace } from './navigate.ts';
import { speakReply, stopVoice, unlockVoice } from './voice.ts';

const VOICE_KEY = 'aj:voice';
const readVoiceOn = () => {
  try {
    return localStorage.getItem(VOICE_KEY) !== 'off';
  } catch {
    return true;
  }
};

const TRY = ['Who is Aayush?', 'Show me the projects', 'What is this?'];
const plain = (s: string) => s.replace(/’/g, "'");
const RECORDED = new Set(Object.values(FIXED_LINES).map(plain));

const icon = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export default function TalkBar({ onClose }: { onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(loadHistory);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  const [voiceOn, setVoiceOn] = useState(readVoiceOn);
  const [menu, setMenu] = useState<'closed' | 'menu' | 'history'>('closed');
  const [mine, setMine] = useState<{ id: number; text: string } | null>(null);
  const [asked, setAsked] = useState(false);
  const [mic] = useState(canListen);
  const input = useRef<HTMLInputElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const ear = useRef<ReturnType<typeof listen> | null>(null);
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;

  useEffect(() => {
    // On a phone, focusing the field would throw the keyboard over the robot.
    if (matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
    return () => {
      request.current?.abort();
      ear.current?.cancel();
      stopVoice();
      bubbleStore.getState().clear();
      robotStore.getState().set('idle');
    };
  }, []);

  useEffect(() => {
    if (!mine) return;
    const id = window.setTimeout(() => setMine(null), 2800);
    return () => window.clearTimeout(id);
  }, [mine]);

  const send = async (raw: string) => {
    const message = raw.trim().slice(0, 300);
    if (!message || request.current) return;
    unlockVoice();
    stopVoice();
    setDraft('');
    setNote('');
    setMenu('closed');
    setAsked(true);
    setMine({ id: Date.now(), text: message });
    const history = turns;
    const withMine: Turn[] = [...history, { role: 'user', content: message }];
    setTurns(withMine);
    setBusy(true);
    const bubble = bubbleStore.getState();
    const id = bubble.begin();
    robotStore.getState().set('thinking');
    const abort = (request.current = new AbortController());
    try {
      const reply = await ask(message, history, currentLandmark(), { onText: (text) => bubble.patch(id, { text }), onGo: goToPlace }, abort.signal);
      const next: Turn[] = [...withMine, { role: 'assistant', content: reply }];
      setTurns(next);
      saveHistory(next);
      robotStore.getState().set('speaking');
      const rest = () => {
        bubble.patch(id, { quiet: true });
        if (robotStore.getState().state === 'speaking') robotStore.getState().set('idle');
      };
      if (voiceOnRef.current) {
        const recorded = RECORDED.has(plain(reply));
        bubble.patch(id, { text: reply, done: true, pace: recorded ? 'wait' : 'stream' });
        speakReply(
          reply,
          () => {
            // Nothing could be played: the words must still appear.
            if (bubbleStore.getState().reply?.pace === 'wait') bubble.patch(id, { pace: 'stream' });
            rest();
          },
          (seconds) => {
            if (recorded) bubble.patch(id, { pace: seconds ?? 'stream' });
          },
        );
      } else {
        bubble.patch(id, { text: reply, done: true });
        rest();
      }
    } catch {
      /* cancelled by closing or by Forget me */
    } finally {
      if (request.current === abort) request.current = null;
      setBusy(false);
    }
  };

  const tapMic = () => {
    if (listening) return ear.current?.stop();
    if (request.current) return;
    unlockVoice();
    stopVoice(); // never listen while speaking
    bubbleStore.getState().clear();
    setNote('');
    setMenu('closed');
    setListening(true);
    robotStore.getState().set('listening');
    ear.current = listen({
      onHeard: setDraft,
      onDone: (text, problem) => {
        ear.current = null;
        setListening(false);
        robotStore.getState().set('idle');
        if (problem) setNote('I can’t use the mic here. You can type instead.');
        else if (text) void send(text);
        else setNote('I didn’t catch that. Try again, or type it.');
      },
    });
  };

  const toggleVoice = () => {
    const on = !voiceOn;
    setVoiceOn(on);
    if (on) unlockVoice();
    else stopVoice();
    try {
      localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
    } catch {
      /* the choice lasts for this visit */
    }
  };

  const forget = () => {
    request.current?.abort();
    request.current = null;
    ear.current?.cancel();
    stopVoice();
    forgetHistory();
    bubbleStore.getState().clear();
    setTurns([]);
    setMine(null);
    setDraft('');
    setMenu('closed');
    setNote('Done. I’ve forgotten our chat.');
    robotStore.getState().set('idle');
  };

  return (
    <section
      className="aj-talk"
      aria-label="Talk to Aayush Jr."
      data-no-nav
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (menu === 'closed') return onClose();
        setMenu('closed');
        more.current?.focus();
      }}
    >
      {mine && (
        <p key={mine.id} className="aj-mine" aria-hidden="true">
          {mine.text}
        </p>
      )}
      {!asked && !listening && !draft && menu === 'closed' && (
        <div className="aj-try" role="group" aria-label="Suggested questions">
          {TRY.map((q) => (
            <button key={q} type="button" onClick={() => void send(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      {menu === 'menu' && (
        <div className="aj-menu" id="aj-menu">
          <button type="button" aria-pressed={voiceOn} onClick={toggleVoice}>
            {voiceOn ? 'Voice on' : 'Voice off'}
          </button>
          <button type="button" onClick={() => setMenu('history')}>
            History
          </button>
          <button type="button" onClick={forget}>
            Forget me
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
          <p>Answers come from an AI. {mic ? 'The mic uses your browser’s speech service. ' : ''}Please don’t share private details.</p>
        </div>
      )}
      {menu === 'history' && (
        <div className="aj-menu aj-history" id="aj-menu">
          {turns.length === 0 && <p>Nothing yet.</p>}
          {turns.map((t, i) => (
            <p key={i} data-role={t.role}>
              <b>{t.role === 'user' ? 'You: ' : 'Aayush Jr.: '}</b>
              {t.content}
            </p>
          ))}
          <button type="button" onClick={() => setMenu('menu')}>
            Back
          </button>
        </div>
      )}
      {(listening || note) && (
        <p className="aj-chat-note" role="status">
          {listening ? 'Listening. Your mic is on.' : note}
        </p>
      )}
      <form
        className="aj-talk-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        {mic && (
          <button type="button" className="aj-mic" aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Talk'} onClick={tapMic}>
            <svg {...icon}>
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
        )}
        <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={300} placeholder="Ask me anything" aria-label="Message to Aayush Jr." enterKeyHint="send" />
        <button type="submit" className="aj-send" aria-label="Send" disabled={!draft.trim() || busy}>
          <svg {...icon}>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
        <button ref={more} type="button" aria-label="More options" aria-expanded={menu !== 'closed'} aria-controls="aj-menu" onClick={() => setMenu(menu === 'closed' ? 'menu' : 'closed')}>
          <svg {...icon}>
            <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.5" />
          </svg>
        </button>
      </form>
    </section>
  );
}
