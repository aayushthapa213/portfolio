/** Plays recorded clips and AI speech through one AudioContext, and publishes the loudness for the mouth and the level bars. */
export interface Playback {
  /** Seconds, known as soon as the audio is decoded. */
  duration: number;
  /** Resolves when it ends or is stopped. */
  ended: Promise<void>;
}

export interface Speaker {
  /** Builds the audio engine ahead of time (about 50 ms of blocked page), so the first tap does not pay for it. It stays silent. */
  warm?(): void;
  /** Call inside a tap or key handler: browsers only start audio from one. */
  unlock(): void;
  play(audio: ArrayBuffer): Promise<Playback | null>;
  stop(): void;
  /** 0..1 loudness right now. */
  level(): number;
  destroy(): void;
}

export function createSpeaker(): Speaker {
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let buf: Uint8Array<ArrayBuffer> | null = null;
  let stopCurrent: (() => void) | null = null;
  const ensure = () => {
    if (typeof AudioContext === 'undefined') return null;
    ctx ??= new AudioContext();
    return ctx;
  };
  return {
    warm: () => void ensure(),
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') void c.resume();
    },
    async play(audio) {
      const c = ensure();
      if (!c) return null;
      this.stop();
      let decoded: AudioBuffer;
      try {
        decoded = await c.decodeAudioData(audio.slice(0));
      } catch {
        return null;
      }
      const source = c.createBufferSource();
      source.buffer = decoded;
      analyser = c.createAnalyser();
      analyser.fftSize = 512;
      buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      source.connect(analyser);
      analyser.connect(c.destination);
      const ended = new Promise<void>((resolve) => {
        source.onended = () => resolve();
        stopCurrent = () => {
          source.onended = null;
          try {
            source.stop();
          } catch {
            /* already stopped */
          }
          resolve();
        };
      });
      void ended.then(() => {
        source.disconnect();
        analyser = null;
      });
      source.start();
      return { duration: decoded.duration, ended };
    },
    stop() {
      const s = stopCurrent;
      stopCurrent = null;
      s?.();
    },
    level() {
      if (!analyser || !buf) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(sum / buf.length) * 4);
    },
    destroy() {
      this.stop();
      void ctx?.close().catch(() => {});
      ctx = null;
    },
  };
}
