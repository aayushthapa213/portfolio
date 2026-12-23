/**
 * What the face does, as numbers: breathing, blinking, where the eyes and the head go, the jaw, the brows, and how loose the outer
 * dots are. No drawing and no DOM here. Every value eases from wherever it is, and every gesture is a closed curve that starts and
 * ends at zero, so a state can be cut off at any moment without a jump.
 */
import type { Phase } from '../session.ts';
import type { Lips } from '../speech.ts';

export const SHELLS = 8;
/** Seconds the dots stay in place after a question, so the nod is seen first. */
const NOD_FIRST = 0.28;

export interface LifeInput {
  phase: Phase;
  /** 0..1, his voice while speaking. */
  level: number;
  /** The shape of the sound he makes; without it the mouth opens with `level`. */
  lips?: Lips;
  /** Where the head should turn, -1..1 (right and down are positive). */
  aim: readonly [number, number];
}

export interface Pose {
  yaw: number;
  pitch: number;
  /** -1..1 */
  gazeX: number;
  gazeY: number;
  /** 0 open, 1 shut. */
  blink: number;
  jaw: number;
  /** The lips, 0..1: corners apart (ee), round (oo), pressed together (m, b, p). */
  wide: number;
  round: number;
  press: number;
  brow: number;
  /** -1 out, 1 in. */
  breath: number;
  /** 0 home, 1 streaming around the head; one value per ring outwards from the mouth. */
  loose: Float32Array;
  /** How far the stream has gone round, radians. */
  flow: number;
}

/** A bump from 0 to 1 and back over `len` seconds. */
const bump = (t: number, len: number) => (t < 0 || t >= len ? 0 : Math.sin((t / len) * Math.PI) ** 2);
/** Lids shut fast and open slower. */
const lids = (t: number) => (t < 0 || t >= 0.26 ? 0 : t < 0.09 ? Math.sin((t / 0.09) * (Math.PI / 2)) ** 2 : Math.cos(((t - 0.09) / 0.17) * (Math.PI / 2)) ** 2);

