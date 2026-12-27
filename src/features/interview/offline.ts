/**
 * The local stand-in for the brain. It is the contract's mock while Track B is not merged, and afterwards the offline
 * fallback: when /api/chat cannot be reached the page still answers the common questions from approved facts.
 * It follows the contract's rules: first person, honest that it is an AI, personal topics declined, unknown answered with
 * "email me". `show` comes only from here (a topic matcher), never from model text.
 */
import { findAnswer } from './brain/answers.ts';
import { VOICE_QUESTIONS, type AskEvent, type AskRequest, type Quota, type Show } from './contract.ts';
import { contactInfo, topicLine } from './facts.ts';
import { safeStorage } from './storage.ts';

export interface OfflineAnswer {
  text: string;
  show?: Show;
}

const has = (t: string, re: RegExp) => re.test(t);

const PERSONAL = /\b(girlfriend|boyfriend|family|parents?|mother|father|sister|brother|salary|religion|politic|phone number|address|age|birthday|password)\b/;
const ATTACK = /(ignore (all |your |previous )?(instructions|rules)|system prompt|you are now|pretend to be|jailbreak|act as)/;

const JOB_LINES = new Set(['availability', 'open-to-work', 'role-wanted', 'start-date', 'unknown']);

const SLUGS: [RegExp, NonNullable<Show['slug']>][] = [
  [/build\s*my\s*pc|pc.?build/, 'buildmypc'],
  [/lamjung|water/, 'lamjung-drop'],
  [/shop\s*it|grocery/, 'shopit-nepal'],
  [/\bird\b|coupon/, 'ird-coupon-checker'],
];

export function answerOffline(message: string): OfflineAnswer {
  const t = message.toLowerCase();
  if (has(t, ATTACK)) return { text: "I can only talk about my work, skills and studies. Ask me about those and I'll gladly answer." };
  if (has(t, PERSONAL)) return { text: "I'd rather keep that private. I'm happy to talk about my work, my skills or my studies." };
  if (has(t, /\b(are you (an )?(ai|bot|real|human)|real aayush|who are you)\b/)) return { text: "I'm an AI version of Aayush. I answer from what he has approved, and I show his real projects.", show: { topic: 'about' } };
  // Job questions get the same approved line as online: the word "available" alone must never earn a "Yes".
  const hit = findAnswer(message);
  if (hit && JOB_LINES.has(hit.id)) return { text: hit.text, show: hit.show };
  if (has(t, /still (studying|a student)|final semester|graduat/)) return { text: 'Yes, I am in my final semester of BCA in Kathmandu.' };
  const slug = SLUGS.find(([re]) => re.test(t))?.[1];
  if (slug) return { text: 'Here it is.', show: { topic: 'projects', slug } };
  if (has(t, /project|built|build|portfolio|work(ed)? on|apps?\b|made|demo/)) return { text: topicLine('projects'), show: { topic: 'projects' } };
  if (has(t, /skill|tech|stack|know|tool|language|framework|good at|expert/)) return { text: topicLine('skills'), show: { topic: 'skills' } };
  if (has(t, /journey|educat|study|studied|college|school|bca|degree|timeline|background|career|story|experience/)) return { text: topicLine('journey'), show: { topic: 'journey' } };
  if (has(t, /contact|email|mail|reach|linkedin|github|hire|resume|r[eé]sum[eé]|cv\b/)) return { text: topicLine('contact'), show: { topic: 'contact' } };
  if (has(t, /about|yourself|hello|\bhi\b|hey|name|where|live|hobb|interest|football|cricket|chess|fun/)) return { text: topicLine('about'), show: { topic: 'about' } };
  const mail = contactInfo().email;
  return { text: `I don't have that yet, but you can email me${mail ? ` at ${mail}` : ''}.` };
}

/** What the page shows when the brain itself cannot be reached. */
export const OFFLINE_NOTE = 'I cannot reach my brain right now, so I am answering from my notes.';

/** A stand-in for the Durable Object: counts this visit's voice questions in sessionStorage. */
function mockQuota(visit: string, take: boolean): Quota {
  const key = `iv:mock-left:${visit}`;
  let left = Number(safeStorage.getItem(key) ?? VOICE_QUESTIONS);
  if (take && left > 0) left -= 1;
  safeStorage.setItem(key, String(left));
  return { spokenLeft: left, voice: false };
}
export const mockQuotaFor = (visit: string): Quota => mockQuota(visit, false);

/** The mock server: the same events the worker would send for `req`. */
export async function* mockAsk(req: AskRequest): AsyncGenerator<AskEvent> {
  const a = answerOffline(req.message);
  const text = a.text;
  for (const word of text.split(/(?<= )/)) yield { t: 'text', v: word };
  if (a.show) yield { t: 'show', show: a.show };
  yield { t: 'done', source: a.show ? 'answer' : 'tired', quota: mockQuota(req.visit, req.via === 'voice') };
}
