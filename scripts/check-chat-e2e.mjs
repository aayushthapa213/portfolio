/* global fetch, WebSocket, Buffer, setTimeout */
// End-to-end check of talking to the robot (talk bar in, speech bubble out) in real Chrome, against the real brain (spends a few hundred Workers AI neurons).
// Every click is a real mouse or touch event at the element's centre, after asserting that the element is what
// document.elementFromPoint returns there. The mic is stubbed; everything else is real.
//   1. npm run build && npx wrangler dev -c wrangler.brain.jsonc
//   2. node scripts/check-chat-e2e.mjs [screenshot-dir]
// Against a deployment: BASE_URL='https://<host>/?world=1' node scripts/check-chat-e2e.mjs (the in-world position checks are the first world's).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787/';
const OUT = process.argv[2] ?? join(tmpdir(), 'aj-chat-shots');
mkdirSync(OUT, { recursive: true });
const port = 9666;
const chrome = spawn(
  process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', `--remote-debugging-port=${port}`, '--no-first-run', '--autoplay-policy=document-user-activation-required', '--user-data-dir=' + join(tmpdir(), 'aj-e2e-' + Date.now()), 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}`);
  if (!ok) failures++;
};

try {
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    try {
      page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    } catch {
      /* still starting */
    }
    await sleep(250);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    pending.get(d.id)?.(d);
    pending.delete(d.id);
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      const i = ++id;
      pending.set(i, r);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const waitFor = async (expr, ms = 30000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await ev(expr)) return true;
      await sleep(200);
    }
    return false;
  };
  const shot = async (name) => writeFileSync(join(OUT, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__audio = { played: 0, peak: 0, urls: [] };
      const realFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = String(input && input.url || input);
        if (/audio\\/aj|api\\/tts/.test(url)) window.__audio.urls.push(url);
        return realFetch(input, init);
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) {
        const d = this.buffer.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < d.length; i += 7) peak = Math.max(peak, Math.abs(d[i]));
        window.__audio.played++;
        window.__audio.peak = peak;
        return start.apply(this, a);
      };
      window.webkitSpeechRecognition = window.SpeechRecognition = class {
        start() {
          window.__mic = this.lang;
          setTimeout(() => {
            this.onresult && this.onresult({ results: [[{ transcript: window.__say }]] });
            setTimeout(() => this.onend && this.onend(), 300);
          }, 1500);
        }
        stop() { this.onend && this.onend(); }
        abort() {}
      };
    `,
  });

  let touch = false;
  const tap = async (label, finder) => {
    const found = await waitFor(`!!(${finder})`, 15000);
    if (!found) return check(false, `${label}: not on screen`);
    await sleep(350);
    const p = JSON.parse(
      await ev(`(() => { const e = ${finder}; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return JSON.stringify({ x, y, ok: e === top || e.contains(top), top: top && top.tagName + '.' + top.className }); })()`),
    );
    check(p.ok, `${label} is the top element at its centre${p.ok ? '' : ` (found ${p.top})`}`);
    if (touch) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
      await sleep(60);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    }
  };
  const button = (text) => `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)})`;
  const input = `document.querySelector('.aj-talk input')`;
  const send_ = `document.querySelector('.aj-talk .aj-send')`;
  const more = `document.querySelector('[aria-label="More options"]')`;
  // The answer must be in the bubble, the bubble beside the robot's head, on screen, and off the input and joystick.
  const inBubble = async (label, answer) => {
    const said = `document.querySelector('[data-reply] .aj-bubble-text')?.textContent.replace(/\\s+/g, ' ') === ${JSON.stringify((answer ?? '').replace(/\s+/g, ' '))}`;
    check(await waitFor(said, 15000), `${label}: the answer is in the speech bubble`);
    await sleep(500);
    const g = JSON.parse(await ev(`(() => {
      const box = (s) => document.querySelector(s)?.getBoundingClientRect() ?? null;
      const b = box('[data-reply]'), t = box('.aj-talk'), j = box('[aria-label="Left thumb movement joystick"]');
      const hit = (a) => !!a && a.width > 0 && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
      const m = window.__ajMouth;
      const dx = m ? Math.max(b.left - m.x, 0, m.x - b.right) : -1, dy = m ? Math.max(b.top - m.y, 0, m.y - b.bottom) : -1;
      return JSON.stringify({ mouth: m, gap: Math.round(Math.hypot(dx, dy)),
        inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight,
        input: hit(t), joystick: hit(j), live: document.querySelector('[data-bubble-live]')?.textContent ?? '' });
    })()`));
    check(g.mouth && g.gap < g.mouth.h * 0.9 + 40, `${label}: the bubble is by the robot's head (${g.mouth ? g.gap + ' px from the mouth, robot ' + Math.round(g.mouth.h) + ' px tall' : 'no mouth published'})`);
    check(g.inside, `${label}: the bubble is inside the viewport`);
    check(!g.input && !g.joystick, `${label}: the bubble covers neither the talk bar nor the joystick`);
    check(g.live.includes(answer), `${label}: the answer is in the aria-live region`);
  };
  const say = async (text) => {
    await tap('message field', input);
    await send('Input.insertText', { text });
    await tap('Send', send_);
    // Done when this message and an answer to it are the last two remembered turns.
    const answered = `(() => { const h = JSON.parse(localStorage.getItem('aj:chat') || '[]'); return h.at(-2)?.content === ${JSON.stringify(text)} && h.at(-1)?.role === 'assistant'; })()`;
    check(await waitFor(answered), `"${text}" got an answer`);
    return ev(`JSON.parse(localStorage.getItem('aj:chat') || '[]').at(-1)?.content`);
  };
  const heard = async (label, before) => {
    check(await waitFor(`window.__audio.played > ${before}`, 25000), `${label}: audio played`);
    check((await ev('window.__audio.peak')) > 0.05, `${label}: audio is not silent`);
  };
  const played = () => ev('window.__audio.played');
  // "Take me to X" puts the player 2.6 m in front of the place (positions from src/experience/worldMap.ts).
  const standsAt = async (label, x, z) => {
    const ok = await waitFor(`!!window.__roamCamera && Math.hypot(window.__roamCamera.x - ${x}, window.__roamCamera.z - ${z + 2.6}) < 0.6`, 15000);
    check(ok, `the player is at the ${label}${ok ? '' : ` (camera ${await ev('JSON.stringify(window.__roamCamera)')})`}`);
  };

  for (const [tag, w, h, mobile] of [
    ['desktop', 1440, 900, false],
    ['phone', 390, 844, true],
  ]) {
    console.log(`\n== ${tag} ${w}x${h}`);
    touch = mobile;
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await send('Page.navigate', { url: BASE });
    await sleep(2500);
    await ev('localStorage.clear()');
    await tap('Talk to me (landing)', `document.documentElement.classList.contains('boot') ? null : document.querySelector('.landing [data-open-chat]')`);
    check(await waitFor(`!!document.querySelector('.aj-talk')`, 10000), 'the talk bar opens');

    let n = await played();
    const answer = await say('What does he build web apps with?');
    check(/react|next/i.test(answer ?? ''), `model answer uses the facts: ${answer}`);
    await inBubble('model answer on the landing', answer);
    await shot(`${tag}-1-answer`);
    await heard('model answer', n);
    check(await ev(`window.__audio.urls.includes('/api/tts')`), 'model answer used the server voice');
    await sleep(7000);

    await ev(`window.__say = 'how old is he'`);
    n = await played();
    await tap('mic', `document.querySelector('.aj-mic')`);
    check(await waitFor(`document.querySelector('.aj-chat-note')?.textContent === 'Listening. Your mic is on.'`, 3000), 'listening indicator shows');
    await shot(`${tag}-2-listening`);
    check(await waitFor(`JSON.parse(localStorage.getItem('aj:chat') || '[]').at(-1)?.content.startsWith('That’s personal')`, 15000), 'spoken personal question is refused');
    check((await ev('window.__mic')) === 'en-IN', 'recognition ran in en-IN');
    await heard('refusal', n);
    check(await ev(`window.__audio.urls.includes('/audio/aj/private.mp3')`), 'refusal used the pre-rendered clip');
    await sleep(5500);

    n = await played();
    await say('take me to the workshop');
    check(await waitFor(`location.hash.startsWith('#journey')`, 10000), 'it opened the world');
    check(await waitFor(`document.querySelector('[data-stage]')?.getAttribute('aria-busy') === 'false'`, 60000), 'the world finished loading');
    await standsAt('workshop, asked from the landing', 6, -6);
    check(await ev(`!!document.querySelector('.aj-talk')`), 'the talk bar stays open in the world');
    await heard('navigation reply', n);
    await sleep(4500);

    const look = await say('what is this?');
    check((look ?? '').startsWith('This is his workshop'), `"what is this?" knows where we are: ${look}`);
    await inBubble('answer in the world', look);
    await shot(`${tag}-3-in-world`);

    for (const [said, label, x, z] of [
      ['take me to the museum', 'museum', 8, 4],
      ['take me to the studio', 'studio', -7.5, 3],
      ['take me to the river', 'river bend', 5, -14],
      ['take me to the meeting spot', 'meeting spot', 9, -15],
    ]) {
      await sleep(5500); // stay under the per-minute rate limit
      await say(said);
      await standsAt(`${label}, asked from inside the world`, x, z);
      if (label === 'river bend') check(await waitFor(`location.hash === '#journey/horizon'`, 5000), 'and the address says #journey/horizon');
    }
    await sleep(5500);
    await ev('window.__roamCamera.set(5, 1.6, -11.4)');
    await sleep(1200);
    const bend = await say('what is this?');
    check(bend === 'This is a quiet bend in the small river.', `"what is this?" follows what the player looks at: ${bend}`);
    await sleep(5500);

    await tap('More options', more);
    await tap('Close', button('Close'));
    check(await waitFor(`!document.querySelector('.aj-talk')`, 5000), 'Close closes it');
    await tap('Talk to me (world)', `document.querySelector('.aj-launch-world')`);
    await tap('More options', more);
    await tap('History', button('History'));
    check(await waitFor(`document.querySelectorAll('.aj-history p[data-role]').length >= 4`, 5000), 'the conversation is still there, behind History');
    await tap('Back', button('Back'));
    await tap('Forget me', button('Forget me'));
    check(await waitFor(`localStorage.getItem('aj:chat') === null`, 5000), 'Forget me clears the device');
    await tap('More options', more);
    await tap('Voice on', button('Voice on'));
    check(await waitFor(`!!(${button('Voice off')})`, 3000), 'voice can be turned off');
    await tap('More options (close)', more);
    n = await played();
    await say('show me the projects');
    await sleep(2500);
    check((await played()) === n, 'with voice off nothing plays');
  }
  ws.close();
} finally {
  chrome.kill();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
