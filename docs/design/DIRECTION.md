# Design direction

One person speaking, in the first person. The craft comes from type, space and restraint. There are two looks:
graphite for the home page and the reading pages, golden hour for the 3D village. The values live in
`src/styles/` and `src/features/interview/interview.css`; this page says what they are for.

## Graphite (home and pages)

A matte near-black painted wall, bone ivory words, one light control. On the home page the face, in its own
colours, is the one strong colour. Bricolage Grotesque for headings, Instrument Sans for everything else.

| Token | Value | Use |
|---|---|---|
| `--iv-bg` | `#0b0b0b` | Ground |
| `--iv-text` | `#f1ece4` | Text |
| `--iv-muted` | `#c2bab0` | Secondary text |
| `--iv-line` | `#4a4542` | Rules |
| `--iv-second` | `#b5533c` | The live state |

Four text sizes, one pair of typefaces, one family of raised keys, one quiet frame for pictures. Phone first
(390x844), then side by side. One grid places the face, the words, the stage and the controls, so nothing can lie
on anything else.

## Golden hour (the village)

Warm umber night, cream, sun yellow, terracotta and pine green, read off the village itself. Fraunces for
headings and the robot's voice, Figtree for what you read and tap. Tokens are in `src/styles/tokens.css`. The HUD
is dark warm glass with cream text and amber for the one primary action.

## Fonts

Self-hosted, subset woff2, SIL OFL 1.1, no CDN. `scripts/subset-fonts.mjs` cuts them and `npm run size` holds
them to 150 KB.

## Motion

Motion explains a change of state. Under `prefers-reduced-motion` the face holds still and the village never walks
the visitor.

## Not here

Decorative dots, gradient blobs, a small label above every heading, emoji.
