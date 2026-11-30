#!/usr/bin/env python3
"""Construit les données de monde de GTM à partir des sources IGN brutes.

Entrées : data_raw/ign/<zone>/*.geojson (fetch_ign.py), data_raw/dem/<zone>.npz (fetch_dem.py)
Sorties : public/data/<zone>/
    world.json          métadonnées, quartiers, POI, monuments, mer, terrain grossier
    graph.json          graphe routier et piéton (nœuds, arcs, sens uniques, vitesses, noms)
    chunks/<i>_<j>.json bâtiments, routes, végétation, relief 2 m d'un carré de 200 m

Toutes les géométries sont projetées dans le repère local (voir config.py).
Coordonnées stockées en décimètres entiers (précision 10 cm).
"""
import base64
import gzip
import json
import math
import sys
import time
from collections import defaultdict

import numpy as np
from pyproj import Transformer
import shapely
from shapely import prepared
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import polygonize, transform, unary_union

from config import CHUNK_SIZE, LOCAL_PROJ, OUT, RAW, ZONES, ORIGIN_LAT, ORIGIN_LON

ZONE = sys.argv[1] if len(sys.argv) > 1 else "phase1"
SRC = RAW / "ign" / ZONE
DST = OUT / ZONE

to_local = Transformer.from_crs("EPSG:4326", LOCAL_PROJ, always_xy=True)
to_lonlat = Transformer.from_crs(LOCAL_PROJ, "EPSG:4326", always_xy=True)
local_to_l93 = Transformer.from_crs(LOCAL_PROJ, "EPSG:2154", always_xy=True)

# ---------------------------------------------------------------- relief
dem = np.load(RAW / "dem" / f"{ZONE}.npz")
DEM_Z = dem["z"].astype(np.float32)
DEM_Z[DEM_Z < -1000] = -10.0  # hors couverture RGE ALTI (large) : fond marin
DEM_X0 = float(dem["x0"])
DEM_Y1 = float(dem["y1"])
DEM_RES = float(dem["res"])


def dem_sample(xe, yn):
    """Altitude bilinéaire (m) pour des coordonnées locales est/nord (tableaux)."""
    X, Y = local_to_l93.transform(np.asarray(xe, dtype=np.float64), np.asarray(yn, dtype=np.float64))
    c = (np.asarray(X) - DEM_X0) / DEM_RES - 0.5
    r = (DEM_Y1 - np.asarray(Y)) / DEM_RES - 0.5
    h, w = DEM_Z.shape
    c = np.clip(c, 0, w - 1.001)
    r = np.clip(r, 0, h - 1.001)
    c0 = np.floor(c).astype(int)
    r0 = np.floor(r).astype(int)
    fc = c - c0
    fr = r - r0
    z00 = DEM_Z[r0, c0]
    z01 = DEM_Z[r0, c0 + 1]
    z10 = DEM_Z[r0 + 1, c0]
    z11 = DEM_Z[r0 + 1, c0 + 1]
    return (z00 * (1 - fc) + z01 * fc) * (1 - fr) + (z10 * (1 - fc) + z11 * fc) * fr


def load(layer):
    p = SRC / f"{layer}.geojson"
    if not p.exists():
        return []
    return json.loads(p.read_text())["features"]


def proj_geom(g):
    return transform(lambda x, y, z=None: to_local.transform(x, y), g)


def level_of(p):
    """position_par_rapport_au_sol : entier IGN (-2…2) ; valeurs textuelles (« Gué ou radier ») = niveau du sol."""
    try:
        return int(p.get("position_par_rapport_au_sol") or 0)
    except (TypeError, ValueError):
        return 0


def dm(v):
    return int(round(v * 10))


# Repère : x = est, z = -nord. On stocke [x, z] en décimètres.
def enc_xy(coords):
    out = []
    for c in coords:
        out.append(dm(c[0]))
        out.append(dm(-c[1]))
    return out


lon0, lat0, lon1, lat1 = ZONES[ZONE]["bbox"]
bx0, by0 = to_local.transform(lon0, lat0)
bx1, by1 = to_local.transform(lon1, lat1)
WORLD = box(min(bx0, bx1), min(by0, by1), max(bx0, bx1), max(by0, by1))
minx, miny, maxx, maxy = WORLD.bounds
CI0, CI1 = math.floor(minx / CHUNK_SIZE), math.ceil(maxx / CHUNK_SIZE) - 1
# indices de chunk en z (z = -nord)
CJ0, CJ1 = math.floor(-maxy / CHUNK_SIZE), math.ceil(-miny / CHUNK_SIZE) - 1
print(f"Zone {ZONE} : {maxx - minx:.0f} m x {maxy - miny:.0f} m, chunks i {CI0}..{CI1}, j {CJ0}..{CJ1}")

chunks = defaultdict(lambda: defaultdict(list))

# Contour de découpage : la commune officielle (INSEE 13055) pour la zone « marseille », sinon le rectangle.
COMMUNE_FILE = SRC / "commune.geojson"
if ZONE == "marseille" and COMMUNE_FILE.exists():
    CLIP = proj_geom(shape(json.loads(COMMUNE_FILE.read_text())["features"][0]["geometry"])).buffer(120)
    print(f"Découpage au contour communal : {CLIP.area / 1e6:.1f} km² (marge 120 m)")
else:
    CLIP = WORLD
