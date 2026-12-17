/** The five chapters and the billboards. Robot lines come from narration.ts, so subtitle and recording cannot drift. */
import type { BoardContent, Chapter, ChapterBeat, RobotCue } from '../contracts.ts';
import { NARRATION, type ClipId } from './narration.ts';

/** How long a line needs on screen when there is no sound to wait for. */
export const readingMs = (text: string): number => Math.max(2200, Math.round(text.length * 62));

export const SPEAKERS = { elder: 'Old man', didi: 'Didi', youth: 'Young man' } as const;

function robot(clip: ClipId, extra: { cue?: RobotCue; cam?: string } = {}): ChapterBeat {
  const say = NARRATION[clip];
  return { speaker: 'robot', say, clip, holdMs: readingMs(say), ...extra };
}
/** Villagers are captions only. DRAFT. */
function villager(who: keyof typeof SPEAKERS, say: string): ChapterBeat {
  return { speaker: SPEAKERS[who], say, holdMs: readingMs(say) };
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'c1_finding', n: 1, title: 'Welcome to the village', area: 'gate', trigger: 'trig_c1',
    beats: [
      robot('c1-01', { cam: 'cam_c1_a', cue: { do: 'face', at: 'visitor' } }),
      robot('c1-02'),
      robot('c1-03', { cam: 'cam_c1_b', cue: { do: 'point', at: 'lm_village' } }),
      robot('c1-04', { cue: { do: 'face', at: 'visitor' } }),
    ],
  },
  {
    id: 'c2_stories', n: 2, title: 'Stories into pictures', area: 'studio_lane', trigger: 'trig_c2',
    beats: [
      robot('c2-01', { cam: 'cam_c2_a', cue: { do: 'point', at: 'lm_studio_door' } }),
      robot('c2-02', { cam: 'cam_c2_b' }),
      robot('c2-03'),
      robot('c2-04', { cue: { do: 'face', at: 'visitor' } }),
    ],
  },
  {
    id: 'c3_code', n: 3, title: 'From timelines to code', area: 'workshop_yard', trigger: 'trig_c3',
    beats: [
      robot('c3-01', { cam: 'cam_c3_a', cue: { do: 'point', at: 'lm_workshop_racks' } }),
      robot('c3-02', { cam: 'cam_c3_b' }),
      robot('c3-03', { cue: { do: 'face', at: 'visitor' } }),
    ],
  },
  {
    id: 'c4_pipal', n: 4, title: 'Under the pipal', area: 'chautara', trigger: 'trig_c4',
    beats: [
      robot('c4-01', { cam: 'cam_c4_a', cue: { do: 'point', at: 'lm_pipal' } }),
      robot('c4-02', { cam: 'cam_c4_b', cue: { do: 'state', state: 'greeting' } }),
      villager('elder', 'Then sit with us a while.'),
      robot('c4-03'),
      villager('didi', 'Tea first. Stories after.'),
      robot('c4-04', { cue: { do: 'face', at: 'visitor' } }),
      robot('c4-05'),
    ],
  },
  {
    id: 'c5_contact', n: 5, title: 'Where to find him', area: 'hill_view', trigger: 'trig_c5',
    beats: [
      robot('c5-01', { cam: 'cam_c5_a', cue: { do: 'face', at: 'visitor' } }),
      robot('c5-02', { cam: 'cam_c5_b', cue: { do: 'point', at: 'lm_village_view' } }),
      robot('c5-03', { cue: { do: 'face', at: 'visitor' } }),
    ],
  },
];

const atlas = (name: string) => ({ t1: `world2/boards/${name}-1024.webp`, t2: `world2/boards/${name}-2048.webp` });

export const BOARDS: BoardContent[] = [
  {
    id: 'b1', anchor: 'board_b1', title: 'The Lamjung Drop',
    line: 'A storefront for a water company in Lamjung, plus an admin area for inventory, sales and accounting.',
    atlas: atlas('lamjung-drop'), link: 'https://lamjung-drop.aayushthapaa213.workers.dev', talk: true,
  },
  {
    id: 'b2', anchor: 'board_b2', title: 'ShopIt Nepal (a personal prototype)',
    line: 'A grocery store, an operations dashboard and an API in one TypeScript project.',
    atlas: atlas('shopit-nepal'), link: 'https://shopit-nepal-ach1.vercel.app', talk: true,
  },
  {
    id: 'b4', anchor: 'board_b4', title: 'More of his work', line: 'The rest of Aayush’s projects.',
    atlas: { t1: '', t2: '' }, link: '#projects', talk: false,
  },
];

/** What the robot says at a board with `talk: true`. */
export const BOARD_CLIPS: Partial<Record<string, ClipId>> = { b1: 'board-lamjung-drop', b2: 'board-shopit-nepal' };

/** Ambient talk at the chautara. DRAFT: everyday talk, nothing about Aayush, nothing about real people. */
export const AMBIENT: readonly (readonly { who: keyof typeof SPEAKERS; say: string }[])[] = [
  [{ who: 'elder', say: 'Namaste. Sit, sit, the stone is still warm.' }, { who: 'didi', say: 'The tea’s ready, who wants a glass?' }],
  [{ who: 'youth', say: 'Same match again this evening?' }, { who: 'elder', say: 'If your knees can keep up with mine.' }],
  [{ who: 'didi', say: 'The fields look good this year.' }, { who: 'elder', say: 'The rain came on time. That’s all a farmer asks.' }],
  [{ who: 'youth', say: 'Is that little fellow new around here?' }, { who: 'didi', say: 'He shows people round. Polite one, too.' }],
];
