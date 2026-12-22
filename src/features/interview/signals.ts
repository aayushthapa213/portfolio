import type { Phase } from './session.ts';

/**
 * Live values shared by the face, the talk control and the background, read once per frame.
 * The engine writes them. Everything else only reads them.
 */
export const signals: { phase: Phase; level: number; faceX: number; faceY: number; pulse: number } = {
  phase: 'idle',
  /** 0..1: the visitor's voice while listening, his voice while speaking. */
  level: 0,
  /** The mouth, in CSS pixels. */
  faceX: 0,
  faceY: 0,
  /** performance.now() of the last state change. */
  pulse: 0,
};
