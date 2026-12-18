/**
 * World2 sound: score, ambient beds, spot effects and the robot's narration. Levels and rules from
 * narration-sound.md section C. Nothing is created, fetched or heard before `unlock()`, which must be called inside
 * a tap or key handler. A missing or undecodable file is silence, never an error.
 */
import { robotStore } from '../../stores/robotStore.ts';
import type { AreaId, ScoreCue, WorldAudio } from '../contracts.ts';
import { buildVoiceChain } from './voiceChain.ts';
import { pauseSong, songCard, songNearYoutube } from './youtube.ts';

/** The same key as the header's sound switch, so one mute covers the site. */
const STORAGE_KEY = 'fa-sound';
const MUSIC_KEY = 'fa-music';
export const LEVELS = { music: 0.35, ambience: 0.5, sfx: 0.6, voice: 1 } as const;
export const DUCKED = { music: 0.12, ambience: 0.3 } as const;
/** The chautara's song, at its loudest and under narration. */
export const SONG = { level: 0.3, ducked: 0.09 } as const;

const BED_FOR: Record<AreaId, string> = {
  gate: 'gate',
  studio_lane: 'village',
  bazaar: 'village',
  workshop_yard: 'village',
  chautara: 'chautara',
  river_ghat: 'river',
  hill_view: 'hill',
  ping_ground: 'hill',
};

/** Spot effects with more than one recording pick a variant at random. */
const VARIANTS: Record<string, number> = { step: 4 };

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  music: GainNode;
  ambience: GainNode;
  sfx: GainNode;
  voice: GainNode;
  chain: AudioNode;
  analyser: AnalyserNode;
}

let graph: Graph | null = null;
let muted = read(STORAGE_KEY) === 'off';
let musicOn = read(MUSIC_KEY) !== 'off';
let wantedArea: AreaId | null = null;
let wantedScore: ScoreCue | null = null;
let stopNarration: (() => void) | null = null;
let narrationTicket = 0;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* private mode: the choice lasts for this visit */
  }
}

