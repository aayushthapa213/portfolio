/**
 * Small shader changes to the town's own materials, found by name: cobbles on every path (the square's texture, already
 * in the file, laid by world position), a greener meadow inside the village, and uneven lime plaster. Applied before the
 * town's shaders are compiled, so nothing pops in.
 */
import { DataTexture, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three';

/** The cobbles' relief. A flat pixel until the desktop has fetched the real one. */
export const relief = { value: null as Texture | null };
export const reliefStrength = { value: 0 };

const NOISE = `
float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1)), f.x), f.y);
}
`;

function patch(material: MeshStandardMaterial, key: string, edits: [string, string][], uniforms: Record<string, { value: unknown }> = {}) {
  if (material.userData.patched) return;
  material.userData.patched = true;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vAt;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let f = 'varying vec3 vAt;\nuniform sampler2D cobble;\nuniform sampler2D relief;\nuniform float reliefStrength;\n' + NOISE + shader.fragmentShader;
    for (const [at, code] of edits) f = f.replace(at, code);
    shader.fragmentShader = f;
  };
  material.needsUpdate = true;
}

export function dressSurfaces(town: Object3D): void {
  const found = new Map<string, MeshStandardMaterial>();
  town.traverse((o) => {
    const m = (o as Mesh).material;
    if (m && !Array.isArray(m)) found.set(m.name, m as MeshStandardMaterial);
  });
  const cobble = found.get('square flagstone')?.map;
  for (const name of ['dirt path', 'rocky trail path']) {
    const m = found.get(name);
    if (!m || !cobble) continue;
    patch(
      m,
      'w2-cobble',
      [
        // The terrace walls use this material too. Laid by x and z alone, a vertical face would be one column of texels
        // smeared down it, so a steep face takes the stones from the side instead.
        [
          '#include <map_fragment>',
          'vec3 facet = normalize(cross(dFdx(vAt), dFdy(vAt)));\nfloat wall = smoothstep(0.75, 0.5, abs(facet.y));\nvec2 across = mix(vAt.xz, vec2(abs(facet.x) > abs(facet.z) ? vAt.z : vAt.x, vAt.y), wall);\nvec3 stoneTex = texture2D(cobble, across / 2.1).rgb;\ndiffuseColor.rgb *= stoneTex * (0.82 + 0.36 * n2(across * 0.35));',
        ],
        // The path lies flat, so its relief can be added straight in world x and z.
        ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 bump = (texture2D(relief, vAt.xz / 2.1).xy * 2.0 - 1.0) * reliefStrength * (1.0 - wall);\nnormal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, -bump.y, 0.0)).xyz);'],
      ],
      { cobble: { value: cobble }, relief, reliefStrength },
    );
  }
  const meadow = found.get('meadow ground');
  if (meadow)
    patch(meadow, 'w2-meadow', [
      [
        '#include <color_fragment>',
        `#include <color_fragment>
float lawn = 0.78 * (1.0 - smoothstep(78.0, 90.0, abs(vAt.x))) * (1.0 - smoothstep(60.0, 72.0, abs(vAt.z)));
float tuft = n2(vAt.xz * 0.6) * 0.6 + n2(vAt.xz * 3.1) * 0.4;
float shade = clamp(dot(diffuseColor.rgb, vec3(2.2)), 0.35, 1.25);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.055, 0.125, 0.018), vec3(0.165, 0.255, 0.045), tuft) * shade, lawn);`,
      ],
    ]);
  const plaster = found.get('lime plaster');
  if (plaster)
    patch(plaster, 'w2-plaster', [
      [
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 wall = vec2(vAt.x + vAt.z, vAt.y);
diffuseColor.rgb *= (0.8 + 0.3 * n2(wall * 0.9) + 0.12 * n2(wall * 4.3)) * mix(vec3(0.84, 0.76, 0.64), vec3(1.0), smoothstep(2.9, 3.7, vAt.y));`,
      ],
    ]);
  if (!relief.value) {
    relief.value = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    relief.value.needsUpdate = true;
  }
}
