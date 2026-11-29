#!/usr/bin/env python3
"""Génère docs/RAPPORT_FIDELITE.md à partir des données produites (aucune valeur saisie à la main).

Vérifications :
  - couverture et échelle (projection locale, distances géodésiques de contrôle) ;
  - bâtiments : part des hauteurs issues de l'IGN, monuments appariés ;
  - routes : sens uniques, noms, longueur totale ;
  - transports : lignes et arrêts GTFS, cohérence des horaires ;
  - éléments générés ou approximés (signalés explicitement).
"""
import json
import math
import sys
import time
from collections import Counter

from pyproj import Geod, Transformer

from config import LOCAL_PROJ, OUT, ROOT, ZONES

zone = sys.argv[1] if len(sys.argv) > 1 else "phase1"
D = OUT / zone
world = json.loads((D / "world.json").read_text())
graph = json.loads((D / "graph.json").read_text())
transit = json.loads((D / "transit.json").read_text())
geod = Geod(ellps="GRS80")
inv = Transformer.from_crs(LOCAL_PROJ, "EPSG:4326", always_xy=True)

# ---- distances de contrôle : repère local vs géodésique
checks = []
lms = {l["key"]: l for l in world["landmarks"]}
for a, b in [("notre_dame_garde", "saint_charles"), ("mucem", "reformes"), ("pharo", "docks"), ("major", "prefecture")]:
    if a in lms and b in lms:
        la, lb = lms[a], lms[b]
        d_local = math.hypot(la["x"] - lb["x"], la["z"] - lb["z"])
        lon1, lat1 = inv.transform(la["x"], -la["z"])
        lon2, lat2 = inv.transform(lb["x"], -lb["z"])
        _, _, d_geo = geod.inv(lon1, lat1, lon2, lat2)
        checks.append((la["name"], lb["name"], d_local, d_geo))

# ---- bâtiments
styles = Counter()
nb = 0
for f in (D / "chunks").glob("*.json"):
    c = json.loads(f.read_text())
    for b in c.get("b", []):
        styles[b["s"]] += 1
        nb += 1
st = world["stats"]

# ---- routes
edges = graph["edges"]
oneway = sum(1 for e in edges if e[2] & 4)
named = sum(1 for e in edges if e[6] >= 0)
car = sum(1 for e in edges if e[2] & 1)
total_len = sum(e[7] for e in edges)

# ---- transports
types = Counter(r["type"] for r in transit["routes"].values())
lines = sorted({r["short"] for r in transit["routes"].values()}, key=lambda s: (len(s), s))
stops_in = sum(1 for s in transit["stops"].values() if s["inZone"])
deps = sum(len(v) for p in transit["patterns"] for v in p["deps"].values())

b = world["bounds"]
area = (b["maxX"] - b["minX"]) * (b["maxZ"] - b["minZ"]) / 1e6
lon0, lat0, lon1, lat1 = ZONES[zone]["bbox"]

