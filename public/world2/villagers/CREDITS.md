# Credits: world2 villagers

Everything here is made from two CC0 1.0 Universal packs by **Quaternius**
(public domain dedication, https://creativecommons.org/publicdomain/zero/1.0/):

- **Universal Base Characters [Standard]**: https://quaternius.itch.io/universal-base-characters
  (archive sha256 `fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40`)
- **Universal Animation Library [Standard]**: https://quaternius.itch.io/universal-animation-library
  (archive sha256 `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724`)

| File | Licence | From |
|---|---|---|
| `baje.glb`, `baje@lite.glb` | CC0 1.0 | Base Characters: `Superhero_Male_FullBody`, `Hair_Buzzed`, `Hair_Beard` |
| `didi.glb`, `didi@lite.glb` | CC0 1.0 | Base Characters: `Superhero_Female_FullBody`, `Hair_Long` |
| `youth.glb`, `youth@lite.glb` | CC0 1.0 | Base Characters: `Superhero_Male_FullBody`, `Hair_SimpleParted` |
| `clips.glb` | CC0 1.0 | Animation Library: `UAL1_Standard.glb`, clips `Sitting_Idle_Loop` and `Sitting_Talking_Loop` |

Changes (`tools/blender/villagers.py`, rebuild with `node tools/blender/build_villagers.mjs`): meshes thinned, clothes cut
into the body surface and coloured, skin tinted, hair and brows recoloured, textures resized; the dhaka topi and the tika
are modelled by that script. The clip file keeps only joint rotations and the hips' movement.
