/**
 * The robot's voice for the landing intro. `resolveNarrator` is the one place that decides how (and whether) it
 * speaks; pre-recorded clips can replace browser speech by returning another Narrator from there.
 *
 * Rules this file keeps:
 * - The robot must never sound female. Browser speech is used only with a voice on the male allow-list below. Devices
 *   that list none (Android Chrome, for one) get no narrator, and the page shows captions only. There is no fallback
 *   to the device's default voice.
 * - Nothing is spoken until the visitor taps. `speak` must be called synchronously inside that tap handler
 *   (iOS Safari stays silent otherwise), so every utterance is queued in one go, up front.
 * - Speech stops on mute, skip, leaving the page and when the tab is hidden.
 * - Nothing here, or in the robot's talk animation, depends on word-boundary events: Android sends none.
 */
interface Handlers {
  onLine(index: number): void;
  onEnd(): void;
}

export interface Narrator {
  /** Speaks every line in order. Call inside a click or tap handler. */
  speak(lines: readonly string[], handlers: Handlers): void;
}

/** Known male English voices, best first. */
export const MALE_VOICES = [
  'Microsoft David',
  'Microsoft Mark',
  'Microsoft Guy',
  'Google UK English Male',
  'Daniel',
  'Alex',
  'Fred',
  'Aaron',
  'Arthur',
  'Rishi',
] as const;

const synth = (): SpeechSynthesis | undefined => (typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis);

/** The best allow-listed male English voice, or null. A name matches whole: "Alex" is not "Alexa". */
export function pickMaleVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => /^en([-_]|$)/i.test(v.lang) && !/female/i.test(v.name));
  for (const allowed of MALE_VOICES) {
    const match = new RegExp(`^${allowed}(?![\\p{L}])`, 'iu');
    const voice = english.find((v) => match.test(v.name));
    if (voice) return voice;
  }
  return null;
}

let guard: (() => void) | null = null;

export function stopSpeech(): void {
  guard?.();
  guard = null;
  synth()?.cancel();
}

function browserNarrator(s: SpeechSynthesis, voice: SpeechSynthesisVoice): Narrator {
  return {
    speak(lines, { onLine, onEnd }) {
      stopSpeech();
      let done = false;
      const onHidden = () => document.hidden && stopSpeech();
      const finish = () => {
        if (done) return;
        done = true;
        guard = null;
        document.removeEventListener('visibilitychange', onHidden);
        onEnd();
      };
      document.addEventListener('visibilitychange', onHidden);
      guard = finish;
      lines.forEach((text, i) => {
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang;
        u.onstart = () => onLine(i);
        u.onerror = finish;
        if (i === lines.length - 1) u.onend = finish;
        s.speak(u);
      });
    },
  };
}

/** How the robot can speak on this device right now, or null if it must stay silent. */
export function resolveNarrator(): Narrator | null {
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === 'undefined') return null;
  const voice = pickMaleVoice(s.getVoices());
  return voice ? browserNarrator(s, voice) : null;
}

/** Browsers fill the voice list late; this calls back when it changes. Returns the unsubscribe. */
export function onVoicesChanged(listener: () => void): () => void {
  const s = synth();
  s?.addEventListener?.('voiceschanged', listener);
  return () => s?.removeEventListener?.('voiceschanged', listener);
}
