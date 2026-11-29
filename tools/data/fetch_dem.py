#!/usr/bin/env python3
"""Télécharge le modèle numérique de terrain IGN RGE ALTI (WMS-R Géoplateforme).

Le relief est récupéré en Lambert-93 (EPSG:2154) au pas de 2 m, en dalles de
2 km, au format BIL flottant 32 bits, puis assemblé dans data_raw/dem/<zone>.npz.
"""
import sys
import time
import urllib.parse
import urllib.request

import numpy as np
from pyproj import Transformer

from config import RAW, ZONES

WMS = "https://data.geopf.fr/wms-r"
LAYER = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"
RES = 2.0
TILE = 1000  # pixels par dalle


def fetch_tile(x0, y0, x1, y1, w, h):
    params = {
        "SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetMap",
        "LAYERS": LAYER, "STYLES": "", "CRS": "EPSG:2154",
        "BBOX": f"{x0},{y0},{x1},{y1}", "WIDTH": str(w), "HEIGHT": str(h),
        "FORMAT": "image/x-bil;bits=32",
    }
    url = WMS + "?" + urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=180) as r:
                data = r.read()
            arr = np.frombuffer(data, dtype="<f4")
            if arr.size != w * h:
                raise ValueError(f"taille inattendue {arr.size}")
            return arr.reshape(h, w)
        except Exception as e:  # noqa: BLE001
            print(f"   échec {e}; nouvel essai", flush=True)
            time.sleep(2 ** attempt)
    raise RuntimeError("dalle MNT indisponible")


def main():
    zone = sys.argv[1] if len(sys.argv) > 1 else "phase1"
    lon0, lat0, lon1, lat1 = ZONES[zone]["bbox"]
    t = Transformer.from_crs("EPSG:4326", "EPSG:2154", always_xy=True)
    xs, ys = t.transform([lon0, lon1, lon0, lon1], [lat0, lat0, lat1, lat1])
    X0 = np.floor(min(xs) / 100) * 100 - 100
    Y0 = np.floor(min(ys) / 100) * 100 - 100
    X1 = np.ceil(max(xs) / 100) * 100 + 100
    Y1 = np.ceil(max(ys) / 100) * 100 + 100
    W = int((X1 - X0) / RES)
    H = int((Y1 - Y0) / RES)
    grid = np.zeros((H, W), dtype=np.float32)
    span = TILE * RES
    for ty in range(0, H, TILE):
        for tx in range(0, W, TILE):
            w = min(TILE, W - tx)
            h = min(TILE, H - ty)
            # ligne 0 de l'image = nord
            gx0 = X0 + tx * RES
            gy1 = Y1 - ty * RES
            tile = fetch_tile(gx0, gy1 - h * RES, gx0 + w * RES, gy1, w, h)
            grid[ty:ty + h, tx:tx + w] = tile
            print(f"  dalle {tx},{ty} ({w}x{h}) min={tile.min():.1f} max={tile.max():.1f}", flush=True)
    out = RAW / "dem" / f"{zone}.npz"
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(out, z=grid, x0=X0, y1=Y1, res=RES)
    print(f"MNT {W}x{H} écrit dans {out} (min {grid.min():.1f} m, max {grid.max():.1f} m)")


if __name__ == "__main__":
    main()
