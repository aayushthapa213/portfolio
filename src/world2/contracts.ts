// src/world2/contracts.ts: the contract between the parts of world2. Change it with care.
import type { RobotState } from '../experience/robot/adapters.ts';
export type Vec3 = [number, number, number];
export type Tier = 1 | 2;
export type AreaId = 'gate' | 'studio_lane' | 'bazaar' | 'chautara' | 'workshop_yard' | 'river_ghat' | 'hill_view' | 'ping_ground';
export type ChapterId = 'c1_finding' | 'c2_stories' | 'c3_code' | 'c4_pipal' | 'c5_contact';
export type AnchorKind = 'board' | 'seat' | 'chapter_cam' | 'robot_wait' | 'landmark' | 'villager' | 'trigger';
/** public/models/env/town.layout.json, written from Blender. Metres; origin centre; +y up; north = -z. */
export interface LayoutFile {
  version: 1;
  size: [number, number];
  spawn: { position: Vec3; yaw: number };
  walls: [number, number, number, number][];                        // 2D segments x1, z1, x2, z2
  areas: { id: AreaId; label: string; polygon: [number, number][] }[];
  anchors: { id: string; kind: AnchorKind; position: Vec3; yaw: number; radius?: number }[];
  paths: { id: string; points: Vec3[] }[];                           // guide paths, centre lines
}
export type RobotCue =
  | { do: 'lead'; to: string }          // anchor id
  | { do: 'point'; at: string }         // anchor id
  | { do: 'face'; at: string }          // anchor id or 'visitor'
  | { do: 'state'; state: RobotState };
export interface ChapterBeat { speaker: 'robot' | string; say: string; clip?: string; cue?: RobotCue; cam?: string; holdMs?: number }
/** clip: a narration id, played from public/audio/world2/vo/<clip>.mp3. The content code implements it; the director only calls it. */
export type ScoreCue = 'valley' | 'pipal' | 'glow';
export interface WorldAudio {
  unlock(): void;                                                    // call inside a tap or key handler
  narrate(clip: string): Promise<void>;                              // voice chain + ducking; resolves when it ends (at once if muted or missing)
  voiceChain(ctx: AudioContext): { input: AudioNode; output: AudioNode }; // for live /api/tts replies (v1.1 hook in voice.ts)
  area(id: AreaId): void;                                            // crossfades the ambient bed
  score(cue: ScoreCue | null): void;
  sfx(id: string, pan?: number): void;                               // pan -1..1
  setMuted(muted: boolean): void;
  readonly muted: boolean;
}
export interface Chapter { id: ChapterId; n: number; title: string; area: AreaId; trigger: string; beats: ChapterBeat[] }
export interface BoardContent { id: string; anchor: string; title: string; line: string; atlas: { t1: string; t2: string }; link: string | null; talk: boolean }
/** The director implements these and passes them to WorldContent, which only calls them. */
export interface WorldApi {
  layout: LayoutFile; tier: Tier; reduced: boolean;
  robot: { cue(cue: RobotCue): Promise<void> };
  say(speaker: 'robot' | string, text: string, clip?: string): Promise<void>; // robot -> bubbleStore (+ audio.narrate(clip) if unlocked); others -> captionStore
  anchor(id: string): LayoutFile['anchors'][number] | undefined;
  visitor(): { position: Vec3; yaw: number };
  openCard(card: { title: string; line: string; link: string | null }): void;
}
export interface WorldContentProps { api: WorldApi }
