/**
 * The Himalaya on the northern horizon: two silhouettes drawn in code and carried with the camera, so they stay
 * infinitely far away. Nothing is downloaded. They paint over the sky and under everything else.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial, type Group } from 'three';
import type { Runtime } from '../runtime.ts';

/** Inside the sky dome, and inside the phone's far plane. */
const RADIUS = 64;
const COLUMNS = 540;

/** [azimuth in degrees east of north, height in degrees above the horizon, half-width in degrees] */
const PEAKS: readonly (readonly [number, number, number])[] = [
  [-66, 9, 16],
  [-47, 14, 17],
  [-31, 17.5, 13],
  [-19, 14.5, 10],
  // Machapuchare: the split summit that says Nepal before anything else does.
  [-4.6, 23.5, 10.5],
  [-1.2, 22.2, 8.5],
  [14, 15.5, 12],
  [28, 19, 13],
  [43, 14.5, 12],
  [61, 10.5, 17],
];

function jag(a: number, seed: number): number {
  return Math.sin(a * 0.61 + seed) * 0.5 + Math.sin(a * 1.57 + seed * 2.3) * 0.3 + Math.sin(a * 3.9 + seed * 4.1) * 0.2;
}

export function snowProfile(deg: number): number {
  let h = 3.5;
  for (const [at, height, half] of PEAKS) {
    const t = 1 - Math.abs(deg - at) / half;
    if (t > 0) h = Math.max(h, 3.5 + (height - 3.5) * Math.pow(t, 1.25));
  }
  return h + jag(deg, 1.7) * 0.9 * Math.min(1, h / 12);
}

export function foothillProfile(deg: number): number {
  const north = Math.exp(-((deg / 75) ** 2));
  return 4.6 + 1.6 * north + jag(deg * 0.45, 5.2) * 1.9;
}

function ring(profile: (deg: number) => number, radius: number): BufferGeometry {
  const position: number[] = [], elevation: number[] = [], facing: number[] = [], index: number[] = [];
  const rows = [-0.12, 0, 0.3, 0.55, 0.78, 1];
  for (let i = 0; i <= COLUMNS; i++) {
    const deg = (i / COLUMNS) * 360 - 180;
    const a = (deg * Math.PI) / 180;
    const top = profile(deg);
    // A flank that rises toward the east faces west, where the sun is.
    const slope = Math.tanh((profile(deg + 0.8) - profile(deg - 0.8)) * 1.4);
    for (const r of rows) {
      const e = top * r;
      position.push(Math.sin(a) * radius, Math.tan((e * Math.PI) / 180) * radius, -Math.cos(a) * radius);
      elevation.push(e);
      facing.push(slope);
    }
  }
  for (let i = 0; i < COLUMNS; i++)
    for (let r = 0; r < rows.length - 1; r++) {
      const a = i * rows.length + r, b = a + rows.length;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('elevation', new BufferAttribute(new Float32Array(elevation), 1));
  geometry.setAttribute('facing', new BufferAttribute(new Float32Array(facing), 1));
  geometry.setIndex(index);
  return geometry;
}

function material(snow: boolean): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    fog: false,
    defines: snow ? { SNOW: '' } : {},
    uniforms: { horizon: { value: new Color() }, sun: { value: new Color() } },
    vertexShader: /* glsl */ `
      attribute float elevation; attribute float facing;
      varying float vElevation; varying float vFacing; varying vec3 vDir;
      void main() {
        vElevation = elevation; vFacing = facing; vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 horizon; uniform vec3 sun;
      varying float vElevation; varying float vFacing; varying vec3 vDir;
      void main() {
        float az = atan(vDir.x, -vDir.z);
        float lit = smoothstep(-0.55, 0.65, vFacing + 0.25 * sin(az * 140.0 + vElevation * 0.9));
      #ifdef SNOW
        float line = 9.2 + 1.3 * sin(az * 37.0) + 0.8 * sin(az * 91.0);
        vec3 rock = mix(vec3(0.20, 0.27, 0.36), vec3(0.42, 0.42, 0.42), lit);
        vec3 snow = mix(vec3(0.50, 0.61, 0.76), mix(vec3(1.0), sun, 0.38) * 1.02, lit);
        vec3 c = mix(rock, snow, smoothstep(line - 0.7, line + 0.9, vElevation));
        c = mix(horizon, c, 0.12 + 0.82 * smoothstep(3.5, 10.5, vElevation));
      #else
        vec3 c = mix(vec3(0.16, 0.27, 0.20), vec3(0.30, 0.39, 0.22), lit);
        c = mix(horizon, c, 0.18 + 0.42 * smoothstep(0.5, 6.0, vElevation));
      #endif
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function Range({ rt }: { rt: Runtime }) {
  const group = useRef<Group>(null);
  const parts = useMemo(
    () => [
      { geometry: ring(snowProfile, RADIUS), material: material(true), order: -0.6 },
      { geometry: ring(foothillProfile, RADIUS - 2), material: material(false), order: -0.5 },
    ],
    [],
  );
  useEffect(
    () => () => {
      for (const part of parts) {
        part.geometry.dispose();
        part.material.dispose();
      }
    },
    [parts],
  );
  const target = useMemo(() => ({ horizon: new Color(), sun: new Color(), first: true }), []);
  useFrame(({ camera }, delta) => {
    group.current?.position.copy(camera.position);
    target.horizon.set(rt.look.to.horizon);
    target.sun.set(rt.look.to.sun);
    // Follows the sky's own blend when a chapter changes the hour.
    const k = target.first ? 1 : 1 - Math.exp(-2.5 * delta);
    target.first = false;
    for (const part of parts) {
      (part.material.uniforms.horizon!.value as Color).lerp(target.horizon, k);
      (part.material.uniforms.sun!.value as Color).lerp(target.sun, k);
    }
  });
  return (
    <group ref={group}>
      {parts.map((part) => (
        <mesh key={part.order} geometry={part.geometry} material={part.material} renderOrder={part.order} frustumCulled={false} raycast={() => null} />
      ))}
    </group>
  );
}
