# Finding Aayush

The portfolio of Aayush Thapa. The long-term idea is a short, cinematic 3D journey; the product is the
portfolio itself: projects, skills, background, résumé and contact, readable as normal HTML.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | 2D portfolio shell | Built; most owner content still pending |
| 2 | 3D foundation (canvas, one grey-box scene, fallback) | Built; not yet tested across devices |
| 3 | Vertical slice (Prologue, Valley and Terrace, one Gallery pedestal) | Built; not tested on a physical phone |
| 4 to 5 | Remaining chapters, polish and release | Not started |

Unapproved content shows as `TODO — OWNER INPUT REQUIRED`. The site is not ready for release while any of
those remain. The 3D scenes are grey-boxes, and there is no audio yet. Accessibility has not been
checked with automated tooling or assistive technology.

## The 3D journey

**Enter the world** (or `#journey`) opens it full screen when the device has hardware WebGL2 and quality is not
Lite; High is the default. Otherwise the same content shows in 2D. On-screen buttons change the view, talk to
Kiri and open the map. A menu leads to projects, résumé, contact and quality settings. The arrow keys and `M`
work while the world is focused; `Esc` closes one layer, then exits, as do the Exit button and browser Back.

## Design

See [docs/design/DIRECTION.md](docs/design/DIRECTION.md). Fonts are self-hosted (SIL OFL 1.1);
`node scripts/subset-fonts.mjs` rebuilds the Newsreader cuts.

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

Runtime: `react`, `react-dom`, `zustand`, and for the lazily loaded 3D journey only:

| 3D dependency | Why |
|---|---|
| `three` | WebGL renderer and scene graph |
| `@react-three/fiber` | The scene as React components, with disposal on unmount |
| `@react-three/drei` | `ContactShadows`, the soft ground shadow on High quality |
| `gsap` | Camera moves between shots (core only). GreenSock's standard "no charge" licence, not an OSI licence |

| Dev dependency | Why |
|---|---|
| `vite`, `@vitejs/plugin-react`, `typescript`, `@types/*` | Build and type checking (`@types/three` for the scene) |
| `tailwindcss`, `@tailwindcss/vite` | Styling and design tokens |
| `eslint`, `@eslint/js`, `typescript-eslint` | Lint and import boundaries |
| `@fontsource-variable/newsreader`, `@fontsource-variable/schibsted-grotesk`, `@fontsource/jetbrains-mono` | The self-hosted fonts |
| `subset-font` | Cuts Newsreader down to size (run by hand) |
| `zod` | Content validation in scripts and tests; never shipped to the browser |
| `vitest`, `jsdom` | Unit tests |
| `@testing-library/react`, `/dom`, `/user-event` | Render tests for keyboard behaviour: Esc, focus trap, focus return |

## 3D assets

`public/models/kiri.glb` is generated from `tools/blender/kiri.py` with Blender 4.5 or newer:

```sh
blender -b --python tools/blender/kiri.py
npx -y @gltf-transform/cli optimize public/models/kiri.glb public/models/kiri.optimized.glb --compress false --simplify false --flatten false --join false --instance false --palette false --texture-compress false
node -e "const fs=require('node:fs'); fs.copyFileSync('public/models/kiri.optimized.glb','public/models/kiri.glb'); fs.unlinkSync('public/models/kiri.optimized.glb')"
```

The export contract is a single `Kiri` root, feet at the origin, front facing glTF +Z, +Y up, applied
transforms, a six-joint skin and the `Idle` and `Look` animation clips. The model stays within 8,000
triangles and 300 KB. Its restrained red core uses `KHR_materials_emissive_strength`. The script
creates one embedded 128×128 map for 0.55–0.85 roughness variation and samples it for subtle body
speckle; all geometry,
materials and previews are original and script-generated, with no third-party assets. The asset is
self-made and carries no third-party licence. Optimization leaves compression and simplification off
and preserves the single root node.
