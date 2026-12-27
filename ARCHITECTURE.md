# Architecture

A static single-page app. No backend, no router library.

## Structure

```text
src/
  app/          entry, App, routes, opening screen, capability detection, error boundary, ExperienceHost
  experience/   the lazy 3D chunk: canvas, scene, camera stops, HTML journey controls
  components/   navigation, overlays (dialog), buttons, accessibility helpers, page frame
  features/     projects, skills, resume, contact, chapter-map
  data/         typed content, read helpers (select.ts), validation schema (schema.ts)
  stores/       experienceStore, uiStore (Zustand)
  hooks/        useRoute
  utils/        nav.ts (routes and history)
  styles/       design tokens and global styles
scripts/        content validation, bundle size budget
tests/unit/     content, state, routes, render smoke tests
```

ESLint enforces the direction of imports: `data` imports nothing else, `stores` and `utils` may read `data`,
UI folders never import `app`, 3D packages or the zod schema. Only `experience` imports 3D packages.

## Data flow

`data/*.ts` → `data/select.ts` → views. Every owner-supplied field is `Approved<T>`: an approved value or the
TODO literal. TODO renders as visible text and never becomes a link. `npm run validate:content` checks the
same data in CI.

## Routes

| Hash | View |
|---|---|
| (empty) | Opening screen |
| `#projects` | Grid |
| `/projects/SLUG/`, older `#projects/SLUG` | Case study dialog; the path also has a static page (`scripts/pages.ts`) |
| `#skills` | Skills and background |
| `#chapters`, `#chapters/ID` | Chapter map, 2D chapter view |
| `#resume`, `#resume/print` | Résumé, printable résumé |
| `#contact` | Contact |
| `#journey` | The full-screen 3D world; the Prologue text when 3D is not allowed |

The world and a case study are layers over the page the visitor left (`useLayers` in `app/App.tsx`), which stays
rendered so scroll position and focus survive. Under the world it is invisible, inert and scroll-locked.

## State boundaries

- **URL:** current view and open case study.
- **experienceStore:** current chapter, intro done, mute, quality, device tier, reduced motion, whether 3D is
  allowed, 2D/3D mode, session fallback, notice, scene ready.
- **ExperienceCanvas:** the journey (requested and shown stop) and the open panel.
- **uiStore:** mobile menu.
- Everything else is local component state.

## The 3D layer

- `app/ExperienceHost.tsx` lazy-loads `experience/ExperienceCanvas.tsx`. Nothing else pulls in 3D packages,
  so they stay out of the initial bundle.
- Only `#journey` or "Enter the world" enters 3D. The journey map moves the camera to built chapters
  (`BUILT_3D`); links to unbuilt chapters and fast-lane pages end the world. Exit, Esc and Back all leave it.
- High (pixel ratio up to 2, antialiasing) is the default on every device with hardware WebGL2.
- Three scenes (Prologue, Valley, Gallery stub); only the active one is mounted. Changing scene fades through
  dark while the camera passes a door; reduced motion cuts.
- Each scene is its own chunk, listed in `experience/scene/registry.ts`; a new scene adds one line there. The
  scenes either side of a stop are fetched in advance, and the old scene stays behind the dark threshold until
  the next has arrived. three and the shared parts stay in the main 3D chunk.
- The loading veil lifts after the first drawn frame and offers 2D after ten seconds. `kiri.glb` is preloaded
  but joins after that frame. `?perf` records `fa:*` performance marks.
- `public/models/kiri.glb` is optional. `ModelFallback` keeps the placeholder if it is missing or broken.
  Draco stays off, and `vite.config.ts` strips drei's unused decoder CDN address.
- A lost WebGL context sets a fallback that lasts for the browser tab. A failed load lasts until reload.
- The canvas draws on demand. A 30 fps ticker drives Kiri's idle and stops under reduced motion, in a hidden
  tab.
- No external assets: the scenes are grey-boxes built from primitives. Any asset added later must resolve through
  `import.meta.env.BASE_URL`, and must not come from a CDN.

## Deploy target

One Cloudflare Worker, `wrangler.brain.jsonc`: the static assets in `dist/` with single-page-application fallback, and
`/api/*` for the AI. See `docs/DEPLOY.md`.
