// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const param = () => ({
  value: 1,
  setTargetAtTime: vi.fn(function (this: { value: number }, v: number) {
    this.value = v;
  }),
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});
const started: unknown[] = [];
const gains: { gain: ReturnType<typeof param> }[] = [];
let contexts = 0;

function node(): Record<string, unknown> {
  const n: Record<string, unknown> = {
    connect: (to: unknown) => to,
    disconnect: vi.fn(),
    start: () => started.push(n),
    stop: vi.fn(),
    getByteTimeDomainData: vi.fn(),
    fftSize: 256,
  };
  for (const key of [
    "gain",
    "frequency",
    "Q",
    "threshold",
    "ratio",
    "delayTime",
    "playbackRate",
    "pan",
  ])
    n[key] = param();
  return n;
}

class FakeContext {
  state = "running";
  currentTime = 0;
  sampleRate = 100;
  destination = node();
  constructor() {
    contexts++;
  }
  createGain() {
    const g = node();
    gains.push(g as never);
    return g;
  }
  createBiquadFilter = node;
  createWaveShaper = node;
  createDelay = node;
  createOscillator = node;
  createConvolver = node;
  createDynamicsCompressor = node;
  createAnalyser = node;
  createStereoPanner = node;
  createBufferSource = node;
  createBuffer = (_c: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
  decodeAudioData = () => Promise.resolve({ duration: 0.01 });
  resume = () => Promise.resolve();
  suspend = () => Promise.resolve();
}

const fetchMock = vi.fn(() =>
  Promise.resolve({
    ok: true,
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  }),
);

interface Opts {
  host?: string;
  videoId?: string;
  events: { onReady(): void; onError(e: { data: number }): void };
}
const players: { opts: Opts; calls: string[]; volume: number }[] = [];
let apiMode: "ok" | "fail" = "ok";
async function fresh() {
  vi.resetModules();
  const yt = await import("../../src/world2/audio/youtube.ts");
  yt.setYoutubeLoader(async () => {
    if (apiMode === "fail") throw new Error("blocked");
    return {
      Player: class {
        rec = { opts: {} as unknown as Opts, calls: [] as string[], volume: 0 };
        constructor(_el: unknown, o: Record<string, unknown>) {
          const opts = o as unknown as Opts;
          this.rec.opts = opts;
          players.push(this.rec);
          queueMicrotask(() => opts.events.onReady());
        }
        playVideo() {
          this.rec.calls.push("play");
        }
        pauseVideo() {
          this.rec.calls.push("pause");
        }
        setVolume(v: number) {
          this.rec.volume = v;
        }
        mute() {
          this.rec.calls.push("mute");
        }
        unMute() {
          this.rec.calls.push("unmute");
        }
        destroy() {
          this.rec.calls.push("destroy");
        }
      },
    };
  });
  const mod = await import("../../src/world2/audio/index.ts");
  return { ...mod, yt };
}
function mountHost(yt: { attachSongHost(el: HTMLElement | null): void }) {
  yt.attachSongHost(document.createElement("div"));
}

beforeEach(() => {
  started.length = 0;
  gains.length = 0;
  contexts = 0;
  fetchMock.mockClear();
  players.length = 0;
  apiMode = "ok";
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("world2 audio", () => {
  it("creates, fetches and plays nothing before unlock", async () => {
    const { audio } = await fresh();
    audio.area("gate");
    audio.score("valley");
    audio.sfx("step");
    audio.sfx("ui-tick");
    await audio.narrate("c1-01");
    expect(contexts).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(started).toHaveLength(0);
  });

  it("mute takes the master bus, which every other bus feeds, to zero and starts nothing new", async () => {
    const { audio } = await fresh();
    audio.unlock();
    const master = gains[0]!;
    audio.setMuted(true);
    expect(master.gain.value).toBe(0);
    const before = started.length;
    audio.area("chautara");
    audio.score("pipal");
    audio.sfx("ui-tick");
    await audio.narrate("c4-01");
    expect(started).toHaveLength(before);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("remembers mute under the header switch key", async () => {
    const { audio } = await fresh();
    audio.setMuted(true);
    expect(localStorage.getItem("fa-sound")).toBe("off");
    expect((await fresh()).audio.muted).toBe(true);
  });

  it("the song waits for a gesture and loads nothing from YouTube far away", async () => {
    const { audio, chautaraSong, yt } = await fresh();
    chautaraSong(1);
    expect(contexts).toBe(0);
    expect(yt.songCard.getState().shown).toBe(false);
    audio.unlock();
    chautaraSong(0);
    expect(yt.songCard.getState().shown).toBe(false);
    expect(players).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("near the chautara the card shows, the embed plays, and our own loop stays quiet", async () => {
    const { audio, chautaraSong, yt } = await fresh();
    audio.unlock();
    chautaraSong(1);
    expect(yt.songCard.getState().shown).toBe(true);
    mountHost(yt);
    await vi.waitFor(() => expect(players).toHaveLength(1));
    await vi.waitFor(() => expect(players[0]!.calls).toContain("play"));
    expect(players[0]!.opts.host).toBe("https://www.youtube-nocookie.com");
    expect(players[0]!.opts.videoId).toBe("F7-8qRgs2Bc");
    expect(players[0]!.volume).toBe(100);
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("resham-firiri"),
    );
  });

  it("fades with distance, pauses on leaving, on Sound off and when the tab hides", async () => {
    const { audio, chautaraSong, yt } = await fresh();
    audio.unlock();
    chautaraSong(1);
    mountHost(yt);
    await vi.waitFor(() => expect(players[0]?.calls).toContain("play"));
    chautaraSong(0.5);
    expect(players[0]!.volume).toBe(50);
    audio.setMuted(true);
    expect(players[0]!.calls.at(-1)).toBe("pause");
    audio.setMuted(false);
    expect(players[0]!.calls.at(-1)).toBe("play");
    yt.pauseSong(true);
    expect(players[0]!.calls.at(-1)).toBe("pause");
    yt.pauseSong(false);
    expect(players[0]!.calls.at(-1)).toBe("play");
    chautaraSong(0);
    expect(players[0]!.calls.at(-1)).toBe("pause");
    expect(yt.songCard.getState().shown).toBe(false);
  });

  it("pauses while the big map covers the card, and plays again after", async () => {
    const { audio, chautaraSong, yt } = await fresh();
    audio.unlock();
    chautaraSong(1);
    mountHost(yt);
    await vi.waitFor(() => expect(players[0]?.calls).toContain("play"));
    yt.coverSong(true);
    expect(players[0]!.calls.at(-1)).toBe("pause");
    chautaraSong(0.5);
    expect(players[0]!.calls.at(-1)).toBe("pause");
    yt.coverSong(false);
    expect(players[0]!.calls.at(-1)).toBe("play");
  });

  it("the card mute and close buttons work, and closing lasts until the visitor leaves", async () => {
    const { audio, chautaraSong, yt } = await fresh();
    audio.unlock();
    chautaraSong(1);
    mountHost(yt);
    await vi.waitFor(() => expect(players[0]?.calls).toContain("play"));
    yt.muteSong(true);
    expect(players[0]!.calls).toContain("mute");
    yt.closeSong();
    expect(players[0]!.calls).toContain("destroy");
    expect(yt.songCard.getState().shown).toBe(false);
    chautaraSong(0.8);
    expect(yt.songCard.getState().shown).toBe(false);
    chautaraSong(0);
    chautaraSong(1);
    expect(yt.songCard.getState().shown).toBe(true);
  });

  it("falls back to Resham Firiri when the embed is blocked or errors", async () => {
    apiMode = "fail";
    const a = await fresh();
    a.audio.unlock();
    a.chautaraSong(1);
    mountHost(a.yt);
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("music/resham-firiri.mp3"),
      ),
    );
    expect(a.yt.songCard.getState().status).toBe("failed");
    expect(a.yt.songCard.getState().shown).toBe(false);
    apiMode = "ok";
    fetchMock.mockClear();
    const b = await fresh();
    b.audio.unlock();
    b.chautaraSong(1);
    mountHost(b.yt);
    await vi.waitFor(() => expect(players).toHaveLength(1));
    players[0]!.opts.events.onError({ data: 150 });
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("music/resham-firiri.mp3"),
      ),
    );
  });

  it("the score steps back while the song plays and returns on leaving", async () => {
    const { audio, chautaraSong, LEVELS } = await fresh();
    audio.unlock();
    const music = gains.find((g) => g.gain.value === LEVELS.music)!;
    chautaraSong(1);
    expect(music.gain.value).toBe(0);
    chautaraSong(0);
    expect(music.gain.value).toBe(LEVELS.music);
  });

  it('narrate("") stops the line that is playing', async () => {
    const { audio, isNarrating } = await fresh();
    audio.unlock();
    const line = audio.narrate("c1-01");
    await vi.waitFor(() => expect(isNarrating()).toBe(true));
    await audio.narrate("");
    await line;
    expect(isNarrating()).toBe(false);
  });

  it("a skipped line that is still loading never starts", async () => {
    const { audio, isNarrating } = await fresh();
    audio.unlock();
    const line = audio.narrate("c1-02");
    void audio.narrate("");
    await line;
    expect(isNarrating()).toBe(false);
  });
});
