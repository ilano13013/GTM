#!/usr/bin/env python3
"""Traite le GTFS officiel RTM (transport.data.gouv.fr, ressource 39589).

Sortie : public/data/<zone>/transit.json
  - arrêts situés dans la zone (+ marge) avec coordonnées locales
  - lignes (métro, tram, bus, ferry) desservant la zone, couleurs officielles
  - pour chaque « motif » (suite d'arrêts identique) : tracé (shape), arrêts,
    temps de parcours réels (secondes depuis le départ) et heures de départ
    pour trois jours de référence (semaine, samedi, dimanche)

Les horaires sont ceux du fichier GTFS ; aucun horaire n'est inventé.
"""
import csv
import datetime as dt
import json
import math
import sys
from collections import defaultdict

from pyproj import Transformer

from config import LOCAL_PROJ, OUT, RAW, ZONES, write_json_gz

ZONE = sys.argv[1] if len(sys.argv) > 1 else "phase1"
# Flux GTFS fusionnés (identifiants déjà préfixés par réseau : RTM-, FRI-)
FEEDS = [d for d in (RAW / "gtfs_rtm", RAW / "gtfs_frioul") if (d / "stops.txt").exists()]
to_local = Transformer.from_crs("EPSG:4326", LOCAL_PROJ, always_xy=True)
MARGIN = 600.0  # m autour de la zone : on garde les arrêts proches pour les trajets


def rows(name, feeds=None):
    for G in feeds or FEEDS:
        if not (G / name).exists():
            continue
        with open(G / name, encoding="utf-8-sig") as f:
            yield from csv.DictReader(f)


def secs(t):
    h, m, s = t.split(":")
    return int(h) * 3600 + int(m) * 60 + int(s)


feed = next(rows("feed_info.txt", [RAW / "gtfs_rtm"]))
start = dt.datetime.strptime(feed["feed_start_date"], "%Y%m%d").date()
# jours de référence : premier mardi, samedi et dimanche après le début du flux
REF = {}
for k in range(1, 15):
    d = start + dt.timedelta(days=k)
    wd = d.weekday()
    if wd == 1 and "semaine" not in REF:
        REF["semaine"] = d
    if wd == 5 and "samedi" not in REF:
        REF["samedi"] = d
    if wd == 6 and "dimanche" not in REF:
        REF["dimanche"] = d
print("Jours de référence :", {k: str(v) for k, v in REF.items()})

DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
active = defaultdict(set)  # service_id -> {daytype}
cal = {r["service_id"]: r for r in rows("calendar.txt")}
for daytype, d in REF.items():
    ds = d.strftime("%Y%m%d")
    for sid, r in cal.items():
        if r["start_date"] <= ds <= r["end_date"] and r[DAYS[d.weekday()]] == "1":
            active[sid].add(daytype)
for r in rows("calendar_dates.txt"):
    for daytype, d in REF.items():
        if r["date"] == d.strftime("%Y%m%d"):
            if r["exception_type"] == "1":
                active[r["service_id"]].add(daytype)
            else:
                active[r["service_id"]].discard(daytype)

lon0, lat0, lon1, lat1 = ZONES[ZONE]["bbox"]
x0, y0 = to_local.transform(lon0, lat0)
x1, y1 = to_local.transform(lon1, lat1)


def inside(x, y, m=MARGIN):
    return x0 - m <= x <= x1 + m and y0 - m <= y <= y1 + m


stops = {}
for r in rows("stops.txt"):
    if r.get("location_type") not in ("", "0", None):
        continue
    x, y = to_local.transform(float(r["stop_lon"]), float(r["stop_lat"]))
    stops[r["stop_id"]] = {"name": r["stop_name"], "x": x, "y": y, "parent": r.get("parent_station")}
zone_stops = {sid for sid, s in stops.items() if inside(s["x"], s["y"], 0)}
print(f"Arrêts : {len(stops)} au total, {len(zone_stops)} dans la zone")

routes = {r["route_id"]: r for r in rows("routes.txt")}
trips = {r["trip_id"]: r for r in rows("trips.txt")}

# stop_times groupés par course (seulement les courses actives un jour de référence)
st = defaultdict(list)
for r in rows("stop_times.txt"):
    t = trips.get(r["trip_id"])
    if not t or not active.get(t["service_id"]):
        continue
    st[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], secs(r["arrival_time"]), secs(r["departure_time"])))

