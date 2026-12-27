/**
 * Hearing: the browser's SpeechRecognition only. A getUserMedia level meter runs beside it for the bars and as a backup
 * silence detector: about one second after the visitor stops, the message is sent, with no button. Where recognition is
 * missing (Firefox) canListen() is false and the page shows its "type instead" state.
 */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type Ctor = new () => Recognition;
const ctor = (): Ctor | undefined => {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const canListen = (): boolean => ctor() !== undefined;

export const SILENCE_MS = 1000;
/** Nothing said at all for this long: the turn ends with "I did not catch that". */
export const GIVE_UP_MS = 12_000;
/** The longest one spoken turn may run, whatever the room sounds like. */
export const TURN_LIMIT_MS = 30_000;

/** 'unavailable': the browser has speech to text but cannot reach it, or knows no English. */
export type ListenProblem = 'blocked' | 'unsupported' | 'unavailable';

export interface ListenHandlers {
  /** The mic is live (permission given). */
  onStart(): void;
  onInterim(text: string): void;
  /** The visitor finished: `text` is what was heard, or '' when nothing was. Called once. */
  onEnd(text: string): void;
  onProblem(problem: ListenProblem): void;
}

export interface Listener {
  start(h: ListenHandlers): void;
  /** Releases the mic. No callback follows. */
  stop(): void;
  /** 0..1 input loudness; 0 when there is no meter. */
  level(): number;
}

export function createListener(): Listener {
  let rec: Recognition | null = null;
  let stream: MediaStream | null = null;
  let actx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let samples: Uint8Array<ArrayBuffer> | null = null;
  let timer = 0;
  /** Each start() has its own number. After a stop or a newer start, an older attempt must let go of whatever it still gets. */
  let attempt = 0;
  let level = 0;

  const read = () => {
    if (!analyser || !samples) return 0;
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const v of samples) sum += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / samples.length) * 5);
  };

  const release = () => {
    attempt++;
    window.clearInterval(timer);
    if (rec) {
      rec.onend = rec.onerror = rec.onresult = null;
      try {
        rec.abort();
      } catch {
        /* not started */
      }
      rec = null;
    }
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    void actx?.close().catch(() => {});
    actx = null;
    analyser = null;
    level = 0;
  };

  return {
    start(h) {
      const C = ctor();
      if (!C) return h.onProblem('unsupported');
      release();
      const mine = attempt;
      const live = () => mine === attempt;
      let text = '';
      let ended = false;
      let restarts = 0;
      let lang = 'en-IN';
      const t0 = performance.now();
      let lastActivity = t0;
      const finish = () => {
        if (ended) return;
        ended = true;
        release();
        h.onEnd(text.trim());
      };
      const begin = async () => {
        // The meter first: it is what asks for permission, so a refusal is known before recognition starts.
        try {
          const got = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!live()) return got.getTracks().forEach((t) => t.stop());
          stream = got;
          actx = new AudioContext();
          const src = actx.createMediaStreamSource(stream);
          analyser = actx.createAnalyser();
          analyser.fftSize = 512;
          samples = new Uint8Array(new ArrayBuffer(analyser.fftSize));
          src.connect(analyser);
        } catch (e) {
          if (!live()) return;
          const name = (e as DOMException).name;
          if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') {
            release();
            return h.onProblem('blocked');
          }
          analyser = null; // no meter: recognition alone still works
        }
        if (!live()) return;
        const live0 = performance.now(); // not t0: the permission prompt does not count
        const run = () => {
          if (!live()) return;
          const r = new C();
          rec = r;
          r.lang = lang;
          r.interimResults = true;
          r.continuous = false;
          r.onresult = (e) => {
            text = Array.from(e.results, (alt) => alt[0]?.transcript ?? '').join(' ');
            lastActivity = performance.now();
            h.onInterim(text);
          };
          r.onerror = (e) => {
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
              if (!ended) {
                ended = true;
                release();
                h.onProblem('blocked');
              }
            } else if (e.error === 'language-not-supported' && lang === 'en-IN') {
              lang = 'en-US';
              r.onend = () => {
                if (!ended && live()) run();
              };
            } else if (e.error === 'network' || e.error === 'language-not-supported') {
              // Trying again cannot help. What was already heard is not thrown away.
              if (ended) return;
              if (text.trim()) return finish();
              ended = true;
              release();
              h.onProblem('unavailable');
            }
          };
          r.onend = () => {
            if (ended || !live()) return;
            if (text.trim()) return finish();
            if (restarts++ < 6 && performance.now() - t0 < GIVE_UP_MS) run();
            else finish();
          };
          try {
            r.start();
          } catch {
            /* already running */
          }
        };
        run();
        h.onStart();
        timer = window.setInterval(() => {
          const now = performance.now();
          level = read();
          if (level > 0.12) lastActivity = now;
          if (now - live0 > TURN_LIMIT_MS || (text.trim() && now - lastActivity > SILENCE_MS)) finish();
          else if (!text.trim() && now - t0 > GIVE_UP_MS) finish();
        }, 100);
      };
      void begin();
    },
    stop: release,
    level: () => level,
  };
}
