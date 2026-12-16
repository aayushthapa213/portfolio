#!/usr/bin/env node
/**
 * Real-pointer check of the landing (no extra dependency: system Chrome over the DevTools protocol, Node's WebSocket).
 *
 * For each viewport it waits for the live robot canvas, then for every visible hero control asks
 * document.elementFromPoint at the control's centre and fails unless the control (or something inside it) is on top.
 * It also clicks "Skip intro" with a real mouse event (Input.dispatchMouseEvent) and checks that the click landed.
 * element.click() is never used: it bypasses hit testing, which is how the dead-button bug slipped through.
 * On the phone viewport it then taps Explore with a real touch and, inside the world, checks that "Talk to me" and the
 * movement joystick are on top at their centres and that dragging the joystick moves the player.
 *
 * Usage: npm run build && npm run check:pointer [-- --shots <dir>] [--reduced]
 * --reduced emulates prefers-reduced-motion: the robot is the 2D still, so no canvas is waited for.
 * CHROME=<path> overrides the browser.
 */
/* global fetch, WebSocket, Buffer */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900, mobile: false, scale: 1 },
  { name: '390x844', width: 390, height: 844, mobile: true, scale: 3 },
];
const PORT = 4791;
const shotsArg = process.argv.indexOf('--shots');
const shots = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
const reduced = process.argv.includes('--reduced');
const url = process.env.URL ?? `http://127.0.0.1:${PORT}/`;

const chromePath =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));
if (!chromePath) fail('No Chrome found; set CHROME=<path>.');

function fail(msg) {
  console.error(`check-pointer: ${msg}`);
  process.exitCode = 1;
  throw new Error(msg);
}

const children = [];
process.on('exit', () => children.forEach((c) => c.kill()));

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* not yet */
    }
    if (Date.now() > end) fail(`timed out waiting for ${what}`);
    await sleep(150);
  }
}

async function main() {
  if (!process.env.URL) {
    if (!existsSync('dist/index.html')) fail('dist/ is missing: run npm run build first.');
    const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
    children.push(vite);
    await waitFor(() => fetch(url).then((r) => r.ok), 20000, 'vite preview');
  }

  const profile = mkdtempSync(join(tmpdir(), 'fa-pointer-'));
  const chrome = spawn(
    chromePath,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--mute-audio', 'about:blank'],
    { stdio: 'ignore' },
  );
  children.push(chrome);
  const portFile = join(profile, 'DevToolsActivePort');
  const [port] = (await waitFor(() => existsSync(portFile) && readFileSync(portFile, 'utf8').trim(), 20000, 'Chrome')).split('\n');

  let failures = 0;
  try {
    for (const vp of VIEWPORTS) failures += await checkViewport(port, vp);
  } finally {
    // Every child goes, or the preview server keeps this process alive.
    children.forEach((c) => c.kill());
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* Chrome may still hold a file on Windows */
    }
  }
  if (failures) fail(`${failures} control(s) not reachable by a real pointer`);
  console.log('check-pointer: every hero control is on top at its centre and takes a real click.');
}

