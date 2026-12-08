#!/usr/bin/env python3
"""Download the pinned CC0 Poly Haven files into tools/blender/assets/ and verify sha256.

    blender -b --python tools/blender/fetch_assets.py              # fetch + verify against assets.lock.json
    blender -b --python tools/blender/fetch_assets.py -- --lock    # re-resolve URLs, rewrite lock + CREDITS.md

Only ever run by the Blender scripts, never by npm or CI.
"""

from __future__ import annotations

import hashlib
import json
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE / "assets"
LOCK = HERE / "assets.lock.json"
AGENT = {"User-Agent": "env-asset-fetch/1.0"}

HDRIS = {"kloppenheim_06_puresky": "2k"}
# id: diffuse resolution (bump is derived from the diffuse, so no normal maps)
TEXTURES = {
    "rock_face_03": "2k",
    "rocky_trail": "2k",
    "brown_mud_03": "1k",
    "forrest_ground_01": "2k",
    "leafy_grass": "2k",
    "red_laterite_soil_stones": "1k",
    "rustic_stone_wall_02": "2k",
    "roof_slates_03": "1k",
    "weathered_brown_planks": "1k",
    "pine_bark": "1k",
    "hessian_230": "1k",
    "rough_linen": "1k",
}
MODELS = ["boulder_01", "namaqualand_boulder_02", "rock_moss_set_01"]
EXTRA = {  # asset id -> [(file map key, resolution, extension)]
    "fir_tree_01": [("twig_diff", "1k", "png"), ("twig_alpha", "1k", "png")],
}


def get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120) as response:
        return response.read()


def resolve() -> list[dict]:
    entries: list[dict] = []

    def add(asset: str, res: str, path: str, url: str) -> None:
        entries.append({"asset": asset, "res": res, "path": path, "url": url})

    def files(asset: str) -> dict:
        return json.loads(get(f"https://api.polyhaven.com/files/{asset}"))

    for asset, res in HDRIS.items():
        add(asset, res, f"hdri/{asset}.hdr", files(asset)["hdri"][res]["hdr"]["url"])
    for asset, res in TEXTURES.items():
        data = files(asset)
        diffuse = data.get("Diffuse") or data.get("diff")
        add(asset, res, f"tex/{asset}_diff.jpg", diffuse[res]["jpg"]["url"])
    for asset in MODELS:
        gltf = files(asset)["gltf"]["1k"]["gltf"]
        add(asset, "1k", f"models/{asset}/{asset}.gltf", gltf["url"])
        for relative, item in gltf["include"].items():
            add(asset, "1k", f"models/{asset}/{relative}", item["url"])
    for asset, wanted in EXTRA.items():
        data = files(asset)
        for key, res, ext in wanted:
            add(asset, res, f"tex/{asset}_{key}.{ext}", data[key][res][ext]["url"])
    return entries


def fetch(lock: bool = False) -> None:
    entries = resolve() if lock else json.loads(LOCK.read_text())
    for entry in entries:
        target = ASSETS / entry["path"]
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            print(f"FETCH {entry['url']}")
            target.write_bytes(get(entry["url"]))
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        if lock:
            entry["sha256"] = digest
        elif digest != entry["sha256"]:
            raise RuntimeError(f"sha256 mismatch for {entry['path']}: upstream file changed")
    if lock:
        LOCK.write_text(json.dumps(entries, indent=1) + "\n", newline="\n")
        write_credits(entries)


def write_credits(entries: list[dict]) -> None:
    lines = [
        "# Environment asset credits",
        "",
        "Every file is from [Poly Haven](https://polyhaven.com), licence **CC0 1.0** (public domain).",
        "No attribution is required; they are credited here anyway. Files are not committed:",
        "`fetch_assets.py` downloads them from the pinned URLs and checks sha256. None of them ship",
        "to the browser as source files, only baked or re-encoded derivatives inside `public/models/env/`.",
        "",
        "| Asset | Page | Res | File URL | sha256 |",
        "| --- | --- | --- | --- | --- |",
    ]
    for e in entries:
        lines.append(f"| {e['asset']} | https://polyhaven.com/a/{e['asset']} | {e['res']} | {e['url']} | `{e['sha256']}` |")
    (HERE / "CREDITS.md").write_text("\n".join(lines) + "\n", newline="\n")


if __name__ == "__main__":
    fetch("--lock" in sys.argv)
    print("ASSETS OK")
