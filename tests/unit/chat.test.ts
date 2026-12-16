// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask } from '../../src/features/chat/client.ts';
import { FIXED_LINES, TIRED } from '../../src/features/chat/intents.ts';
import { LISTEN_MS, listen } from '../../src/features/chat/listen.ts';
import { forgetHistory, loadHistory, saveHistory } from '../../src/features/chat/memory.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

const stream = (events: unknown[]) =>
  new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });

describe('chat client', () => {
  it('streams text and passes on an allow-listed place', async () => {
    vi.stubGlobal('fetch', async () => stream([{ t: 'text', v: 'This ' }, { t: 'text', v: 'way.' }, { t: 'go', place: 'projects' }, { t: 'done' }]));
    const seen: string[] = [];
    const go: string[] = [];
    const reply = await ask('show me around his work', [], null, { onText: (t) => seen.push(t), onGo: (p) => go.push(p) });
    expect(reply).toBe('This way.');
    expect(seen).toEqual(['This ', 'This way.']);
    expect(go).toEqual(['projects']);
  });
  it('ignores a place that is not allow-listed', async () => {
    vi.stubGlobal('fetch', async () => stream([{ t: 'text', v: 'Ok' }, { t: 'go', place: 'admin' }]));
    const onGo = vi.fn();
    await ask('x', [], null, { onText() {}, onGo });
    expect(onGo).not.toHaveBeenCalled();
  });
  it('still navigates with no network at all', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('offline')));
    const onGo = vi.fn();
    const reply = await ask('take me to the museum', [], null, { onText() {}, onGo });
    expect(reply).toBe(FIXED_LINES['go-projects']);
    expect(onGo).toHaveBeenCalledWith('projects');
  });
  it('says it is tired when the server is a static site', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
    expect(await ask('tell me about him', [], null, { onText() {}, onGo() {} })).toBe(TIRED);
  });
});

describe('device memory', () => {
  beforeEach(() => localStorage.clear());
  it('keeps the last four turns and forgets on request', () => {
    saveHistory([...Array(12)].map((_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }) as const));
    expect(loadHistory().map((t) => t.content)).toEqual(['m4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11']);
    forgetHistory();
    expect(loadHistory()).toEqual([]);
  });
  it('survives junk in storage', () => {
    localStorage.setItem('aj:chat', '{oops');
    expect(loadHistory()).toEqual([]);
  });
});

describe('tap to talk', () => {
  class Fake {
    static last: Fake;
    lang = '';
    interimResults = false;
    continuous = true;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() {
      Fake.last = this;
    }
    start() {}
    stop = vi.fn(() => this.onend?.());
    abort = vi.fn();
  }
  beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', Fake));

  it('listens in en-IN and stops by itself after 10 seconds', () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    listen({ onHeard() {}, onDone });
    expect(Fake.last.lang).toBe('en-IN');
    Fake.last.onresult?.({ results: [[{ transcript: 'show me the projects' }]] });
    vi.advanceTimersByTime(LISTEN_MS);
    expect(Fake.last.stop).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledExactlyOnceWith('show me the projects', null);
  });
  it('reports a blocked mic', () => {
    const onDone = vi.fn();
    listen({ onHeard() {}, onDone });
    Fake.last.onerror?.({ error: 'not-allowed' });
    Fake.last.onend?.();
    expect(onDone).toHaveBeenCalledWith('', 'blocked');
  });
  it('sends nothing when cancelled', () => {
    const onDone = vi.fn();
    const ear = listen({ onHeard() {}, onDone });
    Fake.last.onresult?.({ results: [[{ transcript: 'half a sen' }]] });
    ear.cancel();
    expect(onDone).toHaveBeenCalledExactlyOnceWith('', null);
  });
});

describe('how a reply is heard', () => {
  function fakeAudio() {
    const started = vi.fn();
    class Ctx {
      state = 'running';
      destination = {};
      resume = async () => {};
      decodeAudioData = async () => ({});
      createAnalyser = () => ({ fftSize: 0, connect() {}, disconnect() {}, getByteTimeDomainData() {} });
      createBufferSource = () => {
        const node = {
          buffer: null,
          onended: null as (() => void) | null,
          connect() {},
          disconnect() {},
          stop() {},
          start() {
            started();
            queueMicrotask(() => node.onended?.());
          },
        };
        return node;
      };
    }
    vi.stubGlobal('AudioContext', Ctx);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    return started;
  }
  const audio = () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'audio/mpeg' } });
  const speak = async (text: string) => {
    const voice = await import('../../src/features/chat/voice.ts');
    voice.unlockVoice();
    await new Promise<void>((done) => voice.speakReply(text, done));
  };

  it('plays the pre-rendered clip for a fixed line, without calling the server voice', async () => {
    const started = fakeAudio();
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (urls.push(url), audio()));
    await speak(FIXED_LINES.tired!);
    expect(urls).toEqual(['/audio/aj/tired.mp3']);
    expect(started).toHaveBeenCalledOnce();
  });
  it('finds the clip when the model writes a straight apostrophe', async () => {
    fakeAudio();
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (urls.push(url), audio()));
    await speak("I don't know that yet.");
    expect(urls).toEqual(['/audio/aj/unknown.mp3']);
  });
  it('asks the server voice for anything else', async () => {
    const started = fakeAudio();
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (urls.push(url), audio()));
    await speak('He builds web apps with React.');
    expect(urls).toEqual(['/api/tts']);
    expect(started).toHaveBeenCalledOnce();
  });
  it('falls back to a male browser voice when the quota is out', async () => {
    fakeAudio();
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }));
    const spoken: string[] = [];
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
    vi.stubGlobal('speechSynthesis', {
      cancel() {},
      getVoices: () => [{ name: 'Microsoft David', lang: 'en-US' }],
      speak(u: { text: string; onend?: () => void }) {
        spoken.push(u.text);
        queueMicrotask(() => u.onend?.());
      },
    });
    await speak('He plays chess.');
    expect(spoken).toEqual(['He plays chess.']);
  });
  it('stays silent with neither: captions only, never a default voice', async () => {
    fakeAudio();
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }));
    const spoke = vi.fn();
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
    vi.stubGlobal('speechSynthesis', { cancel() {}, getVoices: () => [{ name: 'English United States', lang: 'en_US' }], speak: spoke });
    await speak('He plays chess.');
    expect(spoke).not.toHaveBeenCalled();
  });
});