CLIP_PREP = prepared.prep(CLIP)
BIG = ZONE == "marseille"


def in_clip(x, y):
    return CLIP_PREP.contains(Point(x, y))


def chunk_of(x, yn):
    return (math.floor(x / CHUNK_SIZE), math.floor(-yn / CHUNK_SIZE))


# ---------------------------------------------------------------- mer et ports
t0 = time.time()
coast_lines = []
for f in load("limite_terre_mer"):
    g = proj_geom(shape(f["geometry"]))
    coast_lines.append(g)
port = []
for f in load("surface_hydrographique"):
    g = proj_geom(shape(f["geometry"]))
    if f["properties"]["nature"] == "Retenue-bassin portuaire":
        port.append(g)
basins = [proj_geom(shape(f["geometry"])) for f in load("surface_hydrographique")
          if f["properties"]["nature"] != "Retenue-bassin portuaire"]

frame = WORLD.buffer(400).exterior
merged = unary_union(coast_lines + [frame])
sea_parts = []
for poly in polygonize(merged):
    if poly.area < 50:
        continue
    pt = poly.representative_point()
    # échantillonne l'altitude dans le polygone : la mer est à moins de 1,2 m
    xs, ys = [], []
    b = poly.bounds
    rng = np.random.default_rng(1)
    pp = prepared.prep(poly)
    for _ in range(400):
        x = rng.uniform(b[0], b[2])
        y = rng.uniform(b[1], b[3])
        if pp.contains(Point(x, y)):
            xs.append(x)
            ys.append(y)
        if len(xs) > 60:
            break
    if not xs:
        xs, ys = [pt.x], [pt.y]
    zs = dem_sample(xs, ys)
    if np.median(zs) < 1.2:
        sea_parts.append(poly)
sea = unary_union(sea_parts + port).intersection(WORLD.buffer(300))
sea = sea.buffer(0)
sea_prep = prepared.prep(sea)
print(f"Mer : {sea.area / 1e6:.2f} km² ({time.time() - t0:.1f}s)")


def polys_of(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for p in getattr(g, "geoms", []) if isinstance(p, Polygon)]


# ---------------------------------------------------------------- bâtiments
SPECIAL = {
    # Monuments repérés par coordonnées WGS84 : style appliqué au bâtiment le plus proche.
    "notre_dame_garde": (5.37128, 43.28395, "Basilique Notre-Dame de la Garde"),
    "major": (5.36518, 43.29948, "Cathédrale de la Major"),
    "mucem": (5.36103, 43.29676, "Mucem — J4"),
    "fort_saint_jean": (5.36265, 43.29570, "Fort Saint-Jean"),
    "pharo": (5.35823, 43.29423, "Palais du Pharo"),
    "saint_charles": (5.38070, 43.30290, "Gare Saint-Charles"),
    "hotel_de_ville": (5.36985, 43.29640, "Hôtel de Ville"),
    "palais_bourse": (5.37737, 43.29728, "Palais de la Bourse"),
    "saint_ferreol": (5.37525, 43.29560, "Église Saint-Ferréol les Augustins"),
    "vieille_charite": (5.36790, 43.30052, "Centre de la Vieille Charité"),
    "fort_saint_nicolas": (5.36560, 43.29200, "Fort Saint-Nicolas"),
    "abbaye_saint_victor": (5.36550, 43.29010, "Abbaye Saint-Victor"),
    "opera": (5.37620, 43.29440, "Opéra de Marseille"),
    "prefecture": (5.37950, 43.29060, "Préfecture des Bouches-du-Rhône"),
    "reformes": (5.38510, 43.29880, "Église Saint-Vincent-de-Paul (les Réformés)"),
    "villa_mediterranee": (5.36160, 43.29770, "Villa Méditerranée"),
    "docks": (5.36540, 43.30620, "Les Docks de la Joliette"),
    # phase 2
    "cma_cgm": (5.36576, 43.31507, "Tour CMA CGM"),
    "marseillaise": (5.36704, 43.31318, "Tour La Marseillaise"),
    "terrasses_port": (5.36446, 43.30685, "Les Terrasses du Port"),
    "silo": (5.36649, 43.31059, "Le Silo d'Arenc"),
    "longchamp": (5.39457, 43.30430, "Palais Longchamp"),
    "velodrome": (5.39590, 43.26985, "Stade Vélodrome"),
    "sacre_coeur": (5.38760, 43.27580, "Basilique du Sacré-Cœur"),
    "joliette_docks_sud": (5.36650, 43.30420, "Place de la Joliette"),
    # phase 3 (commune entière) — positions à confirmer par les toponymes IGN (voir rapport de fidélité)
    "chateau_if": (5.32530, 43.27980, "Château d'If"),
    "cite_radieuse": (5.39630, 43.26150, "Cité radieuse (Le Corbusier)"),
    "monument_orient": (5.35042, 43.28602, "Monument aux morts de l'Armée d'Orient (Porte de l'Orient)"),
    "maregraphe": (5.35377, 43.27880, "Marégraphe de Marseille"),
    "buzine": (5.50248, 43.29535, "Château de la Buzine"),
    "eglise_estaque": (5.31423, 43.36146, "Église de l'Estaque"),
}

