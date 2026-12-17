/**
 * The colour script (narration-sound.md, section B): the day moves on with the story, all inside golden hour.
 * Values only; scene/Atmosphere.tsx and scene/Post.tsx draw them.
 */
import type { ChapterId, ScoreCue } from './contracts.ts';

export interface Look {
  sunElevation: number; // degrees above the western horizon
  sun: string;
  skyTop: string;
  horizon: string;
  fog: string;
  fogFar: number; // metres, Tier 2
  lift: [number, number, number];
  gain: [number, number, number];
  saturation: number;
  bloom: number;
}

export const LOOKS: Record<ChapterId, Look> = {
  c1_finding: { sunElevation: 20, sun: '#ffc983', skyTop: '#6fa3d8', horizon: '#e9e4d2', fog: '#e4dfcb', fogFar: 130, lift: [0, 0, 0], gain: [1.02, 1, 0.97], saturation: 1, bloom: 0.35 },
  c2_stories: { sunElevation: 15, sun: '#ffc98a', skyTop: '#a9c3d8', horizon: '#f6cf9c', fog: '#ecc99a', fogFar: 110, lift: [0, 0.005, 0.015], gain: [1.05, 1, 0.92], saturation: 0.98, bloom: 0.35 },
  c3_code: { sunElevation: 12, sun: '#ffc27a', skyTop: '#a8c0d4', horizon: '#f7c98e', fog: '#f0c995', fogFar: 120, lift: [-0.01, -0.005, 0], gain: [1.04, 1.01, 0.95], saturation: 1.04, bloom: 0.35 },
  c4_pipal: { sunElevation: 8, sun: '#ffb365', skyTop: '#b9b9c4', horizon: '#f8b97c', fog: '#f3c08a', fogFar: 110, lift: [0.01, 0.005, -0.01], gain: [1.07, 1, 0.9], saturation: 1.1, bloom: 0.42 },
  c5_contact: { sunElevation: 3, sun: '#ff9e5e', skyTop: '#c9a8a4', horizon: '#f6a77a', fog: '#f2b28a', fogFar: 140, lift: [0.015, 0.005, 0], gain: [1.06, 0.98, 0.9], saturation: 1.05, bloom: 0.35 },
};

export const FIRST_LOOK: Look = LOOKS.c1_finding;

export const SCORES: Record<ChapterId, ScoreCue> = {
  c1_finding: 'valley',
  c2_stories: 'valley',
  c3_code: 'valley',
  c4_pipal: 'pipal',
  c5_contact: 'glow',
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function mixHex(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(mix((x >> s) & 255, (y >> s) & 255, t));
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
}

export function blendLook(a: Look, b: Look, t: number): Look {
  const k = Math.min(1, Math.max(0, t));
  const triple = (p: Look['lift'], q: Look['lift']): Look['lift'] => [mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k)];
  return {
    sunElevation: mix(a.sunElevation, b.sunElevation, k),
    sun: mixHex(a.sun, b.sun, k),
    skyTop: mixHex(a.skyTop, b.skyTop, k),
    horizon: mixHex(a.horizon, b.horizon, k),
    fog: mixHex(a.fog, b.fog, k),
    fogFar: mix(a.fogFar, b.fogFar, k),
    lift: triple(a.lift, b.lift),
    gain: triple(a.gain, b.gain),
    saturation: mix(a.saturation, b.saturation, k),
    bloom: mix(a.bloom, b.bloom, k),
  };
}