patterns = {}
used_shapes = set()
for tid, seq in st.items():
    seq.sort()
    if not any(s[1] in zone_stops for s in seq):
        continue
    t = trips[tid]
    key = (t["route_id"], t["direction_id"], tuple(s[1] for s in seq))
    p = patterns.get(key)
    if p is None:
        t0 = seq[0][2]
        p = patterns[key] = {
            "route": t["route_id"], "dir": int(t["direction_id"] or 0), "shape": t["shape_id"],
            "headsign": t["trip_headsign"] or stops[seq[-1][1]]["name"],
            "stops": [s[1] for s in seq], "offsets": [s[2] - t0 for s in seq],
            "deps": {k: [] for k in REF},
        }
        used_shapes.add(t["shape_id"])
    for daytype in active[t["service_id"]]:
        p["deps"][daytype].append(seq[0][2])

shapes = defaultdict(list)
for r in rows("shapes.txt"):
    if r["shape_id"] in used_shapes:
        shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"])))

TYPE = {"0": "tram", "1": "metro", "3": "bus", "4": "ferry"}
out_routes = {}
out_patterns = []
need_stops = set()
for key, p in patterns.items():
    r = routes[p["route"]]
    rtype = TYPE.get(r["route_type"], "bus")
    out_routes[p["route"]] = {
        "id": p["route"], "short": "Frioul" if p["route"].startswith("FRI-") else r["route_short_name"], "long": r["route_long_name"], "type": rtype,
        "color": "#" + (r["route_color"] or "888888"), "text": "#" + (r["route_text_color"] or "ffffff"),
    }
    pts = sorted(shapes.get(p["shape"], []))
    sh = []
    for _, lon, lat in pts:
        x, y = to_local.transform(lon, lat)
        sh += [round(x, 1), round(-y, 1)]
    if not sh:  # flux sans tracés (navette du Frioul) : d'arrêt en arrêt, en passant par l'entrée du Vieux-Port
        mx, my = to_local.transform(5.3605, 43.2957)  # passe entre le fort Saint-Jean et le fort Saint-Nicolas
        prev = None
        for sid in p["stops"]:
            x, y = stops[sid]["x"], stops[sid]["y"]
            if prev is not None and ((math.hypot(prev[0], prev[1]) < 1200) != (math.hypot(x, y) < 1200)):
                sh += [round(mx, 1), round(-my, 1)]
            sh += [round(x, 1), round(-y, 1)]
            prev = (x, y)
    for daytype in p["deps"]:
        p["deps"][daytype].sort()
    need_stops.update(p["stops"])
    out_patterns.append({
        "route": p["route"], "dir": p["dir"], "headsign": p["headsign"], "stops": p["stops"],
        "offsets": p["offsets"], "deps": p["deps"], "shape": sh,
    })

# on fusionne les motifs d'une même ligne/direction qui ne diffèrent que par des courses partielles :
# conservés séparément (fidélité), le jeu choisit celui qui dessert les arrêts demandés.
out_stops = {}
for sid in need_stops:
    s = stops[sid]
    out_stops[sid] = {"name": s["name"], "x": round(s["x"], 1), "z": round(-s["y"], 1),
                      "inZone": sid in zone_stops}

by_type = defaultdict(int)
for r in out_routes.values():
    by_type[r["type"]] += 1
out = {
    "source": "GTFS RTM (ressource 39589) et GTFS Frioul If Express (ressource 39599) — transport.data.gouv.fr, Métropole Aix-Marseille-Provence",
    "feed": {"start": feed["feed_start_date"], "end": feed["feed_end_date"], "version": feed.get("feed_version")},
    "refDays": {k: str(v) for k, v in REF.items()},
    "routes": out_routes, "stops": out_stops, "patterns": out_patterns,
}
dst = write_json_gz(OUT / ZONE / "transit.json", out)
print(f"Lignes desservant la zone : {dict(by_type)} ; motifs : {len(out_patterns)} ; arrêts : {len(out_stops)}")
print(f"Écrit {dst} ({dst.stat().st_size / 1e6:.2f} Mo)")
print("Lignes :", ", ".join(sorted({r['short'] for r in out_routes.values()}, key=lambda s: (len(s), s))))
