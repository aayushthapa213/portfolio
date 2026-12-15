/**
 * Browser speech for the landing intro. Rules this file keeps:
 * - Nothing is spoken until the visitor taps. `speakLines` must be called synchronously inside that tap handler
 *   (iOS Safari stays silent otherwise), so every utterance is queued in one go, up front.
 * - An English voice is chosen when the device lists one; otherwise the browser default speaks, with a language hint.
 * - Speech stops on mute, skip, leaving the page and when the tab is hidden.
 */
const synth = (): SpeechSynthesis | undefined => (typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis);

export const speechSupported = (): boolean => typeof SpeechSynthesisUtterance !== 'undefined' && synth() !== undefined;

/** Prefers en-IN, then any English voice; null when none is listed yet (Chrome fills the list late). */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
  return english.find((v) => /^en[-_]IN$/i.test(v.lang)) ?? english.find((v) => v.localService) ?? english[0] ?? null;
}

interface Handlers {
  onLine(index: number): void;
  onEnd(): void;
}

let guard: (() => void) | null = null;

export function stopSpeech(): void {
  guard?.();
  guard = null;
  synth()?.cancel();
}

/** Speaks every line in order. Call inside a click or tap handler. */
export function speakLines(lines: readonly string[], { onLine, onEnd }: Handlers): void {
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === 'undefined') return;
  stopSpeech();
  const voice = pickVoice(s.getVoices());
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    guard = null;
    onEnd();
  };
  const onHidden = () => document.hidden && stopSpeech();
  document.addEventListener('visibilitychange', onHidden);
  guard = () => {
    document.removeEventListener('visibilitychange', onHidden);
    finish();
  };
  lines.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? 'en-US';
    u.onstart = () => onLine(i);
    u.onerror = () => finish();
    if (i === lines.length - 1) {
      u.onend = () => {
        document.removeEventListener('visibilitychange', onHidden);
        finish();
      };
    }
    s.speak(u);
  });
}
