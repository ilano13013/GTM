"""Configuration partagée du pipeline géographique GTM.

Toutes les coordonnées du jeu sont exprimées dans un repère métrique local
(projection Transverse Mercator centrée sur le Vieux-Port, facteur d'échelle 1),
ce qui garantit une échelle 1:1 et des distances exactes à moins de 1 mm/km
dans la zone de jeu.

Axes du jeu (Three.js) : x = est, y = altitude (NGF-IGN69), z = -nord.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data_raw"
OUT = ROOT / "public" / "data"

# Origine du monde : centre du plan d'eau du Vieux-Port.
ORIGIN_LAT = 43.29510
ORIGIN_LON = 5.37400
LOCAL_PROJ = (
    f"+proj=tmerc +lat_0={ORIGIN_LAT} +lon_0={ORIGIN_LON} +k=1 "
    "+x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs"
)

# Zones. La phase 1 couvre le Vieux-Port, le Panier, la Canebière, Noailles,
# Notre-Dame de la Garde, le Pharo, le Mucem, la Major et Saint-Charles.
ZONES = {
    "phase1": {  # (lon_min, lat_min, lon_max, lat_max)
        "bbox": (5.3520, 43.2800, 5.3920, 43.3080),
        "label": "Vieux-Port, Panier, Canebière, Noailles, Notre-Dame de la Garde",
    },
    # Phase 2 : centre-ville élargi — Joliette / Euroméditerranée (Arenc, tour CMA CGM), Belle de Mai,
    # Longchamp, la Plaine, Cours Julien, Castellane, Prado, Vélodrome, Endoume, Catalans.
    "centre": {
        "bbox": (5.3450, 43.2660, 5.4050, 43.3180),
        "label": "Centre-ville : Vieux-Port, Joliette, Belle de Mai, Longchamp, Castellane, Prado, Vélodrome",
    },
    # Emprise de la commune de Marseille (16 arrondissements, ~240 km²).
    "marseille": {
        "bbox": (5.2280, 43.1690, 5.5330, 43.3920),  # emprise de la commune (contour : commune.geojson, INSEE 13055)
        "label": "Commune de Marseille (16 arrondissements)",
    },
}

CHUNK_SIZE = 200.0  # mètres

# Couches BD TOPO V3 récupérées via le WFS de la Géoplateforme IGN.
IGN_LAYERS = [
    "batiment",
    "troncon_de_route",
    "troncon_de_voie_ferree",
    "surface_hydrographique",
    "zone_de_vegetation",
    "terrain_de_sport",
    "construction_surfacique",
    "construction_lineaire",
    "construction_ponctuelle",
    "equipement_de_transport",
    "zone_d_activite_ou_d_interet",
    "zone_d_habitation",
    "cimetiere",
    "arrondissement_municipal",
    "limite_terre_mer",
]


def read_json(path):
    """Lit un JSON éventuellement compressé (path ou path + '.gz')."""
    import gzip
    import json
    from pathlib import Path
    path = Path(path)
    gz = path if path.suffix == ".gz" else path.with_name(path.name + ".gz")
    if gz.exists():
        return json.loads(gzip.decompress(gz.read_bytes()))
    return json.loads(path.read_text())


def write_json_gz(path, obj):
    import gzip
    import json
    from pathlib import Path
    path = Path(path)
    gz = path if path.suffix == ".gz" else path.with_name(path.name + ".gz")
    gz.write_bytes(gzip.compress(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode(), 7, mtime=0))
    plain = gz.with_suffix("")
    if plain.exists():
        plain.unlink()
    return gz
