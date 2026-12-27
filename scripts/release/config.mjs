// Run before a rehearsal or a launch. Reads wrangler.brain.jsonc of the checkouts to be released, stops on anything
// that would make the two steps unsafe, and writes the rehearsal's own config beside each. No network.
// It prints both commits, and stops on a changed tracked file, on a step a other than the reviewed commit, and on a
// dist/ built before the commit that is checked out.
//   node scripts/release/config.mjs <checkout of step a> <checkout of step b>
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The reviewed step a (the live site plus the Budget class). */
const STEP_A = 'd275e80';

export const REHEARSAL_NAME = 'aayush04-rehearsal';
/** Rate limit counters are shared by every Worker on the account that uses the same namespace_id. */
const REHEARSAL_LIMIT_IDS = { CHAT_LIMIT: '9101', TTS_LIMIT: '9102' };

const read = (dir) => JSON.parse(readFileSync(join(dir, 'wrangler.brain.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const must = (ok, why) => {
  if (ok) return;
  console.error(`STOP: ${why}`);
  process.exit(1);
};

const [a, b] = process.argv.slice(2);
must(a && b, 'usage: node scripts/release/config.mjs <step a dir> <step b dir>');
const configs = [a, b].map((dir) => ({ dir, c: read(dir) }));
for (const { dir, c } of configs) {
  for (const k of ['routes', 'route', 'env']) must(!(k in c), `${dir}: the config has "${k}"; it must not be able to reach a domain`);
  must(c.durable_objects?.bindings?.some((x) => x.name === 'BUDGET' && x.class_name === 'Budget'), `${dir}: no BUDGET binding`);
  must(readFileSync(join(dir, 'worker', 'index.ts'), 'utf8').includes('export { Budget }'), `${dir}: worker/index.ts does not export Budget`);
  must(c.ratelimits?.every((r) => r.name in REHEARSAL_LIMIT_IDS), `${dir}: a rate limit this script does not know`);
}
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
for (const [step, dir] of [['a', a], ['b', b]]) {
  const commit = git(dir, 'rev-parse', 'HEAD');
  console.log(`step ${step}: ${git(dir, 'log', '-1', '--format=%h %s')}  (${dir})`);
  must(step !== 'a' || commit.startsWith(STEP_A), `step a is ${commit.slice(0, 7)}, not the reviewed ${STEP_A}`);
  const changed = git(dir, 'status', '--porcelain', '--untracked-files=no');
  must(!changed, `${dir}: tracked files have changed:\n${changed}`);
  let built = 0;
  try {
    built = statSync(join(dir, 'dist', 'index.html')).mtimeMs;
  } catch {
    must(false, `${dir}: no dist/; run npm ci && npm run build there`);
  }
  must(built >= Number(git(dir, 'log', '-1', '--format=%ct')) * 1000, `${dir}: dist/ is older than the commit; build again`);
}

const [ca, cb] = configs.map((x) => x.c);
must(
  JSON.stringify(ca.migrations) === JSON.stringify([{ tag: 'v1', new_sqlite_classes: ['Budget'] }]),
  'step a must hold exactly migration v1',
);
must(JSON.stringify(ca.migrations) === JSON.stringify(cb.migrations), 'a and b differ in migrations: b could not be rolled back to a');

for (const { dir, c } of configs) {
  const rehearsal = {
    ...c,
    name: REHEARSAL_NAME,
    ratelimits: c.ratelimits.map((r) => ({ ...r, namespace_id: REHEARSAL_LIMIT_IDS[r.name] })),
  };
  writeFileSync(join(dir, 'wrangler.rehearsal.jsonc'), JSON.stringify(rehearsal, null, 2) + '\n');
  console.log(`ok: ${join(dir, 'wrangler.rehearsal.jsonc')} (Worker ${REHEARSAL_NAME}, no routes)`);
}
console.log('ok: a and b carry the same migration');
