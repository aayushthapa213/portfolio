#!/usr/bin/env node
/**
 * Renders our instrumental arrangement of "Resham Firiri" (traditional Nepali folk melody): a bansuri-like flute, a
 * madal-like hand drum and a soft drone, all synthesised here. No samples and no recording go into it.
 *
 *   node tools/audio/render-resham-firiri.mjs out.wav
 *
 * The shipped file is this output encoded as 64 kbps mono MP3 (public/audio/world2/music/resham-firiri.mp3).
 */
/* global process, console, Buffer */
import { writeFileSync } from 'node:fs';

const SR = 44100;
const EIGHTH = 0.215; // 6/8 at a walking pace
const NOTE = { C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70, C5: 72, D5: 74 };

// [note or null for a rest, length in eighths]; every bar is 6 eighths.
const bars = (text) =>
  text
    .trim()
    .split(/\s+/)
    .map((t) => {
      const [name, len] = t.split(':');
      return [name === '-' ? null : NOTE[name], Number(len)];
    });
const refrain = bars(`
  F4:2 A4:1 G4:2 F4:1   D4:3 F4:3   F4:2 A4:1 G4:2 F4:1   D4:3 F4:3
  A4:2 A4:1 C5:2 A4:1   G4:6        A4:2 A4:1 G4:2 F4:1   F4:6
`);
const verse = bars(`
  F4:2 A4:1 F4:2 G4:1   F4:3 D4:3   D4:2 F4:1 A4:2 A4:1   F4:3 G4:3
  G4:2 A4:1 Bb4:2 G4:1  F4:3 A4:3   A4:2 G4:1 F4:2 E4:1   F4:6
`);
const lead = [[null, 12], ...refrain, ...verse, ...refrain, [null, 6]];
const total = lead.reduce((s, [, l]) => s + l, 0);
const out = new Float64Array(Math.ceil(total * EIGHTH * SR));

let seed = 213;
const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function flute(start, seconds, midi, from) {
  const n = Math.floor(seconds * SR), at = Math.floor(start * SR);
  let phase = 0, breath = 0;
  for (let i = 0; i < n && at + i < out.length; i++) {
    const t = i / SR;
    // A short slide in from the previous note (meend), and vibrato that arrives late, as a player's does.
    const slide = from === null ? 0 : (from - midi) * Math.exp(-t / 0.035);
    const vibrato = 0.16 * Math.min(1, Math.max(0, (t - 0.28) / 0.3)) * Math.sin(2 * Math.PI * 5.2 * t);
    phase += (2 * Math.PI * hz(midi + slide + vibrato)) / SR;
    breath += 0.12 * (noise() - breath);
    const env = Math.min(1, t / 0.06) * Math.min(1, (seconds - t) / 0.09);
    const tone = Math.sin(phase) + 0.28 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase) + 0.035 * Math.sin(4 * phase);
    out[at + i] += env * (0.2 * tone + 0.075 * breath * (1 + 2 * Math.exp(-t / 0.05)));
  }
}

function madal(start, deep, level) {
  const n = Math.floor(0.4 * SR), at = Math.floor(start * SR);
  const f0 = deep ? 98 : 196;
  let phase = 0;
  for (let i = 0; i < n && at + i < out.length; i++) {
    const t = i / SR;
    phase += (2 * Math.PI * f0 * (1 + 0.35 * Math.exp(-t / 0.025))) / SR;
    const skin = Math.sin(phase) * Math.exp(-t / (deep ? 0.16 : 0.075)) + 0.3 * Math.sin(2.3 * phase) * Math.exp(-t / 0.04);
    out[at + i] += level * Math.min(1, t / 0.002) * (skin + 0.25 * noise() * Math.exp(-t / 0.012));
  }
}

let t = 0, previous = null;
for (const [midi, len] of lead) {
  if (midi !== null) flute(t, len * EIGHTH * 0.98, midi, previous);
  previous = midi;
  t += len * EIGHTH;
}
// The madal's lilt: dhin . ta | dhin ta ta, sitting out the last bar so the loop can breathe.
const stroke = [[0, true, 0.17], [2, false, 0.085], [3, true, 0.125], [4, false, 0.07], [5, false, 0.095]];
for (let bar = 1; bar < total / 6 - 1; bar++) for (const [e, deep, level] of stroke) madal((bar * 6 + e) * EIGHTH, deep, level);
// Drone on Sa and Pa, fading in and out with the piece.
const length = out.length / SR;
for (let i = 0; i < out.length; i++) {
  const s = i / SR;
  const env = Math.min(1, s / 2.5) * Math.min(1, (length - s) / 1.2);
  const swell = 0.85 + 0.15 * Math.sin(2 * Math.PI * 0.11 * s);
  out[i] += 0.035 * env * swell * (Math.sin(2 * Math.PI * hz(53) * s) + 0.6 * Math.sin(2 * Math.PI * hz(60) * s) + 0.25 * Math.sin(2 * Math.PI * hz(65) * s + 1));
}
// A small room.
for (const [delay, gain] of [[0.071, 0.16], [0.113, 0.11], [0.191, 0.07]]) {
  const d = Math.floor(delay * SR);
  for (let i = d; i < out.length; i++) out[i] += out[i - d] * gain;
}

let peak = 0;
for (const v of out) peak = Math.max(peak, Math.abs(v));
const wav = Buffer.alloc(44 + out.length * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + out.length * 2, 4);
wav.write('WAVEfmt ', 8);
[16].forEach((v) => wav.writeUInt32LE(v, 16));
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(SR, 24);
wav.writeUInt32LE(SR * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(out.length * 2, 40);
for (let i = 0; i < out.length; i++) wav.writeInt16LE(Math.round((out[i] / peak) * 0.7 * 32767), 44 + i * 2);
const file = process.argv[2] ?? 'resham-firiri.wav';
writeFileSync(file, wav);
console.log(`${file}: ${length.toFixed(1)} s`);
