/**
 * The robot's brain: /api/chat (server-sent events), /api/tts (mp3) and /api/health. Everything else is the static site.
 * Nothing is stored and nothing about a conversation is logged.
 */
import { matchIntent, TIRED } from '../src/features/chat/intents.ts';
import { systemPrompt } from './prompt.ts';
import { markerFilter } from './stream.ts';

interface Limiter {
  limit(o: { key: string }): Promise<{ success: boolean }>;
}
export interface Env {
  AI: { run(model: string, input: Record<string, unknown>, options?: Record<string, unknown>): Promise<unknown> };
  ASSETS?: { fetch(req: Request): Promise<Response> };
  CHAT_LIMIT?: Limiter;
  TTS_LIMIT?: Limiter;
}

export const CHAT_MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
export const TTS_MODEL = '@cf/deepgram/aura-1';
/** Male: median pitch of its output measured at 137 Hz. Do not change without listening. */
export const TTS_SPEAKER = 'arcas';

const MAX_MESSAGE = 300;
const MAX_HISTORY = 8;
const MAX_SPOKEN = 320;
const MODEL_TIMEOUT_MS = 12_000;

type Turn = { role: 'user' | 'assistant'; content: string };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** Browsers say where a request comes from. Other sites may not spend this account's quota. */
function sameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = req.headers.get('origin');
  return !origin || origin === new URL(req.url).origin;
}

async function allowed(limiter: Limiter | undefined, req: Request): Promise<boolean> {
  if (!limiter) return true;
  return (await limiter.limit({ key: req.headers.get('cf-connecting-ip') ?? 'local' })).success;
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

function sse(run: (send: (e: Event) => void) => Promise<void>): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: Event) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          /* the visitor left */
        }
      };
      await run(send);
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Text deltas out of a Workers AI event stream. */
async function* deltas(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    buf += done ? dec.decode() + '\n' : dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try {
        const chunk = JSON.parse(data) as { response?: unknown; choices?: { delta?: { content?: unknown } }[] };
        const text = chunk.response ?? chunk.choices?.[0]?.delta?.content;
        if (typeof text === 'string' || typeof text === 'number') yield String(text);
      } catch {
        /* a partial or unknown event */
      }
    }
    if (done) return;
  }
}

async function chat(req: Request, env: Env): Promise<Response> {
  const input = parseChat(await req.json().catch(() => null));
  if (!input) return json({ error: 'bad-request' }, 400);

  const hit = matchIntent(input.message, input.at);
  if (hit) {
    return sse(async (send) => {
      send({ t: 'text', v: hit.reply });
      if (hit.go) send({ t: 'go', place: hit.go });
      send({ t: 'done', source: 'matcher', clip: hit.id });
    });
  }

  const ok = await allowed(env.CHAT_LIMIT, req);
  return sse(async (send) => {
    let said = false;
    if (ok) {
      try {
        const result = await Promise.race([
          env.AI.run(CHAT_MODEL, {
            messages: [{ role: 'system', content: systemPrompt(input.at) }, ...input.history, { role: 'user', content: input.message }],
            stream: true,
            max_tokens: 120,
            temperature: 0.3,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), MODEL_TIMEOUT_MS)),
        ]);
        const filter = markerFilter();
        for await (const delta of deltas(result as ReadableStream<Uint8Array>)) {
          const v = filter.push(delta);
          if (v) {
            said = true;
            send({ t: 'text', v });
          }
        }
        const tail = filter.end();
        if (tail.text.trim()) {
          said = true;
          send({ t: 'text', v: tail.text });
        }
        if (tail.place) send({ t: 'go', place: tail.place });
        if (said) return send({ t: 'done', source: 'model' });
      } catch {
        if (said) return send({ t: 'done', source: 'model' });
      }
    }
    send({ t: 'text', v: TIRED });
    send({ t: 'done', source: 'tired', clip: 'tired' });
  });
}

async function tts(req: Request, env: Env): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > MAX_SPOKEN) return json({ error: 'bad-request' }, 400);
  if (!(await allowed(env.TTS_LIMIT, req))) return json({ error: 'rate-limited' }, 429);
  try {
    const res = (await env.AI.run(TTS_MODEL, { text, speaker: TTS_SPEAKER, encoding: 'mp3' }, { returnRawResponse: true })) as Response;
    if (!res.ok || !res.body) return json({ error: 'voice-unavailable' }, 503);
    return new Response(res.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' } });
  } catch {
    return json({ error: 'voice-unavailable' }, 503);
  }
}

export const handler = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(req) : json({ error: 'not-found' }, 404);
    if (pathname === '/api/health' && req.method === 'GET') return json({ ok: true, chat: CHAT_MODEL, voice: `${TTS_MODEL}:${TTS_SPEAKER}` });
    if (req.method !== 'POST') return json({ error: 'not-found' }, 404);
    if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
    if (pathname === '/api/chat') return chat(req, env);
    if (pathname === '/api/tts') return tts(req, env);
    return json({ error: 'not-found' }, 404);
  },
};
