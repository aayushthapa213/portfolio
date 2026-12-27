/** Everything the story puts in the world. Render inside the R3F Canvas. */
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { AreaId, WorldContentProps } from '../contracts.ts';
import { audio } from '../audio/index.ts';
import { Board } from './Board.tsx';
import { Chautara } from './Chautara.tsx';
import { BOARDS } from './story.ts';
import { areaAt, scoreFor } from './zones.ts';

const STRIDE = 0.75;

export function WorldContent({ api }: WorldContentProps) {
  const state = useRef<{ area: AreaId | null; wait: number; x: number | null; z: number; walked: number }>({ area: null, wait: 0, x: null, z: 0, walked: 0 });
  useEffect(
    () => () => {
      // Leaving the world: no bed, no score, no half-finished line.
      audio.score(null);
      void audio.narrate('');
    },
    [],
  );
  useFrame((_, delta) => {
    const s = state.current;
    const [x, , z] = api.visitor().position;
    if (s.x !== null) {
      const moved = Math.hypot(x - s.x, z - s.z);
      if (moved < 1) s.walked += moved; // a bigger jump is a fast-travel, not steps
      if (s.walked >= STRIDE) {
        s.walked = 0;
        audio.sfx('step');
      }
    }
    s.x = x;
    s.z = z;
    s.wait -= delta;
    if (s.wait > 0) return;
    s.wait = 0.4;
    const area = areaAt(api.layout.areas, x, z);
    if (!area || area === s.area) return;
    s.area = area;
    audio.area(area);
    audio.score(scoreFor(area));
  });
  return (
    <>
      {BOARDS.map((board) => (
        <Board key={board.id} board={board} api={api} />
      ))}
      <Chautara api={api} />
    </>
  );
}
