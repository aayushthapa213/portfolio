import { isGoPlace, type GoPlace } from '../src/features/chat/intents.ts';

/**
 * Splits streamed model text into visible text and the goTo marker. Text from a "[" onwards is held back until it is
 * clear whether it is a marker, so a visitor never sees (or hears) half of one. Unknown ids are dropped.
 */
export function markerFilter() {
  let held = '';
  let place: GoPlace | null = null;
  const take = (final: boolean): string => {
    let out = '';
    for (;;) {
      const open = held.indexOf('[');
      if (open < 0) {
        out += held;
        held = '';
        return out;
      }
      out += held.slice(0, open);
      held = held.slice(open);
      const close = held.indexOf(']');
      if (close < 0) {
        if (final) held = '';
        else if (held.length > 80) {
          out += held;
          held = '';
        }
        return out;
      }
      let end = close + 1;
      if (held[end] === ']') end++;
      else if (!final && end === held.length && held.startsWith('[[')) return out; // the second "]" may still come
      const marker = held.slice(0, end);
      // Models sometimes write [[projects]] without the tool name; double brackets alone are enough to mean a marker.
      const m = /^(?:\[\[\s*(?:goTo\s*[:(]\s*)?|\[\s*goTo\s*[:(]\s*)["']?([a-z:-]+)["']?\s*\)?\s*\]+$/i.exec(marker);
      if (m) {
        const id = m[1]!.toLowerCase();
        if (!place && isGoPlace(id)) place = id;
      } else out += marker;
      held = held.slice(end);
    }
  };
  return {
    push(delta: string): string {
      held += delta;
      return take(false);
    },
    end(): { text: string; place: GoPlace | null } {
      const text = take(true);
      return { text, place };
    },
  };
}

export function sse<E>(run: (send: (e: E) => void) => Promise<void>): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: E) => {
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

/** A model stream that sends nothing for this long is ended. */
export const STREAM_IDLE_MS = 8_000;
/** And any stream is ended this long after it starts, however steadily it trickles. The page has given up by then. */
export const STREAM_MAX_MS = 20_000;

/** What one model stream showed it used. `ended` is true only for a stream that reached its own end marker. */
export interface Meter {
  ended: boolean;
  promptTokens?: number;
  completionTokens?: number;
  chars: number;
  pieces: number;
}
export const newMeter = (): Meter => ({ ended: false, chars: 0, pieces: 0 });

/** reader.read(), but a silent stream is cancelled and throws. */
async function readWithin(reader: ReadableStreamDefaultReader<Uint8Array>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('stream idle')), ms);
      }),
    ]);
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Text deltas out of a Workers AI event stream. */
export async function* deltas(stream: ReadableStream<Uint8Array>, meter: Meter = newMeter()): AsyncGenerator<string> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const end = Date.now() + STREAM_MAX_MS;
  for (;;) {
    const { done, value } = await readWithin(reader, Math.max(0, Math.min(STREAM_IDLE_MS, end - Date.now())));
    buf += done ? dec.decode() + '\n' : dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') {
        meter.ended = true;
        return;
      }
      let text: unknown;
      try {
        const chunk = JSON.parse(data) as {
          response?: unknown;
          choices?: { delta?: { content?: unknown } }[];
          usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
        };
        text = chunk.response ?? chunk.choices?.[0]?.delta?.content;
        const { prompt_tokens: i, completion_tokens: o } = chunk.usage ?? {};
        // Every chunk carries its own share ("0 in, 1 out") and one near the end carries the total: keep the largest.
        if (typeof i === 'number') meter.promptTokens = Math.max(meter.promptTokens ?? 0, i);
        if (typeof o === 'number') meter.completionTokens = Math.max(meter.completionTokens ?? 0, o);
      } catch {
        /* a partial or unknown event */
      }
      if (typeof text === 'string' || typeof text === 'number') {
        const piece = String(text);
        if (piece) {
          meter.chars += piece.length;
          meter.pieces++;
        }
        yield piece;
      }
    }
    if (done) return;
  }
}

/** The account's daily free allowance is gone (error 4006). Capacity and other errors do not count. */
export const isQuotaError = (message: unknown): boolean => /\b4006\b|daily free allocation|used up your.{0,40}neurons/i.test(String(message));
