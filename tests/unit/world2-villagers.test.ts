import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headTurn, nodAngle } from '../../src/world2/content/gaze.ts';

describe('villagers look at the visitor', () => {
  it('turns toward someone close by, to the right side', () => {
    expect(headTurn(2, 0, 2, 0).yaw).toBeCloseTo(Math.PI / 4);
    expect(headTurn(-2, 0, 2, 0).yaw).toBeCloseTo(-Math.PI / 4);
  });
  it('measures from the way the villager faces', () => {
    expect(headTurn(3, 0, 0, Math.PI / 2).yaw).toBeCloseTo(0);
  });
  it('leaves the head alone for a visitor far away or behind', () => {
    expect(headTurn(0, 0, 9, 0).yaw).toBeCloseTo(0);
    expect(Math.abs(headTurn(0.2, 0, -3, 0).yaw)).toBeCloseTo(0);
  });
  it('looks up at a standing visitor, within a natural range', () => {
    const { pitch } = headTurn(0, 3, 1, 0);
    expect(pitch).toBeCloseTo(-0.4);
  });
  it('nods now and then and rests in between', () => {
    expect(nodAngle(0.3)).toBeGreaterThan(0.1);
    expect(nodAngle(4)).toBe(0);
  });
});

describe('villager assets', () => {
  const json = (name: string) => {
    const glb = readFileSync(`public/world2/villagers/${name}.glb`);
    return JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))) as {
      accessors: { count: number }[];
      meshes?: { primitives: { indices: number }[] }[];
      scenes: { nodes: number[] }[];
      cameras?: unknown[];
      extensionsUsed?: string[];
      animations?: { name: string }[];
    };
  };
  const triangles = (name: string) =>
    (json(name).meshes ?? []).flatMap((m) => m.primitives).reduce((n, p) => n + json(name).accessors[p.indices]!.count / 3, 0);
  const people = ['baje', 'didi', 'youth'];

  it('keep the asset contract: one root, no cameras or lights, no Draco', () => {
    for (const name of people.flatMap((p) => [p, `${p}@lite`])) {
      const g = json(name);
      expect(g.scenes[0]!.nodes, name).toHaveLength(1);
      expect(g.cameras, name).toBeUndefined();
      expect(g.extensionsUsed ?? [], name).not.toContain('KHR_lights_punctual');
      expect(g.extensionsUsed ?? [], name).not.toContain('KHR_draco_mesh_compression');
    }
  });
  it('stay inside their own triangle budget', () => {
    const desktop = people.reduce((n, p) => n + triangles(p), 0);
    const phone = people.reduce((n, p) => n + triangles(`${p}@lite`), 0);
    expect(desktop).toBeLessThan(25_000);
    expect(phone).toBeLessThan(12_000);
  });
  it('share the two sitting clips', () => {
    expect(json('clips').animations?.map((a) => a.name).sort()).toEqual(['Sitting_Idle_Loop', 'Sitting_Talking_Loop']);
  });
});
