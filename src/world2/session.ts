/**
 * One visit to world2: wires the Director to the runtime (camera shots, robot jobs, walking, words, sound) and builds
 * the WorldApi that the story content calls. No React and no three.js, so the HUD and the canvas share it.
 */
import { areaFor, PLACE_TABLE } from '../data/worldBridge.ts';
import { arrivalStore } from '../stores/arrivalStore.ts';
import { isPortrait, PORTRAIT_CAMS, PORTRAIT_HERO, STEP_IN_SECONDS } from './opening.ts';
import { bubbleStore } from '../features/bubble/bubbleStore.ts';
import { captionStore } from '../stores/captionStore.ts';
import { setWorldPlace } from '../utils/nav.ts';
import { audio, chautaraSong } from './audio/index.ts';
import type { AreaId, BoardContent, Chapter, LayoutFile, RobotCue, Vec3, WorldApi } from './contracts.ts';
import { createDirector, guideStops, readingMs, wait } from './director.ts';
import { LOOKS, SCORES } from './look.ts';
import { nearestAngle } from './controls.ts';
import { areaAt, pathLength, planWalk, pointAlong, route } from './nav.ts';
import { areaPlaces, facing, type Place } from './places.ts';
import { anchorOf, endWalk, guideProgress, markSeen, ui, type Card, type Runtime, type Shot } from './runtime.ts';

/** The place id an area writes into the address bar: the first row of the table that leads there. */
const AREA_TO_PLACE: Partial<Record<AreaId, string>> = {};
for (const [place, { area }] of Object.entries(PLACE_TABLE)) AREA_TO_PLACE[area] ??= place;

const chatOpen = () => document.querySelector('.aj-talk') !== null;
const FADE_MS = 350;

/** What each chapter's camera looks at, and how far above that anchor. An anchor named c<n>_subject overrides it. */
const SUBJECTS: Record<number, [string, number]> = {
  1: ['chautara_tree', 4],
  2: ['studio_door', 1.8],
  3: ['workshop_door', 1.8],
  4: ['chautara_tree', 3],
  5: ['chautara_tree', 4],
};
const FAR = 40;

/** How much of the chautara's song is heard from this far (m) from the pipal: all of it under the tree, none past the square. */
export function songNear(distance: number): number {
  const t = Math.min(1, Math.max(0, (24 - distance) / 15));
  return t * t * (3 - 2 * t);
}

