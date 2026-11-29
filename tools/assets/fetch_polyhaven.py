#!/usr/bin/env python3
"""Télécharge les textures PBR CC0 de Poly Haven (API publique, sans compte).

Écrit public/assets/textures/<nom>_{col,nor,arm}.jpg (1K) et
tools/assets/polyhaven_manifest.json (auteurs, URL) pour ASSET_LICENSES.md.
"""
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DST = ROOT / "public" / "assets" / "textures"
TEX = {
    "roof": "clay_roof_tiles_02",
    "asphalt": "asphalt_02",
    "sidewalk": "concrete_pavement",
    "cobble": "cobblestone_floor_04",
    "plaster": "white_rough_plaster",
    "stone": "large_sandstone_blocks_01",
    "fortwall": "old_stone_wall",
    "rock": "rock_face_03",
    "grass": "sparse_grass",
    "sand": "coast_sand_01",
    "concrete": "concrete_wall_003",
}
MAPS = {"col": "Diffuse", "nor": "nor_gl", "arm": "arm"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "GTM-asset-pipeline/0.1"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def main():
    DST.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for key, pid in TEX.items():
        info = json.loads(get(f"https://api.polyhaven.com/info/{pid}"))
        files = json.loads(get(f"https://api.polyhaven.com/files/{pid}"))
        manifest[key] = {"id": pid, "name": info.get("name"), "authors": list(info.get("authors", {}).keys()),
                         "url": f"https://polyhaven.com/a/{pid}", "license": "CC0 1.0"}
        for short, mk in MAPS.items():
            url = files[mk]["1k"]["jpg"]["url"]
            out = DST / f"{key}_{short}.jpg"
            if not out.exists():
                out.write_bytes(get(url))
            print(key, short, out.stat().st_size)
    (ROOT / "tools" / "assets" / "polyhaven_manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