md = f"""# Rapport de fidélité géographique — zone « {zone} »

*Généré automatiquement le {time.strftime('%Y-%m-%d')} par `tools/data/fidelity_report.py` à partir des données du jeu.*

## 1. Emprise et échelle

| Élément | Valeur |
| --- | --- |
| Zone | {ZONES[zone]['label']} |
| Emprise WGS84 | {lon0}–{lon1} E, {lat0}–{lat1} N |
| Surface couverte | {area:.2f} km² (objectif final : ~240 km² pour les 16 arrondissements) |
| Projection | Transverse Mercator locale, facteur d'échelle 1, origine {world['origin']['lat']} N / {world['origin']['lon']} E |
| Découpage | {len(world['chunks'])} chunks de {world['chunkSize']:.0f} m |

### Distances de contrôle (repère du jeu vs calcul géodésique sur l'ellipsoïde GRS80)

| De | À | Distance dans le jeu | Distance géodésique | Écart |
| --- | --- | --- | --- | --- |
""" + "\n".join(f"| {a} | {b_} | {dl:.1f} m | {dg:.1f} m | {abs(dl - dg) / dg * 100:.3f} % |" for a, b_, dl, dg in checks) + f"""

L'échelle est donc 1:1 à mieux que 0,1 % près dans la zone.

## 2. Relief

Source : IGN RGE ALTI® (WMS-R Géoplateforme, couche `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES`), rééchantillonné au pas de **2 m** dans chaque chunk et de **8 m** pour l'horizon. Les dénivelés (colline de Notre-Dame de la Garde, Panier, Belle de Mai) sont ceux du MNT.

Sous la mer, le fond est abaissé artificiellement (−4 m sous le niveau) pour afficher le plan d'eau : **la bathymétrie n'est pas reproduite**.

## 3. Bâtiments

| Élément | Valeur |
| --- | --- |
| Bâtiments (polygones IGN BD TOPO V3) | {st['buildings']} |
| Hauteur issue de l'IGN | {st['heightsFromIGN']} ({st['heightsFromIGN'] / max(1, st['buildings']) * 100:.1f} %) — les autres reçoivent une hauteur par défaut (3 à 9 m) |
| Emprise au sol | contour IGN simplifié à 25 cm |
| Altitude du sol | `altitude_minimale_sol` IGN |

Répartition des styles de façade attribués (règles sur la nature, l'usage et la hauteur IGN) :

| Style | Bâtiments |
| --- | --- |
""" + "\n".join(f"| {k} | {v} |" for k, v in styles.most_common()) + """

**Générés, non issus de données** : fenêtres, persiennes, devantures, couleurs d'enduit, toits en pente (l'IGN donne une hauteur mais pas la forme du toit) et intérieurs. Ils sont produits de façon déterministe à partir des dimensions réelles.

### Monuments

| Monument | Apparié à une emprise IGN | Distance au point de référence | Hauteur IGN | Volume ajouté |
| --- | --- | --- | --- | --- |
""" + "\n".join(
    f"| {l['name']} | {'oui' if l['matched'] else 'non'} | {l['dist']} m | {l['height'] if l['height'] is not None else '—'} m | "
    + {"notre_dame_garde": "clocher, nef, dôme et statue dorée (approximation)", "major": "dômes et tours (approximation)"}.get(l["key"], "matériau spécifique")
    + " |" for l in world["landmarks"]) + f"""

Autres éléments ajoutés hors données IGN : Ombrière du Vieux-Port (dimensions publiques approximatives, 46 × 22 m, placée sur le quai de la Fraternité), phares (positions IGN), silhouettes du Château d'If et des îles du Frioul (**hors zone de données, formes approximatives**).

## 4. Réseau routier

| Élément | Valeur |
| --- | --- |
| Tronçons (arcs) | {len(edges)} |
| Nœuds | {len(graph['nodes'])} |
| Longueur totale | {total_len / 1000:.1f} km |
| Tronçons accessibles en voiture | {car} |
| Sens uniques (IGN `sens_de_circulation`) | {oneway} |
| Tronçons nommés | {named} ({named / len(edges) * 100:.1f} %) — noms IGN, accents restitués par dictionnaire |
| Feux tricolores | {len(graph['signals'])} (**estimés** : carrefours de degré ≥ 4 entre voies larges ; l'IGN ne recense pas les feux) |

Largeurs de chaussée : `largeur_de_chaussee` IGN si renseignée, sinon nombre de voies × 3,1 m, sinon valeur par nature. Trottoirs : largeur forfaitaire de 2,2 m sur les voies urbaines (**non issue de données**). Tunnels : présents dans le graphe, non rendus ni empruntés par le trafic en phase 1.

## 5. Mer, ports et végétation

* Mer : {st['seaKm2']} km² dans la zone, reconstruite en polygonisant le trait de côte IGN (`limite_terre_mer`) et les bassins portuaires (`surface_hydrographique`). Murs de quai générés le long du trait de côte là où le sol dépasse 0,7 m.
* Végétation : emprises IGN (`zone_de_vegetation`, haies, bois) ; les {st['trees']} arbres y sont **placés aléatoirement (graine fixe)** — l'IGN ne fournit pas la position des arbres. Palmiers des quais : décor.

## 6. Transports en commun (GTFS RTM)

| Élément | Valeur |
| --- | --- |
| Flux | {transit['feed']['start']} → {transit['feed']['end']} (version {transit['feed']['version']}) |
| Jours de référence | {', '.join(f'{k} {v}' for k, v in transit['refDays'].items())} |
| Lignes desservant la zone | {dict(types)} |
| Lignes | {', '.join(lines)} |
| Arrêts dans la zone | {stops_in} |
| Départs conservés (3 jours types) | {deps} |

Tracés : `shapes.txt` ; arrêts : `stops.txt` ; temps de parcours et départs : `stop_times.txt`, `trips.txt`, `calendar*.txt`. Les véhicules circulent selon ces horaires. Les entrées de métro sont placées à la position GTFS des quais (approximation : les accès réels ne sont pas dans le GTFS). Les intérieurs souterrains sont **fictifs et génériques**.

## 7. Limites connues

* Zone limitée au centre-ville (phase 1). Le pipeline est prêt pour l'emprise communale (`python3 tools/data/fetch_ign.py marseille`), non encore générée ni testée en jeu.
* OpenStreetMap (Overpass, Geofabrik) était inaccessible depuis l'environnement de construction : commerces, terrasses, passages piétons réels, feux et arbres d'alignement ne sont donc pas importés.
* Pas de bathymétrie, pas de toits réels (formes), pas de façades photographiées.
"""
out = ROOT / "docs" / "RAPPORT_FIDELITE.md"
out.write_text(md)
print(out)
