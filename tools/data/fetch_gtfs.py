#!/usr/bin/env python3
"""Télécharge le GTFS officiel de la RTM.

Source : jeu « Réseaux urbains de la Métropole d'Aix-Marseille-Provence » sur transport.data.gouv.fr,
ressource 39589 (GTFS RTM). L'URL d'origine (app.mecatran.com) pouvant être indisponible, on utilise
la copie historisée publiée par transport.data.gouv.fr (champ `permanent_url` de l'historique).
"""
import io
import json
import urllib.request
import zipfile

from config import RAW

API = "https://transport.data.gouv.fr/api/datasets/5b3b3de988ee38708ada1789"
RESOURCE = 39589


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "GTM-data-pipeline/0.1"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def main():
    ds = json.loads(get(API))
    hist = [h for h in ds.get("history", []) if h["resource_id"] == RESOURCE]
    if not hist:
        raise SystemExit("Historique GTFS RTM introuvable")
    latest = hist[0]["payload"]
    url = latest["permanent_url"]
    print("Téléchargement", url, latest.get("download_datetime"))
    data = get(url)
    out = RAW / "gtfs_rtm"
    out.mkdir(parents=True, exist_ok=True)
    (RAW / "gtfs_rtm.zip").write_bytes(data)
    zipfile.ZipFile(io.BytesIO(data)).extractall(out)
    print("GTFS extrait dans", out)


if __name__ == "__main__":
    main()
