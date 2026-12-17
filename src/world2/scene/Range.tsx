/**
 * The Himalaya on the northern horizon: the Annapurna massif and Machapuchare, rendered offline from real elevation data
 * (tools/blender/env_range.py) and hung as one strip that travels with the camera, so it stays infinitely far away. The
 * picture is fetched after the first view and fades in. Low foothills, drawn in code, close the rest of the horizon.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, LinearFilter, ShaderMaterial, SRGBColorSpace, TextureLoader, type Group, type Texture } from 'three';
import { arrivalStore } from '../../stores/arrivalStore.ts';
import type { Runtime } from '../runtime.ts';

/** Inside the sky dome, and inside the phone's far plane. */
const RADIUS = 64;
/** What the baked picture covers: these match env_range.py. */
const AZ_SPAN = 100;
const EL_SPAN = 34;

function jag(a: number, seed: number): number {
  return Math.sin(a * 0.61 + seed) * 0.5 + Math.sin(a * 1.57 + seed * 2.3) * 0.3 + Math.sin(a * 3.9 + seed * 4.1) * 0.2;
}

function foothillProfile(deg: number): number {
  const north = Math.exp(-((deg / 75) ** 2));
  return 4.4 + 1.2 * north + jag(deg * 0.45, 5.2) * 1.9;
}

/** A band round the camera from azimuth -span to +span (degrees east of north), from the horizon up to `top`. */
function band(span: number, columns: number, rows: number, radius: number, top: (deg: number) => number): BufferGeometry {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= columns; i++) {
    const deg = (i / columns) * 2 * span - span;
    const a = (deg * Math.PI) / 180;
    for (let r = 0; r <= rows; r++) {
      const e = (top(deg) * r) / rows;
      position.push(Math.sin(a) * radius, Math.tan((e * Math.PI) / 180) * radius, -Math.cos(a) * radius);
      uv.push(i / columns, e / EL_SPAN);
    }
  }
  for (let i = 0; i < columns; i++)
    for (let r = 0; r < rows; r++) {
      const a = i * (rows + 1) + r, b = a + rows + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  return geometry;
}

function material(snow: boolean): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    fog: false,
    // Custom, not transparent: it blends by its own alpha but stays in the opaque pass, which is drawn before the village.
    ...(snow ? { blending: CustomBlending, defines: { SNOW: '' } } : {}),
    uniforms: { horizon: { value: new Color() }, sun: { value: new Color() }, map: { value: null as Texture | null }, shown: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 horizon; uniform vec3 sun; uniform sampler2D map; uniform float shown;
      varying vec2 vUv;
      void main() {
        float elevation = vUv.y * ${EL_SPAN.toFixed(1)};
      #ifdef SNOW
        vec4 t = texture2D(map, vUv);
        vec3 c = t.rgb * mix(vec3(1.0), sun * 1.15, 0.30 * smoothstep(0.25, 0.8, t.g));
        // Haze pools in the valleys and thins with height.
        c = mix(horizon, c, 0.22 + 0.76 * smoothstep(3.0, 14.0, elevation));
        gl_FragColor = vec4(c, t.a * shown);
      #else
        vec3 c = mix(horizon, vec3(0.20, 0.31, 0.21), 0.18 + 0.40 * smoothstep(0.5, 6.0, elevation));
        gl_FragColor = vec4(c, 1.0);
      #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** `load` says the first view is up, so the range's picture may be fetched. */
export function Range({ rt, load }: { rt: Runtime; load: boolean }) {
  const group = useRef<Group>(null);
  const parts = useMemo(
    () => [
      { geometry: band(AZ_SPAN, 100, 8, RADIUS, () => EL_SPAN), material: material(true), order: -0.6 },
      { geometry: band(180, 360, 3, RADIUS - 2, foothillProfile), material: material(false), order: -0.5 },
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
  useEffect(() => {
    if (!load) return;
    const uniforms = parts[0]!.material.uniforms;
    let texture: Texture | null = null;
    let live = true;
    // If it never arrives, the horizon is foothills and sky.
    new TextureLoader().load(
      `${import.meta.env.BASE_URL}models/env/range.webp`,
      (loaded) => {
        if (!live) return loaded.dispose();
        texture = loaded;
        loaded.colorSpace = SRGBColorSpace;
        loaded.minFilter = LinearFilter;
        loaded.generateMipmaps = false;
        loaded.anisotropy = 4;
        uniforms.map!.value = loaded;
      },
      undefined,
      () => arrivalStore.setState({ farViewReady: true }),
    );
    return () => {
      live = false;
      texture?.dispose();
      uniforms.map!.value = null;
      uniforms.shown!.value = 0;
    };
  }, [load, parts]);
  const target = useMemo(() => ({ horizon: new Color(), sun: new Color(), first: true }), []);
  useFrame(({ camera }, delta) => {
    group.current?.position.copy(camera.position);
    target.horizon.set(rt.look.to.horizon);
    target.sun.set(rt.look.to.sun);
    // Follows the sky's own blend when a chapter changes the hour.
    const k = target.first ? 1 : 1 - Math.exp(-2.5 * delta);
    target.first = false;
    for (const part of parts) {
      const u = part.material.uniforms;
      (u.horizon!.value as Color).lerp(target.horizon, k);
      (u.sun!.value as Color).lerp(target.sun, k);
      if (u.map!.value) {
        u.shown!.value = Math.min(1, (u.shown!.value as number) + delta / (arrivalStore.getState().covered ? 0.05 : 0.9));
        if (u.shown!.value === 1 && !arrivalStore.getState().farViewReady) arrivalStore.setState({ farViewReady: true });
      }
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
