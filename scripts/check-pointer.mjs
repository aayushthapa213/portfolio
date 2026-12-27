#!/usr/bin/env node
/**
 * Real-pointer check of the landing (no extra dependency: system Chrome over the DevTools protocol, Node's WebSocket).
 *
 * For each viewport it waits for the dot face, then for every visible control on the first view asks
 * document.elementFromPoint at the control's centre and fails unless the control (or something inside it) is on top.
 * It also opens and closes a stage with real mouse events (Input.dispatchMouseEvent) and checks that the clicks landed.
 * element.click() is never used: it bypasses hit testing, which is how the dead-button bug slipped through.
 * It then presses Explore (touch on the phone viewport, mouse on desktop), with no query string, and checks the village:
 * hint, map, Go to, a chapter, Guide me, the single exit and a fresh #journey/<place> link. The first world gets one
 * smoke test, on ?world=1.
 *
 * Usage: npm run build && npm run check:pointer [-- --shots <dir>] [--reduced] [--only <viewport>]
 * --reduced emulates prefers-reduced-motion: the face holds still and the world never walks the visitor.
 * --only 390x844 runs one viewport, so the two can run side by side.
 * CHROME=<path> overrides the browser.
 */
/* global fetch, WebSocket, Buffer */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900, mobile: false, scale: 1 },
  { name: '390x844', width: 390, height: 844, mobile: true, scale: 3 },
];
// A free port: several checkouts may run this at once, and on a fixed port one run would test another's build.
const PORT = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const shotsArg = process.argv.indexOf('--shots');
const shots = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
const reduced = process.argv.includes('--reduced');
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > 0 ? process.argv[onlyArg + 1] : null;
if (only && !VIEWPORTS.some((v) => v.name === only)) fail(`--only takes ${VIEWPORTS.map((v) => v.name).join(' or ')}`);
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
    const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { stdio: 'ignore' });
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
    for (const vp of VIEWPORTS.filter((v) => !only || v.name === only)) failures += await checkViewport(port, vp);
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
  await waitFor(() => evaluate(`!!document.querySelector('.iv') && !document.documentElement.classList.contains('boot')`), 30000, `${vp.name}: landing, with the loader gone`);
  // A canvas over a button is the bug this guards against: wait for the face, and fail if it never comes.
  await waitFor(() => evaluate(`!!document.querySelector('.iv canvas')`), 30000, `${vp.name}: the face`);
  await sleep(1200);

  const controls = await evaluate(`(() => {
    const els = [...document.querySelectorAll('header a, header button, .iv a, .iv button, .iv input')];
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

  // The face is a canvas behind the words: a press on it must fall through.
  const face = await evaluate(`(() => { const c = document.querySelector('.iv canvas'); if (!c) return false; const r = c.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 2)) !== c; })()`);
  console.log(`  ${vp.name}  ${face ? 'ok  ' : 'FAIL'}  the face takes no presses`);
  if (!face) failures++;

  if (shots) {
    mkdirSync(shots, { recursive: true });
    await sleep(1500);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `landing-${vp.name}${reduced ? '-reduced' : ''}.png`), Buffer.from(data, 'base64'));
  }

  // A real click on a topic key opens its stage, all four keys stay reachable, and Close brings the first view back.
  const at = (find) => evaluate(`(() => { const el = ${find}; if (!el) return null; const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y); return { x, y, ok: !!top && (top === el || el.contains(top)) }; })()`);
  const byName = (name) => `[...document.querySelectorAll('.iv button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === ${JSON.stringify(name)})`;
  const click = async (p) => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
    await sleep(900);
  };
  const say = (ok, what) => {
    console.log(`  ${vp.name}  ${ok ? 'ok  ' : 'FAIL'}  ${what}`);
    if (!ok) failures++;
    return ok;
  };
  const key = await at(byName('Projects'));
  if (say(key?.ok, 'the Projects key is on top at its centre')) {
    await click(key);
    say(await evaluate(`document.querySelector('.iv')?.dataset.mode === 'stage'`), 'a real click on it opens the stage');
    for (const name of ['Projects', 'Skills', 'Journey', 'About me']) say((await at(byName(name)))?.ok, `with the stage open, "${name}" is still reachable`);
    const close = await at(`document.querySelector('.iv-stage [aria-label^="Close"]')`);
    if (say(close?.ok, 'Close is on top at its centre')) {
      await click(close);
      say(await evaluate(`document.querySelector('.iv')?.dataset.mode === 'idle'`), 'and closes the stage');
    }
  }

  failures += await checkWorld2({ send, evaluate, vp });
  if (!reduced && !vp.mobile) failures += await checkOldWorld({ send, evaluate, vp });

  ws.close();
  await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => {});
  return failures;
}

