/** One LED hoarding: the screen face only (the town model has the frame and posts). */
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  CanvasTexture, LinearMipmapLinearFilter, Quaternion, Ray, SRGBColorSpace, ShaderMaterial, TextureLoader, UniformsLib,
  UniformsUtils, Vector3, type Mesh, type Texture,
} from 'three';
import type { BoardContent, WorldApi } from '../contracts.ts';
import { audio } from '../audio/index.ts';
import { NARRATION } from './narration.ts';
import { BOARD_CLIPS } from './story.ts';

const WIDTH = 4;
const HEIGHT = 2.25;
const SLIDE_SECONDS = 4;
const LOOK_RANGE = 12;
const LOOK_DWELL = 0.9;

const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D map;
  uniform float slide, next, blend, grid;
  varying vec2 vUv;
  vec3 slideAt(float i) {
    vec2 cell = vec2(mod(i, grid), grid - 1.0 - floor(i / grid));
    vec2 uv = (clamp(vUv, 0.002, 0.998) + cell) / grid;
    return texture2D(map, uv).rgb;
  }
  void main() {
    vec3 c = mix(slideAt(slide), slideAt(next), blend);
    // LED dot mask, faded out before the dots get smaller than a few pixels (no moire at a distance).
    vec2 leds = vUv * vec2(320.0, 180.0);
    float near = 1.0 - smoothstep(0.12, 0.35, max(fwidth(leds.x), fwidth(leds.y)));
    float dot_ = 1.0 - smoothstep(0.32, 0.5, length(fract(leds) - 0.5));
    c *= mix(1.0, 0.55 + 0.65 * dot_, near);
    gl_FragColor = vec4(c * vec3(1.15, 1.1, 1.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** A board without screenshots shows its title as type. */
function titleTexture(title: string): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 576;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#3a2414';
    g.fillRect(0, 0, 1024, 576);
    g.fillStyle = '#f5b54a';
    g.fillRect(96, 196, 120, 10);
    g.fillStyle = '#fff6e6';
    g.font = "600 96px Fraunces, Georgia, serif";
    g.fillText(title, 96, 330, 832);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function Board({ board, api }: { board: BoardContent; api: WorldApi }) {
  const anchor = api.anchor(board.anchor);
  const mesh = useRef<Mesh>(null);
  const camera = useThree((s) => s.camera);
  const slides = board.atlas.t1 ? 4 : 1;
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        fog: true,
        uniforms: UniformsUtils.merge([
          UniformsLib.fog,
          { map: { value: null }, slide: { value: 0 }, next: { value: 0 }, blend: { value: 0 }, grid: { value: slides > 1 ? 2 : 1 } },
        ]),
      }),
    [slides],
  );

  useEffect(() => {
    let live = true;
    let texture: Texture | null = null;
    const use = (t: Texture) => {
      if (!live) return t.dispose();
      t.colorSpace = SRGBColorSpace;
      t.minFilter = LinearMipmapLinearFilter;
      t.anisotropy = 4;
      texture = t;
      material.uniforms.map!.value = t;
    };
    const path = api.tier === 2 ? board.atlas.t2 : board.atlas.t1;
    if (path) new TextureLoader().load(`${import.meta.env.BASE_URL}${path}`, use, undefined, () => use(titleTexture(board.title)));
    else use(titleTexture(board.title));
    return () => {
      live = false;
      texture?.dispose();
    };
  }, [api.tier, board, material]);
  useEffect(() => () => material.dispose(), [material]);

  const busy = useRef(false);
  const activate = useMemo(
    () => async () => {
      if (busy.current) return;
      busy.current = true;
      audio.sfx('ui-tick');
      api.openCard({ title: board.title, line: board.line, link: board.link });
      const clip = board.talk ? BOARD_CLIPS[board.id] : undefined;
      try {
        if (clip) {
          void api.robot.cue({ do: 'lead', to: `wait_${board.id}` });
          await api.say('robot', NARRATION[clip], clip);
        }
      } finally {
        busy.current = false;
      }
    },
    [api, board],
  );

  const look = useMemo(() => ({ ray: new Ray(), at: new Vector3(), local: new Vector3(), q: new Quaternion(), dwell: 0, done: false }), []);
  useFrame(({ clock }, delta) => {
    const m = mesh.current;
    if (!m || !anchor) return;
    const u = material.uniforms;
    if (slides > 1 && !api.reduced) {
      const t = clock.elapsedTime / SLIDE_SECONDS;
      const i = Math.floor(t) % slides;
      u.slide!.value = i;
      u.next!.value = (i + 1) % slides;
      const f = t - Math.floor(t);
      u.blend!.value = f < 0.85 ? 0 : (f - 0.85) / 0.15;
    }
    if (look.done) return;
    // "Look at it": the centre of the view rests on the screen, from in front and near enough to read it.
    look.ray.origin.copy(camera.position);
    camera.getWorldDirection(look.ray.direction);
    m.getWorldPosition(look.at);
    let looking = false;
    if (look.ray.origin.distanceTo(look.at) < LOOK_RANGE) {
      m.worldToLocal(look.local.copy(look.ray.origin));
      const front = look.local.z > 0;
      look.ray.direction.applyQuaternion(m.getWorldQuaternion(look.q).invert());
      const s = -look.local.z / look.ray.direction.z;
      if (front && s > 0) {
        look.local.addScaledVector(look.ray.direction, s);
        looking = Math.abs(look.local.x) < WIDTH / 2 && Math.abs(look.local.y) < HEIGHT / 2;
      }
    }
    look.dwell = looking ? look.dwell + Math.min(delta, 0.1) : 0;
    if (look.dwell > LOOK_DWELL) {
      look.done = true;
      void activate();
    }
  });

  if (!anchor) return null;
  const [x, y, z] = anchor.position;
  return (
    <group position={[x, y, z]} rotation={[0, anchor.yaw, 0]}>
      <mesh
        ref={mesh}
        position={[0, 0, 0.03]}
        material={material}
        name={`world2-board-${board.id}`}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 8) return; // that was a drag to look around
          e.stopPropagation();
          void activate();
        }}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => e.stopPropagation()}
      >
        <planeGeometry args={[WIDTH, HEIGHT]} />
      </mesh>
    </group>
  );
}
