/** Talks to the worker (contract.ts). Anything that goes wrong falls back to the local answers, so a visitor is never stuck. */
import { type AskEvent, type AskRequest, type Quota, type SpeakRefused } from './contract.ts';
import { mockAsk, mockQuotaFor } from './offline.ts';

/** As the server sends them, except that after a broken stream the quota may be unknown: the page keeps the last one. */
export type PageEvent = Exclude<AskEvent, { t: 'done' }> | (Omit<Extract<AskEvent, { t: 'done' }>, 'quota'> & { quota: Quota | null });

export interface AskResult {
  /** The brain could not be reached, so the local notes answered. */
  offline: boolean;
}

/** Parses a server-sent-event body into AskEvents as they arrive. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AskEvent> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let end: number;
    while ((end = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, end);
      buf = buf.slice(end + 2);
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data:')) continue;
        try {
          yield JSON.parse(line.slice(5)) as AskEvent;
        } catch {
          /* a broken line is skipped */
        }
      }
    }
  }
}

export async function ask(req: AskRequest, onEvent: (e: PageEvent) => void, signal: AbortSignal): Promise<AskResult> {
  let sawDone = false;
  let got = false;
  try {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal });
    if (!res.ok || !res.body || !res.headers.get('content-type')?.startsWith('text/event-stream')) throw new Error(`chat ${res.status}`);
    for await (const e of readEvents(res.body)) {
      got = true;
      if (e.t === 'done') sawDone = true;
      onEvent(e);
    }
    if (sawDone) return { offline: false };
  } catch (error) {
    if (signal.aborted) throw error;
    // Half an answer cannot be taken back: say what came and stop. Nothing came: answer locally.
    if (got) {
      onEvent({ t: 'done', source: 'tired', quota: await quota(req.visit, signal) });
      return { offline: false };
    }
  }
  for await (const e of mockAsk(req)) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    onEvent(e);
  }
  return { offline: true };
}

/** null when the server cannot say (no worker, no Durable Object): the page then works as if voice is unavailable. */
export async function quota(visit: string, signal?: AbortSignal): Promise<Quota | null> {
  try {
    const res = await fetch('/api/quota', { headers: { 'x-visit': visit }, signal });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
    const q = (await res.json()) as Partial<Quota>;
    return typeof q.spokenLeft === 'number' && typeof q.voice === 'boolean' ? { spokenLeft: q.spokenLeft, voice: q.voice } : null;
  } catch {
    return null;
  }
}
export const fallbackQuota = mockQuotaFor;

export type SpeechAudio = { ok: true; audio: ArrayBuffer } | { ok: false; why: SpeakRefused['error'] | 'network' };

/** Single-use `say` from a 'done' event; only for a voice question. */
export async function tts(text: string, visit: string, say: string, signal: AbortSignal): Promise<SpeechAudio> {
  try {
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, visit, say }), signal });
    if (res.ok && res.headers.get('content-type')?.startsWith('audio/')) return { ok: true, audio: await res.arrayBuffer() };
    const why = ((await res.json().catch(() => null)) as SpeakRefused | null)?.error ?? 'voice-unavailable';
    return { ok: false, why };
  } catch {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    return { ok: false, why: 'network' };
  }
}

/** A recorded clip by id (/audio/me/<id>.mp3), or null when the file is not there yet. */
export async function clip(id: string, signal: AbortSignal): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}audio/me/${id}.mp3`, { signal });
    return res.ok && res.headers.get('content-type')?.startsWith('audio/') ? await res.arrayBuffer() : null;
  } catch {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    return null;
  }
}
