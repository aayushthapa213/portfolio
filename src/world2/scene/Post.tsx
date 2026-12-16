/**
 * Tier 2 film look: bloom, the chapter's grade, depth of field on story beats. three.js's own passes, in their own
 * chunk so phones never download them. What is switched on comes from the frame governor.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { HalfFloatType, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera } from 'three';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { blendLook, type Look } from '../look.ts';
import type { Effects } from '../governor.ts';
import { ui, type Runtime } from '../runtime.ts';

const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    lift: { value: new Vector3() },
    gain: { value: new Vector3(1, 1, 1) },
    saturation: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 lift; uniform vec3 gain; uniform float saturation;
    varying vec2 vUv;
    void main() {
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = max(t.rgb * gain + lift, 0.0);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      float v = smoothstep(0.75, 1.25, length(vUv - 0.5) * 1.6);
      gl_FragColor = vec4(c * (1.0 - 0.22 * v), t.a);
    }`,
};

export default function Post({ rt, effects }: { rt: Runtime; effects: Effects }) {
  const { gl, scene, camera, size } = useThree();
  const rig = useMemo(() => {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    const composer = new EffectComposer(gl, target);
    const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.35, 0.55, 0.92);
    const grade = new ShaderPass(GRADE);
    const bokeh = new BokehPass(scene, camera, { focus: 3, aperture: 0.00035, maxblur: 0.005 });
    const output = new OutputPass();
    for (const pass of [new RenderPass(scene, camera), bloom, grade, bokeh, output]) composer.addPass(pass);
    return { composer, target, bloom, grade, bokeh, output };
  }, [gl, scene, camera]);

  useEffect(
    () => () => {
      rig.bloom.dispose();
      rig.bokeh.dispose();
      rig.output.dispose();
      rig.grade.dispose();
      rig.composer.dispose();
      rig.target.dispose();
    },
    [rig],
  );
  useEffect(() => {
    rig.composer.setPixelRatio(gl.getPixelRatio());
    rig.composer.setSize(size.width, size.height);
    rig.bloom.setSize(size.width / 2, size.height / 2);
  }, [rig, gl, size, effects.dpr]);

  const blend = useRef<{ from: Look; to: Look; t: number; now: Look }>({ from: rt.look.to, to: rt.look.to, t: 1, now: rt.look.to });
  const robot = useMemo(() => new Vector3(), []);

  // Priority 1 takes over rendering from R3F while this is mounted.
  useFrame((_, delta) => {
    const b = blend.current;
    if (b.to !== rt.look.to) {
      b.from = b.now;
      b.to = rt.look.to;
      b.t = 0;
    }
    if (b.t < 1) {
      b.t = Math.min(1, b.t + delta / (rt.reduced ? 0.3 : 1.5));
      b.now = blendLook(b.from, b.to, b.t);
    }
    const look = b.now;
    const u = rig.grade.uniforms as typeof GRADE.uniforms;
    u.lift.value.fromArray(look.lift);
    u.gain.value.fromArray(look.gain);
    u.saturation.value = look.saturation;
    rig.bloom.enabled = effects.bloom;
    rig.bloom.strength = look.bloom;
    rig.bokeh.enabled = effects.dof && !rt.reduced && ui.getState().chapter?.phase === 'playing';
    if (rig.bokeh.enabled) {
      (rig.bokeh.uniforms as Record<string, { value: number }>).focus!.value = robot.fromArray(rt.robot.position).distanceTo((camera as PerspectiveCamera).position);
    }
    rig.composer.render(delta);
  }, 1);
  return null;
}
