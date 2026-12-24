import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rgb } from '../../src/features/interview/face/dotFace.ts';
import { createLife, type Pose } from '../../src/features/interview/face/life.ts';
import { unpack } from '../../src/features/interview/face/points.ts';
import { edgePoint } from '../../src/features/interview/face/trace.ts';
import { wordsAt, type Phase } from '../../src/features/interview/session.ts';
import { voicedShare } from '../../src/features/interview/speaker.ts';
import { lipsAt, pace, SHUT, speechOf, voiced } from '../../src/features/interview/speech.ts';

const seeded = (s: number) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const DT = 1 / 60;
const flat = (p: Pose) => ({ yaw: p.yaw, pitch: p.pitch, jaw: p.jaw, brow: p.brow, blink: p.blink, breath: p.breath, gazeX: p.gazeX, gazeY: p.gazeY });
const run = (life: ReturnType<typeof createLife>, seconds: number, phase: Phase, level = 0, each?: (p: Pose) => void) => {
  for (let t = 0; t < seconds; t += DT) {
    life.step(DT, { phase, level, aim: [0, 0] });
    each?.(life.pose);
  }
};

describe('the face as a living thing', () => {
  it('never jumps, however often and whenever the state changes', () => {
    const random = seeded(3);
    const life = createLife(seeded(9));
    const phases: Phase[] = ['idle', 'asking', 'listening', 'thinking', 'speaking'];
    // the most each value may move in one frame
    const most = { yaw: 0.08, pitch: 0.2, jaw: 0.4, brow: 0.2, blink: 0.4, breath: 0.05, gazeX: 0.6, gazeY: 0.6 };
    let phase: Phase = 'idle';
    let aim: [number, number] = [0, 0];
    let before = flat(life.pose);
    let loose = [...life.pose.loose];
    let flow = 0;
    const worst: string[] = [];
    for (let i = 0; i < 40000; i++) {
      if (random() < 0.03) phase = phases[Math.floor(random() * phases.length)]!;
      if (random() < 0.01) aim = [random() * 2 - 1, random() * 2 - 1];
      life.step(DT, { phase, level: phase === 'speaking' ? random() : 0, aim });
      const now = flat(life.pose);
      if (i > 0) for (const k of Object.keys(most) as (keyof typeof most)[]) if (!(Math.abs(now[k] - before[k]) <= most[k])) worst.push(`${k} at frame ${i}: ${before[k]} to ${now[k]}`);
      life.pose.loose.forEach((v, n) => !(Math.abs(v - loose[n]!) < 0.4) && worst.push(`ring ${n} at frame ${i}`));
      // the stream may only start over when every dot is home
      if (life.pose.flow < flow && Math.max(...life.pose.loose) >= 0.002) worst.push(`stream restarted at frame ${i}`);
      before = now;
      loose = [...life.pose.loose];
      flow = life.pose.flow;
    }
    expect(worst).toEqual([]);
  });

  it('breathes and blinks at uneven times while nothing happens', () => {
    const life = createLife(seeded(4));
    const shut: number[] = [];
    let was = 0;
    let t = 0;
    let low = 1;
    let high = -1;
    run(life, 60, 'idle', 0, (p) => {
      t += DT;
      if (p.blink > 0.5 && was <= 0.5) shut.push(t);
      was = p.blink;
      low = Math.min(low, p.breath);
      high = Math.max(high, p.breath);
    });
    expect(shut.length).toBeGreaterThan(8);
    expect(shut.length).toBeLessThan(40);
    const gaps = shut.slice(1).map((v, i) => v - shut[i]!);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1);
    expect(high - low).toBeGreaterThan(1.9);
  });

  it('nods, then streams for as long as the wait lasts, and gathers from the mouth outwards', () => {
    const life = createLife(seeded(5));
    run(life, 2, 'idle');
    let nod = 0;
    run(life, 0.25, 'thinking', 0, (p) => (nod = Math.max(nod, p.pitch)));
    expect(nod).toBeGreaterThan(0.8);
    expect(Math.max(...life.pose.loose)).toBe(0);
    run(life, 3, 'thinking');
    expect(Math.min(...life.pose.loose)).toBeGreaterThan(0.99);
    const from = life.pose.flow;
    run(life, 20, 'thinking');
    expect(life.pose.flow - from).toBeGreaterThan(18);
    run(life, 0.15, 'speaking', 0.5);
    expect(life.pose.loose[0]!).toBeLessThan(0.05);
    expect(life.pose.loose[7]!).toBeGreaterThan(0.8);
    run(life, 0.65, 'speaking', 0.5);
    expect(Math.max(...life.pose.loose)).toBeLessThan(0.02);
  });

  it('shuts the mouth and blinks once when he has finished', () => {
    const life = createLife(seeded(6));
    run(life, 2, 'speaking', 0.7);
    expect(life.pose.jaw).toBeGreaterThan(0.6);
    let blinks = 0;
    let was = life.pose.blink;
    run(life, 0.7, 'idle', 0, (p) => {
      if (p.blink > 0.5 && was <= 0.5) blinks++;
      was = p.blink;
    });
    expect(blinks).toBeGreaterThanOrEqual(1);
    expect(life.pose.jaw).toBeLessThan(0.01);
  });
});