t0 = time.time()
bfeats = load("batiment")
blds = []
for f in bfeats:
    p = f["properties"]
    g = shape(f["geometry"])
    g = proj_geom(g)
    for poly in polys_of(g):
        poly = poly.simplify(0.25, preserve_topology=True)
        if poly.is_empty or poly.area < 4:
            continue
        ext = list(poly.exterior.coords)[:-1]
        if len(ext) < 3:
            continue
        # sens antihoraire (vu du ciel, repère est/nord)
        if Polygon(ext).exterior.is_ccw is False:
            ext = ext[::-1]
        h = p.get("hauteur")
        usage = p.get("usage_1") or "Indifférencié"
        if not h or h <= 0:
            h = 3.0 if p.get("construction_legere") else (4.0 if usage == "Annexe" else 9.0)
            h_src = "défaut"
        else:
            h_src = "IGN"
        c = poly.centroid
        if not in_clip(c.x, c.y):
            continue
        base = p.get("altitude_minimale_sol")
        if base is None or base < -50:
            zs = dem_sample([q[0] for q in ext], [q[1] for q in ext])
            base = float(np.min(zs))
        blds.append({
            "poly": poly, "ext": ext, "h": float(h), "base": float(base), "cx": c.x, "cy": c.y,
            "nature": p.get("nature"), "usage": usage, "light": bool(p.get("construction_legere")),
            "id": p["cleabs"], "hsrc": h_src, "rnb": p.get("identifiants_rnb"),
            "logements": p.get("nombre_de_logements"), "etages": p.get("nombre_d_etages"),
        })
print(f"Bâtiments : {len(blds)} polygones ({time.time() - t0:.1f}s)")

# attribution des styles monuments
from shapely.strtree import STRtree  # noqa: E402

btree = STRtree([b["poly"] for b in blds])
landmarks = []
for key, (lon, lat, label) in SPECIAL.items():
    x, y = to_local.transform(lon, lat)
    idx = btree.nearest(Point(x, y))
    b = blds[int(idx)]
    d = b["poly"].distance(Point(x, y))
    if d < (60 if key == "velodrome" else 40):
        b["landmark"] = key
        # les bâtiments voisins du même ensemble (à moins de 1 m) partagent le style
        for j in btree.query(b["poly"].buffer(1.0)):
            o = blds[int(j)]
            if "landmark" not in o and o["nature"] == b["nature"] and o["poly"].distance(b["poly"]) < 0.5:
                o["landmark"] = key
    landmarks.append({"key": key, "name": label, "x": round(x, 1), "z": round(-y, 1),
                      "y": round(float(dem_sample([x], [y])[0]), 1),
                      "matched": d < (60 if key == "velodrome" else 40), "dist": round(d, 1),
                      "height": round(b["h"], 1) if d < (60 if key == "velodrome" else 40) else None})
    if d < 60:
        rr = b["poly"].minimum_rotated_rectangle
        pts = list(rr.exterior.coords)
        e1 = (pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])
        e2 = (pts[2][0] - pts[1][0], pts[2][1] - pts[1][1])
        L1, L2 = math.hypot(*e1), math.hypot(*e2)
        long_e = e1 if L1 >= L2 else e2
        cc = b["poly"].centroid
        # cap du grand axe dans le repère du jeu (x est, z = -nord) : atan2(dx, dz)
        landmarks[-1].update({"len": round(max(L1, L2), 1), "wid": round(min(L1, L2), 1),
                              "ang": round(math.atan2(long_e[0], -long_e[1]), 4), "cx": round(cc.x, 1), "cz": round(-cc.y, 1)})

STYLE_BY_NATURE = {
    "Eglise": "stone", "Chapelle": "stone", "Fort, blockhaus, casemate": "fort",
    "Monument": "stone", "Tour, donjon": "fort", "Château": "stone",
    "Arène ou théâtre antique": "stone", "Arc de triomphe": "stone",
    "Industriel, agricole ou commercial": "industrial", "Tribune": "modern",
}
for b in blds:
    style = b.get("landmark") or STYLE_BY_NATURE.get(b["nature"])
    lon_b, lat_b = to_lonlat.transform(b["cx"], b["cy"])
    euromed = lat_b > 43.3030 and lon_b < 5.3745
    if style in ("cma_cgm", "marseillaise") or (not style and euromed and b["h"] >= 40):
        style = "glass"
    elif not style and euromed and b["h"] >= 14 and b["usage"] != "Résidentiel" and b["nature"] == "Indifférenciée":
        style = "modern"
    if not style:
        if b["light"] or b["usage"] == "Annexe":
            style = "annex"
        elif b["h"] >= 32:
            style = "modern"
        elif b["usage"] == "Commercial et services" and b["h"] >= 14:
            style = "haussmann"
        else:
            style = "old"
    b["style"] = style
    i, j = chunk_of(b["cx"], b["cy"])
    rec = {"p": enc_xy(b["ext"]), "h": round(b["h"], 1), "y": round(b["base"], 1), "s": style, "u": b["usage"][:3]}
    holes = [list(r.coords)[:-1] for r in b["poly"].interiors if Polygon(r).area > 25 and len(r.coords) > 3]
    if holes:
        rec["hl"] = [enc_xy(hr) for hr in holes]
    chunks[(i, j)]["b"].append(rec)

# ---------------------------------------------------------------- routes et graphe
NODE_SNAP = 0.6
nodes = {}
node_list = []


