#!/usr/bin/env python3
"""Rend la carte du jeu en tuiles (minicarte et carte plein écran) depuis les données générées.

Sorties dans public/data/<zone>/map/ :
  tiles/<tx>_<ty>.webp  tuiles de 1024 px à 0,5 px/m (2 048 m de côté)
  overview.webp         vue d'ensemble à 1/16 px/m
  ../map.json           repère (origine, résolutions, liste des tuiles)
Les noms de rues ne sont pas incrustés : le jeu les affiche dynamiquement depuis le graphe.
"""
import json
import math
import shutil
import sys
from collections import defaultdict
from PIL import Image, ImageDraw, ImageFilter
from config import OUT, read_json

zone = sys.argv[1] if len(sys.argv) > 1 else "centre"
D = OUT / zone
w = read_json(D / "world.json")
b = w["bounds"]
S = 0.5           # px par mètre des tuiles
TILE = 1024       # px
TM = TILE / S     # mètres par tuile
OV = 1 / 16       # px par mètre de la vue d'ensemble
LAND = (38, 42, 48)
SEA = (28, 66, 98)
AREA = {"sand": (168, 150, 108), "wood": (44, 78, 52), "hedge": (44, 78, 52), "scrub": (60, 80, 58), "sport": (50, 92, 70), "basin": (40, 90, 130)}

chunks = [read_json(f) for f in sorted((D / "chunks").glob("*.json.gz"))]
print(len(chunks), "chunks")
nx = math.ceil((b["maxX"] - b["minX"]) / TM)
nz = math.ceil((b["maxZ"] - b["minZ"]) / TM)

# regroupement des chunks par tuile (un chunk de 200 m peut toucher 2 tuiles en x et en z)
by_tile = defaultdict(list)
for c in chunks:
    x0, z0 = c["i"] * 200 - b["minX"], c["j"] * 200 - b["minZ"]
    for tx in {int(x0 // TM), int((x0 + 200) // TM)}:
        for tz in {int(z0 // TM), int((z0 + 200) // TM)}:
            by_tile[(tx, tz)].append(c)


def draw(img, ox, oz, s, cs, detail=True):
    d = ImageDraw.Draw(img)
    P = lambda x, z: ((x - ox) * s, (z - oz) * s)
    ring = lambda arr: [P(arr[k] / 10, arr[k + 1] / 10) for k in range(0, len(arr), 2)]
    for sp in w["sea"]:
        d.polygon(ring(sp["p"]), fill=SEA)
        for h in sp["h"]:
            d.polygon(ring(h), fill=LAND)
    for c in cs:
        for a in c.get("a", []):
            d.polygon(ring(a["p"]), fill=AREA.get(a["k"], (50, 80, 60)))
    if detail:
        for c in cs:
            for bl in c.get("b", []):
                col = (66, 70, 78) if bl["s"] not in ("stone", "fort", "notre_dame_garde", "major") else (92, 86, 72)
                d.polygon(ring(bl["p"]), fill=col)
                for hl in bl.get("hl", []):
                    d.polygon(ring(hl), fill=LAND)
    roads = []
    for c in cs:
        for r in c.get("r", []):
            roads.append((r, [P(r["pts"][k] / 10, r["pts"][k + 1] / 10) for k in range(0, len(r["pts"]), 3)]))
    for r, pts in roads:
        if r["k"] == "rd" and len(pts) > 1:
            d.line(pts, fill=(20, 22, 26), width=max(2, int(r["w"] * s) + 2))
    for r, pts in roads:
        if len(pts) < 2:
            continue
        if r["k"] == "rd":
            d.line(pts, fill=(235, 225, 200) if r["w"] >= 9 else (200, 200, 205), width=max(1, int(r["w"] * s)))
        elif detail:
            d.line(pts, fill=(150, 130, 110), width=1)
    for c in cs:
        for rl in c.get("rail", []):
            pts = [P(rl["pts"][k] / 10, rl["pts"][k + 1] / 10) for k in range(0, len(rl["pts"]), 3)]
            if len(pts) > 1:
                d.line(pts, fill=(120, 110, 150) if rl["k"] == "train" else (200, 140, 60), width=2 if detail else 1)


out = D / "map"
if out.exists():
    shutil.rmtree(out)
(out / "tiles").mkdir(parents=True)
for f in ("map.png", "map.webp"):
    if (D / f).exists():
        (D / f).unlink()
tiles = []
for (tx, tz), cs in sorted(by_tile.items()):
    if not (0 <= tx < nx and 0 <= tz < nz):
        continue
    img = Image.new("RGB", (TILE, TILE), LAND)
    draw(img, b["minX"] + tx * TM, b["minZ"] + tz * TM, S, cs)
    img.save(out / "tiles" / f"{tx}_{tz}.webp", quality=86, method=6)
    tiles.append([tx, tz])
ov = Image.new("RGB", (max(1, int((b["maxX"] - b["minX"]) * OV)), max(1, int((b["maxZ"] - b["minZ"]) * OV))), LAND)
draw(ov, b["minX"], b["minZ"], OV, chunks, detail=False)
ov = ov.filter(ImageFilter.SMOOTH)
ov.save(out / "overview.webp", quality=88, method=6)
meta = {"minX": b["minX"], "minZ": b["minZ"], "tilePx": TILE, "tilePxPerM": S, "tiles": tiles,
        "overview": "map/overview.webp", "overviewPxPerM": OV, "w": ov.width, "h": ov.height}
(D / "map.json").write_text(json.dumps(meta))
size = sum(f.stat().st_size for f in out.rglob("*.webp"))
print(f"{len(tiles)} tuiles + vue d'ensemble {ov.width}x{ov.height} — {size // 1024} Ko")
