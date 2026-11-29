#!/usr/bin/env python3
"""Recompresse les textures (JPEG progressif, qualité 80 ; normales 88) pour alléger le chargement web."""
from pathlib import Path
from PIL import Image
D = Path(__file__).resolve().parents[2] / "public" / "assets" / "textures"
for f in sorted(D.glob("*.jpg")):
    im = Image.open(f)
    im.load()
    if max(im.size) > 1024:
        im = im.resize((1024, 1024), Image.LANCZOS)
    q = 88 if f.stem.endswith("_nor") else 80
    im.convert("RGB").save(f, "JPEG", quality=q, optimize=True, progressive=True)
print(sum(f.stat().st_size for f in D.glob("*.jpg")) / 1e6, "Mo")