def node_id(x, y, z):
    k = (round(x / NODE_SNAP), round(y / NODE_SNAP))
    if k not in nodes:
        nodes[k] = len(node_list)
        node_list.append([round(x, 1), round(-y, 1), round(z, 2)])
    return nodes[k]


DEFAULT_WIDTH = {
    "Route à 1 chaussée": 6.0, "Route à 2 chaussées": 7.0, "Rond-point": 7.0,
    "Bretelle": 5.0, "Type autoroutier": 8.0, "Escalier": 3.0, "Sentier": 2.0,
    "Route empierrée": 3.5, "Chemin": 3.0, "Bac ou liaison maritime": 0,
}
names = []
name_idx = {}


def nm(s):
    if not s:
        return -1
    if s not in name_idx:
        name_idx[s] = len(names)
        names.append(s)
    return name_idx[s]


ABBR = {"R ": "Rue ", "BD ": "Boulevard ", "AV ": "Avenue ", "PL ": "Place ", "QU ": "Quai ",
        "QUAI ": "Quai ", "CRS ": "Cours ", "TRA ": "Traverse ", "IMP ": "Impasse ", "MTE ": "Montée ",
        "ALL ": "Allée ", "CHE ": "Chemin ", "ESP ": "Esplanade ", "PROM ": "Promenade ",
        "RPT ": "Rond-point ", "SQ ": "Square ", "PAS ": "Passage ", "ESC ": "Escalier ",
        "PCE ": "Place ", "PARV ": "Parvis ", "TSSE ": "Terrasse ", "CAR ": "Carrefour ",
        "CHEM ": "Chemin ", "RTE ": "Route ", "VC ": "Voie "}
SMALL = {"de", "du", "des", "la", "le", "les", "et", "d", "l", "à", "aux", "au", "sur", "en"}
# Les noms IGN/BAN sont en capitales sans accents : restitution des accents des mots courants des odonymes marseillais.
ACCENTS = {w.upper().translate(str.maketrans("éèêëàâäîïôöûüùçÉÈ", "eeeeaaaiioouuucEE")): w for w in """
Canebière Fraternité République Général Maréchal École Église Éléphant Président Étienne Ferréol Félicité Théâtre
Méditerranée Préfecture Liberté Libération Montée Château Hôtel Prêcheurs Évêché Réformés Arménie André Frédéric Rémy
Léon Hélène Jérôme Gérard César Honoré Amédée Eugène Émile Élisée Désirée Sénac Thérèse Sébastien Médéric Régis Délégué
Écoles Sœurs Frères Chênes Prés Pénitents Récollettes Dominicaines Bénédit Vénus Mérentié Bénédictins Fénelon Pétrarque
Molière Cité Évêque Département Barthélemy Aimé Désiré Géant Clémenceau Clément Cézanne Félix Gélu Gênes Généraux
Négresko Hôpital Hôtels Dôme Côte Pêcheurs Bénin Corée Élysée Ève Épée Étoile Étuves Écluse Équerre Érables Œuvre
Brûlée Fontaine Grenier Moulin Poissonnerie Roussel Sémard Vérité Bérard Dragon Aubagne Noailles Pharo Malaval Dames
Sénèque Sainte-Thérèse Saint-Ferréol Notre-Dame Cassis Plâtrières Trois-Mages Désirade Réjane Hôtel-Dieu Halle Puget
Ubaye Résistance Défense Préfet Mairie Musée Lycée Collège Société Sœur Père Mère Grâce Grâces Prudhommes Thiers Phocéens
Phocée Phocéenne Accoules Élus Frédéric-Ozanam Sébastopol Abbé Zénith Pépinière Riquet Café Galère Néréides Hérault
""".split()}


def pretty_name(s):
    if not s:
        return None
    s = s.strip()
    for a, full in ABBR.items():
        if s.startswith(a):
            s = full + s[len(a):]
            break
    words = []
    for k, w in enumerate(s.split(" ")):
        lw = w.lower()
        if "'" in lw:
            pre, _, post = lw.partition("'")
            w2 = (pre if pre in ("d", "l") and k > 0 else pre.capitalize()) + "'" + post.capitalize()
        elif lw in SMALL and k > 0:
            w2 = lw
        else:
            w2 = "-".join(ACCENTS.get(x.upper(), x.capitalize()) for x in lw.split("-"))
            w2 = ACCENTS.get(w.upper(), w2)
        words.append(w2)
    return " ".join(words)


