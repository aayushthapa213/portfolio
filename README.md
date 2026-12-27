# aayush04: the portfolio of Aayush Thapa

**Live: [aayush04.com.np](https://aayush04.com.np/)**

A portfolio you can talk to. The home page is an AI version of Aayush, drawn as a face of small dots, that
answers questions by voice or text about projects, skills and education. A 3D village covers the same story
on foot. Every project also has a plain HTML case study.

![The home page: a portrait drawn with dots beside the words "Hi, I'm Aayush. Ask me anything."](public/images/share-aayush.jpg)

React, TypeScript and Vite on one Cloudflare Worker with Workers AI and a Durable Object. three.js for the
village, raw WebGL for the face.

## Worth reading

| What | How it works | Code |
|---|---|---|
| Answers stay on approved facts | Common questions get written answers with no model call. The rest go to Llama 3.1 8B with a fixed list of facts. Earlier replies sent by the browser are dropped, so a forged one cannot steer it. | [worker/brain.ts](worker/brain.ts), [worker/aayush.ts](worker/aayush.ts) |
| Sentence gate | Model text is released one whole sentence at a time. A sentence with a banned phrase, a link, a number the facts do not hold, or a claim about age, experience, pay or family is never sent. | `sentenceGate` in [worker/aayush.ts](worker/aayush.ts) |
| Budget and visitor limits | One Durable Object counts the day's AI allowance, a few voice questions per visit and caps per address. Addresses are kept only as a salted HMAC, and the salt is deleted with the day. | [worker/budget.ts](worker/budget.ts) |
| Signed speech | The AI version only speaks a reply that the server signed for that visit, once, within two minutes. | [worker/budget.ts](worker/budget.ts) |
| No conversation stored | The Worker writes no transcript and its request logs are off. The browser keeps recent turns so follow-up questions work. | [wrangler.brain.jsonc](wrangler.brain.jsonc) |
| The dot face | One `gl.POINTS` draw call. Head turn, blinks and lip shapes are computed for the vertex shader; without WebGL the same dots are drawn still on a 2D canvas. | [src/features/interview/face/](src/features/interview/face/) |
| Voice and captions | The browser's speech recognition listens, a stock synthetic voice replies, and the caption reveals words in step with the audio. Without recognition you type. | [src/features/interview/](src/features/interview/) |
| The 3D village | React Three Fiber, loaded only on entry. Terrain and houses are built by Blender scripts, the snow range from real elevation data, and effects step down when frames get slow. | [src/world2/](src/world2/), [tools/blender/](tools/blender/) |
| A static page per project | The build writes `projects/<slug>/index.html` with its own title, link preview, JSON-LD and full text. | [scripts/pages.ts](scripts/pages.ts) |
| Bundle budget | CI fails if the first-load JavaScript, all JavaScript or the fonts exceed their limits. | [scripts/check-bundle-size.mjs](scripts/check-bundle-size.mjs) |

[ARCHITECTURE.md](ARCHITECTURE.md) has the routes, data flow and deployment.

## How it was made

AI agents were used to design, code and check this project, and Aayush makes the decisions. The site says the
same: "I use AI agents to build faster, and I make the decisions."

## Run it

Node 22.18 or newer (CI uses 24) and npm.

```sh
npm ci
npm run dev        # site only; the AI answers from the local list of common questions
npm run build      # production build into dist/
npm run preview    # serve the build, still without the Worker
```

With the AI, after a build:

```sh
npx wrangler dev -c wrangler.brain.jsonc   # http://127.0.0.1:8787
```

This needs a Cloudflare login, and model calls spend the account's Workers AI allowance, even locally.

## Check it

```sh
npm run typecheck
npm run lint
npm test
npm run validate:content             # content schema and rules
npm run build
npm run size                         # the bundle budget, after a build
node scripts/check-chat-e2e.mjs      # the real Worker and Durable Object code with a mocked model
npm run check:pointer                # real mouse and touch events in Chrome, after a build
```

The last one needs Chrome; set `CHROME=<path>` if it is not found.

## Edit the content

- Facts shown on pages live in [src/data/](src/data/). A field is either `TODO` or `{ value, verified: true }`.
  A `TODO` field is left out of the production site (`?drafts` shows it). A private repository never gets a link.
- What the AI may say is written separately: `AAYUSH_FACTS` in [worker/aayush.ts](worker/aayush.ts), the written
  answers in [src/features/interview/brain/answers.ts](src/features/interview/brain/answers.ts), and the village
  robot's facts in [worker/prompt.ts](worker/prompt.ts). Work history is in `brain/journey.ts` beside the answers.
- After changing a fact: `node scripts/write-fallback.mjs` (the text shown before JavaScript, and the sitemap) and
  `npm run resume:pdf` (the résumé PDF). Tests fail while either is out of date.

## Honest limits

- The facts given to the model limit it, and the sentence gate is a pattern filter. Neither proves an answer true:
  a wrong claim with no number and no listed phrase can get through.
- The sentence gate covers the AI version. The village robot relies on its prompt and fixed lines.
- The voice is a stock model voice, not Aayush's. Speech input is handled by the browser's own speech service,
  which not every browser has.
- The limits run on a free daily allowance. When it is spent, the AI voice stops and model questions can get an
  "I'm tired" line.
- The village robot's speech endpoint takes any short text. Its own limits are what bound it.
- The same facts live in several files and have to be kept in step by hand.
- Unit tests run in jsdom. The repository has no automated accessibility audit.

## Credits

Third-party models, sounds, textures, fonts and data are listed in [docs/CREDITS.md](docs/CREDITS.md). The
repository has no licence file, so no permission to reuse its code or content is granted by one.
