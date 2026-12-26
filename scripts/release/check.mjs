// What a deployment must do after each step. Reads only; no deploy. Spends no neurons unless --ai is given (one reply
// each from the robot and, at step b, the AI Aayush: about 10 neurons).
//   node scripts/release/check.mjs a https://<host> <checkout of a> [--ai]     today's site with the Budget class added
//   node scripts/release/check.mjs b https://<host> <checkout of b> [--ai]     the landing
// The served page must load the entry file of that checkout's dist/. After a deploy or rollback Cloudflare can mix old and
// new answers for up to a minute, so it must be right five times in a row, and gets 90 seconds to settle.
/* global fetch, URL */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [step, base, checkout, flag] = process.argv.slice(2);
if (!['a', 'b'].includes(step) || !base || !checkout || checkout.startsWith('--')) {
  console.error('usage: node scripts/release/check.mjs a|b <base url> <checkout> [--ai]');
  process.exit(2);
}
let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}`);
  if (!ok) failures++;
};
const at = (path, init) => fetch(new URL(path, base), { ...init, headers: { 'cache-control': 'no-cache', ...init?.headers } });
// The Worker takes a POST only from its own page, so this says it is one, as a browser would.
const post = (path, body) =>
  at(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(base).origin }, body: JSON.stringify(body) });
const events = async (res) =>
  (await res.text()).split('\n\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));

const entryOf = (html) => html.match(/assets\/index-[\w-]+\.js/)?.[0] ?? 'none';
const want = entryOf(readFileSync(join(checkout, 'dist', 'index.html'), 'utf8'));
let got = 'none';
let streak = 0;
for (const end = Date.now() + 90_000; streak < 5 && Date.now() < end; await sleep(2000)) {
  const page = await at(`/?release-check=${Date.now()}`);
  got = entryOf(await page.text());
  streak = page.status === 200 && want !== 'none' && got === want ? streak + 1 : 0;
}
check(streak === 5, `the page is this checkout's build (wanted ${want}, served ${got})`);
const health = await (await at('/api/health')).json().catch(() => ({}));
check(health.ok === true, '/api/health says ok');
const robot = await events(await post('/api/chat', { message: 'show me the projects' }));
check(robot.some((e) => e.t === 'go' && e.place === 'projects'), 'the robot still takes a command');

const visit = `release-check-${Date.now()}`;
const quota = await at('/api/quota', { headers: { 'x-visit': visit } });
if (step === 'a') {
  check(quota.status === 404, `no /api/quota yet (got ${quota.status}): this is the old site`);
} else {
  const q = await quota.json().catch(() => ({}));
  check(quota.status === 200 && q.voice === true && q.spokenLeft > 0, `/api/quota reaches the Budget object (${JSON.stringify(q)})`);
  check((await at(`/api/quota?visit=${visit}`)).status === 400, 'a visit id in the address is refused');
  const spoken = await events(await post('/api/chat', { persona: 'aayush', message: 'show me your projects', history: [], visit, via: 'voice' }));
  const done = spoken.at(-1);
  check(done?.source === 'answer' && typeof done.say === 'string', 'a recorded answer arrives with a speech permission (signed by the Budget object)');
}

if (flag === '--ai') {
  const r = await events(await post('/api/chat', { message: 'what did he use to build the Lamjung Drop website?' }));
  check(r.at(-1)?.source === 'model', `the robot gets a model reply (source: ${r.at(-1)?.source})`);
  if (step === 'b') {
    const m = await events(await post('/api/chat', { persona: 'aayush', message: 'how does BuildMyPC check that parts fit?', history: [], visit, via: 'text' }));
    check(m.at(-1)?.source === 'model', `the AI Aayush gets a model reply (source: ${m.at(-1)?.source})`);
  }
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exitCode = failures ? 1 : 0;
