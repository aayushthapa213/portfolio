// What a deployment must do after each step. Reads only; no deploy. Spends no neurons unless --ai is given (one reply
// each from the robot and, at step b, the AI Aayush: about 10 neurons).
//   node scripts/release/check.mjs a https://<host> [--ai]     today's site with the Budget class added
//   node scripts/release/check.mjs b https://<host> [--ai]     the landing
/* global fetch, URL */
const [step, base, flag] = process.argv.slice(2);
if (!['a', 'b'].includes(step) || !base) {
  console.error('usage: node scripts/release/check.mjs a|b <base url> [--ai]');
  process.exit(2);
}
let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}`);
  if (!ok) failures++;
};
const at = (path, init) => fetch(new URL(path, base), { ...init, headers: { 'cache-control': 'no-cache', ...init?.headers } });
const post = (path, body) => at(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const events = async (res) =>
  (await res.text()).split('\n\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));

const page = await at('/');
const html = await page.text();
check(page.status === 200 && html.includes('<div id="root">'), `the page answers 200 (entry: ${html.match(/assets\/index-[\w-]+\.js/)?.[0] ?? 'none'})`);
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
