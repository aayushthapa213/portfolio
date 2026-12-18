/**
 * The Director plays chapters and Guide me. It owns the order of events only: everything it touches (camera, robot,
 * words, sound, walking) is passed in, so it is tested without a scene.
 */
import type { BoardContent, Chapter, ChapterBeat, ChapterId, RobotCue, Vec3 } from './contracts.ts';

export interface DirectorDeps {
  /** Letterbox and title card; null puts both away. */
  show(chapter: Chapter | null, phase: 'title' | 'playing'): void;
  look(id: ChapterId): void;
  camera: {
    /** Starts the chapter's opening move. */
    open(chapter: Chapter): void;
    to(anchorId: string): void;
    /** Back to the visitor's eye. */
    release(): void;
  };
  cue(cue: RobotCue, signal: AbortSignal): Promise<void>;
  /** Speaks one beat and resolves when it has been said and can be read. `film` shows it as a subtitle. */
  say(beat: Pick<ChapterBeat, 'speaker' | 'say' | 'clip'>, film: boolean, signal: AbortSignal): Promise<void>;
  wait(ms: number, signal: AbortSignal): Promise<void>;
  seen(id: ChapterId): void;
  /** Takes the visitor to a point, the robot leading. */
  travel(to: Vec3, stopShort: number, signal: AbortSignal): Promise<void>;
  anchorPosition(id: string): Vec3 | null;
  openBoard(board: BoardContent): void;
  progress: { get(): number; set(n: number): void };
}

export const TITLE_MS = 1200;
export const LEAD_IN_MS = 200;
/** The only pause between two beats: a breath after the clip ends. */
export const BEAT_GAP_MS = 300;
const BOARD_MS = 5000;

export type Stop = { kind: 'chapter'; chapter: Chapter } | { kind: 'board'; board: BoardContent };

/** Guide me's order: chapters 1 and 2, the two talking boards in the square, then chapters 3 to 5. */
export function guideStops(chapters: readonly Chapter[], boards: readonly BoardContent[]): Stop[] {
  const sorted = [...chapters].sort((a, b) => a.n - b.n).map((chapter): Stop => ({ kind: 'chapter', chapter }));
  const talking = boards.filter((b) => b.talk).slice(0, 2).map((board): Stop => ({ kind: 'board', board }));
  const at = sorted.filter((s) => s.kind === 'chapter' && s.chapter.n <= 2).length;
  return [...sorted.slice(0, at), ...talking, ...sorted.slice(at)];
}

export type GuideEnd = 'finished' | 'stopped';

export function createDirector(deps: DirectorDeps) {
  let chapterRun: AbortController | null = null;
  let guideRun: AbortController | null = null;
  let stepRun: AbortController | null = null;

  async function play(chapter: Chapter): Promise<void> {
    if (chapterRun) return;
    const run = (chapterRun = new AbortController());
    const { signal } = run;
    deps.look(chapter.id);
    deps.show(chapter, 'title');
    deps.camera.open(chapter);
    /** Runs one step. A tap (`advance`) ends just this step and the chapter goes on. */
    async function step(go: (stepSignal: AbortSignal) => Promise<void>): Promise<void> {
      const own = (stepRun = new AbortController());
      try {
        await go(AbortSignal.any([signal, own.signal]));
      } catch (error) {
        if (signal.aborted || !own.signal.aborted) throw error;
      } finally {
        if (stepRun === own) stepRun = null;
      }
    }
    try {
      await step((s) => deps.wait(TITLE_MS, s));
      deps.show(chapter, 'playing');
      await step((s) => deps.wait(LEAD_IN_MS, s));
      for (const beat of chapter.beats) {
        if (beat.cam) deps.camera.to(beat.cam);
        // The robot walks, points or turns while it talks. The next beat's cue replaces this one, so nothing waits on it.
        if (beat.cue) void deps.cue(beat.cue, signal);
        // A robot line with a recording is the voice-over; everything else is said in the scene.
        await step(async (s) => {
          if (beat.say) await deps.say(beat, beat.speaker === 'robot' && !!beat.clip, s);
          await deps.wait(beat.holdMs ?? BEAT_GAP_MS, s);
        });
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      run.abort();
      deps.seen(chapter.id);
      deps.show(null, 'playing');
      deps.camera.release();
      chapterRun = null;
    }
  }

  async function guide(stops: readonly Stop[]): Promise<GuideEnd> {
    if (guideRun) return 'stopped';
    const run = (guideRun = new AbortController());
    const { signal } = run;
    try {
      let i = deps.progress.get();
      if (i >= stops.length) i = 0;
      for (; i < stops.length; i++) {
        deps.progress.set(i);
        const stop = stops[i]!;
        const to = deps.anchorPosition(stop.kind === 'chapter' ? stop.chapter.trigger : stop.board.anchor);
        if (to) await deps.travel(to, stop.kind === 'board' ? 5 : 2.5, signal);
        if (signal.aborted) return 'stopped';
        if (stop.kind === 'chapter') await play(stop.chapter);
        else {
          deps.openBoard(stop.board);
          await deps.wait(BOARD_MS, signal);
        }
        if (signal.aborted) return 'stopped';
      }
      deps.progress.set(0);
      return 'finished';
    } catch (error) {
      if (!signal.aborted) throw error;
      return 'stopped';
    } finally {
      guideRun = null;
    }
  }

  return {
    play,
    guide,
    skip: () => chapterRun?.abort(),
    /** The visitor taps: this beat ends now, its clip with it, and the next begins. */
    advance: () => stepRun?.abort(),
    stopGuide: () => guideRun?.abort(),
    get playing() {
      return chapterRun !== null;
    },
    get guiding() {
      return guideRun !== null;
    },
    dispose() {
      guideRun?.abort();
      chapterRun?.abort();
    },
  };
}

export type Director = ReturnType<typeof createDirector>;

/** A timer that rejects as soon as the signal aborts. */
export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(id);
      reject(signal.reason);
    };
    const id = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** How long a line with no sound stays up: about 18 characters a second, never under 1.2 s. */
export const readingMs = (text: string): number => Math.max(1200, Math.round((text.length / 18) * 1000));
