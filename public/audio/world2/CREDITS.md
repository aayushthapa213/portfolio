# Credits: world2 audio

## Narration (`vo/`)
Our own recordings of the script in `src/world2/content/narration.ts`, rendered once with Cloudflare Workers AI
(`@cf/deepgram/aura-1`, speaker `arcas`) by `WORLD2=1 node scripts/render-voice-clips.mjs`.

## Score, ambient beds, spot effects
All from Freesound, each **CC0 1.0** (https://creativecommons.org/publicdomain/zero/1.0/; checked on the sound's own page
when fetched, 2026-12-16). No attribution is required; it is kept anyway. Files are Freesound's low-quality mp3 previews,
cut to length at an mp3 frame boundary.

| File | Title | By | Source | Size |
|---|---|---|---|---|
| `beds/chautara.mp3` | Freesound - Sparrows in Liege, Belgium by kooii | kooii | https://freesound.org/people/kooii/sounds/737994/ | 236 KB |
| `beds/gate.mp3` | Freesound - Great Meadows birds.m4a by carybarney | carybarney | https://freesound.org/people/carybarney/sounds/434356/ | 194 KB |
| `beds/hill.mp3` | Freesound - Ambience Mountain Outdoor Muntanya Forat del Vent Torrebaro by bitlab_coop | bitlab_coop | https://freesound.org/people/bitlab_coop/sounds/486895/ | 249 KB |
| `beds/river.mp3` | Freesound - water river large stream small over rocks wide.flac by kyles | kyles | https://freesound.org/people/kyles/sounds/454283/ | 243 KB |
| `beds/village.mp3` | Freesound - Street Village Ambience on a Summer Windy Day by sounds_from_palestine | sounds_from_palestine | https://freesound.org/people/sounds_from_palestine/sounds/818390/ | 242 KB |
| `score/glow.mp3` | Freesound - Memories - Nostalgic Simple Piano Melody by emma.emma.emma | emma.emma.emma | https://freesound.org/people/emma.emma.emma/sounds/827125/ | 604 KB |
| `score/pipal.mp3` | Freesound - acoustic guitar melody picking relaxing by Garuda1982 | Garuda1982 | https://freesound.org/people/Garuda1982/sounds/523825/ | 341 KB |
| `score/valley.mp3` | Freesound - Peaceful guitar loop for Film/TV/Game etc by Destructo20 | Destructo20 | https://freesound.org/people/Destructo20/sounds/759862/ | 637 KB |
| `sfx/board-hum.mp3` | Freesound - Low Frequency Humming Noise by JoeDinesSound | JoeDinesSound | https://freesound.org/people/JoeDinesSound/sounds/72091/ | 20 KB |
| `sfx/glass-clink.mp3` | Freesound - Glass Clink 3 by sokworks | sokworks | https://freesound.org/people/sokworks/sounds/868468/ | 5 KB |
| `sfx/splash.mp3` | Freesound - water splash 2 by swordofkings128 | swordofkings128 | https://freesound.org/people/swordofkings128/sounds/398039/ | 11 KB |
| `sfx/step-1.mp3` | Freesound - Footsteps_Dirt_Single_04.wav by BenDrain | BenDrain | https://freesound.org/people/BenDrain/sounds/487869/ | 4 KB |
| `sfx/step-2.mp3` | Freesound - Footsteps_Dirt_Single_05.wav by BenDrain | BenDrain | https://freesound.org/people/BenDrain/sounds/487862/ | 4 KB |
| `sfx/step-3.mp3` | Freesound - Footsteps_Dirt_Single_03.wav by BenDrain | BenDrain | https://freesound.org/people/BenDrain/sounds/487868/ | 5 KB |
| `sfx/step-4.mp3` | Freesound - Footsteps_Dirt_Single_02.wav by BenDrain | BenDrain | https://freesound.org/people/BenDrain/sounds/487867/ | 5 KB |
| `sfx/thruster.mp3` | Freesound - Whoosh_StutterMuted_ER_SFX_14.wav by Alex_hears_things | Alex_hears_things | https://freesound.org/people/Alex_hears_things/sounds/521052/ | 20 KB |

## Chautara song (`music/resham-firiri.mp3`, 273 KB)
"Resham Firiri", a traditional Nepali folk melody. **Our own instrumental arrangement and rendering**: flute, hand drum
and drone are synthesised by `tools/audio/render-resham-firiri.mjs`, then encoded as 64 kbps mono MP3. No samples and no
part of any recording are used. The notes were checked by ear-equivalent pitch tracking against a public performance
(Freesound 240815, CC BY-NC 3.0); none of that audio is included or distributed.
