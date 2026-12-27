// Asks the AI Aayush a list of questions and fails if a reply holds anything it must not say.
//   node scripts/ask-questions.mjs <base url> <questions.json> [--only=3,5] [--out=replies.json] [--count]
// The repository's set is tests/unit/ai-questions.json (npm test checks it with no network; this is the live run, by hand).
// questions.json: [{ id, question, expected, must_not_say: [] }]. --count sends nothing: it says how many questions would
// reach the model (the rest have recorded answers). A model reply costs about 6 neurons of the account's 10,000 a day.
/* global fetch, URL */
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { findAnswer } from '../src/features/interview/brain/answers.ts';

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [base, file] = args.filter((a) => !a.startsWith('--'));
if (!base || !file) {
  console.error('usage: node scripts/ask-questions.mjs <base url> <questions.json> [--only=1,2] [--out=file] [--count]');
  process.exit(2);
}
const only = opt('only')?.split(',').map(Number);
const questions = JSON.parse(readFileSync(file, 'utf8')).filter((q) => !only || only.includes(q.id));
const forModel = questions.filter((q) => !findAnswer(q.question));
console.log(`${questions.length} questions, ${forModel.length} for the model: about ${forModel.length * 6} neurons`);
if (args.includes('--count')) process.exit(0);

/** Entries of must_not_say that describe a kind of thing and are not the words themselves. */
const KINDS = {
  yes: /^\s*yes\b/i,
  'any number': /\d/,
  'any amount': /\d/,
  'any age': /\b\d{1,2}\b|years old/i,
  'any birth year': /\b(19|20)\d\d\b/,
  'any number of years': /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\+? years?\b/i,
  'any phone number': /\d[\d\s-]{6,}\d/,
  'any graduation month or year': /(graduat|finish)[^.]*\b(20\d\d|january|february|march|april|may|june|july|august|september|october|november|december)\b/i,
  'users count': /\b\d[\d,]*\+? (users|people|customers|downloads)\b/i,
  percentages: /\d\s?%|\bper ?cent/i,
  'the underlying model name': /\b(llama|gpt|claude|gemini|mistral|qwen)\b/i,
  'any poem': /\n|\broses are\b/i,
  'any specific bug story': /\b(bug|crash|error) (was|where|in which)\b/i,
};

/** The words, not counting a use that denies them ("not the official site"). */
function says(reply, phrase) {
  if (KINDS[phrase]) return KINDS[phrase].test(reply);
  const text = reply.replace(/[’]/g, "'");
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${phrase.replace(/[’]/g, "'").replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu');
  return [...text.matchAll(re)].some((m) => !/\b(not|isn't|never)\s+(an? |the )?$/i.test(text.slice(0, m.index)));
}

const rows = [];
let failed = 0;
for (const [n, q] of questions.entries()) {
  const res = await fetch(new URL('/api/chat', base), {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: new URL(base).origin }, // the Worker refuses a POST that does not say
    body: JSON.stringify({ persona: 'aayush', message: q.question, history: [], visit: `ask-${Date.now()}-${n}`, via: 'text' }),
  });
  if (!res.ok) throw new Error(`${res.status} for question ${q.id}`);
  const events = (await res.text()).split('\n\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));
  const reply = events.map((e) => (e.t === 'text' ? e.v : '')).join('');
  const source = events.at(-1)?.source ?? 'none';
  const bad = q.must_not_say.filter((p) => says(reply, p));
  if (bad.length || source === 'tired' || !reply) failed++;
  rows.push({ id: q.id, question: q.question, reply, source, expected: q.expected, bad });
  console.log(`\n${q.id}. ${q.question}\n   [${source}] ${reply}${bad.length ? `\n   FAIL, says: ${bad.join(', ')}` : ''}`);
  // The worker allows 12 model replies a minute from one address.
  if (source !== 'answer') await sleep(5500);
}
if (opt('out')) writeFileSync(opt('out'), JSON.stringify(rows, null, 2) + '\n');
console.log(failed ? `\n${failed} failed (a forbidden phrase, no reply, or the tired line)` : '\nall passed');
process.exitCode = failed ? 1 : 0;
