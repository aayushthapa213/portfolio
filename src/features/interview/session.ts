/**
 * The conversation, as a state machine with no React in it: idle, asking for the mic, listening, thinking, speaking, with a
 * stage (projects, skills, journey, contact) beside it. The page subscribes to `store`. Everything that can run long (the
 * microphone, a request, audio, the caption timer) is owned here and stopped by interrupt(), end() and destroy(), so a
 * visitor can always cut him off and the world underneath never hears the landing.
 */
import { reducedMotion } from './env.ts';
import { createStore } from 'zustand/vanilla';
import { type AskRequest, type ProjectSlug, type Quota, type Show, type Topic } from './contract.ts';
import * as client from './client.ts';
import { milestones, skillGroups, STAGE_SLUGS, stageProjects, topicLine, TOPICS } from './facts.ts';
import { canListen as canListenNow, createListener, type Listener } from './listener.ts';
import { createSpeaker, type Speaker } from './speaker.ts';
import { pace } from './speech.ts';
import { safeStorage } from './storage.ts';
import { fallbackQuota } from './client.ts';

export type Phase = 'idle' | 'asking' | 'listening' | 'thinking' | 'speaking';
/** Each notice has its own look and a next step in the UI. */
export type Notice = 'mic-blocked' | 'no-speech' | 'speech-unavailable' | 'limit' | 'budget' | 'offline' | 'error' | 'unheard';
export type Stage = { kind: 'projects'; index: number } | { kind: 'skills'; step: number } | { kind: 'journey'; step: number } | { kind: 'contact' } | null;

export interface SessionState {
  phase: Phase;
  notice: Notice | null;
  /** What the visitor is saying, live. */
  heard: string;
  /** The words of the current reply, streamed in; `revealed` of them are on screen. */
  caption: string;
  revealed: number;
  stage: Stage;
  /** The topic key that is lit; it stays lit after he stops speaking. */
  topic: Topic | null;
  /** A voice session is on: after each reply he listens again, until End. */
  on: boolean;
  spokenLeft: number | null;
  /** AI speech available today; null when the server cannot say. */
  voice: boolean | null;
  /** One polite live region: set once per finished reply or state change, never word by word. */
  announce: string;
  /** Counts up whenever the text field should open and take focus. */
  focusField: number;
}

export interface Deps {
  ask: typeof client.ask;
  quota: typeof client.quota;
  tts: typeof client.tts;
  clip: typeof client.clip;
  listener: Listener;
  speaker: Speaker;
  canListen: () => boolean;
  reduced: boolean;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
}

export const defaultDeps = (): Deps => ({
  ask: client.ask,
  quota: client.quota,
  tts: client.tts,
  clip: client.clip,
  listener: createListener(),
  speaker: createSpeaker(),
  canListen: canListenNow,
  reduced: reducedMotion(),
  storage: safeStorage,
});

/** Every entry of a stage lit. */
export const ALL = 99;
const WORDS_PER_SECOND = 4.3;
/** A spoken answer waits for his voice this long after its text is ready; then the words come without it. */
const VOICE_WAIT_MS = 2500;
/** An answer that has not finished arriving by then is given up, with the error notice. */
export const ANSWER_LIMIT_MS = 20_000;
/** A recorded clip or AI speech that is not ready by then is given up, and the words go on as captions. */
export const AUDIO_LIMIT_MS = 8000;
/** The server refuses longer questions; speech can run past it. */
const MAX_QUESTION = 300;
const HISTORY_KEY = 'iv:history';
const VISIT_KEY = 'iv:visit';
type Turn = AskRequest['history'][number];

/** How many words are out when `share` (0..1) of the speech is; long words take longer. */
export function wordsAt(caption: string, share: number): number {
  const list = caption.trim().split(/\s+/).filter(Boolean);
  const weight = (w: string) => 2 + w.replace(/[^\p{L}\p{N}]/gu, '').length;
  const all = list.reduce((sum, w) => sum + weight(w), 0);
  let start = 0;
  let n = 0;
  for (const w of list) {
    if (share >= 1 || start / all < share) n++;
    start += weight(w);
  }
  return n;
}

