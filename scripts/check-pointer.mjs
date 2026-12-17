#!/usr/bin/env node
/**
 * Real-pointer check of the landing (no extra dependency: system Chrome over the DevTools protocol, Node's WebSocket).
 *
 * For each viewport it waits for the live robot canvas, then for every visible hero control asks
 * document.elementFromPoint at the control's centre and fails unless the control (or something inside it) is on top.
 * It also clicks "Skip intro" with a real mouse event (Input.dispatchMouseEvent) and checks that the click landed.
 * element.click() is never used: it bypasses hit testing, which is how the dead-button bug slipped through.
 * It then presses Explore (touch on the phone viewport, mouse on desktop) and checks the world: the fading hint, the
 * single exit, the Places list, the joystick on a phone, the place in the address bar, and a fresh #journey/<place> link.
 *
 * Usage: npm run build && npm run check:pointer [-- --shots <dir>] [--reduced]
 * --reduced emulates prefers-reduced-motion: the robot is the 2D still, so no canvas is waited for.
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
// A free port: several worktrees run this at once, and on a fixed port one run would test another's build.
const PORT = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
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

  // The robot's canvas takes no pointer events, so elementFromPoint cannot see it painting over a button. Check the
  // paint order itself, and that the bubble is on screen and clear of the name and the calls to action.
  const bubble = await evaluate(`(() => {
    const b = document.querySelector('.aj-bubble-hero'), fly = document.querySelector('.robot-fly');
    if (!b) return null;
    const r = b.getBoundingClientRect(), w = document.querySelector('.landing-who').getBoundingClientRect();
    return {
      above: !fly || (b.parentElement === fly.parentElement && +getComputedStyle(b).zIndex > +getComputedStyle(fly).zIndex),
      inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      clear: r.right <= w.left || r.left >= w.right || r.bottom <= w.top || r.top >= w.bottom,
    };
  })()`);
  for (const [ok, what] of [
    [bubble?.above, 'the speech bubble paints above the robot'],
    [bubble?.inside, 'the speech bubble is inside the viewport'],
    [bubble?.clear, 'the speech bubble is clear of the name and the calls to action'],
  ]) {
    console.log(`  ${vp.name}  ${ok ? 'ok  ' : 'FAIL'}  ${what}`);
    if (!ok) failures++;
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

  if (!reduced) failures += await checkWorld({ send, evaluate, vp });
  failures += await checkWorld2({ send, evaluate, vp });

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
  const soon = async (expression, ms = 8000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (await evaluate(expression)) return true;
      if (Date.now() > end) return false;
      await sleep(150);
    }
  };
  const probe = (finder) =>
    evaluate(`(() => {
      const el = ${finder};
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, left: r.left, right: r.right, ok: !!top && (top === el || el.contains(top)), blocker: top ? top.tagName.toLowerCase() + '.' + top.className : 'nothing' };
    })()`);
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const press = async (x, y) => {
    if (vp.mobile) {
      await touch('touchStart', x, y);
      await sleep(60);
      await touch('touchEnd');
    } else {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
    }
    await sleep(400);
  };
  const tap = async (what, finder) => {
    const p = await probe(finder);
    if (!report(p?.ok, `${what} is on top at its centre${p?.ok ? '' : ` (${p ? 'covered by ' + p.blocker : 'not found'})`}`)) return false;
    await press(p.x, p.y);
    return true;
  };
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  const button = (text) => `[...document.querySelectorAll('[data-stage] button')].find(b => b.textContent.trim() === ${JSON.stringify(text)})`;
  const inWorld = `location.hash.startsWith('#journey') && document.querySelector('[data-stage]')?.getAttribute('aria-busy') === 'false' && !!window.__roamCamera`;
  const shot = async (name) => {
    if (!shots) return;
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `${name}-${vp.name}.png`), Buffer.from(data, 'base64'));
  };

  if (!(await tap('Explore', q('.landing-explore')))) return failures;
  await waitFor(() => evaluate(inWorld), 60000, `${vp.name}: the world after pressing Explore`);
  report(true, 'Explore enters the world');

  const hint = vp.mobile ? 'Drag to look, joystick to walk' : 'Walk with me.';
  report(await evaluate(`document.querySelector('[data-world-hint]')?.textContent.startsWith(${JSON.stringify(hint)})`), `the hint reads "${hint}"`);
  report(await soon(`getComputedStyle(document.querySelector('[data-world-hint]')).opacity === '0'`, 9000), 'the hint fades out');
  await sleep(800);
  await shot('world');

  report((await evaluate(`[...document.querySelectorAll('[data-stage] button')].filter(b => /^Exit/.test(b.textContent.trim())).map(b => b.textContent.trim()).join('|')`)) === 'Exit world', 'there is exactly one exit, "Exit world"');
  const chat = await probe(q('.aj-launch-world'));
  report(chat?.ok, 'Talk to me is on top at its centre in the world');

  if (vp.mobile) {
    const stick = await probe(q('[aria-label="Left thumb movement joystick"]'));
    report(stick?.ok, `joystick is on top at its centre${stick?.ok ? '' : ` (${stick ? 'covered by ' + stick.blocker : 'not found'})`}`);
    const places = await probe(button('Places'));
    report(!!places && !!stick && places.left > stick.right && places.x > vp.width / 2, 'Places is bottom right, clear of the joystick');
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
  }

  report(await evaluate(`!document.querySelector('#world-places')`), 'the places list starts closed');
  await tap('Places', button('Places'));
  report(await soon(`!!document.querySelector('#world-places')`), 'Places opens the list');
  await shot('world-places');
  await press(vp.width * 0.5, vp.height * 0.3);
  report(await soon(`!document.querySelector('#world-places')`), 'a press outside closes the list');
  await tap('Places', button('Places'));
  await tap('Skills Workshop', `[...document.querySelectorAll('#world-places button')].find(b => b.textContent === 'Skills Workshop')`);
  report(await soon(`!document.querySelector('#world-places')`), 'the list closes after a pick');
  report(await soon(`location.hash === '#journey/skills'`, 30000), 'entering the workshop puts #journey/skills in the address');
  await tap('Leave Skills Workshop', button('Leave Skills Workshop'));

  await sleep(1500);
  await evaluate('window.__roamCamera.set(9, 1.6, -12.4)');
  report(await soon(`location.hash === '#journey/contact'`), 'moving to the pavilion puts #journey/contact in the address');
  report(await evaluate('history.state?.faWorld === true'), 'the history entry is still the one Explore made');
  await tap('Exit world', button('Exit world'));
  report(await soon(`location.hash === '' && !document.querySelector('[data-stage]')`), 'Exit world goes back to the landing');

  await send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  await send('Page.navigate', { url: url + '#journey/projects' });
  await waitFor(() => evaluate(inWorld), 60000, `${vp.name}: the world from a deep link`);
  report(await soon('Math.hypot(window.__roamCamera.x - 8, window.__roamCamera.z - 6.6) < 0.6', 15000), 'a fresh #journey/projects link puts the player at the museum');
  report(await evaluate(`location.hash === '#journey/projects'`), 'and the address stays #journey/projects');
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
      { id: 'bazaar', label: 'Bazaar square', polygon: [[-12, -20], [12, -20], [12, 12], [-12, 12]] },
    ],
    anchors: [{ id: 'trigger_c1', kind: 'trigger', position: [0, 0, 0], yaw: 0, radius: 4 }],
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

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__w2Fixture = ${JSON.stringify(WORLD2_FIXTURE)}` });
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  await send('Page.navigate', { url: url + '?world=2#journey' });
  const up = await soon(`!!window.__w2 && document.querySelector('[data-stage]')?.getAttribute('aria-busy') === 'false'`, 60000);
  if (!report(up, '?world=2 opens the village')) return failures;
  await sleep(2500);
  report(await evaluate(`!window.__roamCamera`), 'the first world is not mounted');
  await shot('free-roam');

  if (!reduced) {
    const before = await evaluate('window.__w2.visitor.z');
    await press(vp.width * 0.4, vp.height * (vp.mobile ? 0.66 : 0.8));
    report(await soon(`${before} - window.__w2.visitor.z > 0.8`, 8000), vp.mobile ? 'a tap on the ground walks there' : 'a click on the ground walks there');
    await sleep(3500);
  }

  await tap('Nearby');
  report(await soon(`document.querySelectorAll('#w2-list button').length === 2`), 'Nearby lists the two areas');
  await press(vp.width * 0.3, vp.height * 0.2);
  report(await soon(`!document.querySelector('#w2-list')`), 'a press outside closes the list');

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

  await tap('Exit world');
  report(await soon(`!document.querySelector('[data-stage]') && !window.__w2`), 'Exit world leaves and cleans up');
  return failures;
}

main().catch((e) => {
  if (!process.exitCode) console.error(e);
  process.exitCode = 1;
  children.forEach((c) => c.kill());
});