/** The first world is kept for comparison only: it must still open and still let the visitor out. */
async function checkOldWorld({ send, evaluate, vp }) {
  let failures = 0;
  const report = (ok, what) => {
    console.log(`  ${vp.name}  ${ok ? 'ok  ' : 'FAIL'}  world1: ${what}`);
    if (!ok) failures++;
    return ok;
  };
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  await send('Page.navigate', { url: url + '?world=1#journey' });
  await waitFor(() => evaluate(`document.querySelector('[data-stage]')?.getAttribute('aria-busy') === 'false' && !!window.__roamCamera`), 60000, `${vp.name}: the first world on ?world=1`);
  report(true, '?world=1 opens the first world');
  report(await evaluate('!window.__w2'), 'and the village is not mounted');
  const p = await evaluate(`(() => {
    const el = [...document.querySelectorAll('[data-stage] button')].find((b) => b.textContent.trim() === 'Exit world');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return { x, y, ok: !!top && (top === el || el.contains(top)) };
  })()`);
  if (!report(p?.ok, '"Exit world" is on top at its centre')) return failures;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
  await sleep(800);
  report(await evaluate(`!document.querySelector('[data-stage]')`), 'Exit world leaves it');
  return failures;
}

/** A small village and one chapter of the check's own, so this run does not depend on the town model or the story. */
const WORLD2_FIXTURE = {
  layout: {
    version: 1,
    size: [80, 80],
    spawn: { position: [0, 0, 26], yaw: 0 },
    walls: [[-12, 4, -4, 4], [4, 4, 12, 4], [-12, 4, -12, 30], [12, 4, 12, 30], [-12, 30, 12, 30]],
    areas: [
      { id: 'gate', label: 'Village gate', polygon: [[-12, 12], [12, 12], [12, 30], [-12, 30]] },
      { id: 'bazaar', label: 'Bazaar square', polygon: [[-12, -30], [12, -30], [12, 12], [-12, 12]] },
    ],
    anchors: [
      { id: 'trigger_c1', kind: 'trigger', position: [0, 0, 0], yaw: 0, radius: 4 },
      { id: 'ping', kind: 'landmark', position: [0, 0, -48], yaw: 0 },
      { id: 'chautara_tree', kind: 'landmark', position: [8, 0, -4], yaw: 0 },
    ],
    paths: [{ id: 'main', points: [[0, 0, 26], [0, 0, 14], [0, 0, 0]] }],
  },
  chapters: [
    {
      id: 'c1_finding',
      n: 1,
      title: 'Welcome to the village',
      area: 'gate',
      trigger: 'trigger_c1',
      beats: [
        { speaker: 'robot', say: 'Every story starts somewhere. This one starts in a village like this.', clip: 'check_1' },
        { speaker: 'robot', say: 'Come. I will show you around.', clip: 'check_2' },
      ],
    },
  ],
  boards: [],
};

