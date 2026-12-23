/**
 * His mouth, from the text: each word that appears is spoken as a row of mouth shapes, a consonant and a vowel per syllable.
 * With a voice the shapes come from the words and the size of the opening from the voice.
 */

/** Jaw open, corners apart, round, pressed together; each 0..1. */
export type Lips = readonly [jaw: number, wide: number, round: number, press: number];
export const SHUT: Lips = [0, 0, 0, 0];

const VOWELS: [string, Lips][] = [
  ['oo ou u', [0.34, 0, 1, 0]],
  ['aw au o oa ow', [0.74, 0, 0.6, 0]],
  ['ee ea y i ie', [0.36, 0.95, 0, 0]],
  ['ai ay ei ey e', [0.6, 0.65, 0, 0]],
  ['a', [1, 0.15, 0, 0]],
];
const CONSONANTS: [string, Lips][] = [
  ['m b p', [0, 0, 0, 1]],
  ['f v', [0.08, 0.2, 0, 0.5]],
  ['w q', [0.16, 0, 0.95, 0]],
  ['r j', [0.2, 0, 0.45, 0]],
  ['s z c x', [0.12, 0.55, 0, 0]],
];
const OTHER: Lips = [0.2, 0.15, 0, 0];
const table = (rows: [string, Lips][]) => new Map(rows.flatMap(([keys, lips]) => keys.split(' ').map((k) => [k, lips] as const)));
const vowel = table(VOWELS);
const consonant = table(CONSONANTS);
/** Letters that are said by name: the vowel of each name. */
const NAMES: Record<string, string> = { a: 'ay', h: 'ay', j: 'ay', k: 'ay', i: 'ai', y: 'ai', o: 'o', q: 'oo', u: 'oo', w: 'oo', r: 'a' };

export interface Spoken {
  ms: number;
  /** Each shape and the share of the word (0..1) at which it ends. */
  shapes: { lips: Lips; end: number }[];
}

/** How long a word takes beside the others: 1 is a word of five letters. After a comma or a full stop he takes a breath. */
export const pace = (word: string): number => (2 + word.replace(/[^\p{L}\p{N}]/gu, '').length) / 7 + (/[.,:;!?]$/.test(word) ? 0.7 : 0);

/** `ms` is the time a word of five letters takes. */
export function speechOf(word: string, ms = 235): Spoken {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, '');
  const named = letters.length < 5 && letters === letters.toUpperCase() && /[A-Z]/.test(letters) && letters.length > 1;
  const sounds = named ? [...letters.toLowerCase()].map((l) => (vowel.has(l) ? '' : l) + (NAMES[l] ?? 'ee')) : [/[aeiouy].*[^aeiouy]es?$/i.test(letters) ? letters.toLowerCase().replace(/e(s?)$/, '$1') : letters.toLowerCase()];
  const row: { lips: Lips; long: number }[] = [];
  for (const part of sounds)
    for (const [run] of part.matchAll(/[aeiouy]+|[^aeiouy]+/g)) {
      if (/[aeiouy]/.test(run)) row.push({ lips: vowel.get(run) ?? vowel.get(run.slice(0, 2)) ?? vowel.get(run[0]!)!, long: 1.7 });
      // of several consonants the one that shows most
      else row.push({ lips: [...run].map((l) => consonant.get(l)).sort((a, b) => (b?.[3] ?? 0) - (a?.[3] ?? 0))[0] ?? OTHER, long: 1 });
    }
  // short words are said lightly
  const force = Math.min(1, 0.55 + letters.length * 0.09);
  const all = row.reduce((sum, s) => sum + s.long, 0);
  let end = 0;
  return { ms: (ms * (2 + letters.length)) / 7, shapes: row.map(({ lips, long }) => ({ lips: long > 1 ? [lips[0] * force, lips[1], lips[2], 0] : lips, end: (end += long / all) })) };
}

/** The shape `t` ms after the word appeared; null once it is over. */
export const lipsAt = (w: Spoken, t: number): Lips | null => (t < 0 ? null : (w.shapes.find((s) => t < s.end * w.ms)?.lips ?? null));

/** The same shape opened as far as the voice is loud (0..1); between words his mouth follows the voice alone. */
export function voiced(lips: Lips | null, loud: number): Lips {
  const [jaw, wide, round, press] = lips ?? [0.6, 0.15, 0, 0];
  const open = Math.min(1, loud * 2.2);
  return [open * (0.3 + 0.7 * jaw), wide, round, press * (1 - 0.6 * open)];
}
