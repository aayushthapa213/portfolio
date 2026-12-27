/**
 * The robot and the AI Aayush: /api/chat (server-sent events), /api/tts (mp3), /api/quota and /api/health. Everything else is the static site.
 * Nothing about a conversation is stored or logged; budget.ts
 * keeps only daily counts.
 */
import { matchIntent, TIRED } from '../src/features/chat/intents.ts';
import { byId, findAnswer, topicOf } from '../src/features/interview/brain/answers.ts';
import { MAX_SPOKEN_CHARS, type AskEvent, type AskRequest, type Quota, type SpeakRefused } from '../src/features/interview/contract.ts';
import { aayushMessages, sentenceGate, UNKNOWN_LINE, withEarlier } from './aayush.ts';
import { budgetClient, type BudgetClient, type BudgetNamespace } from './budget.ts';
import { systemPrompt } from './prompt.ts';
import { serveRange } from './range.ts';
import { deltas, isQuotaError, markerFilter, newMeter, sse, type Meter } from './stream.ts';

interface Limiter {
  limit(o: { key: string }): Promise<{ success: boolean }>;
}
export interface Env {
  AI: { run(model: string, input: Record<string, unknown>, options?: Record<string, unknown>): Promise<unknown> };
  ASSETS?: { fetch(req: Request): Promise<Response> };
  CHAT_LIMIT?: Limiter;
  TTS_LIMIT?: Limiter;
  /** The Durable Object. Without it the AI Aayush answers in text only and the robot behaves as before. */
  BUDGET?: BudgetNamespace;
}

export const CHAT_MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
export const TTS_MODEL = '@cf/deepgram/aura-1';
/** Male: median pitch of its output measured at 137 Hz. Do not change without listening. */
export const TTS_SPEAKER = 'arcas';

const MAX_MESSAGE = 300;
const MAX_HISTORY = 8;
const MAX_SPOKEN = 320;
const MODEL_TIMEOUT_MS = 12_000;
const MAX_TOKENS = 120;
const VISIT = /^[A-Za-z0-9_-]{8,64}$/;
/** aura-1: 1,363.64 neurons per 1,000 characters. */
const speechNeurons = (text: string) => Math.ceil(text.length * 1.36364);
/** llama-3.1-8b-fp8-fast: 4,119 neurons per million tokens in, 34,868 out. */
const tokenNeurons = (tokensIn: number, tokensOut: number) => tokensIn * 0.004119 + tokensOut * 0.034868;
/** Three characters a token overstates English, on purpose. */
const tokensIn = (messages: { content: string }[]) => messages.reduce((n, m) => n + m.content.length, 0) / 3;
/** Reserved before a reply: the longest it can be. */
const chatNeurons = (messages: { content: string }[]) => Math.ceil(tokenNeurons(tokensIn(messages), MAX_TOKENS));
/** What a finished stream cost: its own usage, else the length of the text. Never fewer tokens out than pieces came. */
const usedNeurons = (messages: { content: string }[], meter: Meter) =>
  tokenNeurons(meter.promptTokens || tokensIn(messages), Math.max(meter.completionTokens ?? Math.ceil(meter.chars / 3), meter.pieces));

type Turn = { role: 'user' | 'assistant'; content: string };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/**
 * Browsers say where a request comes from. Other sites may not spend this account's quota, and neither may a script that
 * says nothing. Sec-Fetch-Site: every current browser, Safari from 16.4. Before that, Origin: the Fetch standard puts it on
 * every request that is not GET or HEAD, same-origin ones too, and Safari did so already in 2016 (webkit.org/b/161654).
 * A same-origin GET may carry neither, so there silence is no reason to refuse.
 */
function sameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = req.headers.get('origin');
  return origin ? origin === new URL(req.url).origin : req.method === 'GET';
}

const ipOf = (req: Request) => req.headers.get('cf-connecting-ip') ?? 'local';

async function allowed(limiter: Limiter | undefined, req: Request): Promise<boolean> {
  if (!limiter) return true;
  return (await limiter.limit({ key: ipOf(req) })).success;
}