async function checkWorld2({ send, evaluate, vp }) {
  let failures = 0;
  const report = (ok, what) => {
    console.log(`  ${vp.name}  ${ok ? 'ok  ' : 'FAIL'}  world2: ${what}`);
    if (!ok) failures++;
    return ok;
  };
  const soon = async (expression, ms = 8000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (await evaluate(expression)) return true;
      if (Date.now() > end) return false;
      await sleep(150);
    }
  };
  const press = async (x, y) => {
    if (vp.mobile) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await sleep(60);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
    }
    await sleep(400);
  };
  const tap = async (text) => {
    const p = await evaluate(`(() => {
      const el = [...document.querySelectorAll('[data-stage] button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, ok: !!top && (top === el || el.contains(top)), h: r.height, blocker: top ? top.tagName.toLowerCase() + '.' + top.className : 'nothing' };
    })()`);
    if (!report(p?.ok && p.h >= 43.5, `"${text}" is on top at its centre and 44 px${p?.ok ? '' : ` (${p ? 'covered by ' + p.blocker : 'not found'})`}`)) return false;
    await press(p.x, p.y);
    return true;
  };
  const shot = async (name) => {
    if (!shots) return;
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `world2-${name}-${vp.name}${reduced ? '-reduced' : ''}.png`), Buffer.from(data, 'base64'));
  };
  const letterbox = (on) => `document.querySelector('.w2-hud')?.dataset.letterbox === '${on}'`;

  await evaluate("localStorage.removeItem('fa:world2:hint')"); // each viewport is a first visit
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__w2Fixture = ${JSON.stringify(WORLD2_FIXTURE)}` });
  // A stand-in YouTube player, so the card is tested without the network: a real 200 px frame in the real slot.
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.YT = { Player: class { constructor(el, o) { const f = document.createElement('iframe'); f.title = 'stand-in'; f.style.cssText = 'width:100%;height:100%;border:0'; el.replaceWith(f); setTimeout(() => o.events.onReady(), 50); } playVideo() {} pauseVideo() {} setVolume() {} mute() {} unMute() {} destroy() {} } }`,
  });
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  await send('Page.navigate', { url });
  const explore = await waitFor(() => evaluate(`(() => {
    const el = document.querySelector('.iv-world');
    if (!el || document.documentElement.classList.contains('boot')) return null;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return !!top && (top === el || el.contains(top)) ? { x, y } : null;
  })()`), 30000, `${vp.name}: Explore on top at its centre`);
  await sleep(1500);
  await press(explore.x, explore.y);
  const inVillage = `!!window.__w2 && document.querySelector('[data-stage]')?.getAttribute('aria-busy') === 'false' && !document.querySelector('.veil-village')`;
  if (!report(await soon(inVillage, 60000), 'Explore opens the village, with no query string')) return failures;
  report(await evaluate(`location.search === '' && location.hash.startsWith('#journey')`), 'at #journey');
  await sleep(2500);
  report(await evaluate(`!window.__roamCamera`), 'the first world is not mounted');
  await shot('free-roam');

  if (!reduced) {
    // On a portrait screen the camera steps in from the hero framing for 2.6 s; a tap during that lands on other ground.
    if (vp.mobile) await sleep(2500);
    const before = await evaluate('window.__w2.visitor.z');
    await press(vp.width * 0.4, vp.height * (vp.mobile ? 0.66 : 0.8));
    report(await soon(`${before} - window.__w2.visitor.z > 0.8`, 8000), vp.mobile ? 'a tap on the ground walks there' : 'a click on the ground walks there');
    await sleep(3500);
  }

  // The controls hint: there on a first visit, gone for good once dismissed.
  report(await soon(`document.querySelector('[data-w2-hint]')?.textContent.startsWith('Drag to look')`), 'a first visit shows how to move');
  await tap('Got it');
  report(await soon(`!document.querySelector('[data-w2-hint]') && localStorage.getItem('fa:world2:hint') === 'done'`), 'Got it dismisses the hint and remembers');

  // The mini-map card is on screen on desktop only. The big map opens from the Map pill, from M and from the card.
  const map = `document.querySelector('.w2-atlas')`;
  report(await soon(vp.mobile ? `!document.querySelector('.w2-map')` : `!!document.querySelector('.w2-map')`), vp.mobile ? 'the mini-map is put away on a phone' : 'the mini-map is on screen on desktop');
  report(await evaluate(`!${map}`), 'the big map starts closed');
  const key = async (key, code, vk) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
    await sleep(350);
  };
  await tap('Map');
  report(await soon(`!!${map}`), 'Map opens the big map');
  report(await soon(`document.activeElement?.matches('.w2-pin[aria-pressed="true"]')`), 'with the focus on the selected pin');
  let trapped = true;
  for (let i = 0; i < 16; i++) {
    await key('Tab', 'Tab', 9);
    trapped &&= await evaluate(`!!document.activeElement?.closest('.w2-atlas-panel')`);
  }
  report(trapped, 'Tab stays inside the map');
  await shot('map');
  await key('Escape', 'Escape', 27);
  report(await soon(`!${map}`), 'Esc closes it');
  report(await soon(`document.activeElement?.textContent.trim() === 'Map'`, 2000), 'and gives the focus back to the Map pill');
  report(await evaluate(`location.hash.startsWith('#journey')`), 'and does not leave the village');
  await key('m', 'KeyM', 77);
  report(await soon(`!!${map}`), 'M opens the map');
  await key('m', 'KeyM', 77);
  report(await soon(`!${map}`), 'M closes the map');
  await tap('Map');
  await tap('Esc / Close');
  report(await soon(`!${map}`), 'Esc / Close closes it');
  if (!vp.mobile) {
    const card = await evaluate(`(() => {
      const el = document.querySelector('.w2-map-title'), r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return { x, y, ok: document.elementFromPoint(x, y) === el };
    })()`);
    report(card.ok, 'the mini-map title is on top at its centre');
    await press(card.x, card.y);
    report(await soon(`!!${map}`), 'the mini-map card opens the big map');
    await tap('Map open');
    report(await soon(`!${map}`), 'Map open closes it');
  }
  await tap('Map');
  await sleep(500);
  const pin = await evaluate(`(() => {
    const el = document.querySelector('.w2-pin[aria-label^="Bazaar."]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return { x, y, size: r.width, ok: !!top && (top === el || el.contains(top)) };
  })()`);
  if (report(pin?.ok && pin.size >= 43.5, 'the Bazaar pin is on top at its centre and 44 px')) {
    await press(pin.x, pin.y);
    report(await soon(`document.querySelector('.w2-pin[aria-pressed="true"] b')?.textContent === 'Bazaar'`), 'a press selects it and shows its name');
    await tap('Fast travel to selected');
    report(await soon(`Math.hypot(window.__w2.visitor.x, window.__w2.visitor.z + 9) < 1`, 5000), 'and the amber button travels to the Bazaar');
    report(await soon(`!${map}`), 'and the map closes');
  }
  await sleep(900);
  await evaluate('Object.assign(window.__w2.visitor, { x: 0, z: 10, yaw: 0, pitch: 0 })');
  await tap('Map');
  await sleep(500);
  const far = await evaluate(`(() => {
    const el = document.querySelector('.w2-pin[aria-label^="Gate."]');
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await press(far.x, far.y);
  await tap('Let Aayush Jr. guide me');
  // With reduced motion nobody is walked anywhere: the same button puts the visitor at the Gate at once.
  if (reduced) report(await soon(`!${map} && window.__w2.walk.length === 0 && Math.hypot(window.__w2.visitor.x, window.__w2.visitor.z - 21) < 1`, 4000), 'with reduced motion the second button puts the visitor at the selected place, without a walk');
  else report(await soon(`!${map} && window.__w2.walk.length > 0`, 4000), 'the second button starts a walk to the selected place');
  await evaluate('window.__w2.walk = []');
  await sleep(600);

  // Go to: a bar on desktop, a button and list on a phone. Both quick-travel.
  if (vp.mobile) {
    await tap('Go to');
    report(await soon(`document.querySelectorAll('#w2-list button').length === 3`), 'Go to lists the two areas and Walk me there');
    await press(vp.width * 0.2, vp.height * 0.2);
    report(await soon(`!document.querySelector('#w2-list')`), 'a press outside closes the list');
    await tap('Go to');
  } else report(await evaluate(`[...document.querySelectorAll('.w2-go button')].map((b) => b.textContent).join('|') === 'Gate|Bazaar|Walk me there'`), 'the Go to bar names both areas');
  const gate = await evaluate(`(() => {
    const el = [...document.querySelectorAll('.w2-go button, #w2-list button')].find((b) => b.textContent === 'Gate');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return { x, y, h: r.height, ok: !!top && (top === el || el.contains(top)) };
  })()`);
  if (report(gate?.ok && gate.h >= (vp.mobile ? 43.5 : 32), 'Gate is on top at its centre')) {
    await press(gate.x, gate.y);
    report(await soon(`Math.hypot(window.__w2.visitor.x, window.__w2.visitor.z - 21) < 1`, 5000), 'and travels to the gate');
  }
  await sleep(900);
  if (!vp.mobile) {
    // Walking keys must still work right after clicking a HUD button.
    const z0 = await evaluate('window.__w2.visitor.z');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
    await sleep(700);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
    report(await soon(`${z0} - window.__w2.visitor.z > 0.8`, 3000), 'W walks while the Go to button still has the focus');
    await sleep(600);
    // A real drag turns the view on both axes and does not walk.
    const before = await evaluate('({ ...window.__w2.visitor })');
    const x0 = vp.width * 0.5, y0 = vp.height * 0.55;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 8; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + i * 30, y: y0 + i * 10, button: 'left', buttons: 1 });
      await sleep(40);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + 240, y: y0 + 80, button: 'left', clickCount: 1 });
    await sleep(500);
    const after = await evaluate('({ ...window.__w2.visitor, walking: window.__w2.walk.length })');
    report(after.yaw - before.yaw > 0.8 && after.pitch - before.pitch > 0.2, `a drag turns and tilts the view (yaw +${(after.yaw - before.yaw).toFixed(2)}, pitch +${(after.pitch - before.pitch).toFixed(2)})`);
    report(after.walking === 0 && Math.hypot(after.x - before.x, after.z - before.z) < 0.3, 'and a drag is not a click to go');
  }
  await evaluate('Object.assign(window.__w2.visitor, { x: 0, z: 24, yaw: 0, pitch: 0 })');
  await sleep(400);

  await evaluate('Object.assign(window.__w2.visitor, { x: 0, z: 3, yaw: 0 })');
  report(await soon(`${letterbox(true)} && !!document.querySelector('[data-w2-title]')`), 'walking into a trigger starts the chapter with its title card');
  await sleep(1200);
  await shot('title-card');
  report(await soon(`document.querySelector('[data-w2-caption]')?.textContent.startsWith('Every story')`), 'the voice-over shows as a subtitle');
  await sleep(700);
  await shot('caption');
  report(await evaluate(`![...document.querySelectorAll('[data-stage] button')].some((b) => b.textContent.trim() === 'Guide me')`), 'the roam controls are put away during a chapter');
  await tap('Skip');
  report(await soon(letterbox(false), 3000), 'Skip ends the chapter');
  report(await soon(`!document.querySelector('[data-w2-caption]')`, 2000), 'and takes its subtitle with it');
  await sleep(1500);
  report(await evaluate(letterbox(false)), 'a seen chapter does not fire again while standing in its trigger');

  await tap('Chapters');
  report(await soon(`/Welcome to the village\\s*Seen/.test(document.querySelector('#w2-list')?.textContent ?? '')`), 'the Chapters list ticks it as seen');
  const item = await evaluate(`(() => { const r = document.querySelector('#w2-list button').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await press(item.x, item.y);
  report(await soon(letterbox(true)), 'and replays it');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  report(await soon(letterbox(false), 3000), 'Esc skips it');
  report(await evaluate(`location.hash.startsWith('#journey')`), 'and does not leave the village');

  await evaluate('Object.assign(window.__w2.visitor, { x: 0, z: 24, yaw: 0 })');
  await tap('Guide me');
  report(await soon(letterbox(true), 40000), 'Guide me leads the visitor to chapter 1 and plays it');
  await tap('Skip');
  report(await soon(`document.querySelector('.w2-note')?.textContent.includes('whole story')`, 8000), 'and says when the story is over');

  // The ping: Ride appears on walking up, Pump works when held by a real finger or mouse, Get off puts the visitor down.
  report(await evaluate(`!document.querySelector('.w2-ping')`), 'no ping controls away from the ping');
  await evaluate('Object.assign(window.__w2.visitor, { x: 5, z: -46, yaw: 1.2 })');
  if (report(await soon(`!!document.querySelector('.w2-ping-ride')`, 20000), 'walking up to the ping offers a ride')) {
    await sleep(600);
    await tap('Ride the ping');
    if (report(await soon(`document.querySelector(".w2-hud")?.dataset.riding === 'true'`, 3000), 'and Ride the ping gets on')) {
      await sleep(900);
      await shot('ping-riding');
      const roam = `document.querySelectorAll('.w2-controls, .w2-go, .w2-stick, .w2-map, [data-w2-hint]').length`;
      report(await evaluate(`${roam} === 0`), 'the HUD puts its roam controls away for the ride');
      await key('m', 'KeyM', 77);
      report(await evaluate(`!document.querySelector('.w2-atlas')`), 'and M does not open the map on the ride');
      const p = await evaluate(`(() => {
        const el = document.querySelector('.w2-ping-pump');
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        return { x, y, w: r.width, h: r.height, ok: top === el };
      })()`);
      if (report(p.ok && p.w >= 43.5 && p.h >= 43.5, '"Pump" is on top at its centre and at least 44 px')) {
        if (vp.mobile) await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
        else {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
        }
        report(await soon(`parseInt(document.querySelector('.w2-ping-height')?.textContent.replace(/\\D/g, '') || '0') >= 8`, 25000), 'holding Pump makes the swing go');
        if (vp.mobile) await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        await sleep(300);
      }
      await tap('Get off');
      report(await soon(`document.querySelector(".w2-hud")?.dataset.riding === 'false' && Math.hypot(window.__w2.visitor.x - 3.3, window.__w2.visitor.z + 47.4) < 0.6`, 4000), 'Get off stands the visitor beside the ping');
      report(await soon(`!!document.querySelector('.w2-ping-ride')`, 4000), 'and the ping is theirs to ride again');
      report(await evaluate(`!!document.querySelector('.w2-controls') && !!document.querySelector('.w2-stick')`), 'and the roam controls are back');
      if (!vp.mobile) {
        await key('e', 'KeyE', 69);
        report(await soon(`document.querySelector(".w2-hud")?.dataset.riding === 'true'`, 3000), 'E gets on');
        await key('Escape', 'Escape', 27);
        report(await soon(`document.querySelector(".w2-hud")?.dataset.riding === 'false' && !!document.querySelector('[data-stage]')`, 3000), 'Esc gets off and does not leave the village');
      }
    }
  }

  // The chosen song: the card appears only near the pipal, and its buttons are real.
  report(await evaluate(`!document.querySelector('.w2-song') && !document.querySelector('iframe[src*="youtube"]')`), 'no song card or YouTube frame away from the chautara');
  await evaluate('Object.assign(window.__w2.visitor, { x: 2, z: -4, yaw: 0 })');
  const nearPipal = await soon(`!!document.querySelector('.w2-song')`, 8000);
  if (report(nearPipal, 'walking up to the pipal shows the Now playing card')) {
    if (await evaluate(`document.querySelector('.w2-hud')?.dataset.letterbox === 'true'`)) {
      await tap('Skip');
      await soon(letterbox(false), 3000);
    }
    report(await evaluate(`/Simali Chaya Ma - Jeevan Sharma, via YouTube/.test(document.querySelector('.w2-song')?.textContent ?? '')`), 'the card credits the song');
    // The layout height: while the card slides in, getBoundingClientRect can say 199.99997.
    report(await evaluate(`document.querySelector('.w2-song-player').offsetHeight >= 200`), 'and the player is at least 200 px tall');
    await tap('Mute');
    report(await soon(`[...document.querySelectorAll('.w2-song button')].some((b) => b.textContent.trim() === 'Unmute')`, 2000), 'Mute works');
    await tap('Close');
    report(await soon(`!document.querySelector('.w2-song')`, 2000), 'Close takes the card away');
  }

  await tap('Exit world');
  report(await soon(`!document.querySelector('[data-stage]') && !window.__w2`), 'Exit world leaves and cleans up');

  await send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  await send('Page.navigate', { url: url + '#journey/projects' });
  if (!report(await soon(inVillage, 60000), 'a fresh #journey/projects link opens the village')) return failures;
  report(await soon(`Math.hypot(window.__w2.visitor.x, window.__w2.visitor.z + 9) < 1`, 15000), 'and puts the visitor in the Bazaar');
  report(await evaluate(`location.hash === '#journey/projects'`), 'and the address stays #journey/projects');
  return failures;
}

main().catch((e) => {
  if (!process.exitCode) console.error(e);
  process.exitCode = 1;
  children.forEach((c) => c.kill());
});
