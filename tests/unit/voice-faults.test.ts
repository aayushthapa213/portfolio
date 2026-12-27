// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask } from '../../src/features/interview/client.ts';
import type { AskRequest } from '../../src/features/interview/contract.ts';
import { createListener, TURN_LIMIT_MS, type ListenHandlers } from '../../src/features/interview/listener.ts';
import { NOTICES } from '../../src/features/interview/notices.ts';
import { AUDIO_LIMIT_MS, createSession, type Deps } from '../../src/features/interview/session.ts';
import { createSpeaker } from '../../src/features/interview/speaker.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe('a sound that was stopped while it decoded', () => {
  function audio() {
    const decoded: (() => void)[] = [];
    const started = vi.fn();
    vi.stubGlobal(
      'AudioContext',
      class {
        currentTime = 0;
        destination = {};
        decodeAudioData = () => new Promise((r) => decoded.push(() => r({ duration: 1, sampleRate: 100, getChannelData: () => new Float32Array(100) })));
        createBufferSource = () => ({ connect() {}, disconnect() {}, start: started, stop() {}, onended: null });
        createAnalyser = () => ({ connect() {}, fftSize: 0 });
        close = async () => {};
      },
    );
    return { decoded, started };
  }
  const bytes = () => new ArrayBuffer(8);

  it.each(['stop', 'destroy'] as const)('%s(): it never starts', async (how) => {
    const a = audio();
    const speaker = createSpeaker();
    const playing = speaker.play(bytes());
    speaker[how]();
    a.decoded[0]!();
    expect(await playing).toBeNull();
    expect(a.started).not.toHaveBeenCalled();
  });

  it('a newer play(): only the newer one starts', async () => {
    const a = audio();
    const speaker = createSpeaker();
    const first = speaker.play(bytes());
    const second = speaker.play(bytes());
    a.decoded[1]!();
    a.decoded[0]!();
    expect(await first).toBeNull();
    expect(await second).not.toBeNull();
    expect(a.started).toHaveBeenCalledTimes(1);
  });
});

/** The session with stand-ins; `say` is what the microphone heard. */
function machine(over: Partial<Deps> = {}) {
  let heard: ListenHandlers | null = null;
  const listens = vi.fn((h: ListenHandlers) => void (heard = h));
  const deps: Deps = {
    ask: vi.fn<Deps['ask']>(async (_req, on) => {
      on({ t: 'text', v: 'Hello there.' });
      on({ t: 'done', source: 'model', quota: { spokenLeft: 3, voice: true }, say: 'once' });
      return { offline: false };
    }),
    quota: async () => ({ spokenLeft: 4, voice: true }),
    tts: vi.fn(async () => ({ ok: false as const, why: 'voice-unavailable' as const })),
    clip: async () => null,
    listener: { start: listens, stop: () => {}, level: () => 0 },
    speaker: { unlock: () => {}, play: async () => null, stop: () => {}, level: () => 0, destroy: () => {} },
    canListen: () => true,
    reduced: true,
    storage: sessionStorage,
    ...over,
  };
  const session = createSession(deps);
  return { session, deps, listens, say: (t: string) => heard!.onEnd(t), s: () => session.store.getState() };
}

describe('a stream that breaks half way, with the quota unknown', () => {
  const broken = () =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode('data: {"t":"text","v":"Half an"}\n\n'));
        },
        pull(c) {
          c.error(new Error('gone'));
        },
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    );

  it('the client says it does not know, not zero', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/chat' ? broken() : new Response('', { status: 503 }))));
    const events: unknown[] = [];
    await ask({ visit: 'visit-0001', message: 'hi', history: [], persona: 'aayush', via: 'voice' } as AskRequest, (e) => events.push(e), new AbortController().signal);
    expect(events.at(-1)).toEqual({ t: 'done', source: 'tired', quota: null });
  });

  it('the page keeps the last count, says nothing about a budget and listens again', async () => {
    const m = machine({
      ask: async (_req, on) => {
        on({ t: 'text', v: 'Half an' });
        on({ t: 'done', source: 'tired', quota: null });
        return { offline: false };
      },
    });
    await m.session.init();
    m.session.toggleMic();
    m.say('who are you');
    await vi.waitFor(() => expect(m.listens).toHaveBeenCalledTimes(2));
    // "Listening" must not take the answer's place before a screen reader has read it
    expect(m.s()).toMatchObject({ spokenLeft: 4, voice: true, notice: null, announce: 'Half an' });
    expect(m.deps.tts).not.toHaveBeenCalled();
  });
});

describe('a clip or speech request that fails', () => {
  beforeEach(() => void vi.useFakeTimers());
  const never = () => new Promise<never>(() => {});
  const fails = async () => Promise.reject(new Error('boom'));
  const sound = async () => new ArrayBuffer(1);

  it.each([
    ['the clip hangs', { clip: never }],
    ['the speech request hangs', { tts: vi.fn(never) }],
    ['the clip throws', { clip: fails }],
    ['the player throws', { tts: vi.fn(async () => ({ ok: true as const, audio: await sound() })), speaker: { unlock: () => {}, play: fails, stop: () => {}, level: () => 0, destroy: () => {} } }],
  ] as [string, Partial<Deps>][])('a spoken answer, %s: captions, then it listens again', async (_name, over) => {
    const clipped = 'clip' in over;
    const m = machine(clipped ? { ...over, ask: async (_req, on) => {
      on({ t: 'text', v: 'Hello there.' });
      on({ t: 'done', source: 'answer', quota: { spokenLeft: 3, voice: true }, clip: 'hello' });
      return { offline: false };
    } } : over);
    await m.session.init();
    m.session.toggleMic();
    m.say('hello');
    await vi.advanceTimersByTimeAsync(AUDIO_LIMIT_MS + 1000);
    expect(m.listens).toHaveBeenCalledTimes(2);
    expect(m.s()).toMatchObject({ notice: null, voice: true, phase: 'asking', announce: 'Hello there.' });
    if (!clipped) expect(m.deps.tts).toHaveBeenCalledTimes(1);
  });

  it('gives up a request that hangs by aborting it', async () => {
    let signal!: AbortSignal;
    const m = machine({ clip: (_id, s) => ((signal = s), never()) });
    void m.session.showTopic('about');
    await vi.advanceTimersByTimeAsync(AUDIO_LIMIT_MS + 1);
    expect(signal.aborted).toBe(true);
  });

  it.each([['hangs', never], ['throws', fails]])('a topic line whose clip %s still shows its words and ends idle', async (_name, clip) => {
    const m = machine({ clip });
    void m.session.showTopic('about');
    await vi.advanceTimersByTimeAsync(AUDIO_LIMIT_MS + 2000);
    expect(m.s()).toMatchObject({ phase: 'idle', notice: null });
    expect(m.s().revealed).toBeGreaterThan(0);
    expect(m.s().announce).not.toBe('');
  });
});