/** null when the object is not bound or a call fails: each caller says what is safe then. */
async function ledger<T>(env: Env, call: (b: BudgetClient) => Promise<T>): Promise<T | null> {
  if (!env.BUDGET) return null;
  try {
    return await call(budgetClient(env.BUDGET));
  } catch {
    return null;
  }
}

/** The model did not answer in time. It may still be working, so its reservation stands. */
class ModelTimeout extends Error {}

async function runModel(env: Env, messages: { role: string; content: string }[], temperature: number): Promise<ReadableStream<Uint8Array>> {
  const run = env.AI.run(CHAT_MODEL, { messages, stream: true, max_tokens: MAX_TOKENS, temperature }) as Promise<ReadableStream<Uint8Array>>;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ModelTimeout('timeout')), MODEL_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    if (error instanceof ModelTimeout) void run.then((late) => late.cancel()).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One model reply against its reservation (`reserved` is true when it was booked). A stream that ends properly is
 * booked at what it used. One that breaks, stalls or is abandoned keeps the whole reservation. Only a call the model
 * refused outright is given back. `said` tells whether the visitor got anything, which decides their own reply count.
 */
async function modelReply(
  env: Env,
  o: {
    messages: { role: string; content: string }[];
    temperature: number;
    who: { ip: string };
    neurons: number;
    reserved: boolean;
    takenAt: number;
    said: () => boolean;
    feed: (delta: string) => void;
  },
): Promise<void> {
  const meter = newMeter();
  let started = false;
  try {
    const stream = await runModel(env, o.messages, o.temperature);
    started = true;
    for await (const delta of deltas(stream, meter)) o.feed(delta);
  } catch (error) {
    if (o.reserved && !o.said()) {
      const unused = started || error instanceof ModelTimeout ? 0 : o.neurons;
      await ledger(env, (b) => b.refundChat(o.who, unused));
    }
    throw error;
  }
  if (o.reserved && meter.ended) await ledger(env, (b) => b.settleChat(o.neurons, usedNeurons(o.messages, meter), o.takenAt));
}

export function parseChat(body: unknown): { message: string; history: Turn[]; at: string | null } | null {
  if (typeof body !== 'object' || body === null) return null;
  const { message, history, at } = body as Record<string, unknown>;
  if (typeof message !== 'string' || !message.trim() || message.length > MAX_MESSAGE) return null;
  const turns = (Array.isArray(history) ? (history as Partial<Turn>[]) : [])
    .filter((t): t is Turn => (t?.role === 'user' || t?.role === 'assistant') && typeof t?.content === 'string')
    .slice(-MAX_HISTORY)
    .map((t) => ({ role: t.role, content: t.content.slice(0, 500) }));
  return { message: message.trim(), history: turns, at: typeof at === 'string' && at.length < 60 ? at : null };
}

type Event = { t: 'text'; v: string } | { t: 'go'; place: string } | { t: 'done'; source: 'matcher' | 'model' | 'tired'; clip?: string };

async function guide(req: Request, env: Env, body: unknown): Promise<Response> {
  const input = parseChat(body);
  if (!input) return json({ error: 'bad-request' }, 400);

  const hit = matchIntent(input.message, input.at);
  if (hit) {
    return sse<Event>(async (send) => {
      send({ t: 'text', v: hit.reply });
      if (hit.go) send({ t: 'go', place: hit.go });
      send({ t: 'done', source: 'matcher', clip: hit.id });
    });
  }

  const messages = [{ role: 'system', content: systemPrompt(input.at) }, { role: 'user', content: withEarlier(input.message, input.history) }];
  const neurons = chatNeurons(messages);
  const who = { ip: ipOf(req) };
  let ok = await allowed(env.CHAT_LIMIT, req);
  const takenAt = Date.now();
  const reserved = ok ? await ledger(env, (b) => b.takeChat(who, neurons)) : null;
  if (reserved === false) ok = false;
  return sse<Event>(async (send) => {
    let said = false;
    if (ok) {
      try {
        const filter = markerFilter();
        await modelReply(env, {
          messages,
          temperature: 0.3,
          who,
          neurons,
          reserved: reserved === true,
          takenAt,
          said: () => said,
          feed: (delta) => {
            const v = filter.push(delta);
            if (v) {
              said = true;
              send({ t: 'text', v });
            }
          },
        });
        const tail = filter.end();
        if (tail.text.trim()) {
          said = true;
          send({ t: 'text', v: tail.text });
        }
        if (tail.place) send({ t: 'go', place: tail.place });
        if (said) return send({ t: 'done', source: 'model' });
      } catch (error) {
        if (said) return send({ t: 'done', source: 'model' });
        if (isQuotaError(error)) await ledger(env, (b) => b.exhausted());
      }
    }
    send({ t: 'text', v: TIRED });
    send({ t: 'done', source: 'tired', clip: 'tired' });
  });
}

