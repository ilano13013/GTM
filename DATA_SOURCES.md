# Sources de données

Toutes les données sont téléchargées par les scripts de `tools/data/`, transformées hors ligne et livrées avec le jeu dans `public/data/`. Le jeu ne sollicite aucune API publique en cours de partie.

## Utilisées

| Source | Contenu | Accès | Licence et attribution |
| --- | --- | --- | --- |
| **IGN BD TOPO® V3** | bâtiments (emprises, hauteurs, altitudes, usages), tronçons de route (sens de circulation, largeur, voies, vitesses, noms, ponts, tunnels), voies ferrées et tramway, végétation, hydrographie, trait de côte, constructions, équipements de transport (stations, parkings, 150 bornes de recharge), zones d'activité (POI), quartiers, arrondissements | WFS de la Géoplateforme `https://data.geopf.fr/wfs/ows` (`fetch_ign.py`) | Licence Ouverte Etalab 2.0 — « IGN BD TOPO® » |
| **IGN RGE ALTI®** | modèle numérique de terrain (rééchantillonné à 2 m) | WMS-R `https://data.geopf.fr/wms-r`, couche `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES`, format BIL 32 bits (`fetch_dem.py`) | Licence Ouverte Etalab 2.0 — « IGN RGE ALTI® » |
| **Contour communal** | limite officielle de Marseille (INSEE 13055) utilisée pour le découpage | WFS IGN, couche `BDTOPO_V3:commune` | Licence Ouverte Etalab 2.0 |
| **GTFS Frioul If Express** | navette maritime Vieux-Port – Château d'If – Frioul | transport.data.gouv.fr, ressource 39599 (même jeu de données de la Métropole), téléchargée depuis son URL d'origine | Licence Ouverte (Métropole Aix-Marseille-Provence) |
| **GTFS RTM** | lignes, arrêts, tracés, horaires (métro M1/M2, tram T1–T3, bus, ferry-boat) | transport.data.gouv.fr, jeu « Réseaux urbains de la Métropole d'Aix-Marseille-Provence », ressource 39589 ; copie historisée du 29/11/2026 (`fetch_gtfs.py`) | Licence Ouverte (jeu de données publié par la Métropole d'Aix-Marseille-Provence) — à créditer « Métropole Aix-Marseille-Provence / RTM » |

Attribution affichée en jeu : menu « Crédits, données et licences » et carte plein écran.

## Prévues mais inaccessibles depuis l'environnement de construction

| Source | Blocage constaté | Alternative retenue |
| --- | --- | --- |
| OpenStreetMap (Overpass API) | connexion réinitialisée par l'hôte (`overpass-api.de`) malgré l'autorisation réseau | IGN BD TOPO pour toute la géométrie ; commerces et feux réels non importés |
| Geofabrik (extraits OSM) | connexion réinitialisée (`download.geofabrik.de`) | idem |
| ambientCG (fichiers) | hôte de téléchargement `acg-download.struffelproductions.com` refusé | Poly Haven (CC0) |
| IGN BD ORTHO | non utilisée (photographie aérienne non nécessaire au rendu actuel) | — |
| Open Data Métropole AMP | non utilisée en phase 1 | — |

Ces sources pourront être ajoutées au pipeline sans changer le format des données du jeu (le pipeline OSM produirait les mêmes clés `b`, `r`, `a` par chunk).

## Pipeline

1. `fetch_ign.py <zone>` — WFS paginé (5 000 objets par page) par couche, GeoJSON brut dans `data_raw/ign/<zone>/`.
2. `fetch_dem.py <zone>` — dalles WMS de 2 km en Lambert-93, assemblées en grille NumPy.
3. `fetch_gtfs.py` — dernière copie historisée du GTFS RTM.
4. `build_world.py <zone>` — projection locale, mer (polygonisation du trait de côte + bassins portuaires), bâtiments (styles, monuments), graphe routier (nœuds soudés à 0,6 m, drapeaux voiture/piéton/sens unique/pont/tunnel/bus/escalier/rond-point), découpage des routes, rails et quais aux limites de chunks, végétation, relief 2 m par chunk, POI, quartiers, arrondissements, relief grossier 8 m.
5. `build_transit.py <zone>` — jours de référence (semaine, samedi, dimanche), courses actives, motifs d'arrêts avec temps de parcours réels et heures de départ, tracés projetés.
6. `render_map.py <zone>` — carte en tuiles WebP (0,5 px/m) + vue d'ensemble, pour la minicarte et la carte plein écran.
7. `fidelity_report.py <zone>` — rapport de fidélité.

Zones définies dans `tools/data/config.py` : `phase1` (10 km², phase 1), `centre` (28 km², phase 2) et `marseille` (commune entière découpée au contour officiel, zone livrée en phase 3).
