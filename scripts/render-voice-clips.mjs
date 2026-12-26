/* global fetch, Buffer, URL, setTimeout */
// Renders every fixed robot line to public/audio/aj/<id>.mp3 through the local brain's /api/tts.
// Run when FIXED_LINES changes:  npx wrangler dev -c wrangler.brain.jsonc   then   node scripts/render-voice-clips.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { FIXED_LINES } from '../src/features/chat/intents.ts';
import { NARRATION } from '../src/world2/content/narration.ts';

const base = 'http://127.0.0.1:8787';
// Optional: CLIPS=id1,id2 renders only those lines.
const only = process.env.CLIPS?.split(',');
// WORLD2=1 renders the world2 narration instead, to public/audio/world2/vo/.
const world2 = process.env.WORLD2 === '1';
const lines = world2 ? NARRATION : FIXED_LINES;
const out = new URL(world2 ? '../public/audio/world2/vo/' : '../public/audio/aj/', import.meta.url);
mkdirSync(out, { recursive: true });
let chars = 0;
let bytes = 0;
for (const [id, text] of Object.entries(lines)) {
  if (only && !only.includes(id)) continue;
  const res = await fetch(`${base}/api/tts`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ text }) });
  if (!res.ok) throw new Error(`${id}: ${res.status} ${await res.text()}`);
  const audio = Buffer.from(await res.arrayBuffer());
  writeFileSync(new URL(`${id}.mp3`, out), audio);
  chars += text.length;
  bytes += audio.length;
  console.log(id, text.length, 'chars', Math.round(audio.length / 1024), 'KB');
  await new Promise((r) => setTimeout(r, 8000)); // stays under the 8/minute rate limit
}
console.log(`total: ${chars} chars (about ${Math.round(chars * 1.36364)} neurons), ${Math.round(bytes / 1024)} KB`);
