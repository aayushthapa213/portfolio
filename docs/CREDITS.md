# Credits

Third-party material that ships with the site, and where each is recorded in detail.

| What | Source and licence | Details |
|---|---|---|
| Environment textures, rocks and sky light in `public/models/env/` | Poly Haven, CC0 1.0 | [tools/blender/CREDITS.md](../tools/blender/CREDITS.md) |
| Village trees, bushes and grass | "Stylized Nature MegaKit" by Quaternius, CC0 1.0 | same |
| Snow range `public/models/env/range.webp` | AWS Terrain Tiles (Mapzen). Attribution: Mapzen; SRTM terrain data courtesy of the U.S. Geological Survey | same |
| Villagers in `public/world2/` | Quaternius Universal Base Characters and Animation Library, CC0 1.0 | [villagers](../public/world2/villagers/CREDITS.md) |
| Bamboo swing textures | ambientCG, CC0 1.0 | [ping](../public/world2/ping/CREDITS.md) |
| `public/models/robot-expressive.glb` | RobotExpressive by Tomas Laulhe, modified by Don McCurdy, CC0 1.0 | [models](../public/models/CREDITS.md) |
| Ambient sound, score and effects | Freesound, CC0 1.0, each listed with its author | [world2 audio](../public/audio/world2/CREDITS.md) |
| "Resham Firiri" loop | Traditional Nepali melody; the arrangement and rendering are this project's | same |
| Robot and narration voice in `public/audio/` | Generated with Deepgram Aura 1 on Cloudflare Workers AI | same |
| "Simali Chaya Ma" by Jeevan Sharma | Not shipped: played by YouTube's embedded player | `src/world2/audio/youtube.ts` |
| Bricolage Grotesque, Instrument Sans, Fraunces, Figtree | SIL OFL 1.1 | licence texts in [src/styles/fonts/](../src/styles/fonts/) |
| Project screenshots and recordings | Captured from the projects' own sites. ShopIt Nepal pictures show product photos and names that come from shopitnepal.com and belong to their owners; that project is a personal rebuild, not the official store | `public/images/`, `public/videos/`, `public/world2/boards/` |

Code libraries are listed in `package.json` and keep their own licences. GSAP is under GreenSock's standard "no
charge" licence, which is not an open source licence. The depth used to turn the dot face was made offline with
Depth Anything V2 Small and MODNet (both Apache-2.0); neither model ships.
