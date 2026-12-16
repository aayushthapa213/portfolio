/** The conversation with Aayush Jr.: type or tap the mic, read the answer, hear it. Lazy chunk. */
import { useEffect, useRef, useState } from 'react';
import { experienceStore } from '../../stores/experienceStore.ts';
import { robotStore } from '../../stores/robotStore.ts';
import { ask, type Turn } from './client.ts';
import { currentLandmark } from './landmark.ts';
import { canListen, listen } from './listen.ts';
import { forgetHistory, loadHistory, saveHistory } from './memory.ts';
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

export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(loadHistory);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  const [voiceOn, setVoiceOn] = useState(readVoiceOn);
  const [mic] = useState(canListen);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const ear = useRef<ReturnType<typeof listen> | null>(null);
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;

  useEffect(() => {
    // On a phone, focusing the field would throw the keyboard over the conversation.
    if (matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
    return () => {
      request.current?.abort();
      ear.current?.cancel();
      stopVoice();
      robotStore.getState().set('idle');
    };
  }, []);

  useEffect(() => {
    log.current?.scrollTo?.(0, log.current.scrollHeight);
  }, [turns, streaming]);

  const send = async (raw: string) => {
    const message = raw.trim().slice(0, 300);
    if (!message || request.current) return;
    stopVoice();
    setDraft('');
    setNote('');
    const history = turns;
    const asked: Turn[] = [...history, { role: 'user', content: message }];
    setTurns(asked);
    setStreaming('');
    robotStore.getState().set('thinking');
    const abort = (request.current = new AbortController());
    try {
      const reply = await ask(
        message,
        history,
        currentLandmark(),
        { onText: setStreaming, onGo: (place) => void experienceStore.getState().goToStop(place) },
        abort.signal,
      );
      const next: Turn[] = [...asked, { role: 'assistant', content: reply }];
      setTurns(next);
      saveHistory(next);
      robotStore.getState().set('speaking');
      const rest = () => robotStore.getState().state === 'speaking' && robotStore.getState().set('idle');
      if (voiceOnRef.current) speakReply(reply, rest);
      else window.setTimeout(rest, Math.min(6000, 1200 + reply.length * 40));
    } catch {
      /* cancelled by closing or by Forget me */
    } finally {
      if (request.current === abort) request.current = null;
      setStreaming(null);
    }
  };

  const tapMic = () => {
    if (listening) return ear.current?.stop();
    if (request.current) return;
    unlockVoice();
    stopVoice(); // never listen while speaking
    setNote('');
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
    setTurns([]);
    setStreaming(null);
    setDraft('');
    setNote('Done. I’ve forgotten our chat.');
    robotStore.getState().set('idle');
  };

  const close = () => {
    onClose();
  };

  return (
    <section
      className="aj-chat"
      role="dialog"
      aria-label="Chat with Aayush Jr."
      data-no-nav
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
      }}
    >
      <header className="aj-chat-head">
        <h2>Aayush Jr.</h2>
        <button type="button" aria-pressed={voiceOn} onClick={toggleVoice}>
          {voiceOn ? 'Voice on' : 'Voice off'}
        </button>
        <button type="button" onClick={forget}>
          Forget me
        </button>
        <button type="button" onClick={close}>
          Close
        </button>
      </header>
      <div ref={log} className="aj-chat-log" role="log" aria-live="polite">
        {turns.length === 0 && (
          <div className="aj-chat-empty">
            <p>Hi, I’m Aayush Jr. Ask me about Aayush, or ask me to take you somewhere.</p>
            {TRY.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  unlockVoice();
                  void send(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <p key={i} className={t.role === 'user' ? 'aj-me' : 'aj-bot'}>
            <span className="sr-only">{t.role === 'user' ? 'You: ' : 'Aayush Jr.: '}</span>
            {t.content}
          </p>
        ))}
        {streaming !== null && <p className="aj-bot">{streaming || 'Thinking…'}</p>}
      </div>
      {(listening || note) && (
        <p className="aj-chat-note" role="status">
          {listening ? 'Listening. Your mic is on.' : note}
        </p>
      )}
      <form
        className="aj-chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          unlockVoice();
          void send(draft);
        }}
      >
        {mic && (
          <button type="button" className="aj-mic" aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Talk'} onClick={tapMic}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
        )}
        <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={300} placeholder="Ask me anything" aria-label="Message to Aayush Jr." enterKeyHint="send" />
        <button type="submit" disabled={!draft.trim() || streaming !== null}>
          Send
        </button>
      </form>
      <p className="aj-chat-privacy">Answers come from an AI. {mic ? 'The mic uses your browser’s speech service. ' : ''}Please don’t share private details.</p>
    </section>
  );
}
