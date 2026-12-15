/**
 * Foot thrusters, restrained: a small warm heat flame under each foot plus a short trail of soft smoke puffs that
 * drift down and fade. No neon, no glow, no post-processing: a handful of sprites and one shared texture.
 * Normal (not additive) blending, because the landing is light and additive warm colours would vanish on cream.
 * Butter core, clay edge. Off entirely under reduced motion.
 */
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Color, Sprite, SpriteMaterial, Vector3, type Object3D } from 'three';

const PUFFS = 7;
const LIFE = 0.55;

function flameTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 14, 1, 16, 22, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(16, 24, 14, 30, 0, 0, Math.PI * 2);
  g.fill();
  const t = new CanvasTexture(c);
  return t;
}

const BUTTER = new Color('#f1c96b');
const CLAY = new Color('#b84f32');

interface Props {
  /** The robot's model root, to find the feet. */
  scene: Object3D;
  /** The holder the flames live in; their positions are in its space. */
  holder: Group | null;
  /** 0..1, written by the flight code each frame. */
  thrust: { current: number };
  animate: boolean;
  /** Height of the model in holder units, to size the flames. */
  height: number;
}

export function Thrusters({ scene, holder, thrust, animate, height }: Props) {
  const texture = useMemo(flameTexture, []);
  const feet = useMemo(() => {
    const found: Object3D[] = [];
    scene.traverse((o) => {
      // The glTF loader strips dots from node names, so the bones read FootL and FootR.
      if (/^foot[._]?(l|r)$/i.test(o.name) && !found.some((f) => f.name === o.name)) found.push(o);
    });
    return found;
  }, [scene]);
  const root = useRef<Group>(null);
  const parts = useMemo(() => {
    const make = (color: Color) => {
      const m = new SpriteMaterial({ map: texture, color: color.clone(), transparent: true, depthWrite: false });
      const sprite = new Sprite(m);
      sprite.visible = false; // placed on the first frame that finds the feet
      return sprite;
    };
    return [0, 1].map(() => ({
      flame: make(BUTTER),
      puffs: Array.from({ length: PUFFS }, (_, i) => ({ sprite: make(CLAY), age: (i / PUFFS) * LIFE, jx: (i * 0.37) % 1 })),
    }));
  }, [texture]);

  useEffect(
    () => () => {
      texture.dispose();
      for (const p of parts) {
        p.flame.material.dispose();
        for (const q of p.puffs) q.sprite.material.dispose();
      }
    },
    [texture, parts],
  );

  const tmp = useMemo(() => new Vector3(), []);
  useFrame((_, delta) => {
    const g = root.current;
    if (!g || !holder) return;
    const dt = Math.min(delta, 0.1);
    const t = animate ? thrust.current : 0.3;
    feet.slice(0, 2).forEach((foot, i) => {
      const part = parts[i]!;
      foot.getWorldPosition(tmp);
      holder.worldToLocal(tmp);
      part.flame.visible = animate;
      const len = height * (0.12 + 0.22 * t);
      const wid = height * 0.06;
      part.flame.position.set(tmp.x, tmp.y - len * 0.45, tmp.z);
      part.flame.scale.set(wid, len, 1);
      part.flame.material.opacity = 0.7;
      part.flame.material.color.copy(BUTTER).lerp(CLAY, 0.15 + 0.2 * (1 - t));
      for (const p of part.puffs) {
        if (!animate) {
          p.sprite.visible = false;
          continue;
        }
        p.sprite.visible = true;
        p.age += dt;
        if (p.age > LIFE) {
          p.age -= LIFE;
          p.jx = Math.random();
        }
        const u = p.age / LIFE;
        p.sprite.position.set(tmp.x + (p.jx - 0.5) * height * 0.07 * u, tmp.y - len * 0.7 - u * height * (0.2 + 0.25 * t), tmp.z);
        const s = height * (0.05 + 0.07 * u);
        p.sprite.scale.set(s, s, 1);
        p.sprite.material.opacity = (1 - u) * (1 - u) * 0.32 * (0.4 + 0.6 * t);
      }
    });
  });

  return (
    <group ref={root}>
      {parts.map((p, i) => (
        <group key={i}>
          <primitive object={p.flame} />
          {p.puffs.map((q, j) => (
            <primitive key={j} object={q.sprite} />
          ))}
        </group>
      ))}
    </group>
  );
}
