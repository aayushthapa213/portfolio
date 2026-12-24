import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NARRATION } from '../../src/world2/content/narration.ts';
import { areaAt, scoreFor } from '../../src/world2/content/zones.ts';
import { AMBIENT, BOARDS, BOARD_CLIPS, CHAPTERS } from '../../src/world2/content/story.ts';

const pub = (path: string) => resolve(process.cwd(), 'public', path);
const beats = CHAPTERS.flatMap((c) => c.beats);
const all = [
  ...beats.map((b) => b.say),
  ...Object.values(NARRATION),
  ...BOARDS.flatMap((b) => [b.title, b.line]),
  ...CHAPTERS.map((c) => c.title),
  ...AMBIENT.flat().map((l) => l.say),
].join('\n');

describe('world2 story', () => {
  it('has the five chapters in order, each with its own trigger', () => {
    expect(CHAPTERS.map((c) => c.n)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(CHAPTERS.map((c) => c.trigger)).size).toBe(5);
  });

  it('every robot beat has a rendered clip and subtitles exactly what is recorded', () => {
    for (const b of beats.filter((x) => x.speaker === 'robot')) {
      expect(b.say).toBe(NARRATION[b.clip as keyof typeof NARRATION]);
      expect(existsSync(pub(`audio/world2/vo/${b.clip}.mp3`)), b.clip).toBe(true);
    }
  });

  it('villagers are captions only and never talk about Aayush', () => {
    for (const b of beats.filter((x) => x.speaker !== 'robot')) expect(b.clip).toBeUndefined();
    expect(AMBIENT.flat().map((l) => l.say).join(' ')).not.toMatch(/Aayush/);
  });

  it.each([
    'Swornim Anubhav', 'TechSkills Institute', 'from June to December 2025', 'Since January 2026', 'Student Coordinator',
    'Lamjung, until grade 5', 'React, Next.js and Node', 'agentic workflows and multi-agent orchestration',
    'personal rebuild, not the official site',
  ])('keeps the approved fact: %s', (fact) => {
    expect(all).toContain(fact);
  });

  it.each([
    ['a title he does not use', /AI engineer/i],
    ['a claim his code does not back', /inventory/i],
    ['a status label', /\b(completed|in progress|finished project|work in progress)\b/i],
    ['the middle dot', /·/],
    ['astronomy or night', /\b(stars?|moon|night|telescope)\b/i],
    ['a retired fact', /Upwork|Surnim/i],
    ['private detail', /\b(years old|family|father|mother|salary|phone)\b/i],
  ])('never contains %s', (_, pattern) => {
    expect(all).not.toMatch(pattern);
  });

  it('the robot speaks at B1 and B2 only, and their atlases and clips exist', () => {
    expect(BOARDS.filter((b) => b.talk).map((b) => b.id)).toEqual(['b1', 'b2']);
    for (const b of BOARDS.filter((x) => x.talk)) {
      expect(existsSync(pub(b.atlas.t1))).toBe(true);
      expect(existsSync(pub(b.atlas.t2))).toBe(true);
      expect(existsSync(pub(`audio/world2/vo/${BOARD_CLIPS[b.id]}.mp3`))).toBe(true);
    }
  });
});

describe('world2 zones', () => {
  const areas = [
    { id: 'gate' as const, label: 'Gate', polygon: [[-10, 40], [10, 40], [10, 60], [-10, 60]] as [number, number][] },
    { id: 'chautara' as const, label: 'Chautara', polygon: [[0, -12], [16, -12], [16, 4], [0, 4]] as [number, number][] },
  ];
  it('finds the area a point is in, or none', () => {
    expect(areaAt(areas, 2, 56)).toBe('gate');
    expect(areaAt(areas, 8, -4)).toBe('chautara');
    expect(areaAt(areas, -50, 0)).toBeNull();
  });
  it('picks the score cue by area', () => {
    expect(scoreFor('chautara')).toBe('pipal');
    expect(scoreFor('hill_view')).toBe('glow');
    expect(scoreFor('bazaar')).toBe('valley');
  });
});
