/**
 * State shared between the world2 canvas and its HUD for one visit. Per-frame values (visitor, camera shot, robot job)
 * are plain mutable fields; only what the HUD draws goes through the store.
 */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { BoardContent, Chapter, ChapterId, LayoutFile, RobotCue, Vec3 } from './contracts.ts';
import type { RobotState } from '../experience/robot/adapters.ts';
import { FIRST_LOOK, LOOKS, type Look } from './look.ts';
import type { Effects } from './governor.ts';
import { PORTRAIT_SPAWN } from './opening.ts';
import { PULL_BACK } from './gateView.ts';

export interface Card {
  title: string;
  line: string;
  link: string | null;
}

interface UiState {
  chapter: { chapter: Chapter; phase: 'title' | 'playing' } | null;
  seen: ChapterId[];
  card: Card | null;
  guiding: boolean;
  /** The town has loaded and been drawn. No chapter or guided walk may start before this. */
  ready: boolean;
  /** A short message above the controls, for a few seconds. */
  note: string | null;
  /** Screen is faded out for a fast-travel cut. */
  fade: boolean;
  effects: Effects | null;
  /** The mini-map is open. */
  map: boolean;
  /**
   * The visitor is on a ride (the ping), which has the camera and brings its own controls. The player stops walking
   * and the HUD puts its roam controls and map away; anything new that belongs to free roam should read this too.
   */
  riding: boolean;
}

const SEEN_KEY = 'fa:world2:seen';
const GUIDE_KEY = 'fa:world2:guide';

function session(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function readSeen(): ChapterId[] {
  try {
    const v: unknown = JSON.parse(session()?.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? (v.filter((id) => typeof id === 'string' && id in LOOKS) as ChapterId[]) : [];
  } catch {
    return [];
  }
}

export const guideProgress = {
  get: () => Math.max(0, Number(session()?.getItem(GUIDE_KEY)) || 0),
  set: (n: number) => {
    try {
      session()?.setItem(GUIDE_KEY, String(n));
    } catch {
      /* progress lives for this page only */
    }
  },
};

export const ui = createStore<UiState>(() => ({
  chapter: null,
  seen: readSeen(),
  card: null,
  guiding: false,
  ready: false,
  note: null,
  fade: false,
  effects: null,
  map: false,
  riding: false,
}));

export const useUi = <T,>(sel: (s: UiState) => T): T => useStore(ui, sel);

export function markSeen(id: ChapterId): void {
  const seen = ui.getState().seen;
  if (seen.includes(id)) return;
  ui.setState({ seen: [...seen, id] });
  try {
    session()?.setItem(SEEN_KEY, JSON.stringify([...seen, id]));
  } catch {
    /* kept for this page only */
  }
}

/** A camera move the Director has asked for. null means the visitor's own eye. */
export interface Shot {
  position: Vec3;
  lookAt: Vec3;
  /** Seconds to get there. */
  seconds: number;
}

export interface RobotJob {
  cue: RobotCue;
  done: () => void;
}

export interface Runtime {
  layout: LayoutFile;
  /** Where the visit opens (a portrait screen starts nearer the gate) and how far back the eye sits while still there. */
  opening: { spawn: LayoutFile['spawn']; pullBack: number };
  visitor: { x: number; y: number; z: number; yaw: number; pitch: number };
  input: { keys: Set<string>; stickX: number; stickY: number };
  /** Points still to walk through (tap to walk, Guide me). */
  walk: Vec3[];
  /** Where a click on the ground is taking the visitor; drawn as a ring until the walk ends. */
  marker: Vec3 | null;
  /** The view turns to face the way while walking (a "walk me there" trip). */
  steerView: boolean;
  /** The visitor was just moved: the player finds the ground under them and drops any camera easing. */
  snap: boolean;
  /** Set by the player when a walk ends, however it ends. */
  walkDone: (() => void) | null;
  shot: Shot | null;
  /** How long the next move back to the visitor's eye takes, once; otherwise the player's default. */
  releaseSeconds?: number;
  /** Bumped whenever the shot changes, so the camera knows to start a new move. */
  shotId: number;
  robot: { job: RobotJob | null; state: RobotState; position: Vec3 };
  look: { to: Look };
  /** The ground mesh to stand on, once the town has loaded. */
  ground: unknown;
  /** Meshes a chapter camera must stay above and see past: the collider and the hills. */
  terrain: unknown[];
  reduced: boolean;
}

export function createRuntime(layout: LayoutFile, reduced: boolean, portrait = false): Runtime {
  const [x, y] = layout.spawn.position;
  const z = portrait ? PORTRAIT_SPAWN.z : layout.spawn.position[2];
  const last = readSeen().at(-1);
  return {
    layout,
    // No pull-back on a portrait screen: from further back the gate's beam fills the top of a tall picture.
    opening: { spawn: { position: [x, y, z], yaw: layout.spawn.yaw }, pullBack: portrait ? 0 : PULL_BACK },
    visitor: { x, y, z, yaw: layout.spawn.yaw, pitch: portrait ? PORTRAIT_SPAWN.pitch : 0 },
    input: { keys: new Set(), stickX: 0, stickY: 0 },
    walk: [],
    marker: null,
    steerView: false,
    // The layout's spawn height is nominal; the ground there may be higher than a step.
    snap: true,
    walkDone: null,
    shot: null,
    shotId: 0,
    robot: { job: null, state: 'idle', position: [x, y + 1.4, z - 2] },
    look: { to: last ? LOOKS[last] : FIRST_LOOK },
    ground: null,
    terrain: [],
    reduced,
  };
}

export const anchorOf = (rt: Runtime, id: string) => rt.layout.anchors.find((a) => a.id === id);

export function endWalk(rt: Runtime): void {
  rt.walk = [];
  rt.marker = null;
  rt.steerView = false;
  const done = rt.walkDone;
  rt.walkDone = null;
  done?.();
}

export type { BoardContent };
