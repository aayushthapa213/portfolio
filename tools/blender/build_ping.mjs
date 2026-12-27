/* global process, console */
// Builds the ping (bamboo swing): Blender writes raw GLBs, gltf-transform compresses them (meshopt + WebP) into public/.
//   node tools/blender/build_ping.mjs [path to blender.exe]
import { execSync } from 'node:child_process';
import { homedir } from 'node:os';
import { mkdirSync, statSync } from 'node:fs';
const blender = process.argv[2] ?? `${homedir()}/Tools/blender-4.5.17-windows-x64/blender.exe`;
const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 }).toString();
const log = run(`"${blender}" -b -t 4 --factory-startup --python-exit-code 1 --python tools/blender/ping.py -- build`);
console.log(log.split('\n').filter((l) => /triangles drawn/.test(l)).join('\n'));
const tool = 'npx -y @gltf-transform/cli@4.5.1';
mkdirSync('public/world2/ping', { recursive: true });
for (const name of ['ping', 'ping@lite']) {
  const out = `public/world2/ping/${name}.glb`;
  run(`${tool} webp "tools/blender/out/ping/${name}.raw.glb" "${out}" --quality 78 && ${tool} meshopt "${out}" "${out}"`);
  console.log(`${name.padEnd(10)} ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
// Phone-weight villagers for the crowd round the ping: the chautara ones, thinned further.
for (const name of ["baje", "didi", "youth"]) {
  const out = `public/world2/ping/${name}@crowd.glb`;
  run(`${tool} simplify "public/world2/villagers/${name}@lite.glb" "${out}" --ratio 0.5 --error 0.02 --lock-border false && ${tool} meshopt "${out}" "${out}"`);
  console.log(`${name}@crowd ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
