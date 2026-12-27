/* global process, console */
// Builds the chautara villagers: Blender writes raw GLBs, gltf-transform compresses them (meshopt + WebP) into public/.
//   node tools/blender/build_villagers.mjs [path to blender.exe]
import { execSync } from 'node:child_process';
import { homedir } from 'node:os';
import { statSync } from 'node:fs';
const blender = process.argv[2] ?? `${homedir()}/Tools/blender-4.5.17-windows-x64/blender.exe`;
const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 }).toString();
const log = run(`"${blender}" -b --factory-startup --python-exit-code 1 --python tools/blender/villagers.py -- build`);
console.log(log.split('\n').filter((l) => / triangles$/.test(l.trim())).join('\n'));
const tool = 'npx -y @gltf-transform/cli@4.5.1';
const names = ['baje', 'didi', 'youth'].flatMap((n) => [n, `${n}@lite`]).concat('clips');
let total = 0;
for (const name of names) {
  const raw = `tools/blender/out/chars/raw/${name}.glb`;
  const out = `public/world2/villagers/${name}.glb`;
  if (name === 'clips') run(`${tool} resample "${raw}" "${out}" && ${tool} meshopt "${out}" "${out}"`);
  else run(`${tool} webp "${raw}" "${out}" --quality 82 && ${tool} meshopt "${out}" "${out}"`);
  const kb = statSync(out).size / 1024;
  total += kb;
  console.log(`${name.padEnd(11)} ${kb.toFixed(0)} KB`);
}
console.log(`all files   ${total.toFixed(0)} KB`);