async function checkViewport(port, vp) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)));
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'evaluate failed');
    return r.result.value;
  };

  await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: vp.scale, mobile: vp.mobile });
  if (vp.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (reduced) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.enable');
  await send('Page.navigate', { url });
  await waitFor(() => evaluate(`!!document.querySelector('.landing-hero')`), 20000, `${vp.name}: landing`);
  // The bug only shows once the live robot's canvas is in the page: wait for it, and fail if it never comes.
  if (reduced) await waitFor(() => evaluate(`!!document.querySelector('.robot-still:not(.is-hidden)') && !document.querySelector('.robot-fly')`), 10000, `${vp.name}: robot still`);
  else await waitFor(() => evaluate(`!!document.querySelector('.robot-fly[data-ready="true"] canvas')`), 30000, `${vp.name}: robot canvas`);
  await sleep(1200);

  const controls = await evaluate(`(() => {
    const hero = document.querySelector('.landing');
    const els = [...document.querySelectorAll('header a, header button, .landing a, .landing button, .landing [role="button"]')];
    return els
      .filter((el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight; })
      .map((el, i) => {
        el.setAttribute('data-pointer-check', String(i));
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        const ok = !!top && (top === el || el.contains(top));
        const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 48);
        const blocker = ok ? '' : top ? top.tagName.toLowerCase() + (top.className && typeof top.className === 'string' ? '.' + top.className.split(' ').join('.') : '') : 'nothing';
        return { i, name, x: Math.round(x), y: Math.round(y), ok, blocker };
      });
  })()`);
  if (controls.length < 3) fail(`${vp.name}: only ${controls.length} controls found`);

  let failures = 0;
  for (const c of controls) {
    console.log(`  ${vp.name}  ${c.ok ? 'ok  ' : 'FAIL'}  ${c.name}  @${c.x},${c.y}${c.ok ? '' : `  covered by ${c.blocker}`}`);
    if (!c.ok) failures++;
  }

  if (shots) {
    mkdirSync(shots, { recursive: true });
    await sleep(2500); // the robot has landed by now
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `landing-${vp.name}${reduced ? '-reduced' : ''}.png`), Buffer.from(data, 'base64'));
  }

  // A real click on Skip intro must toggle it.
  const skip = controls.find((c) => /skip intro|show intro/i.test(c.name));
  if (skip) {
    const before = skip.name;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', { type, x: skip.x, y: skip.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
    await sleep(300);
    const after = await evaluate(`document.querySelector('[data-pointer-check="${skip.i}"]')?.textContent?.trim() ?? ''`);
    const ok = after && after !== before;
    console.log(`  ${vp.name}  ${ok ? 'ok  ' : 'FAIL'}  real click on "${before}" -> "${after}"`);
    if (!ok) failures++;
    // Put it back for the next viewport and visit.
    for (const type of ['mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', { type, x: skip.x, y: skip.y, button: 'left', clickCount: 1 });
  } else {
    console.log(`  ${vp.name}  FAIL  no Skip intro control`);
    failures++;
  }

  if (vp.mobile && !reduced) failures += await checkWorld({ send, evaluate, vp });

  ws.close();
  await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => {});
  return failures;
}

async function checkWorld({ send, evaluate, vp }) {
  let failures = 0;
  const report = (ok, what) => {
    console.log(`  ${vp.name}  ${ok ? 'ok  ' : 'FAIL'}  ${what}`);
    if (!ok) failures++;
    return ok;
  };
  const probe = (selector) =>
    evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, ok: !!top && (top === el || el.contains(top)), blocker: top ? top.tagName.toLowerCase() + '.' + top.className : 'nothing' };
    })()`);
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

  const explore = await probe('.landing-explore');
  if (!report(explore?.ok, 'Explore is on top at its centre')) return failures;
  await touch('touchStart', explore.x, explore.y);
  await sleep(60);
  await touch('touchEnd');
  await waitFor(() => evaluate(`location.hash.startsWith('#journey') && document.querySelector('[data-stage]')?.getAttribute('aria-busy') === 'false' && !!window.__roamCamera`), 60000, `${vp.name}: the world after a real tap on Explore`);
  report(true, 'a real tap on Explore enters the world');
  await sleep(4000); // the valley and the robot settle
  if (shots) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `world-${vp.name}.png`), Buffer.from(data, 'base64'));
  }

  const chat = await probe('.aj-launch-world');
  report(chat?.ok, `Talk to me is on top at its centre in the world${chat?.ok ? '' : ` (${chat ? 'covered by ' + chat.blocker : 'not found'})`}`);
  const stick = await probe('[aria-label="Left thumb movement joystick"]');
  report(stick?.ok, `joystick is on top at its centre${stick?.ok ? '' : ` (${stick ? 'covered by ' + stick.blocker : 'not found'})`}`);
  if (stick) {
    const before = await evaluate('window.__roamCamera.z');
    await touch('touchStart', stick.x, stick.y);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', stick.x, stick.y - i * 3);
      await sleep(100);
    }
    const after = await evaluate('window.__roamCamera.z');
    await touch('touchEnd');
    report(before - after > 0.3, `dragging the joystick up walks forward (z ${before.toFixed(2)} -> ${after.toFixed(2)})`);
  }
  return failures;
}

main().catch((e) => {
  if (!process.exitCode) console.error(e);
  process.exitCode = 1;
  children.forEach((c) => c.kill());
});
