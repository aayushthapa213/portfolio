# Architecture

A static single-page app. No backend, no router library.

## Structure

```text
src/
  app/          entry, App, routes, opening screen, capability detection, error boundary
  components/   navigation, overlays (dialog), buttons, accessibility helpers, page frame
  features/     projects, skills, resume, contact, chapter-map
  data/         typed content, read helpers (select.ts), validation schema (schema.ts)
  stores/       experienceStore, uiStore (Zustand)
  hooks/        useRoute
  utils/        nav.ts (hash routes and history)
  styles/       design tokens and global styles
scripts/        content validation, bundle size budget
tests/unit/     content, state, routes, render smoke tests
```

ESLint enforces the direction of imports: `data` imports nothing else, `stores` and `utils` may read `data`,
UI folders never import `app`, 3D packages or the zod schema.

## Data flow

`data/*.ts` → `data/select.ts` → views. Every owner-supplied field is `Approved<T>`: an approved value or the
TODO literal. TODO renders as visible text and never becomes a link. `npm run validate:content` checks the
same data in CI.

## Routes

| Hash | View |
|---|---|
| (empty) | Opening screen |
| `#projects`, `#projects/SLUG` | Grid, case study dialog |
| `#skills` | Skills and background |
| `#chapters`, `#chapters/ID` | Chapter map, 2D chapter view |
| `#resume`, `#resume/print` | Résumé, printable résumé |
| `#contact` | Contact |

## State boundaries

- **URL:** current view and open case study.
- **experienceStore:** current chapter, intro done, mute, quality, device tier, reduced motion, whether 3D is allowed.
- **uiStore:** mobile menu.
- Everything else is local component state.

## Where 3D plugs in (Phase 2)

- New code goes in `src/experience/`, loaded with `React.lazy` after first paint, and only when
  `experienceStore.canRender3d` is true. It is the only folder that will import 3D packages.
- The scene reads the chapter from the route or `experienceStore`, using the same chapter IDs
  (`data/types.ts`) and hash routes as the 2D views.
- The HTML views stay as the fallback and the source of all text.
- `app/boot.ts` already detects WebGL2, weak or software renderers, `?lite=1` and reduced motion.
- A lost WebGL context or failed chunk load must leave the 2D views working.

## Deploy target

Cloudflare Workers static assets with single-page-application fallback (`wrangler.jsonc`: asset-only Worker,
`dist/`, no routes). Nothing is deployed from this repository yet.
