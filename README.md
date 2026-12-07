# Finding Aayush

The portfolio of Aayush Thapa. The long-term idea is a short, cinematic 3D journey; the product is the
portfolio itself: projects, skills, background, résumé and contact, readable as normal HTML.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | 2D portfolio shell | Built; most owner content still pending |
| 2 | 3D foundation (canvas, one grey-box scene, fallback) | Not started |
| 3 to 5 | Vertical slice, remaining chapters, polish and release | Not started |

Unapproved content shows as `TODO — OWNER INPUT REQUIRED`. The site is not ready for release while any of
those remain. There is no 3D scene and no audio yet. Accessibility has not been checked with automated
tooling or on real devices.

## Run

Needs Node 22.18 or newer (CI uses 24) and npm.

```sh
npm ci
npm run dev        # local server
npm run build      # production build into dist/
npm run preview    # serve the build
```

## Check

```sh
npm run typecheck
npm run lint
npm test
npm run validate:content   # schema and content rules; reports how many fields are still TODO
npm run size               # JavaScript size budget, after a build
```

## Editing content

Content lives in `src/data/`. A field is either `TODO` or `{ value, verified: true }`. Use the second form only
for facts the owner has approved. A private repository never carries a URL.

## Dependencies

Runtime: `react`, `react-dom`, `zustand`.

| Dev dependency | Why |
|---|---|
| `vite`, `@vitejs/plugin-react`, `typescript`, `@types/*` | Build and type checking |
| `tailwindcss`, `@tailwindcss/vite` | Styling and design tokens |
| `eslint`, `@eslint/js`, `typescript-eslint` | Lint and import boundaries |
| `zod` | Content validation in scripts and tests; never shipped to the browser |
| `vitest`, `jsdom` | Unit tests |
| `@testing-library/react`, `/dom`, `/user-event` | Render tests for keyboard behaviour: Esc, focus trap, focus return |