function load(path: string): Promise<AudioBuffer | null> {
  const g = graph;
  if (!g) return Promise.resolve(null);
  let pending = buffers.get(path);
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}audio/world2/${path}.mp3`)
      .then(async (res) => (res.ok ? await g.ctx.decodeAudioData(await res.arrayBuffer()) : null))
      .catch(() => null);
    buffers.set(path, pending);
    // A failed load may be a dropped connection: let a later call try again.
    void pending.then((b) => {
      if (!b) buffers.delete(path);
    });
  }
  return pending;
}

function ramp(param: AudioParam, value: number, timeConstant: number) {
  if (!graph) return;
  param.cancelScheduledValues(graph.ctx.currentTime);
  param.setTargetAtTime(value, graph.ctx.currentTime, timeConstant);
}

let ducked = false;
/** 0 to 1: how much of the chautara's song is wanted, from how near the visitor is. */
let songAmount = 0;
interface Song {
  out: GainNode;
  src: AudioBufferSourceNode | null;
  idle: number;
}
let song: Song | null = null;

/** The score's share of the music: it steps back as the chautara's song comes up, so only one tune plays. */
function scoreLevel(): number {
  if (!musicOn) return 0;
  return (ducked ? DUCKED.music : LEVELS.music) * (1 - (muted ? 0 : songAmount));
}

function syncSong() {
  const g = graph;
  if (!g) return;
  const silent = muted || !musicOn;
  // The captain's song plays through YouTube's embed; our own loop only covers for it when the embed fails.
  const viaYoutube = songNearYoutube(songAmount, !silent, ducked);
  const level = silent || viaYoutube ? 0 : songAmount * (ducked ? SONG.ducked : SONG.level);
  if (!song) {
    if (!level) return;
    const out = g.ctx.createGain();
    out.gain.value = 0;
    out.connect(g.master);
    const mine: Song = { out, src: null, idle: 0 };
    song = mine;
    void load('music/resham-firiri').then((buffer) => {
      if (song !== mine) return;
      if (!buffer) {
        out.disconnect();
        song = null;
        return;
      }
      const src = g.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(out);
      src.start();
      mine.src = src;
    });
  }
  const current = song;
  ramp(current.out.gain, level, 0.7);
  window.clearTimeout(current.idle);
  if (level) return;
  // Gone for a while: let it go, so the next visit starts the tune from the top.
  current.idle = window.setTimeout(() => {
    if (song !== current) return;
    current.src?.stop();
    current.out.disconnect();
    song = null;
  }, 4000);
}

/** Called as the visitor moves. Nothing is fetched or played until `unlock()` has run inside a gesture. */
export function chautaraSong(amount: number): void {
  const next = Math.round(Math.min(1, Math.max(0, amount)) * 20) / 20;
  if (next === songAmount) return;
  songAmount = next;
  if (!graph) return;
  ramp(graph.music.gain, scoreLevel(), 0.7);
  syncSong();
}

function duck(on: boolean) {
  if (!graph) return;
  ducked = on;
  const t = on ? 0.08 : 0.27;
  ramp(graph.music.gain, scoreLevel(), t);
  syncSong();
  ramp(graph.ambience.gain, on ? DUCKED.ambience : LEVELS.ambience, t);
}

/** One seamless loop on a bus. Two overlapping sources crossfade at the seam, so mp3 padding never clicks. */
function loopOn(bus: 'music' | 'ambience') {
  let path: string | null = null;
  let stop: (() => void) | null = null;
  return (next: string | null) => {
    if (next === path) return;
    path = next;
    stop?.();
    stop = null;
    if (!next || !graph) return;
    const { ctx } = graph;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(graph[bus]);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
    let live = true;
    let timer = 0;
    const sources = new Set<AudioBufferSourceNode>();
    const start = (buffer: AudioBuffer) => {
      if (!live) return;
      const fade = Math.min(1.5, buffer.duration / 4);
      const src = ctx.createBufferSource();
      const env = ctx.createGain();
      const t0 = ctx.currentTime;
      const end = t0 + buffer.duration;
      src.buffer = buffer;
      env.gain.setValueAtTime(0, t0);
      env.gain.linearRampToValueAtTime(1, t0 + fade);
      env.gain.setValueAtTime(1, end - fade);
      env.gain.linearRampToValueAtTime(0, end);
      src.connect(env).connect(out);
      src.onended = () => {
        sources.delete(src);
        env.disconnect();
      };
      sources.add(src);
      src.start();
      const again = () => {
        if (!live) return;
        // Timers keep running while the context is suspended (hidden tab): wait for the audio clock.
        const left = end - fade - ctx.currentTime;
        if (left > 0.05) timer = window.setTimeout(again, left * 1000);
        else start(buffer);
      };
      timer = window.setTimeout(again, (buffer.duration - fade) * 1000);
    };
    void load(next).then((buffer) => {
      if (buffer) start(buffer);
      else if (live) path = null;
    });
    stop = () => {
      live = false;
      window.clearTimeout(timer);
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      window.setTimeout(() => {
        sources.forEach((s) => s.stop());
        out.disconnect();
      }, 2500);
    };
  };
}

const bed = loopOn('ambience');
const score = loopOn('music');

function sync() {
  if (!graph) return;
  bed(!muted && wantedArea ? `beds/${BED_FOR[wantedArea]}` : null);
  score(!muted && musicOn && wantedScore ? `score/${wantedScore}` : null);
  syncSong();
}

function onVisibility() {
  if (!graph) return;
  pauseSong(document.hidden);
  if (document.hidden) void graph.ctx.suspend();
  else void graph.ctx.resume();
}

function build(ctx: AudioContext): Graph {
  const master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter).connect(ctx.destination);
  const bus = (level: number) => {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(master);
    return g;
  };
  const voice = bus(LEVELS.voice);
  const chain = buildVoiceChain(ctx);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  chain.output.connect(analyser).connect(voice);
  return {
    ctx,
    master,
    music: bus(musicOn ? LEVELS.music : 0),
    ambience: bus(LEVELS.ambience),
    sfx: bus(LEVELS.sfx),
    voice,
    chain: chain.input,
    analyser,
  };
}

/** Publishes the voice's loudness so the robot's talking motion follows the narration. */
function follow(g: Graph): () => void {
  const samples = new Uint8Array(g.analyser.fftSize);
  let frame = 0;
  const tick = () => {
    g.analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const s of samples) sum += ((s - 128) / 128) ** 2;
    robotStore.setState({ level: Math.min(1, Math.sqrt(sum / samples.length) * 4) });
    frame = requestAnimationFrame(tick);
  };
  tick();
  return () => {
    cancelAnimationFrame(frame);
    robotStore.setState({ level: null });
  };
}

/** Synthesised interface sounds: no files. [Hz, seconds, peak gain, wave]. */
const UI_SOUNDS: Record<string, [number, number, number, OscillatorType]> = {
  'ui-tick': [880, 0.07, 0.12, 'sine'],
  'ui-skip': [520, 0.12, 0.1, 'sine'],
  'ui-whoosh': [180, 0.45, 0.08, 'triangle'],
  'ui-stinger': [196, 1.6, 0.16, 'triangle'],
};

function panned(g: Graph, pan: number): AudioNode {
  if (!pan || typeof g.ctx.createStereoPanner !== 'function') return g.sfx;
  const node = g.ctx.createStereoPanner();
  node.pan.value = Math.max(-1, Math.min(1, pan));
  node.connect(g.sfx);
  return node;
}

export const audio: WorldAudio = {
  unlock() {
    if (typeof AudioContext === 'undefined') return;
    if (!graph) {
      graph = build(new AudioContext());
      document.addEventListener('visibilitychange', onVisibility);
      // The embed failing (or being blocked) hands the song to our own loop.
      songCard.subscribe((now, before) => now.status !== before.status && syncSong());
    }
    if (graph.ctx.state === 'suspended' && !document.hidden) void graph.ctx.resume();
    sync();
  },

  async narrate(clip: string): Promise<void> {
    // A new line replaces the one playing; narrate('') only stops it (Skip).
    const ticket = ++narrationTicket;
    stopNarration?.();
    if (!clip || !graph || muted) return;
    const g = graph;
    const buffer = await load(`vo/${clip}`);
    if (!buffer || muted || ticket !== narrationTicket) return;
    await new Promise<void>((resolve) => {
      const src = g.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(g.chain);
      const unfollow = follow(g);
      let over = false;
      const finish = () => {
        if (over) return;
        over = true;
        window.clearTimeout(guard);
        unfollow();
        stopNarration = null;
        duck(false);
        src.stop();
        src.disconnect();
        resolve();
      };
      // `ended` never fires if the context is suspended and then dropped; the story must not hang on it.
      const guard = window.setTimeout(finish, buffer.duration * 1000 + 4000);
      src.onended = finish;
      stopNarration = finish;
      duck(true);
      src.start();
    });
  },

  voiceChain(ctx: AudioContext) {
    return buildVoiceChain(ctx);
  },

  area(id) {
    wantedArea = id;
    sync();
  },

  score(cue) {
    wantedScore = cue;
    sync();
  },

  sfx(id, pan = 0) {
    const g = graph;
    if (!g || muted) return;
    const synth = UI_SOUNDS[id];
    if (synth) {
      const [hz, seconds, peak, type] = synth;
      const osc = g.ctx.createOscillator();
      const env = g.ctx.createGain();
      const t0 = g.ctx.currentTime;
      osc.type = type;
      osc.frequency.value = hz;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.08, seconds / 4));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      osc.connect(env).connect(panned(g, pan));
      osc.start();
      osc.stop(t0 + seconds);
      return;
    }
    const n = VARIANTS[id];
    void load(`sfx/${n ? `${id}-${1 + Math.floor(Math.random() * n)}` : id}`).then((buffer) => {
      if (!buffer || muted || g.ctx.state !== 'running') return;
      const src = g.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.95 + Math.random() * 0.1;
      src.connect(panned(g, pan));
      src.start();
    });
  },

  setMuted(next: boolean) {
    muted = next;
    save(STORAGE_KEY, !next);
    if (!graph) return;
    ramp(graph.master.gain, next ? 0 : 1, 0.02);
    if (next) stopNarration?.();
    sync();
  },

  get muted() {
    return muted;
  },
};

/** True while a narration line is playing; ambient villager talk waits for it. */
export const isNarrating = (): boolean => stopNarration !== null;

/** The separate Music switch from the settings. */
export function setMusic(on: boolean): void {
  musicOn = on;
  save(MUSIC_KEY, on);
  if (!graph) return;
  ramp(graph.music.gain, scoreLevel(), 0.1);
  sync();
}