export function parseAsk(body: Record<string, unknown>): AskRequest | null {
  const parsed = parseChat(body);
  const { visit, via } = body;
  if (!parsed || typeof visit !== 'string' || !VISIT.test(visit) || (via !== 'voice' && via !== 'text')) return null;
  return { persona: 'aayush', message: parsed.message, history: parsed.history, visit, via };
}

/** With no object to count in, nothing may be spoken. */
const NO_VOICE: Quota = { spokenLeft: 0, voice: false };

/**
 * The AI Aayush: a recorded line if the question is a common one, else the model, else the tired line. It never goes
 * through the robot's matcher, and `show` never comes from model text.
 */
async function aayush(req: Request, env: Env, body: Record<string, unknown>): Promise<Response> {
  const input = parseAsk(body);
  if (!input) return json({ error: 'bad-request' }, 400);
  const who = { visit: input.visit, ip: ipOf(req) };
  const taken = input.via === 'voice' ? await ledger(env, (b) => b.takeVoice(who)) : null;
  let quota = taken?.quota ?? (await ledger(env, (b) => b.quota(input.visit, who.ip))) ?? NO_VOICE;
  const hit = findAnswer(input.message);
  const rateOk = hit ? false : await allowed(env.CHAT_LIMIT, req);

  return sse<AskEvent>(async (send) => {
    const show = hit ? hit.show : topicOf(input.message);
    if (show) send({ t: 'show', show });

    const finish = async (source: 'answer' | 'model', text: string, clip?: string) => {
      const say = taken?.ok ? await ledger(env, (b) => b.sign(input.visit, text)) : null;
      send({ t: 'done', source, quota, ...(clip && { clip }), ...(say && { say }) });
    };

    if (hit) {
      send({ t: 'text', v: hit.text });
      return finish('answer', hit.text, hit.clip);
    }

    const messages = aayushMessages(input.message, input.history);
    const neurons = chatNeurons(messages);
    // false = over the day's share; null = nothing to count in, and text still works.
    const takenAt = Date.now();
    const reserved = rateOk ? await ledger(env, (b) => b.takeChat(who, neurons)) : false;
    if (rateOk && reserved !== false) {
      const gate = sentenceGate();
      const emit = (v: string) => {
        if (v) send({ t: 'text', v });
      };
      try {
        await modelReply(env, {
          messages,
          temperature: 0.2,
          who,
          neurons,
          reserved: reserved === true,
          takenAt,
          said: () => gate.said !== '',
          feed: (delta) => emit(gate.push(delta)),
        });
        emit(gate.end());
        // Everything the model said was refused by the gate.
        if (!gate.said) emit(gate.push(`${UNKNOWN_LINE} `));
        return finish('model', gate.said);
      } catch (error) {
        emit(gate.end(false));
        if (gate.said) return finish('model', gate.said);
        if (isQuotaError(error)) {
          await ledger(env, (b) => b.exhausted());
          quota = { ...quota, voice: false };
        }
      }
    }

    // A tired line costs the visitor nothing.
    if (taken?.ok) quota = (await ledger(env, (b) => b.refundVoice(who))) ?? quota;
    const tired = byId('tired');
    send({ t: 'text', v: tired.text });
    send({ t: 'done', source: 'tired', quota, clip: tired.clip });
  });
}

async function chat(req: Request, env: Env): Promise<Response> {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const persona = body?.persona;
  if (persona === 'aayush') return aayush(req, env, body!);
  if (persona !== undefined && persona !== 'guide') return json({ error: 'bad-request' }, 400);
  return guide(req, env, body);
}

