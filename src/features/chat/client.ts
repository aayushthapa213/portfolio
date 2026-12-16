/** Talks to /api/chat. If there is no brain to reach (offline, static preview, an error), the matcher answers here. */
import { isGoPlace, matchIntent, TIRED, type GoPlace } from './intents.ts';

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

interface Handlers {
  onText(soFar: string): void;
  onGo(place: GoPlace): void;
}

export async function ask(
  message: string,
  history: readonly Turn[],
  at: string | null,
  { onText, onGo }: Handlers,
  signal?: AbortSignal,
): Promise<string> {
  let text = '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message, history: history.slice(-8), at }),
      signal,
    });
    if (!res.ok || !res.body || !res.headers.get('content-type')?.startsWith('text/event-stream')) throw new Error(`chat ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let end: number;
      while ((end = buf.indexOf('\n\n')) >= 0) {
        const line = buf.slice(0, end);
        buf = buf.slice(end + 2);
        if (!line.startsWith('data:')) continue;
        const e = JSON.parse(line.slice(5)) as { t: string; v?: string; place?: unknown };
        if (e.t === 'text' && e.v) onText((text += e.v));
        else if (e.t === 'go' && isGoPlace(e.place)) onGo(e.place);
      }
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  if (text.trim()) return text.trim();
  const hit = matchIntent(message, at);
  text = hit?.reply ?? TIRED;
  onText(text);
  if (hit?.go) onGo(hit.go);
  return text;
}
