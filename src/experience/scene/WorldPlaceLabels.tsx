import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MathUtils, Vector3 } from 'three';
import { WORLD_PLACES, type WorldPlaceId } from '../worldMap.ts';

interface ScreenLabelCandidate {
  id: WorldPlaceId;
  x: number;
  y: number;
  width: number;
  height: number;
  distance: number;
  opacity: number;
}

interface ScreenLabelPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
}

const EDGE_PADDING = 12;
const LABEL_GAP = 8;
const LABEL_FADE_START = 5;
const LABEL_MAX_DISTANCE = 24;
const COLLISION_OFFSETS = [0, -1, 1, -2, 2, -3, 3, -4, 4];

export function layoutWorldLabels(
  candidates: readonly ScreenLabelCandidate[],
  viewport: { width: number; height: number },
  topInset = EDGE_PADDING,
  bottomInset = EDGE_PADDING,
): Map<WorldPlaceId, ScreenLabelPlacement> {
  const placements = new Map<WorldPlaceId, ScreenLabelPlacement>();
  const placed: ScreenLabelPlacement[] = [];
  const availableWidth = Math.max(0, viewport.width - EDGE_PADDING * 2);
  const availableHeight = Math.max(0, viewport.height - topInset - bottomInset);

  for (const candidate of [...candidates].sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))) {
    const width = Math.min(candidate.width, availableWidth);
    const height = Math.min(candidate.height, availableHeight);
    const minX = EDGE_PADDING + width / 2;
    const maxX = Math.max(minX, viewport.width - EDGE_PADDING - width / 2);
    const minY = topInset + height / 2;
    const maxY = Math.max(minY, viewport.height - bottomInset - height / 2);
    const x = MathUtils.clamp(candidate.x, minX, maxX);
    const baseY = MathUtils.clamp(candidate.y, minY, maxY);
    let placement: ScreenLabelPlacement | undefined;

    for (const offset of COLLISION_OFFSETS) {
      const y = MathUtils.clamp(baseY + offset * (height + LABEL_GAP), minY, maxY);
      const next = { x, y, width, height, opacity: candidate.opacity };
      const overlaps = placed.some((other) =>
        Math.abs(next.x - other.x) < (next.width + other.width) / 2 + LABEL_GAP &&
        Math.abs(next.y - other.y) < (next.height + other.height) / 2 + LABEL_GAP,
      );
      if (!overlaps) {
        placement = next;
        break;
      }
    }

    if (placement) {
      placements.set(candidate.id, placement);
      placed.push(placement);
    }
  }

  return placements;
}

interface Props {
  onEnter: (id: WorldPlaceId) => void;
}

export function WorldPlaceLabels({ onEnter }: Props) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const buttons = useRef(new Map<WorldPlaceId, HTMLButtonElement>());
  const anchors = useMemo(() => WORLD_PLACES
    .filter((place) => place.scene !== 'hub')
    .map((place) => ({
      place,
      world: new Vector3(...place.position),
      projected: new Vector3(),
    })), []);
  const scratch = useMemo(() => ({ forward: new Vector3(), direction: new Vector3() }), []);

  useFrame(() => {
    camera.updateMatrixWorld();
    camera.getWorldDirection(scratch.forward);
    const candidates: ScreenLabelCandidate[] = [];
    const maxWidth = Math.max(0, size.width - EDGE_PADDING * 2);

    for (const { place, world, projected } of anchors) {
      const button = buttons.current.get(place.id);
      if (!button) continue;

      button.style.visibility = 'hidden';
      button.style.maxWidth = `${maxWidth}px`;
      scratch.direction.subVectors(world, camera.position);
      const distance = scratch.direction.length();
      if (distance > LABEL_MAX_DISTANCE || scratch.direction.dot(scratch.forward) <= 0) continue;

      projected.copy(world).project(camera);
      if (projected.z < -1 || projected.z > 1) continue;

      const opacity = 1 - MathUtils.smoothstep(distance, LABEL_FADE_START, LABEL_MAX_DISTANCE);
      if (opacity <= 0.02) continue;

      candidates.push({
        id: place.id,
        x: (projected.x + 1) * size.width / 2,
        y: (1 - projected.y) * size.height / 2,
        width: button.offsetWidth,
        height: button.offsetHeight,
        distance,
        opacity,
      });
    }

    const isPhone = size.width < 640;
    const placements = layoutWorldLabels(candidates, size, EDGE_PADDING + 44, isPhone ? 160 : 88);
    for (const { place } of anchors) {
      const button = buttons.current.get(place.id);
      const placement = placements.get(place.id);
      if (!button || !placement) continue;
      button.style.left = `${placement.x}px`;
      button.style.top = `${placement.y}px`;
      button.style.opacity = String(placement.opacity);
      button.style.visibility = 'visible';
    }
  });

  return (
    <group>
      <Html fullscreen zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {WORLD_PLACES.filter((place) => place.scene !== 'hub').map((place) => (
            <button
              key={place.id}
              ref={(button) => {
                if (button) buttons.current.set(place.id, button);
                else buttons.current.delete(place.id);
              }}
              type="button"
              className="btn hud-btn whitespace-nowrap text-xs"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'auto',
                visibility: 'hidden',
                opacity: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                transition: 'opacity 120ms linear',
              }}
              onClick={() => onEnter(place.id)}
            >
              {place.label}
            </button>
          ))}
        </div>
      </Html>
    </group>
  );
}