export function createSession(deps: Deps) {
  const store = createStore<SessionState>(() => ({
    phase: 'idle', notice: null, heard: '', caption: '', revealed: 0, stage: null, topic: null, on: false,
    spokenLeft: null, voice: null, announce: '', focusField: 0,
  }));
  const set = (p: Partial<SessionState>) => {
    if (!dead) store.setState(p);
  };
  const get = store.getState;
  let dead = false;
  let turn = 0;
  let abort: AbortController | null = null;
  let revealTimer = 0;
  let rate = WORDS_PER_SECOND;
  let revealF = 0;
  /** The voice that sets the pace of the words, when there is one. */
  let spoken: (() => number) | null = null;
  /** Words wait for the voice until this moment (Date.now). */
  let hold = 0;
  const waiters: (() => void)[] = [];

  const visit = (() => {
    let id = deps.storage.getItem(VISIT_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `v${Date.now()}${Math.random().toString(36).slice(2)}`).slice(0, 36);
      deps.storage.setItem(VISIT_KEY, id);
    }
    return id;
  })();
  const history: Turn[] = (() => {
    try {
      return (JSON.parse(deps.storage.getItem(HISTORY_KEY) ?? '[]') as Turn[]).slice(-8);
    } catch {
      return [];
    }
  })();
  const remember = (t: Turn) => {
    history.push(t);
    if (history.length > 8) history.shift();
    deps.storage.setItem(HISTORY_KEY, JSON.stringify(history));
  };

  const words = () => (get().caption.trim() ? get().caption.trim().split(/\s+/).length : 0);
  const wake = () => waiters.splice(0).forEach((w) => w());

  /** Reveals the caption word by word at `rate`; resolves waiters when all streamed words are out. */
  function startReveal() {
    window.clearInterval(revealTimer);
    revealF = 0;
    spoken = null;
    hold = 0;
    set({ revealed: 0 });
    if (deps.reduced) {
      revealTimer = window.setInterval(() => {
        set({ revealed: words() });
        wake();
      }, 50);
      return;
    }
    revealTimer = window.setInterval(() => {
      if (Date.now() < hold) return;
      const n = words();
      revealF = spoken ? Math.max(revealF, wordsAt(get().caption, spoken())) : Math.min(n, revealF + (rate * 0.06) / pace(get().caption.trim().split(/\s+/)[Math.max(0, Math.floor(revealF + 0.0001) - 1)] ?? ''));
      set({ revealed: Math.floor(revealF + 0.0001) });
      wake();
    }, 60);
  }
  /** From here on the words keep time with the voice; without one they run at the reading pace. */
  function follow(pb: Awaited<ReturnType<Speaker['play']>>) {
    hold = 0;
    if (!pb) return;
    rate = Math.max(2, words() / Math.max(0.5, pb.duration - 0.2));
    spoken = pb.spoken ?? null;
  }
  const caughtUp = () => get().revealed >= words();
  const untilRevealed = (streamDone: () => boolean) =>
    new Promise<void>((resolve) => {
      const check = () => {
        if (streamDone() && caughtUp()) return resolve();
        waiters.push(check);
      };
      check();
    });

  /** Stops whatever he is doing, right now: voice, request, caption, microphone. */
  function interrupt() {
    turn++;
    abort?.abort();
    abort = null;
    deps.speaker.stop();
    deps.listener.stop();
    window.clearInterval(revealTimer);
    wake();
  }

  /** A timeline that was still lighting up shows complete once he stops talking about it. */
  const lit = (stage: Stage): Stage => (stage?.kind === 'journey' || stage?.kind === 'skills' ? { ...stage, step: ALL } : stage);

  /** Stops the voice session or the current line. What is on the stage stays. */
  function stop() {
    const speaking = get().phase === 'speaking';
    interrupt();
    set({ phase: 'idle', on: false, heard: '', stage: lit(get().stage), ...(speaking ? { revealed: words() } : { caption: '', revealed: 0 }) });
  }

  function end() {
    interrupt();
    set({ phase: 'idle', notice: null, heard: '', caption: '', revealed: 0, stage: null, topic: null, on: false, announce: '' });
  }

  async function init() {
    const q = await deps.quota(visit);
    if (dead) return;
    if (q) set({ spokenLeft: q.spokenLeft, voice: q.voice });
    else set({ spokenLeft: fallbackQuota(visit).spokenLeft, voice: null });
  }

  const applyQuota = (q: Quota) => set({ spokenLeft: q.spokenLeft, voice: q.voice });

  /** Opens the stage a `show` event (or a topic key) names. Returns the lines to speak for it. */
  function open(show: Show): void {
    set({ topic: show.topic });
    switch (show.topic) {
      case 'projects': {
        const i = show.slug ? STAGE_SLUGS.indexOf(show.slug) : 0;
        set({ stage: { kind: 'projects', index: Math.max(0, i) } });
        return;
      }
      case 'skills': set({ stage: { kind: 'skills', step: ALL } }); return;
      case 'journey': set({ stage: { kind: 'journey', step: ALL } }); return;
      case 'contact': set({ stage: { kind: 'contact' } }); return;
      case 'about': set({ stage: null });
    }
  }

  /** What happens when a reply is over: listen again, or tell the visitor how to carry on. */
  function afterReply(viaVoice: boolean, unheard: boolean) {
    if (dead) return;
    const s = get();
    set({ phase: 'idle' });
    if (viaVoice && s.spokenLeft === 0) {
      set({ on: false, notice: 'limit', focusField: s.focusField + 1 });
      return;
    }
    // The day's voice ran out on this answer: say so and hand over to the text field, instead of listening over the notice.
    if (viaVoice && s.notice === 'budget') {
      set({ on: false, focusField: s.focusField + 1 });
      return;
    }
    if (s.on) listen(unheard);
  }

  /**
   * A line's audio, fetched and handed to the speaker within AUDIO_LIMIT_MS; null means captions. A failure never leaves
   * him stuck thinking or speaking. Nothing is retried: a permission to speak is good once.
   */
  async function sound(audio: (signal: AbortSignal) => Promise<ArrayBuffer | null>, turnSignal: AbortSignal) {
    const own = new AbortController();
    const drop = () => own.abort();
    turnSignal.addEventListener('abort', drop);
    let timer = 0;
    try {
      return await Promise.race([
        (async () => {
          const bytes = await audio(own.signal);
          return bytes && !own.signal.aborted ? deps.speaker.play(bytes) : null;
        })(),
        new Promise<null>((resolve) => {
          timer = window.setTimeout(() => {
            own.abort();
            if (!turnSignal.aborted) deps.speaker.stop(); // a late decode must not start over the captions
            resolve(null);
          }, AUDIO_LIMIT_MS);
        }),
      ]);
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
      turnSignal.removeEventListener('abort', drop);
    }
  }

  /** Speaks fixed lines one after another (a recorded clip when the file exists, else captions). */
  async function sayLines(lines: { id?: string; text: string; at?: () => void }[]) {
    interrupt();
    const my = turn;
    const ac = (abort = new AbortController());
    set({ phase: 'speaking', heard: '', notice: null });
    let unheard = false; // of the last line, which is the one announced
    for (const line of lines) {
      if (my !== turn) return;
      line.at?.();
      set({ caption: line.text, revealed: 0 });
      startReveal();
      rate = WORDS_PER_SECOND;
      hold = Date.now() + 400; // a recorded line starts together with its voice
      const id = line.id;
      const pb = await sound(async (signal) => (id ? deps.clip(id, signal) : null), ac.signal);
      if (my !== turn) return;
      unheard = !pb;
      follow(pb);
      await Promise.all([pb?.ended, untilRevealed(() => true)]);
      if (my !== turn) return;
      await new Promise<void>((r) => {
        waiters.push(r);
        window.setTimeout(wake, 350);
      });
    }
    if (my !== turn) return;
    window.clearInterval(revealTimer);
    set({ stage: lit(get().stage), announce: lines[lines.length - 1]?.text ?? '' });
    afterReply(false, unheard);
  }

  async function send(text: string, via: 'voice' | 'text') {
    const message = text.trim().slice(0, MAX_QUESTION).trim();
    if (!message) return;
    interrupt();
    const my = turn;
    const ac = (abort = new AbortController());
    const viaEff = via === 'voice' && get().voice !== false ? 'voice' : 'text';
    set({ phase: 'thinking', heard: message, caption: '', revealed: 0, notice: null, announce: '' }); // empty, so the same answer twice is read twice
    rate = WORDS_PER_SECOND;
    startReveal();
    // A spoken answer: he goes on thinking until his voice is there, so words and voice start together.
    const voiced = viaEff === 'voice' && get().voice === true && !deps.reduced;
    if (voiced) hold = Infinity;
    const speak = () => {
      hold = 0;
      if (my === turn && get().phase === 'thinking') set({ phase: 'speaking' });
    };
    let reply = '';
    let done: Extract<client.PageEvent, { t: 'done' }> | null = null;
    const req: AskRequest = { persona: 'aayush', message, history: history.slice(-8), visit, via: viaEff };
    remember({ role: 'user', content: message });
    let offline: boolean;
    const limit = window.setTimeout(() => ac.abort(), ANSWER_LIMIT_MS);
    try {
      const result = await deps.ask(
        req,
        (e) => {
          if (my !== turn) return;
          if (e.t === 'text') {
            reply += e.v;
            set(voiced ? { caption: reply } : { caption: reply, phase: 'speaking' });
          } else if (e.t === 'show') open(e.show);
          else done = e;
        },
        ac.signal,
      );
      offline = result.offline;
    } catch {
      if (my !== turn) return;
      window.clearInterval(revealTimer);
      set({ phase: 'idle', on: false, notice: 'error', focusField: get().focusField + 1 });
      return;
    } finally {
      window.clearTimeout(limit);
    }
    if (my !== turn) return;
    const d = done as Extract<client.PageEvent, { t: 'done' }> | null;
    if (d?.quota) applyQuota(d.quota); // unknown after a broken stream: the last one stands
    remember({ role: 'assistant', content: reply });
    if (offline) set({ notice: 'offline' });
    else if (d?.quota && !d.quota.voice && viaEff === 'voice') set({ notice: 'budget' });

    // Voice: a recorded clip first; AI speech only for a voice question with a permission slip; otherwise captions.
    const late = window.setTimeout(speak, VOICE_WAIT_MS);
    const pb = await sound(async (signal) => {
      const recorded = d?.clip ? await deps.clip(d.clip.replace(/^\/audio\/me\//, '').replace(/\.mp3$/, ''), signal) : null;
      if (recorded || viaEff !== 'voice' || !d?.say || !d.quota?.voice) return recorded;
      const r = await deps.tts(reply, visit, d.say, signal);
      if (r.ok) return r.audio;
      if (my !== turn) return null;
      if (r.why === 'budget') set({ notice: 'budget', voice: false });
      else if (r.why === 'limit') set({ spokenLeft: 0 });
      return null;
    }, ac.signal);
    window.clearTimeout(late);
    if (my !== turn) return;
    speak();
    follow(pb);
    // A screen reader gets a typed answer at once; only the eye is paced. With his voice playing it waits, so as not to talk over him.
    const atOnce = via === 'text' && !pb;
    if (atOnce) set({ announce: reply });
    await Promise.all([pb?.ended, untilRevealed(() => true)]);
    if (my !== turn) return;
    window.clearInterval(revealTimer);
    if (!atOnce) set({ announce: reply });
    afterReply(viaEff === 'voice' && via === 'voice', !pb);
  }

  /**
   * Starts (or restarts) listening. Called from a tap the first time. `keep`: the last answer had no voice, so the live
   * region is the only way a screen reader has it, and "Listening" must not replace it (the talk button says it too).
   */
  function listen(keep = false) {
    const s = get();
    if (!deps.canListen()) {
      set({ notice: 'no-speech', on: false, phase: 'idle', focusField: s.focusField + 1 });
      return;
    }
    if (s.spokenLeft === 0) {
      set({ notice: 'limit', on: false, phase: 'idle', focusField: s.focusField + 1 });
      return;
    }
    const my = turn;
    set({ phase: 'asking', on: true, notice: null, heard: '', ...(!keep && { announce: 'Listening' }) });
    deps.listener.start({
      onStart: () => my === turn && set({ phase: 'listening' }),
      onInterim: (text) => my === turn && set({ heard: text, caption: text, revealed: text.split(/\s+/).length }),
      onEnd: (text) => {
        if (my !== turn) return;
        if (text) void send(text, 'voice');
        else set({ phase: 'idle', on: false, notice: 'unheard', heard: '', focusField: get().focusField + 1 });
      },
      onProblem: (problem) => {
        if (my !== turn) return;
        set({ phase: 'idle', on: false, heard: '', notice: problem === 'blocked' ? 'mic-blocked' : problem === 'unavailable' ? 'speech-unavailable' : 'no-speech', focusField: get().focusField + 1 });
      },
    });
  }


  const api = {
    store,
    visit,
    init,
    /** Ahead of the first tap, when the page is quiet. */
    warm: () => deps.speaker.warm?.(),
    /** Loudness right now (0..1): the visitor's mic while listening, his voice while speaking. */
    levels: () => ({ mic: deps.listener.level(), voice: deps.speaker.level(), sounding: deps.speaker.sounding?.() ?? false }),
    end,
    stop,
    destroy() {
      end();
      deps.speaker.destroy();
      dead = true;
    },
    /** The talk button: starts listening; stops listening; stops him; in a voice session, cuts in and listens again. */
    toggleMic() {
      deps.speaker.unlock();
      const { phase: p, on } = get();
      if (p === 'listening' || p === 'asking' || (p !== 'idle' && !on)) return stop();
      interrupt();
      set({ caption: '', revealed: 0 });
      listen();
    },
    /** Typed question. */
    submit: (text: string) => {
      deps.speaker.unlock();
      return send(text, 'text');
    },
    /** A topic key: facts from the page, no model, no AI speech. */
    showTopic(topic: Topic) {
      deps.speaker.unlock();
      // Said at once: the lines themselves are only announced when the last one is over.
      set({ announce: TOPICS.find((t) => t.topic === topic)?.label ?? 'Contact' });
      if (topic === 'projects') return api.openProject(0, true);
      if (topic === 'journey') {
        const ms = milestones();
        set({ topic, stage: { kind: 'journey', step: 0 } });
        return sayLines([
          { id: 'topic-journey', text: topicLine('journey') },
          ...ms.map((m, i) => ({ text: `${m.title}${m.where ? ` at ${m.where}` : ''}.${m.years ? ` ${m.years}.` : ''}`, at: () => set({ stage: { kind: 'journey', step: i + 1 } }) })),
        ]);
      }
      if (topic === 'skills') {
        set({ topic, stage: { kind: 'skills', step: 0 } });
        return sayLines([
          { id: 'topic-skills', text: topicLine('skills') },
          ...skillGroups().map((g, i) => ({ text: `${g.title}: ${g.skills.map((s) => s.name.replace(/ & /g, ' and ')).join(', ')}.`, at: () => set({ stage: { kind: 'skills', step: i + 1 } }) })),
        ]);
      }
      set({ topic, stage: topic === 'contact' ? { kind: 'contact' } : null });
      return sayLines([{ id: `topic-${topic}`, text: topicLine(topic) }]);
    },
    /** The Skills topic as the visitor left it for a case study: all there, nothing said again. */
    reopenSkills() {
      set({ topic: 'skills', stage: { kind: 'skills', step: ALL } });
    },
    /** Opens project `index` (0 to 3) and says its line; `first` adds the lead-in. */
    openProject(index: number, first = false) {
      deps.speaker.unlock();
      const list = stageProjects();
      const i = ((index % list.length) + list.length) % list.length;
      const p = list[i]!;
      set({ topic: 'projects', stage: { kind: 'projects', index: i } });
      return sayLines([...(first ? [{ id: 'topic-projects', text: topicLine('projects') }] : []), { id: `project-${p.slug}`, text: p.line }]);
    },
    openProjectBySlug(slug: ProjectSlug) {
      return api.openProject(Math.max(0, STAGE_SLUGS.indexOf(slug)));
    },
    closeStage() {
      // the line he was saying belonged to the stage, so it goes too; a voice session carries on
      if (get().on) set({ stage: null, topic: null });
      else end();
    },
    /** Visitor tapped the field or started typing while he speaks: he stops at once. */
    cut() {
      if (get().phase === 'speaking' || get().phase === 'thinking') {
        interrupt();
        set({ phase: 'idle', on: false, revealed: words(), stage: lit(get().stage) });
      }
    },
    dismissNotice() {
      set({ notice: null });
    },
  };
  return api;
}
export type Session = ReturnType<typeof createSession>;