export function createLife(random: () => number = Math.random) {
  const pose: Pose = { yaw: 0, pitch: 0, gazeX: 0, gazeY: 0, blink: 0, jaw: 0, wide: 0, round: 0, press: 0, brow: 0, breath: 0, loose: new Float32Array(SHELLS), flow: 0 };
  let phase: Phase = 'idle';
  let since = 0;
  let clock = random() * 20;
  const head = [0, 0];
  let gaze = [0, 0];
  let nextGaze = 0;
  let side = random() < 0.5 ? -1 : 1;
  let blinkAt = 9;
  let nextBlink = 1.6 + random() * 2;
  let nodAt = 9;
  let stressAt = 9;
  let stress = 0;
  let sinceStress = 9;
  let average = 0;
  let speed = 0;
  let breathing = 0;

  const blink = () => {
    if (blinkAt >= 0.26) blinkAt = 0;
  };
  const uneven = () => (random() < 0.16 ? 0.34 : 1.9 + random() * random() * 5.2);

  function enter(next: Phase) {
    if (next === 'thinking' && nodAt >= 0.5) nodAt = 0;
    if (next === 'thinking') nextGaze = NOD_FIRST;
    // finished or cut off: the eyes come back and he blinks once
    if (next === 'idle' && phase === 'speaking') nextBlink = 0.3;
    phase = next;
    since = 0;
  }

  return {
    pose,
    step(dt: number, input: LifeInput): Pose {
      if (input.phase !== phase) enter(input.phase);
      since += dt;
      clock += dt;
      const ease = (rate: number) => 1 - Math.exp(-dt * rate);
      const thinking = phase === 'thinking';
      const speaking = phase === 'speaking';

      // blinks at uneven times, now and then a double one
      nextBlink -= dt;
      blinkAt += dt;
      if (nextBlink <= 0) {
        blink();
        nextBlink = uneven();
      }
      pose.blink = lids(blinkAt);

      // eyes: small shifts at rest, a glance away while he thinks, on the visitor while he listens and speaks
      nextGaze -= dt;
      if (nextGaze <= 0) {
        if (thinking) {
          if (random() < 0.4) side = -side;
          gaze = [side * (0.55 + random() * 0.45), -0.35 - random() * 0.6];
          nextGaze = 0.9 + random() * 1.5;
        } else {
          const w = phase === 'idle' ? 0.26 : 0.12;
          gaze = [(random() * 2 - 1) * w, (random() * 2 - 1) * w * 0.6];
          nextGaze = 0.7 + random() * 2.4;
        }
      } else if (!thinking && since < dt * 1.5) gaze = [0, 0];
      // the eyes get there first, the head follows and they come part of the way back
      const see = (i: 0 | 1) => (thinking ? gaze[i]! : Math.max(-1, Math.min(1, gaze[i]! * 0.7 + input.aim[i] * 0.5 + (input.aim[i] - head[i]!) * 0.45)));
      pose.gazeX += (see(0) - pose.gazeX) * ease(20);
      pose.gazeY += (see(1) - pose.gazeY) * ease(20);

      // stress: his voice rises clearly above its own recent average
      average += (input.level - average) * ease(2.5);
      sinceStress += dt;
      stressAt += dt;
      if (speaking && stressAt >= 0.42 && sinceStress > 0.7 && input.level > average + 0.16) {
        stress = Math.min(1, 0.45 + (input.level - average));
        stressAt = 0;
        sinceStress = 0;
      }
      const beat = bump(stressAt, 0.42) * stress;

      // head: slow and calm towards its aim, a small drift, the nod, a dip on stress
      head[0]! += (input.aim[0] - head[0]!) * ease(2.2);
      head[1]! += (input.aim[1] - head[1]!) * ease(2.2);
      nodAt += dt;
      pose.yaw = head[0]! + 0.09 * Math.sin(clock * 0.43) + 0.05 * Math.sin(clock * 0.91 + 1.3);
      pose.pitch = head[1]! + 0.1 * Math.sin(clock * 0.37 + 2) + bump(nodAt, 0.5) * 1.25 + beat * 0.4;

      // jaw and lips move quickly from sound to sound, and shut a little slower once he is done
      const [jaw, wide, round, press] = speaking ? (input.lips ?? [Math.min(1, input.level * 1.25), 0, 0, 0]) : [0, 0, 0, 0];
      const quick = ease(speaking ? 27 : 15);
      pose.jaw += (jaw - pose.jaw) * quick;
      pose.wide += (wide - pose.wide) * quick;
      pose.round += (round - pose.round) * quick;
      pose.press += (press - pose.press) * quick;
      pose.brow += ((thinking && since > NOD_FIRST ? 0.35 : 0) + beat - pose.brow) * ease(12);

      // in for 40% of the breath, out for 60%
      breathing = (breathing + dt / 4.4) % 1;
      pose.breath = breathing < 0.4 ? -Math.cos((breathing / 0.4) * Math.PI) : Math.cos(((breathing - 0.4) / 0.6) * Math.PI);

      // the outer dots: each ring follows the one inside it, so both ways it runs as a wave from the mouth
      const goal = thinking && since > NOD_FIRST ? 1 : 0;
      const k = ease(goal ? 13 : 26);
      let before = goal;
      let low = 1;
      let high = 0;
      for (let i = 0; i < SHELLS; i++) {
        const was = pose.loose[i]!;
        pose.loose[i] = was + (before - was) * k;
        before = was;
        low = Math.min(low, pose.loose[i]!);
        high = Math.max(high, pose.loose[i]!);
      }
      // The stream only runs on while every dot is out or on its first way out: a dot on its way home keeps its short side.
      const run = goal && (low > 0.92 || pose.flow < 2) ? 1 : 0;
      speed += (run - speed) * ease(run ? 3 : 40);
      pose.flow += speed * dt;
      if (high < 0.002) pose.flow = speed = 0;
      return pose;
    },
  };
}
export type Life = ReturnType<typeof createLife>;
