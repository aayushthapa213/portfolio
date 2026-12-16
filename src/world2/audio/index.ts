import type { WorldAudio } from '../contracts.ts';

/** Stub: Track P (story and sound) replaces this folder. Silent no-ops. */
export const audio: WorldAudio = {
  unlock() {},
  narrate() {
    return Promise.resolve();
  },
  voiceChain(ctx: AudioContext) {
    const node = ctx.createGain();
    return { input: node, output: node };
  },
  area() {},
  score() {},
  sfx() {},
  setMuted() {},
  muted: true,
};
