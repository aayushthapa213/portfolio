/**
 * The allow-listed tools and the keyword matcher. No DOM and no React: the Worker and the page both import this, so
 * "take me to the bazaar" works the same online, offline and when the model is out of quota.
 * Every reply here is fixed text, which is why each one can ship as a pre-rendered voice clip.
 */
export const GO_PLACES = ['intro', 'story', 'skills', 'projects', 'project:lamjung-drop', 'project:shopit-nepal', 'horizon', 'contact', 'ping'] as const;
export type GoPlace = (typeof GO_PLACES)[number];
export const isGoPlace = (id: unknown): id is GoPlace => (GO_PLACES as readonly unknown[]).includes(id);

/** describeLandmark(id): approved descriptions only. Keys are the semantic place ids from src/data/places.ts. */
export const LANDMARKS: Record<string, string> = {
  intro: 'This is the village gate, where the walk through Aayush’s world begins.',
  story: 'This part is about how he started: video editing first, then software, web development and AI-powered apps.',
  skills: 'This is his workshop. He builds full-stack web apps with React, Next.js and Node.',
  projects: 'This is the bazaar, where his projects are up. The Lamjung Drop and ShopIt Nepal are the two I can tell you about.',
  'project:lamjung-drop': 'That’s The Lamjung Drop, a website he built for a water company in Lamjung: a public storefront plus an admin area.',
  'project:shopit-nepal': 'That’s ShopIt Nepal, his personal prototype of a better grocery store experience. It isn’t the official site.',
  experiments: 'This is a quieter corner for things he is still exploring. I don’t know the details yet.',
  horizon: 'This is the river ghat, down by the water. A good place to stop for a moment.',
  'river-bend': 'This is a quiet bend in the small river.',
  contact: 'This is the hill view, above the village. You’ll find the ways to reach Aayush here.',
};

export interface Intent {
  id: string;
  reply: string;
  go?: GoPlace;
}

const GO: Record<GoPlace, { reply: string; words: RegExp }> = {
  'project:lamjung-drop': { reply: 'Sure, let’s go and see The Lamjung Drop.', words: /\b(lamjung drop|water (company|project|site|website))\b/ },
  'project:shopit-nepal': { reply: 'Sure, let’s go and see ShopIt Nepal.', words: /\b(shop ?it|grocery)\b/ },
  projects: { reply: 'Sure, to the projects in the bazaar.', words: /\b(projects?|bazaar|museum|gallery|portfolio)\b/ },
  skills: { reply: 'Sure, to the skills workshop.', words: /\b(skills?|workshop)\b/ },
  story: { reply: 'Sure, let’s go to where his story starts.', words: /\b(story|editing studio|studio|valley)\b/ },
  contact: { reply: 'Sure, up to the hill view. You can reach him from there.', words: /\b(contact|hill view|meeting (spot|place)|pavilion)\b/ },
  horizon: { reply: 'Sure, down to the river.', words: /\b(river( bend| ghat)?|ghat)\b/ },
  ping: { reply: 'Sure, to the ping, the big bamboo swing we put up for Dashain. You can have a turn.', words: /\b(swing|ping|linge ping|jhula)\b/ },
  intro: { reply: 'Sure, back to the village gate.', words: /\b(start|beginning|entrance|gate|cave|intro)\b/ },
};

export const TIRED = 'I’m a bit tired of talking for now. I can still walk you around: try “show me the projects” or “take me to the workshop”.';
export const UNKNOWN = 'I don’t know that yet.';
export const PRIVATE = 'That’s personal, so I’ll leave it to Aayush. Ask me about his work instead.';
const HELLO = 'Hi, I’m Aayush Jr. Ask me about Aayush’s work, or say “show me the projects”.';
const WHO_ROBOT = 'I’m Aayush Jr., a mini Aayush who shows people around Aayush’s work.';

const clipId = (kind: string, id: string) => `${kind}-${id.replace(':', '-')}`;

/** Every fixed line, by id: the clip generator and the clip player share these ids. */
export const FIXED_LINES: Record<string, string> = {
  hello: HELLO,
  'who-robot': WHO_ROBOT,
  private: PRIVATE,
  tired: TIRED,
  unknown: UNKNOWN,
  // TODO(audio): the ping's line has no recording yet, so it is text only and stays out of this table.
  ...Object.fromEntries(GO_PLACES.filter((p) => p !== 'ping').map((p) => [clipId('go', p), GO[p].reply])),
  ...Object.fromEntries(Object.entries(LANDMARKS).map(([id, text]) => [clipId('look', id), text])),
};

const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const PERSONAL = /\b(how old|his age|age|birthday|born|salary|earns?|income|money does|phone number|mobile number|home address|where does he live|girlfriend|boyfriend|married|dating|relationship|his (family|parents?|father|mother|dad|mom|health)|religion|caste)\b/;
const MOVE = /\b(take me|go to|bring me|show me|lets go|let us go|lead me|walk me|i want to see|can (i|we) see|open)\b/;
const LOOK = /^(what( is|s)? (this|that)( place| thing)?|where am i|what am i looking at|whats this view|what is this view)$/;

/**
 * Matches only the obvious: greetings, "take me to X", "what is this?" and personal questions. Anything else is null
 * and goes to the model. `at` is the landmark the visitor is looking at, else the place they are standing in.
 */
export function matchIntent(message: string, at?: string | null): Intent | null {
  const m = normalise(message);
  if (!m) return null;
  if (PERSONAL.test(m)) return { id: 'private', reply: PRIVATE };
  if (/^(hi|hii+|hey|hello|namaste)( there| aayush( jr| junior)?)?$/.test(m)) return { id: 'hello', reply: HELLO };
  if (/^(who are you|what are you|whats your name|what is your name)$/.test(m)) return { id: 'who-robot', reply: WHO_ROBOT };
  if (LOOK.test(m)) {
    const id = at && Object.hasOwn(LANDMARKS, at) ? at : 'intro';
    return { id: clipId('look', id), reply: LANDMARKS[id]! };
  }
  const bare = m.split(' ').length <= 3;
  if (MOVE.test(m) || bare) {
    for (const place of Object.keys(GO) as GoPlace[]) {
      if (GO[place].words.test(m)) return { id: clipId('go', place), reply: GO[place].reply, go: place };
    }
  }
  return null;
}
