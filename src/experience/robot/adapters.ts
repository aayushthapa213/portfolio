/**
 * The robot brain speaks in states; each model file has its own clips. An adapter is the only place that knows
 * a model's file, size and clip names, so the final Aayush Jr. GLB drops in by adding one adapter here.
 * The scene code and the landing never name a clip.
 */
export type RobotState = 'idle' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'pointing';

export interface ClipPlan {
  /** Clip to play; null holds the first frame of the idle clip. */
  clip: string | null;
  /** Plays once, then the adapter's idle clip resumes. */
  once?: boolean;
  /** Morph target (name to weight) to hold while in this state. */
  morph?: Record<string, number>;
  /** Small head and body movement in radians per second of speech, for models with no mouth. */
  talk?: boolean;
}

export interface RobotAdapter {
  id: string;
  /** File under public/. */
  file: string;
  /** Plain label shown in the preview build. */
  label: string;
  /** World height of the model after normalising, in scene units. */
  height: number;
  /** Where the underside sits relative to the placement point. */
  feet: number;
  /** Which way the model faces in its file, in radians about +Y, so the adapter can turn it to +Z. */
  yaw: number;
  idle: string;
  states: Record<RobotState, ClipPlan>;
}

/** three.js example model, CC0. Clips come from the file itself; see public/models/CREDITS.md. */
export const robotExpressive: RobotAdapter = {
  id: 'robot-expressive',
  file: 'models/robot-expressive.glb',
  label: 'Stand-in robot',
  height: 1.15,
  feet: -0.38,
  yaw: 0,
  idle: 'Idle',
  states: {
    idle: { clip: 'Idle' },
    greeting: { clip: 'Wave', once: true },
    listening: { clip: 'Standing', morph: { Surprised: 0.25 } },
    thinking: { clip: 'Standing', morph: { Sad: 0.2 } },
    speaking: { clip: 'Idle', talk: true },
    pointing: { clip: 'ThumbsUp', once: true },
  },
};

/** Aayush Jr. is the primary model; keep the CC0 expressive robot available as a fallback. */
export const aayushJr: RobotAdapter = {
  id: 'aayush-jr',
  file: 'models/aayush-jr.glb',
  label: 'Aayush Jr.',
  height: 1.15,
  feet: 0,
  yaw: 0,
  idle: 'Idle',
  states: {
    idle: { clip: 'Idle' },
    greeting: { clip: 'Wave', once: true },
    listening: { clip: 'Listen' },
    thinking: { clip: 'Think' },
    speaking: { clip: 'Talk', talk: true },
    pointing: { clip: 'Point', once: true },
  },
};

export const activeRobot: RobotAdapter = aayushJr;

export const robotUrl = (a: RobotAdapter = activeRobot) => `${import.meta.env.BASE_URL}${a.file}`;
