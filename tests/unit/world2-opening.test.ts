import { PULL_BACK, openingWeight } from '../../src/world2/gateView.ts';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import layoutJson from '../../public/models/env/town.layout.json';
import type { LayoutFile } from '../../src/world2/contracts.ts';
import { PORTRAIT_CAMS, PORTRAIT_SPAWN } from '../../src/world2/opening.ts';
import { createRuntime } from '../../src/world2/runtime.ts';

const layout = layoutJson as unknown as LayoutFile;
const anchor = (id: string) => layout.anchors.find((a) => a.id === id)!;
/** env_town.py, village_gate(): the beam's line. */
const GATE_Z = 39;

describe('the opening at the gate', () => {
  it('starts a portrait visitor inside chapter 1’s trigger, on the near side of the gate', () => {
    const rt = createRuntime(layout, false, true);
    const trigger = anchor('trig_c1');
    const distance = Math.hypot(trigger.position[0] - rt.visitor.x, trigger.position[2] - rt.visitor.z);
    expect(distance).toBeLessThan(trigger.radius! - 0.05);
    expect(rt.visitor.z).toBeGreaterThan(GATE_Z + 2);
    expect(rt.visitor.pitch).toBe(PORTRAIT_SPAWN.pitch);
  });

  it('leaves a wide screen at the layout’s spawn', () => {
    const rt = createRuntime(layout, false);
    expect([rt.visitor.x, rt.visitor.z, rt.visitor.pitch]).toEqual([layout.spawn.position[0], layout.spawn.position[2], 0]);
    expect(rt.opening.pullBack).toBe(PULL_BACK);
    // Portrait opens (and the companion greets) from its own spot, without the pull-back that would bring the beam back.
    const tall = createRuntime(layout, false, true);
    expect(tall.opening.pullBack).toBe(0);
    expect(openingWeight(tall.opening.spawn, tall.visitor)).toBe(1);
  });

  it('puts every portrait chapter 1 camera past the gate’s beam, on an anchor that exists', () => {
    for (const [id, shot] of Object.entries(PORTRAIT_CAMS)) {
      expect(anchor(id)?.kind).toBe('chapter_cam');
      expect(shot.position[2]).toBeLessThan(GATE_Z - 1);
    }
  });
});

describe('the hero pictures', () => {
  const html = readFileSync('index.html', 'utf8');

  it.each([
    ['hero-village.webp', 180, '(orientation: landscape)'],
    ['hero-village-phone.webp', 110, '(orientation: portrait)'],
    ['hero-cave-mouth.webp', 180, '(orientation: landscape)'],
    ['hero-cave-phone.webp', 110, '(orientation: portrait)'],
  ])('%s is within %i KB and is preloaded only on touch of Explore my world (%s)', (file, kb, media) => {
    expect(statSync(`public/images/${file}`).size).toBeLessThan(kb * 1000);
    expect(html).not.toContain(`/images/${file}`);
    expect(media).toMatch(/orientation/);
  });

  it.each([
    ['desktop', ['hero-village.webp', 'hero-cave-mouth.webp'], 180],
    ['phone', ['hero-village-phone.webp', 'hero-cave-phone.webp'], 110],
  ])('both layers of the %s hero fit its budget together', (_, files, kb) => {
    expect(files.reduce((sum, f) => sum + statSync(`public/images/${f}`).size, 0)).toBeLessThan(kb * 1000);
  });

  it('shares the new village picture, not the old cave render', () => {
    expect(html).not.toContain('hero-cave.webp');
    for (const tag of ['og:image', 'twitter:image']) expect(html).toContain(`"${tag}" content="https://aayush04.com.np/images/share-village.jpg"`);
    expect(existsSync('public/images/share-village.jpg')).toBe(true);
  });
});