edges = []
render_items = []
t0 = time.time()
road_feats = load("troncon_de_route")
for f in road_feats:
    p = f["properties"]
    nature = p["nature"]
    if nature == "Bac ou liaison maritime" or p.get("etat_de_l_objet") != "En service":
        continue
    g = proj_geom(LineString([c[:2] for c in f["geometry"]["coordinates"]]))
    if not CLIP_PREP.intersects(g):
        continue
    if g.length < 0.5:
        continue
    coords = list(g.coords)
    raw_z = [c[2] if len(c) > 2 else -1000 for c in f["geometry"]["coordinates"]]
    level = level_of(p)
    dz = dem_sample([c[0] for c in coords], [c[1] for c in coords])
    zs = []
    for k, c in enumerate(coords):
        zr = raw_z[k] if k < len(raw_z) else -1000
        if level > 0 and zr > -100:
            zs.append(max(float(zr), float(dz[k])))  # pont : altitude IGN du tablier
        else:
            zs.append(float(dz[k]))
    width = p.get("largeur_de_chaussee") or 0
    lanes = p.get("nombre_de_voies") or 0
    if not width:
        width = lanes * 3.1 if lanes else DEFAULT_WIDTH.get(nature, 5.0)
    width = max(2.0, min(width, 24.0))
    sens = p.get("sens_de_circulation")
    car = (nature not in ("Escalier", "Sentier", "Chemin")
           and p.get("acces_vehicule_leger") not in ("Physiquement impossible", "Restreint aux ayants droit")
           and level >= 0 and sens != "Sans objet")
    ped = nature != "Type autoroutier" and level >= 0
    if sens == "Sens inverse":
        coords = coords[::-1]
        zs = zs[::-1]
    oneway = sens in ("Sens direct", "Sens inverse")
    name = pretty_name(p.get("nom_collaboratif_gauche") or p.get("nom_voie_ban_gauche")
                       or p.get("cpx_toponyme_route_nommee"))
    a = node_id(coords[0][0], coords[0][1], zs[0])
    bnode = node_id(coords[-1][0], coords[-1][1], zs[-1])
    if a == bnode and g.length < 3:
        continue
    speed = p.get("vitesse_moyenne_vl") or 0
    if not speed:
        speed = 30 if p.get("urbain") else 50
    pts = []
    for k, c in enumerate(coords):
        pts += [dm(c[0]), dm(-c[1]), int(round(zs[k] * 100))]
    flags = (1 if car else 0) | (2 if ped else 0) | (4 if oneway else 0) | (8 if level > 0 else 0) \
        | (16 if level < 0 else 0) | (32 if p.get("reserve_aux_bus") else 0) | (64 if nature == "Escalier" else 0) \
        | (128 if nature == "Rond-point" else 0)
    edges.append({
        "a": a, "b": bnode, "f": flags, "w": round(width, 1), "l": lanes, "v": speed,
        "n": nm(name), "len": round(g.length, 1), "pts": pts, "nature": nature,
    })
    if level < 0:
        continue  # tunnels : non rendus en surface pour la phase 1
    kind = {"Escalier": "st", "Sentier": "fp", "Chemin": "fp", "Route empierrée": "fp"}.get(nature, "rd")
    render_items.append((len(edges) - 1, kind, width,
                         2.2 if (p.get("urbain") and kind == "rd" and nature != "Type autoroutier") else 0,
                         1 if level > 0 else 0, coords, zs))
print(f"Routes : {len(edges)} arcs, {len(node_list)} nœuds ({time.time() - t0:.1f}s)")



