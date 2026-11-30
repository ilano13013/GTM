#!/usr/bin/env python3
"""Rend la carte du jeu (minicarte et carte plein écran) depuis les données générées.

Sortie : public/data/<zone>/map.png (1 pixel = 1 mètre, style GPS sombre) et map.json (repère).
Les noms de rues ne sont pas incrustés : le jeu les affiche dynamiquement depuis graph.json.
"""
import json
import sys
from PIL import Image, ImageDraw, ImageFilter
from config import OUT

zone = sys.argv[1] if len(sys.argv) > 1 else "phase1"
D = OUT / zone
w = json.loads((D / "world.json").read_text())
b = w["bounds"]
S = float(sys.argv[2]) if len(sys.argv) > 2 else 0.8
W = int((b["maxX"] - b["minX"]) * S) + 1
H = int((b["maxZ"] - b["minZ"]) * S) + 1
LAND = (38, 42, 48)
img = Image.new("RGB", (W, H), LAND)
d = ImageDraw.Draw(img)
P = lambda x, z: ((x - b["minX"]) * S, (z - b["minZ"]) * S)
def ring(arr): return [P(arr[k] / 10, arr[k + 1] / 10) for k in range(0, len(arr), 2)]
for s in w["sea"]:
    d.polygon(ring(s["p"]), fill=(28, 66, 98))
    for h in s["h"]:
        d.polygon(ring(h), fill=LAND)
chunks = [json.loads(f.read_text()) for f in sorted((D / "chunks").glob("*.json"))]
AREA = {"wood": (44, 78, 52), "hedge": (44, 78, 52), "scrub": (60, 80, 58), "sport": (50, 92, 70), "basin": (40, 90, 130)}
for c in chunks:
    for a in c.get("a", []):
        d.polygon(ring(a["p"]), fill=AREA.get(a["k"], (50, 80, 60)))
for c in chunks:
    for bl in c.get("b", []):
        col = (66, 70, 78) if bl["s"] not in ("stone", "fort", "notre_dame_garde", "major") else (92, 86, 72)
        d.polygon(ring(bl["p"]), fill=col)
img = img.filter(ImageFilter.SMOOTH)
d = ImageDraw.Draw(img)
roads = []
for c in chunks:
    for r in c.get("r", []):
        pts = [P(r["pts"][k] / 10, r["pts"][k + 1] / 10) for k in range(0, len(r["pts"]), 3)]
        roads.append((r, pts))
for r, pts in roads:  # bordure
    if r["k"] == "rd":
        d.line(pts, fill=(20, 22, 26), width=max(3, int(r["w"] * S) + 3), joint="curve")
for r, pts in roads:
    if r["k"] == "rd":
        col = (235, 225, 200) if r["w"] >= 9 else (200, 200, 205)
        d.line(pts, fill=col, width=max(2, int(r["w"] * S)), joint="curve")
    else:
        d.line(pts, fill=(150, 130, 110), width=2)
for c in chunks:
    for rl in c.get("rail", []):
        pts = [P(rl["pts"][k] / 10, rl["pts"][k + 1] / 10) for k in range(0, len(rl["pts"]), 3)]
        d.line(pts, fill=(120, 110, 150) if rl["k"] == "train" else (200, 140, 60), width=2)
for old in ("map.png", "map.webp"):
    if (D / old).exists():
        (D / old).unlink()
img.save(D / "map.webp", quality=88, method=6)
(D / "map.json").write_text(json.dumps({"minX": b["minX"], "minZ": b["minZ"], "pxPerM": S, "w": W, "h": H, "file": "map.webp"}))
print("map.webp", W, H, (D / "map.webp").stat().st_size // 1024, "Ko")