describe('words in time with the voice', () => {
  it('counts words by the share of speech that is out', () => {
    expect(wordsAt('I build web apps', 0)).toBe(0);
    expect(wordsAt('I build web apps', 0.01)).toBe(1);
    expect(wordsAt('I build web apps', 0.4)).toBe(2);
    expect(wordsAt('I build web apps', 1)).toBe(4);
    expect(wordsAt('', 1)).toBe(0);
  });

  it('does not count silence as speech', () => {
    const rate = 8000;
    const s = new Float32Array(rate * 3);
    for (let i = 0; i < s.length; i++) if (i < rate || i >= rate * 2) s[i] = Math.sin(i * 0.3);
    const share = voicedShare(s, rate);
    expect(share[49]!).toBeCloseTo(0.5, 1);
    expect(share[98]!).toBe(share[52]!);
    expect(share[share.length - 1]!).toBe(1);
  });

  it('gives each sound its mouth: shut on m and p, round on oo, corners apart on ee, wide open on a', () => {
    const shapes = (w: string) => speechOf(w).shapes.map((s) => s.lips);
    expect(shapes('map').map((l) => l[3])).toEqual([1, 0, 1]);
    expect(shapes('map')[1]![0]).toBeGreaterThan(0.7);
    expect(shapes('food')[1]![2]).toBe(1);
    expect(shapes('see')[1]![1]).toBeGreaterThan(0.9);
    expect(shapes('made')).toHaveLength(3); // the last e is silent
    expect(shapes('BCA')).toHaveLength(5); // said letter by letter: bee, cee, ay
    expect(shapes('BCA')[4]![1]).toBeGreaterThan(0.5);
    expect(shapes('2022')).not.toHaveLength(0);
    expect(shapes('...')).toEqual([]);
  });

  it('is over when the word is, and takes longer for long words and after a comma', () => {
    const w = speechOf('build');
    expect(lipsAt(w, w.ms / 2)).not.toBeNull();
    expect(lipsAt(w, w.ms)).toBeNull();
    expect(pace('portfolio')).toBeGreaterThan(pace('build'));
    expect(pace('build,')).toBeGreaterThan(pace('build'));
  });

  it('with a voice the mouth opens as far as the voice is loud', () => {
    const a = speechOf('a').shapes[0]!.lips;
    expect(voiced(a, 0)[0]).toBe(0);
    expect(voiced(a, 0.6)[0]).toBeGreaterThan(voiced(a, 0.2)[0]);
    expect(voiced(null, 0.6)[0]).toBeGreaterThan(0.3);
    const life = createLife(seeded(6));
    for (let i = 0; i < 30; i++) life.step(DT, { phase: 'speaking', level: 0.9, lips: SHUT, aim: [0, 0] });
    expect(life.pose.jaw).toBeLessThan(0.01);
  });
});

it('the stage outline starts at the corner nearest his shoulder and closes at the opposite one', () => {
  const r = { left: 100, top: 0, right: 300, bottom: 100 };
  expect(edgePoint(r, [80, 95], 0, true)).toEqual([100, 100]);
  expect(edgePoint(r, [80, 95], 1, true)).toEqual([300, 0]);
  expect(edgePoint(r, [80, 95], 1, false)).toEqual([300, 0]);
  expect(edgePoint(r, [80, 95], 0.5, true)).toEqual([250, 100]);
});

it('reads the light colours in the forms a palette may use', () => {
  expect(rgb(' #ffd9a8 ')).toEqual([1, 217 / 255, 168 / 255]);
  expect(rgb('#fff')).toEqual([1, 1, 1]);
  expect(rgb('rgb(47 181 165)')).toEqual([47 / 255, 181 / 255, 165 / 255]);
  expect(rgb('')).toBeNull();
});

it('the published dot files carry eyes that can blink, and light for every dot', () => {
  for (const name of ['desktop', 'phone']) {
    const file = readFileSync(`public/face/points-${name}.bin`);
    const { data, count } = unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    const parts = [0, 0, 0, 0];
    for (let i = 0; i < count; i++) {
      const part = data[i * 15 + 7]!;
      if (part >= 1) parts[part]!++;
      if (part >= 2) expect(data[i * 15 + 13]!).toBeGreaterThan(0);
    }
    expect(Math.min(...parts.slice(1))).toBeGreaterThan(50);
  }
});
