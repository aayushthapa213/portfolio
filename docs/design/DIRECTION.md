# Design direction: "the cave mouth"

A cinematic, editorial portfolio, dark first. One person speaking, in first person, over a quiet frame.
The craft comes from type, space and restraint, not from decoration.

## Type

All self-hosted, latin only, `font-display: swap`. No CDN.

| Role | Face | Use |
|---|---|---|
| Display | Newsreader Variable (opsz) | Headings, wght 300 to 500. Italic for one accent word in the hero only |
| Text | Schibsted Grotesk Variable | Body and controls, 400 / 500 / 600 |
| Mono | JetBrains Mono 400 | Chapter numerals, metadata, the lower-third index. Nothing else |

Newsreader's full opsz files are about 280 KB, so `scripts/subset-fonts.mjs` limits them to the weights and
characters the site uses (SIL OFL 1.1). All fonts together stay near 150 KB. The upright cut is preloaded.

Scale (fluid): hero `clamp(4rem, 15vw, 10rem)` / 0.9 · h1 `clamp(2.75rem, 9vw, 5.5rem)` / 1 ·
h2 `clamp(2rem, 6vw, 3.25rem)` / 1.05 · h3 `1.5rem` · body `1.0625rem` / 1.65 · small `0.875rem` ·
mono `0.75rem`, tracked 0.08em.

## Colour

| Token | Value | Use |
|---|---|---|
| void | `#080B12` | Base |
| ink | `#EDE8DF` | Text, primary button |
| stone | `#8A8F98` | Secondary text |
| hairline | `#232B3A` | Rules |
| ember | `#E5483B` | Primary button hover and the focus ring. Nowhere else |

No gradients, except the bottom scrim over imagery.

## Space and layout

4px base; section rhythm `clamp(5rem, 12vw, 9rem)`. Content width 72rem, gutters 1.25rem / 2.5rem.
Left aligned and asymmetric: a narrow label column and a wide content column on desktop, one column on a
phone (designed at 390×844 first). Lists are separated by hairlines, not boxed in cards. Corners are square.

## Hero

Full viewport still of the cave mouth (`public/images/hero.webp`, 150 KB or less; a dark solid until the
renders exist). Mono metadata top left. In the lower left third: "Hi, I'm / Aayush.", one sentence, one
primary button ("Enter the world") and three text links. No live 3D and no GSAP on the landing.

## Motion

One entrance: 600 ms rise and fade, `cubic-bezier(.2,.7,.2,1)`, staggered 80 ms. Hover changes colour only.
Everything is off under `prefers-reduced-motion`.

## Exploration mode

The world takes the whole viewport. Over it: Menu top left, Exit top right, a lower-third (index, title,
caption) and the controls centred at the bottom. Panels are flat dark sheets with a hairline.

## Not here

Decorative dots, gradient blobs, a small label above every heading, emoji, rounded glass cards.