describe('what a screen reader keeps in a voice session', () => {
  it('a topic line with no recording is not replaced by "Listening"', async () => {
    const m = machine();
    m.session.toggleMic();
    void m.session.showTopic('about');
    await vi.waitFor(() => expect(m.listens).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(m.s().announce).not.toMatch(/^(Listening|About me|)$/);
  });

  it('after an answer he did speak, "Listening" is announced as before', async () => {
    const m = machine({
      clip: async () => new ArrayBuffer(1),
      speaker: { unlock: () => {}, play: async () => ({ duration: 0, ended: Promise.resolve() }), stop: () => {}, level: () => 0, destroy: () => {} },
      ask: async (_req, on) => {
        on({ t: 'text', v: 'Hello there.' });
        on({ t: 'done', source: 'answer', quota: { spokenLeft: 3, voice: true }, clip: 'hello' });
        return { offline: false };
      },
    });
    m.session.toggleMic();
    m.say('hello');
    await vi.waitFor(() => expect(m.listens).toHaveBeenCalledTimes(2));
    expect(m.s().announce).toBe('Listening');
  });
});

describe('hearing', () => {
  function mic() {
    const made: { lang: string; r: Record<string, ((e?: unknown) => void) | null> }[] = [];
    vi.stubGlobal(
      'webkitSpeechRecognition',
      class {
        lang = '';
        onresult = null;
        onerror = null;
        onend = null;
        start() {
          made.push({ lang: this.lang, r: this as never });
        }
        abort() {}
      },
    );
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => Promise.reject(new DOMException('', 'NotReadableError')) } });
    const h = { onStart: vi.fn(), onInterim: vi.fn(), onEnd: vi.fn(), onProblem: vi.fn() };
    const listener = createListener();
    const error = (name: string) => {
      const { r } = made.at(-1)!;
      r.onerror?.({ error: name });
      r.onend?.();
    };
    const hear = (words: string) => made.at(-1)!.r.onresult?.({ results: [[{ transcript: words }]] });
    return { made, h, listener, error, hear, open: () => (listener.start(h), vi.waitFor(() => expect(h.onStart).toHaveBeenCalled())) };
  }

  it('a network error says speech is not available, without retrying', async () => {
    const m = mic();
    await m.open();
    m.error('network');
    expect(m.h.onProblem).toHaveBeenCalledExactlyOnceWith('unavailable');
    expect(m.h.onEnd).not.toHaveBeenCalled();
    expect(m.made).toHaveLength(1);
  });

  it('words already heard when the network fails are sent', async () => {
    const m = mic();
    await m.open();
    m.hear('what do you build');
    m.error('network');
    expect(m.h.onEnd).toHaveBeenCalledExactlyOnceWith('what do you build');
    expect(m.h.onProblem).not.toHaveBeenCalled();
  });

  it('an unsupported language is tried once more in en-US, then given up', async () => {
    const m = mic();
    await m.open();
    m.error('language-not-supported');
    expect(m.made.map((x) => x.lang)).toEqual(['en-IN', 'en-US']);
    m.error('language-not-supported');
    expect(m.h.onProblem).toHaveBeenCalledExactlyOnceWith('unavailable');
    expect(m.made).toHaveLength(2);
  });

  it('a turn ends after the hard limit even when words keep coming, and sends them', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearInterval', 'performance'] });
    const m = mic();
    await m.open();
    for (let t = 0; t < TURN_LIMIT_MS + 1000; t += 500) {
      m.hear('and another thing');
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(m.h.onEnd).toHaveBeenCalledExactlyOnceWith('and another thing');
  });

  it('time spent on the permission prompt does not count against the turn', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearInterval', 'performance'] });
    const m = mic();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((_, reject) => setTimeout(() => reject(new DOMException('', 'NotReadableError')), 13_000)) } });
    m.listener.start(m.h);
    await vi.advanceTimersByTimeAsync(13_500);
    expect(m.h.onStart).toHaveBeenCalled();
    expect(m.h.onEnd).not.toHaveBeenCalled();
    m.made.at(-1)!.r.onend?.(); // recognition gives up on silence: it is started again
    expect(m.made).toHaveLength(2);
    expect(m.h.onEnd).not.toHaveBeenCalled();
  });

  it('the page says so with its own notice', () => {
    expect(NOTICES['speech-unavailable'].title).toMatch(/not available/);
    const m = machine();
    m.session.toggleMic();
    m.listens.mock.calls[0]![0].onProblem('unavailable');
    expect(m.s()).toMatchObject({ notice: 'speech-unavailable', on: false, focusField: 1 });
  });
});
