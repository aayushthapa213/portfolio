/** The mouth without sound: each word that appears is spoken silently, one opening per syllable, longer words with more weight. */
export interface Spoken {
  ms: number;
  beats: number;
  force: number;
}

export function speechOf(word: string): Spoken {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, '');
  const beats = Math.max(1, (letters.match(/[aeiouy]+/gi) ?? []).length - (/[^aeiouy]e$/i.test(letters) && letters.length > 3 ? 1 : 0));
  return { ms: Math.min(520, 110 + beats * 105), beats, force: Math.min(0.85, 0.4 + letters.length * 0.05) };
}

/** 0..1, `t` ms after the word appeared. */
export const wordLevel = (w: Spoken, t: number): number => (t < 0 || t >= w.ms ? 0 : w.force * Math.sin(((t * w.beats) / w.ms) * Math.PI) ** 2 * (1 - (0.3 * t) / w.ms));
