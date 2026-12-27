# Architecture

A React single-page app served by one Cloudflare Worker, which also answers `/api/*`. No router library and no
database beyond one Durable Object that keeps daily counts.

## Structure

```text
src/
  app/          entry, App, routes, capability detection, error boundary, ExperienceHost
  features/     interview (the home page), chat (the village robot), projects, skills, resume, contact,
                chapter-map, bubble, sound, landing (an earlier home page, no longer shown)
  world2/       the 3D village: scene, HUD, map, audio, chapters, the bamboo swing
  experience/   the lazy 3D entry, shared canvas, robot, and the first 3D world (kept behind ?world=1)
  components/   header, footer, dialog, buttons, accessibility helpers
  data/         typed content, read helpers, validation schema
  stores/       Zustand stores
  hooks/  utils/  styles/
worker/         the Worker: chat, speech, budget, video byte ranges
scripts/        build steps and checks
tools/          Blender and audio scripts that make the assets
tests/unit/     Vitest
public/         assets copied as they are; _headers sets the content security policy
```

ESLint enforces the main import rules (`eslint.config.js`): `data` imports nothing else, UI folders never import
`app` or the 3D packages, and the zod schema never reaches the browser.

## The home page

`app/Home.tsx` renders `features/interview`. The text and controls are plain DOM and appear first; the dot face
(`face/`, raw WebGL) and its point file are fetched after paint. `session.ts` is the conversation as a state
machine with no React in it. Each topic opens a stage (projects, skills, journey, contact) whose code loads
separately. While the 3D world or a case study covers the page, the landing stops its microphone, audio,
requests and frame loops.

## Data flow

`data/*.ts` to `data/select.ts` to the views. Each owner-supplied field is `Approved<T>`: an approved value or
`TODO`, which is left out of production. `npm run validate:content` checks the same data in CI. The build scripts
read it to write the no-JavaScript text of `index.html`, the sitemap and the project pages.

## Routes

| Address | View |
|---|---|
| `/` | Home: the AI version |
| `/projects/SLUG/`, older `#projects/SLUG` | Case study; the path also has a static page |
| `#projects`, `#skills`, `#education`, `#contact` | Pages |
| `#chapters`, `#chapters/ID` | The story as text |
| `#resume`, `#resume/print` | Résumé |
| `#journey`, `#journey/PLACE` | The 3D village; the Prologue as text where 3D is not allowed |

`utils/nav.ts` is the only route scheme. The village and a case study are layers over the page the visitor left,
which stays rendered, so scroll position and focus survive (`useLayers` in `app/App.tsx`).

## The Worker

`worker/index.ts` exports the handler (`brain.ts`) and the `Budget` Durable Object (`budget.ts`).

| Request | What it does |
|---|---|
| `POST /api/chat` | Server-sent events. `persona: "aayush"` is the home page; without it, the village robot |
| `POST /api/tts` | MP3 of a signed reply (home page) or a short robot line |
| `GET /api/quota` | What this visit has left |
| `GET /api/health` | The models in use |
| `GET /videos/*` | Recordings, answered in byte ranges for Safari (`range.ts`) |

The `/api` routes other than health accept only requests that the browser marks as coming from the site itself.

One home-page question:

1. The page sends the message, its recent turns, a random visit id and whether it was spoken.
2. A spoken question takes one of the visit's voice questions from the budget.
3. A common question is answered from `brain/answers.ts`. Otherwise the rate limit and the day's chat share are
   checked and the model is called with the approved facts.
4. Model text passes the sentence gate (`aayush.ts`) on its way out.
5. For a spoken question the finished reply is signed. `/api/tts` speaks exactly that text once.

If the Worker cannot be reached, the page answers common questions from the same list (`interview/offline.ts`).
If the Durable Object is missing, text still works and the AI version does not speak.

## The 3D village

`app/ExperienceHost.tsx` lazy-loads `world2/World2.tsx` (or `experience/ExperienceCanvas.tsx` with `?world=1`),
so three.js stays out of the first load. 3D needs hardware WebGL2 and a quality setting other than Lite. A frame
governor (`world2/governor.ts`) removes effects when frames are slow. The chautara song is YouTube's own embedded
player, fetched only when the visitor comes near.

## Build and deploy

`npm run build` runs Vite, then `scripts/write-pages.ts`. `wrangler.brain.jsonc` publishes `dist/` as static
assets with the Worker in front of `/api/*` and `/videos/*`. CI (`.github/workflows/ci.yml`) checks types, lint,
content, tests, the build and the bundle budget. `preview.yml` puts `main` on GitHub Pages without the Worker.
See [docs/DEPLOY.md](docs/DEPLOY.md).
