/* global fetch, Buffer, URL, setTimeout, WebSocket */
// Captures the project billboards' slide atlases from the two live sites, in headless Chrome.
//   node scripts/capture-boards.mjs [board]      one board by name, such as shopit-nepal; every board without it
// Writes public/world2/boards/<id>-2048.webp (Tier 2) and <id>-1024.webp (Tier 1): four 16:9 slides in a 2 x 2 grid,
// read left to right, top row first. Only public pages; nothing behind a login.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BOARDS = {
  'lamjung-drop': {
    origin: 'https://lamjung-drop.aayushthapaa213.workers.dev',
    // No about or contact page: they show a phone number. [path, px] captures that far down the page.
    pages: ['/', '/products', '/how-its-made', ['/products', 720]],
  },
  'shopit-nepal': {
    origin: 'https://shopit-nepal-ach1.vercel.app',
    pages: ['/', '/categories', '/c/daily-groceries', '/c/snacks'],
    // The shop is dark by itself only from 7 PM to 6 AM in Kathmandu, and its front page keeps moving unless asked not to.
    storage: { 'shopit-theme': 'dark' },
    still: true,
  },
};

const only = process.argv[2];
if (only && !Object.hasOwn(BOARDS, only)) throw new Error(`No board ${only}; there is ${Object.keys(BOARDS).join(' and ')}`);

const chromePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && existsSync(p));
if (!chromePath) throw new Error('Chrome not found; set CHROME_PATH');

const port = await new Promise((resolve) => {
  const s = createServer().listen(0, () => {
    const { port: p } = s.address();
    s.close(() => resolve(p));
  });
});
const profile = mkdtempSync(join(tmpdir(), 'aj-boards-'));
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) {
    await sleep(250);
    target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((t) => t.find((x) => x.type === 'page')).catch(() => null);
  }
  if (!target) throw new Error('Chrome did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    waiting.get(d.id)?.(d);
    waiting.delete(d.id);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id;
    waiting.set(i, (d) => (d.error ? reject(new Error(`${method}: ${d.error.message}`)) : resolve(d.result)));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Page.enable');
  const out = new URL('../public/world2/boards/', import.meta.url);
  mkdirSync(out, { recursive: true });

  for (const [name, { origin, pages, storage, still }] of Object.entries(BOARDS)) {
    if (only && name !== only) continue;
    await send('Emulation.setEmulatedMedia', { features: still ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [] });
    const script = storage && (await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)}) Object.assign(localStorage, ${JSON.stringify(storage)})`,
    }));
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    const slides = [];
    for (const page of pages) {
      const [path, y] = Array.isArray(page) ? page : [page, 0];
      await send('Page.navigate', { url: origin + path });
      await sleep(5500);
      if (y) {
        await send('Runtime.evaluate', { expression: `window.scrollTo(0, ${y})` });
        await sleep(2500);
      }
      slides.push((await send('Page.captureScreenshot', { format: 'png' })).data);
      console.log(name, path);
    }
    if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier });
    await send('Page.navigate', { url: 'about:blank' });
    await sleep(400);
    for (const [width, quality] of [[2048, 0.8], [1024, 0.76]]) {
      const expression = `(async (slides, W, q) => {
        const c = new OffscreenCanvas(W, W * 9 / 16), g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        for (let i = 0; i < 4; i++) {
          const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + slides[i])).blob());
          g.drawImage(img, (i % 2) * W / 2, Math.floor(i / 2) * c.height / 2, W / 2, c.height / 2);
        }
        const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: q })).arrayBuffer());
        let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return btoa(s);
      })(${JSON.stringify(slides)}, ${width}, ${quality})`;
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
      const bytes = Buffer.from(result.value, 'base64');
      writeFileSync(new URL(`${name}-${width}.webp`, out), bytes);
      console.log(`  ${name}-${width}.webp ${Math.round(bytes.length / 1024)} KB`);
    }
  }
  ws.close();
} finally {
  chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may hold a file for a moment */ }
}