/** The visit id comes in a header, never in the address, so no log of addresses holds it. */
async function quota(req: Request, env: Env): Promise<Response> {
  const visit = req.headers.get('x-visit') ?? '';
  if (!VISIT.test(visit)) return json({ error: 'bad-request' }, 400);
  return json((await ledger(env, (b) => b.quota(visit, ipOf(req)))) ?? NO_VOICE);
}

type Audio = { res: Response } | { failed: 'quota' | 'other' };

async function synthesise(env: Env, text: string): Promise<Audio> {
  try {
    const res = (await env.AI.run(TTS_MODEL, { text, speaker: TTS_SPEAKER, encoding: 'mp3' }, { returnRawResponse: true })) as Response;
    if (res.ok && res.body) return { res: new Response(res.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' } }) };
    return { failed: isQuotaError(await res.text().catch(() => '')) ? 'quota' : 'other' };
  } catch (error) {
    return { failed: isQuotaError(error) ? 'quota' : 'other' };
  }
}

const refuse = (error: SpeakRefused['error'], status: number) => json({ error } satisfies SpeakRefused, status);

/** The AI Aayush speaks only what /api/chat just signed for this visit. */
async function speakAayush(req: Request, env: Env, body: Record<string, unknown>): Promise<Response> {
  const { visit, say } = body;
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > MAX_SPOKEN_CHARS || typeof visit !== 'string' || !VISIT.test(visit) || typeof say !== 'string' || say.length > 200)
    return refuse('bad-request', 400);
  if (!(await allowed(env.TTS_LIMIT, req))) return refuse('limit', 429);
  const neurons = speechNeurons(text);
  const verdict = await ledger(env, async (b) => ({ no: await b.takeSpeech({ ip: ipOf(req) }, neurons, { visit, text, say }) }));
  if (!verdict) return refuse('voice-unavailable', 503);
  if (verdict.no) return refuse(verdict.no, verdict.no === 'bad-request' ? 400 : 429);
  const audio = await synthesise(env, text);
  if ('res' in audio) return audio.res;
  await ledger(env, (b) => b.refundSpeech(neurons, false));
  if (audio.failed === 'other') return refuse('voice-unavailable', 503);
  await ledger(env, (b) => b.exhausted());
  return refuse('budget', 429);
}

async function tts(req: Request, env: Env): Promise<Response> {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body && ('visit' in body || 'say' in body)) return speakAayush(req, env, body);
  // The robot: { text } alone, the same answers as before, now inside its own share of the day.
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > MAX_SPOKEN) return json({ error: 'bad-request' }, 400);
  if (!(await allowed(env.TTS_LIMIT, req))) return json({ error: 'rate-limited' }, 429);
  const neurons = speechNeurons(text);
  const verdict = await ledger(env, async (b) => ({ no: await b.takeSpeech({ ip: ipOf(req) }, neurons) }));
  if (verdict?.no) return verdict.no === 'limit' ? json({ error: 'rate-limited' }, 429) : json({ error: 'voice-unavailable' }, 503);
  const audio = await synthesise(env, text);
  if ('res' in audio) return audio.res;
  if (verdict) await ledger(env, (b) => b.refundSpeech(neurons, true));
  if (audio.failed === 'quota') await ledger(env, (b) => b.exhausted());
  return json({ error: 'voice-unavailable' }, 503);
}

export const handler = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/videos/') && env.ASSETS) return serveRange(req, env.ASSETS);
    if (!pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(req) : json({ error: 'not-found' }, 404);
    if (pathname === '/api/health' && req.method === 'GET') return json({ ok: true, chat: CHAT_MODEL, voice: `${TTS_MODEL}:${TTS_SPEAKER}` });
    if (pathname === '/api/quota' && req.method === 'GET') return sameOrigin(req) ? quota(req, env) : json({ error: 'forbidden' }, 403);
    if (req.method !== 'POST') return json({ error: 'not-found' }, 404);
    if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
    if (pathname === '/api/chat') return chat(req, env);
    if (pathname === '/api/tts') return tts(req, env);
    return json({ error: 'not-found' }, 404);
  },
};