export function createSession(rt: Runtime, chapters: readonly Chapter[], boards: readonly BoardContent[], tier: 1 | 2) {
  const life = new AbortController();
  let area: AreaId | null = null;
  let noteTimer = 0;
  let subject: Vec3 | null = null;
  /** The quick travel or walk the visitor last asked for. Anything newer, or taking the controls, ends it. */
  let trip: AbortController | null = null;
  /** The line a board is saying. Leaving the board, or opening another, stops it. */
  let boardTalk: AbortController | null = null;

  function newTrip(): AbortSignal {
    trip?.abort();
    boardTalk?.abort();
    trip = new AbortController();
    return AbortSignal.any([trip.signal, life.signal]);
  }

  function subjectOf(chapter: Chapter): Vec3 | null {
    const [id, up] = SUBJECTS[chapter.n] ?? ['', 1.3];
    const own = anchorOf(rt, `c${chapter.n}_subject`);
    if (own) return own.position;
    const at = (anchorOf(rt, id) ?? anchorOf(rt, chapter.trigger))?.position;
    return at ? [at[0], at[1] + up, at[2]] : null;
  }

  function note(text: string) {
    window.clearTimeout(noteTimer);
    ui.setState({ note: text });
    noteTimer = window.setTimeout(() => ui.setState({ note: null }), 4000);
  }

  function shot(next: Shot | null) {
    rt.shot = next;
    rt.shotId++;
  }

  // Under the hero picture the camera holds the picture's framing. When the picture has faded, it steps in to the
  // visitor's eye, unless chapter 1 takes it from there first. A wide screen's picture is the eye's own view already.
  let held = arrivalStore.getState().covered;
  if (held && !rt.reduced && isPortrait()) shot({ ...PORTRAIT_HERO, seconds: 0.001 });
  const unsubscribe = arrivalStore.subscribe((s) => {
    if (!held || s.covered) return;
    held = false;
    if (rt.shot) {
      rt.releaseSeconds = STEP_IN_SECONDS;
      shot(null);
    }
  });

  function place(to: Vec3, faceToward?: Vec3) {
    const v = rt.visitor;
    [v.x, v.y, v.z] = to;
    v.pitch = 0;
    if (faceToward) {
      const view = facing(to, faceToward);
      v.yaw = nearestAngle(v.yaw, view.yaw);
      v.pitch = view.pitch;
    }
    rt.snap = true;
  }

  async function fadeTo(to: Vec3, faceToward: Vec3 | undefined, signal: AbortSignal) {
    endWalk(rt);
    if (rt.reduced) return place(to, faceToward);
    ui.setState({ fade: true });
    try {
      await wait(FADE_MS, signal);
      place(to, faceToward);
      await wait(120, signal);
    } finally {
      ui.setState({ fade: false });
    }
  }

  function robotCue(cue: RobotCue, signal: AbortSignal = life.signal): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        signal.removeEventListener('abort', done);
        resolve();
      };
      if (signal.aborted) return resolve();
      signal.addEventListener('abort', done, { once: true });
      rt.robot.job?.done();
      rt.robot.job = { cue, done };
    });
  }

  /** `then` is one more leg, to where the walk really ends; `face` is what to look at if it is a cut instead. */
  async function travel(to: Vec3, stopShort: number, signal: AbortSignal, far = FAR, then?: Vec3, face = to) {
    const from: Vec3 = [rt.visitor.x, rt.visitor.y, rt.visitor.z];
    const path = route(rt.layout.paths, from, to);
    const length = Math.max(0, pathLength(path) - stopShort);
    const end = then ?? pointAlong(path, length);
    if (rt.reduced || length > far) return fadeTo(end, face, signal);
    if (then ? Math.hypot(then[0] - from[0], then[2] - from[2]) < 0.5 : length < 0.5) return;
    const anchor = rt.layout.anchors.find((a) => a.position === to);
    if (anchor) void robotCue({ do: 'lead', to: anchor.id }, signal);
    const walk: Vec3[] = [];
    for (let d = 2; d < length; d += 2) walk.push(pointAlong(path, d));
    walk.push(pointAlong(path, length));
    if (then) walk.push(then);
    endWalk(rt);
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        endWalk(rt);
        reject(signal.reason);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      rt.walk = walk;
      rt.steerView = true;
      rt.walkDone = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
    });
    // Caught on something the paths did not know about: finish the leg with a cut.
    if (!signal.aborted && Math.hypot(end[0] - rt.visitor.x, end[2] - rt.visitor.z) > 2.5) await fadeTo(end, face, signal);
  }

  async function say(speaker: string, text: string, clip: string | undefined, film: boolean, signal: AbortSignal) {
    // The recording sets the pace. With no sound (muted, or no clip) the line stays up for a fast reading time instead.
    const played = async () => {
      const t0 = performance.now();
      if (clip) await audio.narrate(clip);
      if (!clip || performance.now() - t0 < 400) await wait(readingMs(text), signal);
    };
    const spoken = played();
    spoken.catch(() => {});
    const stopped = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    stopped.catch(() => {});
    if (film || speaker !== 'robot') {
      const id = captionStore.getState().show(speaker === 'robot' ? '' : speaker, text);
      try {
        await Promise.race([spoken, stopped]);
      } finally {
        captionStore.getState().clear(id);
        if (signal.aborted && clip) void audio.narrate('');
      }
      return;
    }
    const bubble = bubbleStore.getState();
    const id = bubble.begin();
    bubble.patch(id, { text, done: true });
    rt.robot.state = 'speaking';
    void robotCue({ do: 'state', state: 'speaking' });
    try {
      await Promise.race([spoken, stopped]);
    } finally {
      if (signal.aborted && clip) void audio.narrate('');
      if (signal.aborted && bubbleStore.getState().reply?.id === id) bubbleStore.getState().clear();
      bubbleStore.getState().patch(id, { quiet: true });
      void robotCue({ do: 'state', state: 'idle' });
    }
  }

  function openCard(card: Card) {
    ui.setState({ card });
  }

  function openBoard(board: BoardContent) {
    openCard({ title: board.title, line: board.line, link: board.link });
    boardTalk?.abort();
    boardTalk = new AbortController();
    if (board.talk && board.line) void say('robot', board.line, undefined, false, AbortSignal.any([boardTalk.signal, life.signal])).catch(() => {});
  }

  const director = createDirector({
    show: (chapter, phase) => {
      ui.setState({ chapter: chapter ? { chapter, phase } : null, ...(chapter ? { card: null, note: null } : {}) });
      if (chapter) endWalk(rt);
      else captionStore.getState().clear();
    },
    look: (id) => {
      rt.look.to = LOOKS[id];
      audio.score(SCORES[id]);
    },
    camera: {
      open: (chapter) => {
        const v = rt.visitor;
        const cams = rt.layout.anchors.filter((a) => a.kind === 'chapter_cam' && new RegExp(`(^|_)c${chapter.n}(_|$)`).test(a.id)).sort((a, b) => a.id.localeCompare(b.id));
        subject = subjectOf(chapter);
        const lookAt: Vec3 = subject ?? [v.x - Math.sin(v.yaw) * 6, v.y + 1.3, v.z - Math.cos(v.yaw) * 6];
        const last = cams.at(-1);
        const tall = last && isPortrait() ? PORTRAIT_CAMS[last.id] : undefined;
        if (last) shot({ position: last.position, lookAt, ...tall, seconds: 6 });
        // No camera anchors: a slow crane up and back from where the visitor stands.
        else shot({ position: [v.x + Math.sin(v.yaw) * 1.6, v.y + 3, v.z + Math.cos(v.yaw) * 1.6], lookAt: [v.x - Math.sin(v.yaw) * 7, v.y + 1.2, v.z - Math.cos(v.yaw) * 7], seconds: 5 });
      },
      to: (id) => {
        const a = anchorOf(rt, id);
        if (a) shot({ position: a.position, lookAt: subject ?? [a.position[0] - Math.sin(a.yaw) * 6, a.position[1] - 0.5, a.position[2] - Math.cos(a.yaw) * 6], ...(isPortrait() ? PORTRAIT_CAMS[id] : undefined), seconds: 5 });
      },
      release: () => shot(null),
    },
    cue: robotCue,
    say: (beat, film, signal) => say(beat.speaker, beat.say, beat.clip, film, signal),
    wait,
    seen: markSeen,
    travel,
    anchorPosition: (id) => anchorOf(rt, id)?.position ?? null,
    openBoard,
    progress: guideProgress,
  });

  async function guideMe() {
    if (!ui.getState().ready || director.guiding || director.playing) return;
    const stops = guideStops(chapters, boards);
    if (!stops.length) return note('The story is still being written. Have a walk around.');
    trip?.abort();
    ui.setState({ guiding: true, card: null, note: null });
    try {
      if ((await director.guide(stops)) === 'finished') note('That’s the whole story. The village is yours.');
    } finally {
      ui.setState({ guiding: false });
    }
  }

  /** The visitor took the controls. */
  function takeOver() {
    trip?.abort();
    trip = null;
    if (!director.guiding || director.playing || ui.getState().fade) return;
    director.stopGuide();
    void robotCue({ do: 'face', at: 'visitor' });
    note('Guide paused. Tap Guide me to go on.');
  }

  /** Quick travel: a short fade, and the visitor is there, facing the place. */
  async function quickTravel(to: Place) {
    if (director.playing) return;
    director.stopGuide();
    const signal = newTrip();
    ui.setState({ card: null, note: null });
    try {
      await fadeTo(to.stand, to.focus, signal);
    } catch {
      return; // another trip took over, or the visit ended
    }
    if (to.board) openBoard(to.board);
  }

  /**
   * At the end of a walk the view faces the last bit of path. This brings it round to what the visitor came to see,
   * and lets go as soon as they look somewhere else.
   */
  async function turnTo(focus: Vec3, signal: AbortSignal) {
    const v = rt.visitor;
    const view = facing([v.x, v.y, v.z], focus);
    let { yaw, pitch } = v;
    const from = { yaw, pitch }, turn = nearestAngle(yaw, view.yaw) - yaw;
    const steps = rt.reduced ? 1 : 24;
    for (let i = 1; i <= steps; i++) {
      if (!rt.reduced) await wait(25, signal);
      // A drag or a key moved the view, or a chapter took the camera.
      if (v.yaw !== yaw || v.pitch !== pitch || director.playing) return;
      const t = i / steps, k = t * t * (3 - 2 * t);
      v.yaw = yaw = from.yaw + turn * k;
      v.pitch = pitch = from.pitch + (view.pitch - from.pitch) * k;
    }
  }

  /** "Walk me there": the whole way on foot, with the robot leading where it can. */
  async function walkMe(to: Place) {
    if (director.playing) return;
    director.stopGuide();
    const signal = newTrip();
    ui.setState({ card: null });
    const anchor = to.board ? rt.layout.anchors.find((a) => a.id === to.board!.anchor) : undefined;
    try {
      // A board's path comes at it from the side, so one more leg goes round to its front, where quick travel stands.
      if (anchor) await travel(anchor.position, 4, signal, Infinity, to.stand, to.focus);
      else await travel(to.stand, 0, signal, Infinity, undefined, to.focus);
      await turnTo(to.focus, signal);
    } catch {
      return; // the visitor took the controls
    }
    if (to.board) openBoard(to.board);
  }

  /** A click or tap on the ground. */
  function walkTo(point: Vec3) {
    if (director.playing || ui.getState().fade) return;
    takeOver();
    director.stopGuide();
    if (rt.reduced) return place(point);
    endWalk(rt);
    rt.walk = planWalk(rt.layout, [rt.visitor.x, rt.visitor.y, rt.visitor.z], point);
    rt.marker = point;
  }

  const api: WorldApi = {
    layout: rt.layout,
    tier,
    get reduced() {
      return rt.reduced;
    },
    robot: { cue: (cue) => robotCue(cue) },
    say: (speaker, text, clip) => say(speaker, text, clip, false, life.signal).catch(() => {}),
    anchor: (id) => anchorOf(rt, id),
    visitor: () => ({ position: [rt.visitor.x, rt.visitor.y, rt.visitor.z], yaw: rt.visitor.yaw }),
    openCard,
  };

  return {
    api,
    director,
    note,
    quickTravel,
    walkMe,
    walkTo,
    guideMe,
    takeOver,
    openBoard,
    /** A deep link or "take me to X": put the visitor there with a cut. */
    goToPlace(placeId: string) {
      const id = areaFor(placeId);
      const to = id && areaPlaces(rt.layout).find((p) => p.area === id);
      if (to) void quickTravel(to);
    },
    async replay(chapter: Chapter) {
      if (!ui.getState().ready || director.playing) return;
      director.stopGuide();
      trip?.abort();
      const at = anchorOf(rt, chapter.trigger)?.position;
      try {
        if (at) await fadeTo(at, undefined, life.signal);
      } catch {
        return;
      }
      void director.play(chapter);
    },
    /** Called a few times a second: entering an area, and walking into an unseen chapter. */
    tick() {
      const v = rt.visitor;
      const pipal = anchorOf(rt, 'chautara_tree')?.position;
      chautaraSong(pipal ? songNear(Math.hypot(pipal[0] - v.x, pipal[2] - v.z)) : 0);
      const here = areaAt(rt.layout, v.x, v.z);
      if (here && here !== area) {
        area = here;
        audio.area(here);
        const placeId = AREA_TO_PLACE[here];
        if (placeId && placeId !== 'intro') setWorldPlace(placeId);
      }
      if (held || !ui.getState().ready || director.playing || director.guiding || ui.getState().card || ui.getState().fade || chatOpen()) return;
      const seen = ui.getState().seen;
      for (const chapter of chapters) {
        if (seen.includes(chapter.id)) continue;
        const a = anchorOf(rt, chapter.trigger);
        if (a && Math.hypot(a.position[0] - v.x, a.position[2] - v.z) <= (a.radius ?? 6)) {
          void director.play(chapter);
          return;
        }
      }
    },
    dispose() {
      life.abort();
      unsubscribe();
      director.dispose();
      window.clearTimeout(noteTimer);
      endWalk(rt);
      audio.score(null);
      chautaraSong(0);
      captionStore.getState().clear();
      bubbleStore.getState().clear();
      ui.setState({ chapter: null, card: null, guiding: false, ready: false, note: null, fade: false, effects: null, map: false, riding: false });
    },
  };
}

export type Session = ReturnType<typeof createSession>;
export type { LayoutFile };