def split_by_chunks(coords, zs):
    """Découpe une polyligne (est, nord) aux limites des chunks.
    Renvoie [(i, j, pts[(x, y, z)], abscisse de départ)]."""
    pts = [(coords[0][0], coords[0][1], zs[0])]
    for k in range(len(coords) - 1):
        (x0, y0), (x1, y1) = coords[k][:2], coords[k + 1][:2]
        z0, z1 = zs[k], zs[k + 1]
        ts = []
        for gx in range(math.floor(min(x0, x1) / CHUNK_SIZE) + 1, math.floor(max(x0, x1) / CHUNK_SIZE) + 1):
            X = gx * CHUNK_SIZE
            if x1 != x0:
                ts.append((X - x0) / (x1 - x0))
        # en z (= -nord) les limites sont aux multiples de CHUNK_SIZE de -y
        for gz in range(math.floor(min(-y0, -y1) / CHUNK_SIZE) + 1, math.floor(max(-y0, -y1) / CHUNK_SIZE) + 1):
            Y = -gz * CHUNK_SIZE
            if y1 != y0:
                ts.append((Y - y0) / (y1 - y0))
        for t in sorted(t for t in ts if 1e-6 < t < 1 - 1e-6):
            pts.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t))
        pts.append((x1, y1, z1))
    pieces = []
    cur = None
    s = 0.0
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        ch = chunk_of((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if cur is None or cur[0] != ch:
            cur = (ch, [a], s)
            pieces.append(cur)
        cur[1].append(b)
        s += seg
    return [(c[0][0], c[0][1], c[1], c[2]) for c in pieces]

# degré des nœuds (pour carrefours)
deg = defaultdict(int)
for e in edges:
    if e["f"] & 16:
        continue
    deg[e["a"]] += 1
    deg[e["b"]] += 1
node_wmax = defaultdict(float)
for e in edges:
    if e["f"] & 16:
        continue
    node_wmax[e["a"]] = max(node_wmax[e["a"]], e["w"])
    node_wmax[e["b"]] = max(node_wmax[e["b"]], e["w"])
for (eid, kind, width, sw, br, coords, zs) in render_items:
    e = edges[eid]
    for (i, j, pts, s0) in split_by_chunks(coords, zs):
        enc = []
        for (x, y, z) in pts:
            enc += [dm(x), dm(-y), int(round(z * 100))]
        chunks[(i, j)]["r"].append({
            "e": eid, "k": kind, "w": round(width, 1), "sw": sw, "br": br, "pts": enc,
            "o": round(s0, 2), "L": e["len"],
            "da": deg[e["a"]], "db": deg[e["b"]], "wa": node_wmax[e["a"]], "wb": node_wmax[e["b"]],
            "tw": 0 if e["f"] & 4 else 1,
        })
for n, d in deg.items():
    if d >= 3:
        x, z, y = node_list[n]
        wmax = node_wmax[n]
        i, j = math.floor(x / CHUNK_SIZE), math.floor(z / CHUNK_SIZE)
        chunks[(i, j)]["jn"].append([dm(x), dm(z), int(round(y * 100)), round(wmax, 1), n])

# feux tricolores : carrefours de degré >= 4 entre voies larges (approximation, l'IGN ne les recense pas)
signals = []
for n, d in deg.items():
    if d >= 4:
        ws = [e["w"] for e in edges if (e["a"] == n or e["b"] == n) and e["f"] & 1]
        if len(ws) >= 3 and sorted(ws)[-2] >= 6:
            signals.append(n)

# ---------------------------------------------------------------- voies ferrées (tram, train)
for f in load("troncon_de_voie_ferree"):
    p = f["properties"]
    if level_of(p) < 0:
        continue
    g = proj_geom(LineString([c[:2] for c in f["geometry"]["coordinates"]]))
    zs = [float(v) for v in dem_sample([c[0] for c in g.coords], [c[1] for c in g.coords])]
    for (i, j, pts, s0) in split_by_chunks(list(g.coords), zs):
        enc = []
        for (x, y, z) in pts:
            enc += [dm(x), dm(-y), int(round(z * 100))]
        chunks[(i, j)]["rail"].append({"k": "tram" if p["nature"] == "Tramway" else "train", "pts": enc})

# ---------------------------------------------------------------- surfaces : végétation, sport, bassins
rng = np.random.default_rng(13)
tree_count = 0
building_union_prep = None


def add_area(kind, poly):
    global tree_count
    for part in polys_of(poly.intersection(CLIP)):
        part = part.simplify(0.5)
        if part.area < 8:
            continue
        c = part.representative_point()
        i, j = chunk_of(c.x, c.y)
        chunks[(i, j)]["a"].append({"k": kind, "p": enc_xy(list(part.exterior.coords)[:-1])})


veg_polys = []
for f in load("zone_de_vegetation"):
    g = proj_geom(shape(f["geometry"]))
    nat = f["properties"]["nature"]
    kind = "hedge" if nat == "Haie" else ("scrub" if "Lande" in nat else "wood")
    for poly in polys_of(g):
        veg_polys.append((kind, poly))
        add_area(kind, poly)
# plages : bande de 40 m le long du trait de côte autour des plages recensées par l'IGN
beach_pts = []
for f in load("zone_d_activite_ou_d_interet"):
    p = f["properties"]
    t = p.get("toponyme") or ""
    if p.get("nature") == "Baignade surveillée" or t.startswith("Plage"):
        c = proj_geom(shape(f["geometry"])).representative_point()
        if in_clip(c.x, c.y):
            beach_pts.append(c)
if beach_pts and coast_lines:
    coast_all = unary_union(coast_lines)
    zone_b = unary_union([pt.buffer(320) for pt in beach_pts])
    sand = coast_all.intersection(zone_b).buffer(40).difference(sea)
    for poly in polys_of(sand):
        add_area("sand", poly)
    print(f"Plages : {len(beach_pts)} plages IGN, {sand.area / 1e4:.1f} ha de sable")

for f in load("terrain_de_sport"):
    add_area("sport", proj_geom(shape(f["geometry"])))
for g in basins:
    add_area("basin", g)

# arbres : positions générées (graine fixe) dans les zones de végétation IGN, hors bâtiments
bprep = btree
for kind, poly in veg_polys:
    if kind == "hedge":
        dens = 1 / 30.0
    elif kind == "scrub":
        dens = 1 / 120.0
    else:
        dens = 1 / 55.0
    if BIG:
        dens *= 0.35
    n = min(int(poly.area * dens), 1500)
    if n == 0:
        continue
    b = poly.bounds
    pp = prepared.prep(poly)
    tries = 0
    placed = 0
    while placed < n and tries < n * 6:
        tries += 1
        x = rng.uniform(b[0], b[2])
        y = rng.uniform(b[1], b[3])
        pt = Point(x, y)
        if not pp.contains(pt) or sea_prep.contains(pt):
            continue
        hits = btree.query(pt)
        if any(blds[int(h)]["poly"].contains(pt) for h in hits):
            continue
        z = float(dem_sample([x], [y])[0])
        i, j = chunk_of(x, y)
        species = int(rng.integers(0, 3)) if kind == "wood" else (3 if kind == "hedge" else 4)
        chunks[(i, j)]["t"] += [dm(x), dm(-y), int(round(z * 100)), species, int(rng.integers(70, 130))]
        placed += 1
        tree_count += 1
print(f"Végétation : {len(veg_polys)} zones, {tree_count} arbres générés dans les emprises IGN")

# ---------------------------------------------------------------- trait de côte (murs de quai)
coast_count = 0
for part in polys_of(sea.intersection(WORLD.buffer(50))):
    for ring in [part.exterior, *part.interiors]:
        coords = [(c[0], c[1]) for c in ring.coords]
        if len(coords) < 2:
            continue
        zs = [0.0] * len(coords)
        for (i, j, pts, s0) in split_by_chunks(coords, zs):
            if not (CI0 <= i <= CI1 and CJ0 <= j <= CJ1):
                continue
            enc = []
            for (x, y, _z) in pts:
                enc += [dm(x), dm(-y)]
            chunks[(i, j)]["coast"].append(enc)
            coast_count += 1
print(f"Trait de côte : {coast_count} morceaux")

# ---------------------------------------------------------------- relief par chunk
N = int(CHUNK_SIZE / 2) + 1  # pas de 2 m
def encode_heights(a):
    """Relief en décimètres : résidus d'une prédiction 2D (gauche + haut − diagonale) sur 8 bits,
    valeurs exactes en échappement quand le résidu dépasse ±127 (falaises). Décodage séquentiel exact."""
    n = a.shape[0]
    p = np.zeros_like(a)
    p[1:, 1:] = a[1:, :-1] + a[:-1, 1:] - a[:-1, :-1]
    p[0, 1:] = a[0, :-1]
    p[1:, 0] = a[:-1, 0]
    e = a - p
    esc = np.abs(e) > 127
    r = np.where(esc, 0, e).astype("i1")
    idx = np.flatnonzero(esc.ravel())
    return base64.b64encode(r.tobytes()).decode(), [[int(k), int(a.ravel()[k])] for k in idx]


USEFUL = set()
for ci in range(CI0, CI1 + 1):
    for cj in range(CJ0, CJ1 + 1):
        if CLIP is WORLD or CLIP_PREP.intersects(box(ci * CHUNK_SIZE, -(cj + 1) * CHUNK_SIZE, (ci + 1) * CHUNK_SIZE, -cj * CHUNK_SIZE)):
            USEFUL.add((ci, cj))
print(f"Chunks utiles : {len(USEFUL)}")
for ci in range(CI0, CI1 + 1):
    for cj in range(CJ0, CJ1 + 1):
        if (ci, cj) not in USEFUL:
            continue
        xs = ci * CHUNK_SIZE + np.arange(N) * 2.0
        zs_ = cj * CHUNK_SIZE + np.arange(N) * 2.0
        XX, ZZ = np.meshgrid(xs, zs_)
        YN = -ZZ
        H = dem_sample(XX.ravel(), YN.ravel()).reshape(N, N)
        # sous la mer : on creuse le fond pour que le plan d'eau (0 m) soit visible
        flat = shapely.contains_xy(sea, XX.ravel(), YN.ravel()).reshape(N, N)
        H = np.where(flat, np.minimum(H, -0.5) - 4.0, np.maximum(H, 0.45))  # terre : jamais sous le plan d'eau
        q = np.clip(np.round(H * 10), -32000, 32000).astype(np.int32)
        ch = chunks[(ci, cj)]
        ch["hp"], ch["hx"] = encode_heights(q)
        ch["sea"] = int(flat.mean() * 100)

# ---------------------------------------------------------------- POI et quartiers
pois = []
for f in load("zone_d_activite_ou_d_interet"):
    p = f["properties"]
    if not p.get("toponyme"):
        continue
    g = proj_geom(shape(f["geometry"]))
    c = g.representative_point() if not g.is_empty else None
    if c is None or not in_clip(c.x, c.y):
        continue
    pois.append({"name": p["toponyme"], "cat": p.get("categorie"), "nature": p.get("nature"),
                 "x": round(c.x, 1), "z": round(-c.y, 1)})
services = []
for f in load("equipement_de_transport"):
    p = f["properties"]
    nd = p.get("nature_detaillee")
    if nd == "Borne de rechargement électrique" or p.get("nature") in ("Parking", "Station de métro"):
        c = proj_geom(shape(f["geometry"])).representative_point()
        if not in_clip(c.x, c.y):
            continue
        kind = "charge" if nd == "Borne de rechargement électrique" else ("metro" if p["nature"] == "Station de métro" else "parking")
        services.append({"k": kind, "name": p.get("toponyme") or p.get("nom_commercial"), "x": round(c.x, 1), "z": round(-c.y, 1),
                         "under": nd == "Parking souterrain"})
    if not p.get("toponyme"):
        continue
    c = proj_geom(shape(f["geometry"])).representative_point()
    pois.append({"name": p["toponyme"], "cat": "Transport", "nature": p.get("nature"),
                 "x": round(c.x, 1), "z": round(-c.y, 1)})
for f in load("construction_ponctuelle"):
    p = f["properties"]
    if not p.get("toponyme"):
        continue
    c = proj_geom(shape(f["geometry"])).representative_point()
    pois.append({"name": p["toponyme"], "cat": "Construction", "nature": p.get("nature"),
                 "x": round(c.x, 1), "z": round(-c.y, 1)})

# sites de plein air pour le GPS : plages, calanques, belvédères (toponymes IGN)
sites = []
for f in load("zone_d_activite_ou_d_interet"):
    p = f["properties"]
    t = p.get("toponyme") or ""
    nat = p.get("nature") or ""
    kind = "plage" if (nat == "Baignade surveillée" or t.startswith("Plage")) else "belvedere" if nat == "Point de vue" else \
        "calanque" if "Calanque" in t else None
    if not kind:
        continue
    c = proj_geom(shape(f["geometry"])).representative_point()
    if in_clip(c.x, c.y):
        sites.append({"k": kind, "name": t, "x": round(c.x, 1), "z": round(-c.y, 1)})
for f in load("zone_d_habitation"):
    t = f["properties"].get("toponyme") or ""
    if t.startswith("Calanque"):
        c = proj_geom(shape(f["geometry"])).representative_point()
        if in_clip(c.x, c.y):
            sites.append({"k": "calanque", "name": t, "x": round(c.x, 1), "z": round(-c.y, 1)})
print(f"Sites : {len(sites)}")

districts = []
for f in load("zone_d_habitation"):
    p = f["properties"]
    if not p.get("toponyme"):
        continue
    g = proj_geom(shape(f["geometry"]))
    c = g.representative_point()
    districts.append({"name": p["toponyme"].replace("les ", "Les ").replace("la ", "La ").replace("le ", "Le "),
                      "nature": p.get("nature"), "x": round(c.x, 1), "z": round(-c.y, 1)})
arrs = []
for f in load("arrondissement_municipal"):
    p = f["properties"]
    g = proj_geom(shape(f["geometry"])).intersection(WORLD)
    for part in polys_of(g):
        part = part.simplify(3)
        arrs.append({"name": p.get("nom_officiel"), "insee": p.get("code_insee"), "p": enc_xy(list(part.exterior.coords)[:-1])})

# mer simplifiée (minicarte, IA)
sea_out = []
for part in polys_of(sea.intersection(WORLD.buffer(150))):
    part = part.simplify(1.5)
    holes = [enc_xy(list(r.coords)[:-1]) for r in part.interiors if Polygon(r).area > 40]
    sea_out.append({"p": enc_xy(list(part.exterior.coords)[:-1]), "h": holes})

# relief grossier global (8 m) pour le LOD lointain
step = 16.0 if BIG else 8.0
gx = np.arange(minx, maxx + step, step)
gy = np.arange(maxy, miny - step, -step)
GX, GY = np.meshgrid(gx, gy)
coarse = dem_sample(GX.ravel(), GY.ravel()).reshape(GX.shape)
cflat = shapely.contains_xy(sea, GX.ravel(), GY.ravel()).reshape(GX.shape)
coarse = np.where(cflat, np.minimum(coarse, -0.5) - 4.0, np.maximum(coarse, 0.45))

# ---------------------------------------------------------------- écriture
DST.mkdir(parents=True, exist_ok=True)
(DST / "chunks").mkdir(exist_ok=True)
for old in list((DST / "chunks").glob("*.json")) + list((DST / "chunks").glob("*.json.gz")):
    old.unlink()


def write_gz(path, obj):
    """JSON compressé (gzip) : décompressé dans le navigateur par DecompressionStream."""
    path.write_bytes(gzip.compress(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode(), 7, mtime=0))
    plain = path.with_suffix("")
    if plain.exists():
        plain.unlink()
chunk_index = []
for (i, j), ch in sorted(chunks.items()):
    if (i, j) not in USEFUL:
        continue
    data = {"i": i, "j": j, "size": CHUNK_SIZE, "hmN": N}
    data.update(ch)
    write_gz(DST / "chunks" / f"{i}_{j}.json.gz", data)
    chunk_index.append([i, j, len(ch.get("b", [])), len(ch.get("r", []))])

graph = {
    "nodes": node_list,
    "names": names,
    "signals": signals,
    "edges": [[e["a"], e["b"], e["f"], e["w"], e["l"], e["v"], e["n"], e["len"], e["pts"]] for e in edges],
    "format": "edges: [a, b, flags(1 voiture,2 piéton,4 sens unique a->b,8 pont,16 tunnel,32 bus,64 escalier,128 rond-point), "
              "largeur m, voies, vitesse km/h, nom, longueur m, points [x dm, z dm, y cm]*]",
}
write_gz(DST / "graph.json.gz", graph)

world = {
    "zone": ZONE, "label": ZONES[ZONE]["label"],
    "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON}, "proj": LOCAL_PROJ,
    "bounds": {"minX": round(minx, 1), "maxX": round(maxx, 1), "minZ": round(-maxy, 1), "maxZ": round(-miny, 1)},
    "chunkSize": CHUNK_SIZE, "chunkRange": [CI0, CI1, CJ0, CJ1], "chunks": chunk_index,
    "generated": time.strftime("%Y-%m-%d %H:%M"),
    "attribution": "Données géographiques : IGN BD TOPO® V3 et RGE ALTI® — Licence Ouverte Etalab 2.0",
    "stats": {"buildings": len(blds), "edges": len(edges), "nodes": len(node_list), "trees": tree_count,
              "seaKm2": round(sea.area / 1e6, 3), "signals": len(signals),
              "heightsFromIGN": sum(1 for b in blds if b["hsrc"] == "IGN")},
    "landmarks": landmarks, "pois": pois, "services": services, "sites": sites, "districts": districts, "arrondissements": arrs,
    "sea": sea_out,
    "coarse": {"x0": round(minx, 1), "z0": round(-maxy, 1), "step": step, "w": int(GX.shape[1]), "h": int(GX.shape[0]),
               "data": base64.b64encode(np.clip(np.round(coarse * 10), -32000, 32000).astype("<i2").tobytes()).decode()},
}
write_gz(DST / "world.json.gz", world)
total = sum(f.stat().st_size for f in DST.rglob("*.gz"))
print(f"Écrit {len(chunk_index)} chunks dans {DST} — {total / 1e6:.1f} Mo")
for lm in landmarks:
    print(f"  {lm['name']}: {'OK' if lm['matched'] else 'non apparié'} (d={lm['dist']} m, h={lm['height']})")
