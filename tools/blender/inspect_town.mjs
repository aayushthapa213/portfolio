/* global process, console */
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'public/models/env/town.glb';
const buffer = readFileSync(file);
if (buffer.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${file} is not a GLB`);
const jsonLength = buffer.readUInt32LE(12);
const gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength));
const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const dimensionCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const accessors = new Set();
let triangles = 0;
let draws = 0;
for (const node of gltf.nodes ?? []) {
  if (node.mesh == null) continue;
  const instances = node.extensions?.EXT_mesh_gpu_instancing?.attributes;
  const instanceCount = instances ? gltf.accessors[Object.values(instances)[0]].count : 1;
  for (const accessor of Object.values(instances ?? {})) accessors.add(accessor);
  for (const primitive of gltf.meshes[node.mesh].primitives) {
    const position = gltf.accessors[primitive.attributes.POSITION];
    const indices = primitive.indices == null ? null : gltf.accessors[primitive.indices];
    triangles += (indices?.count ?? position.count) / 3 * instanceCount;
    draws++;
    for (const accessor of Object.values(primitive.attributes)) accessors.add(accessor);
    if (primitive.indices != null) accessors.add(primitive.indices);
  }
}
const gpuBytes = [...accessors].reduce((sum, index) => {
  const accessor = gltf.accessors[index];
  return sum + accessor.count * componentBytes[accessor.componentType] * dimensionCount[accessor.type];
}, 0);
const expectedScreens = ['SCREEN_b1', 'SCREEN_b2', 'SCREEN_b3', 'SCREEN_b4'];
const screens = (gltf.nodes ?? []).map((node) => node.name).filter((name) => expectedScreens.includes(name));
const report = {
  file,
  bytes: buffer.length,
  triangles,
  draws,
  instancedNodes: (gltf.nodes ?? []).filter((node) => node.extensions?.EXT_mesh_gpu_instancing).length,
  gpuBytes,
  gpuMiB: +(gpuBytes / 1048576).toFixed(2),
  textures: (gltf.textures ?? []).length,
  screens,
  missingScreens: expectedScreens.filter((name) => !screens.includes(name)),
  collider: (gltf.nodes ?? []).some((node) => node.name === 'COLLIDER_ground'),
};
const phone = file.includes('@1024');
const budget = phone ? { bytes: 1.6e6, triangles: 110e3, draws: 70 } : { bytes: 3e6, triangles: 220e3, draws: 120 };
report.overBudget = Object.keys(budget).filter((key) => report[key] > budget[key]);
console.log(JSON.stringify(report, null, 2));
if (report.missingScreens.length || !report.collider || report.overBudget.length) process.exitCode = 1;
