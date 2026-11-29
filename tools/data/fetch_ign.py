#!/usr/bin/env python3
"""Télécharge les couches IGN BD TOPO V3 (WFS Géoplateforme, licence Etalab 2.0).

Usage : python3 tools/data/fetch_ign.py [zone] [couche ...]
Les fichiers GeoJSON bruts sont écrits dans data_raw/ign/<zone>/<couche>.geojson.
Les téléchargements déjà présents sont conservés (supprimer le fichier pour forcer).
"""
import json
import sys
import time
import urllib.parse
import urllib.request

from config import IGN_LAYERS, RAW, ZONES

WFS = "https://data.geopf.fr/wfs/ows"
PAGE = 5000


def fetch_page(layer, bbox, start):
    lon0, lat0, lon1, lat1 = bbox
    params = {
        "SERVICE": "WFS",
        "VERSION": "2.0.0",
        "REQUEST": "GetFeature",
        "TYPENAMES": f"BDTOPO_V3:{layer}",
        "BBOX": f"{lat0},{lon0},{lat1},{lon1},urn:ogc:def:crs:EPSG::4326",
        "OUTPUTFORMAT": "application/json",
        "COUNT": str(PAGE),
        "STARTINDEX": str(start),
        "SORTBY": "cleabs",
    }
    url = WFS + "?" + urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=180) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            wait = 2 ** attempt
            print(f"    échec ({e}), nouvel essai dans {wait}s", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"Impossible de télécharger {layer} @ {start}")


def fetch_layer(zone, layer):
    out = RAW / "ign" / zone / f"{layer}.geojson"
    if out.exists():
        print(f"  {layer}: déjà présent")
        return
    out.parent.mkdir(parents=True, exist_ok=True)
    bbox = ZONES[zone]["bbox"]
    feats, start = [], 0
    while True:
        page = fetch_page(layer, bbox, start)
        got = page.get("features", [])
        feats.extend(got)
        print(f"  {layer}: {len(feats)} objets", flush=True)
        if len(got) < PAGE:
            break
        start += PAGE
    fc = {
        "type": "FeatureCollection",
        "source": "IGN BD TOPO V3 (WFS data.geopf.fr) — Licence Ouverte Etalab 2.0",
        "bbox": bbox,
        "fetched": time.strftime("%Y-%m-%d"),
        "features": feats,
    }
    out.write_text(json.dumps(fc, ensure_ascii=False))


def main():
    zone = sys.argv[1] if len(sys.argv) > 1 else "phase1"
    layers = sys.argv[2:] or IGN_LAYERS
    print(f"Zone {zone}: {ZONES[zone]['label']}")
    for layer in layers:
        fetch_layer(zone, layer)


if __name__ == "__main__":
    main()
