/* global Buffer, fetch, WebSocket, setTimeout */
// Usage: PKG_DIR=<scratch> node scripts/face-depth/check-depth.mjs <photo.jpg> <video.mp4> <face-depth dir> <check dir> <face_landmarker.task>
// Checks the depth against the walk-round video: MediaPipe Face Landmarker (Apache-2.0) on the photo and on a frame every
// 0.1 s, then for frames turned 9 to 30 degrees, how far the turned photo landmarks land from the video's, with the depth
// and without it. Writes <check dir>/landmarks.json and frames/ (preview.mjs uses them for its contact sheet).
// Chrome resolves only 127.0.0.1 while it has the pictures, so none can leave this PC.
import { spawn } from 'node:child_process';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { load, PKG_DIR, TURN, zFromByte } from './common.mjs';

const [photoFile, videoFile, depthDir, out, task] = process.argv.slice(2);
if (!task) throw new Error('usage: check-depth.mjs <photo> <video> <face-depth dir> <check dir> <face_landmarker.task>');
mkdirSync(out, { recursive: true });
const PORT = 8765;
const files = { '/photo.jpg': resolve(photoFile), '/video.mp4': resolve(videoFile), '/model.task': resolve(task) };
const types = { js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', html: 'text/html', jpg: 'image/jpeg', mp4: 'video/mp4' };
const server = createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>lm</title>'); }
  const file = files[url] ?? (url.startsWith('/mp/') ? join(PKG_DIR, 'node_modules/@mediapipe/tasks-vision', url.slice(4)) : null);
  if (!file) { res.writeHead(404); return res.end(); }
  let size; try { size = statSync(file).size; } catch { res.writeHead(404); return res.end(); }
  const type = types[file.split('.').pop()] ?? 'application/octet-stream';
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
  const start = range ? +range[1] : 0, end = range && range[2] ? +range[2] : size - 1;
  res.writeHead(range ? 206 : 200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': end - start + 1, ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }) });
  createReadStream(file, { start, end }).pipe(res);
}).listen(PORT, '127.0.0.1');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9688;
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--no-first-run', '--disable-background-networking', '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--enable-unsafe-swiftshader', '--user-data-dir=' + join(tmpdir(), 'lm-' + Date.now()), `http://127.0.0.1:${PORT}/`], { stdio: 'ignore' });
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url.includes(String(PORT))); } catch { /* not up yet */ } await sleep(250); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); pending.delete(d.id); };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const d = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception.description); return d.result.result.value; };
  await sleep(500);
  await ev(`(async () => {
    const v = await import('/mp/vision_bundle.mjs');
    const set = await v.FilesetResolver.forVisionTasks('/mp/wasm');
    window.fl = await v.FaceLandmarker.createFromOptions(set, { baseOptions: { modelAssetPath: '/model.task' }, runningMode: 'IMAGE', outputFacialTransformationMatrixes: true, numFaces: 1 });
    window.run = (src, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(src, 0, 0, w, h); const r = fl.detect(c);
      return { w, h, lm: r.faceLandmarks[0]?.map(p => [p.x * w, p.y * h, p.z * w]) ?? null, m: r.facialTransformationMatrixes?.[0]?.data ?? null, jpg: c.toDataURL('image/jpeg', 0.9) }; };
  })()`);
  const photo = await ev(`(async () => { const i = new Image(); i.src = '/photo.jpg'; await i.decode(); const r = run(i, i.naturalWidth, i.naturalHeight); delete r.jpg; return r; })()`);
  const info = await ev(`(async () => { const v = window.vid = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = '/video.mp4'; await new Promise((r, j) => { v.onloadeddata = r; v.onerror = j; }); return { d: v.duration, w: v.videoWidth, h: v.videoHeight }; })()`);
  mkdirSync(join(out, 'frames'), { recursive: true });
  const frames = [];
  for (let i = 0; i * 0.1 < info.d - 0.02; i++) {
    const t = +(i * 0.1 + 0.001).toFixed(3);
    const r = await ev(`(async () => { await new Promise((r) => { vid.onseeked = r; vid.currentTime = ${t}; }); return run(vid, ${info.w}, ${info.h}); })()`);
    writeFileSync(`${out}/frames/${String(i).padStart(3, '0')}.jpg`, Buffer.from(r.jpg.split(',')[1], 'base64'));
    delete r.jpg; frames.push({ i, t, ...r });
  }
  writeFileSync(join(out, 'landmarks.json'), JSON.stringify({ photo, info, frames }));
  ws.close();
} finally {
  chrome.kill();
  server.close();
}

