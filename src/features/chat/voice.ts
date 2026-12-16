/**
 * How a reply is heard. In order: a pre-rendered clip if the line is one of the fixed ones (free), the server's male
 * voice (/api/tts), an allow-listed male browser voice, and otherwise nothing: the caption is always on screen.
 * While audio plays, its loudness is published as robotStore.level, which drives the robot's talking motion.
 */
import { robotStore } from '../../stores/robotStore.ts';
import { resolveNarrator, stopSpeech } from '../landing/speech.ts';
import { FIXED_LINES } from './intents.ts';

/** The model types straight apostrophes where the fixed lines have curly ones; both must find the free clip. */
const clipKey = (text: string) => text.replace(/’/g, "'");
const CLIP_BY_TEXT = new Map(Object.entries(FIXED_LINES).map(([id, text]) => [clipKey(text), id]));
const MAX_SPOKEN = 320;

let ctx: AudioContext | null = null;
let stopCurrent: (() => void) | null = null;

/** Call inside a tap or key handler: browsers (iOS above all) only let audio start from one. */
export function unlockVoice(): void {
  if (typeof AudioContext === 'undefined') return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

export function stopVoice(): void {
  const stop = stopCurrent;
  stopCurrent = null;
  stop?.();
}

/** Whole sentences up to the server's limit. */
export function spokenPart(text: string): string {
  if (text.length <= MAX_SPOKEN) return text;
  const cut = text.slice(0, MAX_SPOKEN);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > 0 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' '));
}

async function fetchAudio(text: string, signal: AbortSignal): Promise<ArrayBuffer | null> {
  const get = async (url: string, init: RequestInit) => {
    try {
      const res = await fetch(url, { ...init, signal });
      return res.ok && res.headers.get('content-type')?.startsWith('audio/') ? await res.arrayBuffer() : null;
    } catch {
      return null;
    }
  };
  const id = CLIP_BY_TEXT.get(clipKey(text));
  const clip = id ? await get(`${import.meta.env.BASE_URL}audio/aj/${id}.mp3`, {}) : null;
  if (clip || signal.aborted) return clip;
  return get('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
}

function play(audio: AudioBuffer, onEnd: () => void, onStart?: (seconds: number | null) => void): () => void {
  const c = ctx!;
  const source = c.createBufferSource();
  source.buffer = audio;
  const analyser = c.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  analyser.connect(c.destination);
  const samples = new Uint8Array(analyser.fftSize);
  let raf = 0;
  const tick = () => {
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const s of samples) sum += ((s - 128) / 128) ** 2;
    robotStore.setState({ level: Math.min(1, Math.sqrt(sum / samples.length) * 4) });
    raf = requestAnimationFrame(tick);
  };
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    robotStore.setState({ level: null });
    source.disconnect();
    analyser.disconnect();
    onEnd();
  };
  source.onended = finish;
  source.start();
  onStart?.(audio.duration);
  tick();
  return () => {
    source.stop();
    finish();
  };
}

/**
 * Speaks a finished reply. `onStart` runs when sound begins, with its length in seconds if that is known. `onEnd` runs
 * once, when it has been said, cut off, or could not be said at all.
 */
export function speakReply(reply: string, onEnd: () => void, onStart?: (seconds: number | null) => void): void {
  stopVoice();
  const text = spokenPart(reply);
  const abort = new AbortController();
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    if (stopCurrent === cancel) stopCurrent = null;
    onEnd();
  };
  let stopPlayback: (() => void) | null = null;
  const cancel = () => {
    abort.abort();
    stopPlayback?.();
    end();
  };
  stopCurrent = cancel;

  void (async () => {
    const bytes = ctx ? await fetchAudio(text, abort.signal) : null;
    if (abort.signal.aborted) return;
    if (bytes && ctx) {
      try {
        const audio = await ctx.decodeAudioData(bytes);
        if (abort.signal.aborted) return;
        stopPlayback = play(audio, end, onStart);
        return;
      } catch {
        /* not decodable here: try the browser voice */
      }
    }
    const narrator = resolveNarrator();
    if (!narrator) return end();
    stopPlayback = stopSpeech;
    onStart?.(null);
    narrator.speak([text], { onLine() {}, onEnd: end });
  })();
}
