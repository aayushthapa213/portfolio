/** Tap-to-talk on the browser's SpeechRecognition. One utterance, en-IN, and it stops by itself after 10 seconds. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Ctor = new () => Recognition;

const ctor = (): Ctor | undefined => {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const canListen = (): boolean => ctor() !== undefined;

export const LISTEN_MS = 10_000;

interface Handlers {
  onHeard(text: string): void;
  /** Always called once, last. `text` is what was heard, or '' ; `problem` is set when the mic could not be used. */
  onDone(text: string, problem: 'blocked' | null): void;
}

/** Starts listening. Call inside a tap handler. */
export function listen({ onHeard, onDone }: Handlers): { stop(): void; cancel(): void } {
  const C = ctor();
  if (!C) {
    onDone('', null);
    return { stop() {}, cancel() {} };
  }
  const r = new C();
  r.lang = 'en-IN';
  r.interimResults = true;
  r.continuous = false;
  let text = '';
  let problem: 'blocked' | null = null;
  let over = false;
  let cancelled = false;
  const finish = () => {
    if (over) return;
    over = true;
    window.clearTimeout(timer);
    onDone(cancelled ? '' : text.trim(), problem);
  };
  const timer = window.setTimeout(() => r.stop(), LISTEN_MS);
  r.onresult = (e) => {
    text = Array.from(e.results, (alt) => alt[0]?.transcript ?? '').join('');
    onHeard(text);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') problem = 'blocked';
  };
  r.onend = finish;
  try {
    r.start();
  } catch {
    finish();
  }
  return {
    stop: () => r.stop(),
    cancel: () => {
      cancelled = true;
      r.abort();
      finish();
    },
  };
}