const sharp = (await load('sharp')).default;
const { photo, frames } = JSON.parse(readFileSync(join(out, 'landmarks.json'), 'utf8'));
const depth = await sharp(join(depthDir, 'depth.png')).extractChannel(0).raw().toBuffer();
const L = photo.lm;
const zAt = (x, y) => zFromByte(depth[Math.round(y) * photo.w + Math.round(x)]);
const REGIONS = { nose: [1, 4, 5, 195, 98, 327, 2], eyes: [33, 133, 362, 263, 168], mouthChin: [61, 291, 0, 17, 152, 199], cheek: [50, 280, 205, 425, 187, 411] };
const ids = Object.values(REGIONS).flat();
const deg = Math.PI / 180;
const yawOf = (m) => Math.atan2(m[8], m[10]) / deg;

/** Turn (yaw from MediaPipe), then fit pitch, roll, scale and position so only the shape is being judged. */
function project([x, y, z], yaw, [pitch, roll, s, tx, ty]) {
  const dx = x - TURN.centreX;
  const dz = z - TURN.pivotZ;
  const x1 = dx * Math.cos(yaw) + dz * Math.sin(yaw);
  const z1 = -dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const y1 = (y - TURN.pivotY) * Math.cos(pitch) + z1 * Math.sin(pitch);
  return [s * (x1 * Math.cos(roll) - y1 * Math.sin(roll)) + tx, s * (x1 * Math.sin(roll) + y1 * Math.cos(roll)) + ty];
}
/** Levenberg-Marquardt with a numeric Jacobian. */
function solve(residuals, x, steps) {
  const sum = (r) => r.reduce((s, v) => s + v * v, 0);
  let lambda = 1e-2;
  let r = residuals(x);
  for (let it = 0; it < 40; it++) {
    const J = x.map((_, j) => {
      const moved = x.slice();
      moved[j] += steps[j];
      return residuals(moved).map((v, i) => (v - r[i]) / steps[j]);
    });
    const M = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) * (i === j ? 1 + lambda : 1)), -a.reduce((s, v, k) => s + v * r[k], 0)]);
    const n = x.length;
    for (let c = 0; c < n; c++) for (let q = 0; q < n; q++) if (q !== c) { const f = M[q][c] / M[c][c]; for (let k = c; k <= n; k++) M[q][k] -= f * M[c][k]; }
    const next = x.map((v, i) => v + M[i][n] / M[i][i]);
    const r2 = residuals(next);
    if (sum(r2) < sum(r)) { x = next; r = r2; lambda *= 0.4; } else lambda *= 6;
  }
  return r;
}
const median = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
const faceHeight = Math.hypot(L[152][0] - L[168][0], L[152][1] - L[168][1]);
const turned = frames.filter((f) => f.lm && Math.abs(yawOf(f.m) - yawOf(photo.m)) >= 9 && Math.abs(yawOf(f.m) - yawOf(photo.m)) <= 30);
function errors(flat) {
  const points = ids.map((i) => [L[i][0], L[i][1], flat ? TURN.pivotZ : zAt(L[i][0], L[i][1])]);
  const found = Object.fromEntries(Object.keys(REGIONS).map((k) => [k, []]));
  for (const f of turned) {
    const yaw = (yawOf(f.m) - yawOf(photo.m)) * deg;
    const scale = Math.hypot(f.lm[152][0] - f.lm[168][0], f.lm[152][1] - f.lm[168][1]) / faceHeight;
    const at = (axis) => ids.reduce((s, i) => s + f.lm[i][axis] / ids.length, 0);
    const res = (q) => points.flatMap((p, j) => { const [u, v] = project(p, yaw, q); return [(u - f.lm[ids[j]][0]) / q[2], (v - f.lm[ids[j]][1]) / q[2]]; });
    const r = solve(res, [0, 0, scale, at(0), at(1)], [1e-4, 1e-4, 1e-4, 0.05, 0.05]);
    ids.forEach((i, j) => found[Object.keys(REGIONS).find((k) => REGIONS[k].includes(i))].push(Math.hypot(r[2 * j], r[2 * j + 1])));
  }
  return Object.fromEntries(Object.entries(found).map(([k, a]) => [k, `${((median(a) / faceHeight) * 100).toFixed(1)}%`]));
}
console.log(`median landmark error over ${turned.length} frames, as % of face height (nose bridge to chin)`);
console.log('flat      ', JSON.stringify(errors(true)));
console.log('with depth', JSON.stringify(errors(false)));
