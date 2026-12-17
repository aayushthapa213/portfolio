/** Sky, sun, fog and fill light, all drawn from the colour script and blended when a chapter changes it. No downloads. */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, Fog, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Mesh, Vector3, type DirectionalLight, type Group, type InstancedMesh, type Material, type SkinnedMesh } from 'three';
import type { Tier } from '../contracts.ts';
import { blendLook, type Look } from '../look.ts';
import type { Runtime } from '../runtime.ts';
import { precompile } from './Town.tsx';

const WHITE = new Color('#ffffff');
/** The middle of the gate set: what the shadow map covers. */
const SHADOWED = new Vector3(2, 0, 43);
/** Ground that only takes shadows; letting it cast them would stripe it with its own. */
const FLAT = /meadow|path|flagstone|terraced|water|river|glass/;

function skyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new Color() }, horizon: { value: new Color() }, sun: { value: new Color() }, sunDir: { value: new Vector3(-1, 0.3, 0) } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 sun; uniform vec3 sunDir;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(horizon, top, smoothstep(0.015, 0.3, d.y));
        if (d.y > 0.02) {
          // Soft fair-weather cloud on a flat layer overhead, thinning out towards the horizon.
          vec2 p = d.xz / (d.y + 0.12) * vec2(1.3, 2.6);
          float n = noise(p) * 0.55 + noise(p * 2.3 + 7.1) * 0.3 + noise(p * 5.1 + 3.7) * 0.15;
          float cloud = smoothstep(0.5, 0.78, n) * smoothstep(0.02, 0.16, d.y);
          c = mix(c, mix(horizon, vec3(1.0, 0.98, 0.93), 0.75), cloud * 0.7);
        }
        float s = max(dot(d, sunDir), 0.0);
        c += sun * (0.28 * pow(s, 8.0) + 0.9 * smoothstep(0.9990, 0.9997, s));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function Atmosphere({ rt, tier, shadows }: { rt: Runtime; tier: Tier; shadows: boolean }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const dome = useRef<Group>(null);
  const sun = useRef<DirectionalLight>(null);
  const material = useMemo(skyMaterial, []);
  const fog = useMemo(() => new Fog('#f3cf9b', 28, 120), []);
  const blend = useRef<{ from: Look; to: Look; t: number; now: Look }>({ from: rt.look.to, to: rt.look.to, t: 1, now: rt.look.to });

  function paint(look: Look) {
    const u = material.uniforms;
    (u.top!.value as Color).set(look.skyTop);
    (u.horizon!.value as Color).set(look.horizon);
    (u.sun!.value as Color).set(look.sun);
    const e = (look.sunElevation * Math.PI) / 180;
    // Low in the south-west: it lights the walls that face the gate road and lays the shadows long across it.
    (u.sunDir!.value as Vector3).set(-0.76 * Math.cos(e), Math.sin(e), 0.65 * Math.cos(e)).normalize();
    // Haze takes the light gold of the horizon and starts well out, so the near village keeps its contrast.
    fog.color.set(look.horizon).lerp(WHITE, 0.12);
    // Far enough that the terraced hills stay green; phones haze them a little sooner.
    fog.near = tier === 2 ? 70 : 55;
    fog.far = tier === 2 ? look.fogFar + 190 : 215;
    const light = sun.current;
    if (light) {
      light.color.set(look.sun);
      light.position.copy(u.sunDir!.value as Vector3).multiplyScalar(70);
      // A lamp at the horizon lights nothing that faces up; keep enough height to model the ground.
      light.position.y = Math.max(light.position.y, 24);
      light.position.add(SHADOWED);
      light.target.position.copy(SHADOWED);
      light.target.updateMatrixWorld();
      gl.shadowMap.needsUpdate = true;
    }
  }

  useEffect(() => {
    scene.fog = fog;
    paint(blend.current.now);
    // Reflections and soft fill come from the sky itself, prefiltered once. No HDRI to download.
    const pmrem = new PMREMGenerator(gl);
    const env = new Scene();
    const ball = new Mesh(new SphereGeometry(10, 24, 16), material);
    env.add(ball);
    const target = pmrem.fromScene(env, 0.04);
    scene.environment = target.texture;
    // Low enough that the sky does not wash out the robot's dark visor.
    scene.environmentIntensity = 0.22;
    ball.geometry.dispose();
    pmrem.dispose();
    return () => {
      scene.fog = null;
      scene.environment = null;
      target.dispose();
    };
  }, [scene, gl, fog, material]);
  useEffect(() => () => material.dispose(), [material]);

  // Desktop only, after the first view, and drawn once: nothing that casts here moves. It is drawn again when something new has arrived.
  const casters = useRef(0);
  useEffect(() => {
    const light = sun.current;
    if (!shadows || !light) return;
    let timer = 0;
    let live = true;
    const set = (on: boolean) => {
      gl.shadowMap.enabled = light.castShadow = on;
      gl.shadowMap.needsUpdate = on;
    };
    const mark = () => {
      let n = 0;
      scene.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || (mesh as unknown as SkinnedMesh).isSkinnedMesh || mesh.material === material) return;
        n++;
        const name = (mesh.material as Material).name ?? '';
        mesh.receiveShadow = true;
        mesh.castShadow = mesh.userData.cast ?? (name !== '' && !FLAT.test(name) && !(mesh as InstancedMesh).isInstancedMesh);
      });
      if (n !== casters.current) gl.shadowMap.needsUpdate = true;
      casters.current = n;
    };
    gl.shadowMap.autoUpdate = false;
    light.shadow.camera.updateProjectionMatrix();
    mark();
    // The shadowed shaders compile in the background: on only while they are queued, and again once they are ready.
    set(true);
    const ready = precompile(gl, scene, camera, scene);
    set(false);
    void ready.then(() => {
      if (!live) return;
      set(true);
      timer = window.setInterval(mark, 500);
    });
    return () => {
      live = false;
      window.clearInterval(timer);
      set(false);
    };
  }, [shadows, gl, scene, camera, material]);

  useFrame(({ camera }, delta) => {
    dome.current?.position.copy(camera.position);
    const b = blend.current;
    if (b.to !== rt.look.to) {
      b.from = b.now;
      b.to = rt.look.to;
      b.t = 0;
    }
    if (b.t >= 1) return;
    b.t = Math.min(1, b.t + delta / (rt.reduced ? 0.3 : 1.5));
    b.now = blendLook(b.from, b.to, b.t);
    paint(b.now);
  });

  return (
    <>
      <group ref={dome}>
        <mesh material={material} raycast={() => null} renderOrder={-1}>
          <sphereGeometry args={[70, 24, 16]} />
        </mesh>
      </group>
      <directionalLight
        ref={sun}
        intensity={5.6}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-near={10}
        shadow-camera-far={150}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
        shadow-radius={5}
      />
      <hemisphereLight args={['#cfdff2', '#4a3418', 0.85]} />
    </>
  );
}
