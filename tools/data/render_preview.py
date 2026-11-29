#!/usr/bin/env python3
"""Rend une vue de contrôle (vue du ciel) des données générées : docs/preview_<zone>.png."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw
from config import OUT, ROOT

zone = sys.argv[1] if len(sys.argv) > 1 else "phase1"
D = OUT / zone
w = json.loads((D / "world.json").read_text())
b = w["bounds"]
S = 0.5  # px par mètre
W = int((b["maxX"] - b["minX"]) * S)
H = int((b["maxZ"] - b["minZ"]) * S)
img = Image.new("RGB", (W, H), (226, 218, 200))
d = ImageDraw.Draw(img)
P = lambda x, z: ((x - b["minX"]) * S, (z - b["minZ"]) * S)
def ring(arr): return [P(arr[k] / 10, arr[k + 1] / 10) for k in range(0, len(arr), 2)]
for s in w["sea"]:
    d.polygon(ring(s["p"]), fill=(70, 130, 170))
    for h in s["h"]:
        d.polygon(ring(h), fill=(226, 218, 200))
COL = {"old": (196, 150, 110), "haussmann": (210, 190, 160), "modern": (150, 160, 175), "stone": (240, 230, 200),
       "fort": (190, 170, 130), "industrial": (160, 150, 140), "annex": (180, 170, 160)}
for f in sorted((D / "chunks").glob("*.json")):
    c = json.loads(f.read_text())
    for a in c.get("a", []):
        d.polygon(ring(a["p"]), fill=(130, 170, 110) if a["k"] != "basin" else (90, 150, 190))
    for r in c.get("r", []):
        pts = [P(r["pts"][k] / 10, r["pts"][k + 1] / 10) for k in range(0, len(r["pts"]), 3)]
        d.line(pts, fill=(255, 255, 255) if r["k"] == "rd" else (200, 120, 90), width=max(1, int(r["w"] * S)))
    for bl in c.get("b", []):
        d.polygon(ring(bl["p"]), fill=COL.get(bl["s"], (255, 0, 255)))
for lm in w["landmarks"]:
    x, y = P(lm["x"], lm["z"])
    d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(220, 30, 30))
out = ROOT / "docs" / f"preview_{zone}.png"
out.parent.mkdir(exist_ok=True)
img.save(out)
print(out, W, H)
