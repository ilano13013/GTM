# Licences des assets

Tous les assets intégrés sont sous **CC0 1.0** (domaine public). Aucun compte n'a été utilisé pour les télécharger. Les sources brutes sont hors dépôt (`data_raw/`) ; les fichiers optimisés sont dans `public/assets/`.

## Modèles 3D

| Fichier | Asset d'origine | Auteur | Licence | Source du téléchargement | Modifications |
| --- | --- | --- | --- | --- | --- |
| `models/chars/m_casual.glb`, `m_casual2`, `m_beach`, `m_suit`, `m_worker`, `m_punk` | *Ultimate Modular Men Pack* | Quaternius | CC0 1.0 (quaternius.com) | dépôt GitHub `trebeljahr/quaternius-showcase`, dossier `public/glb/modular_men` ; licence vérifiée dans `LICENSES.md` du dépôt | dédoublonnage, soudure, compression meshopt |
| `models/chars/f_casual.glb`, `f_formal`, `f_suit`, `f_worker`, `f_punk` | *Ultimate Modular Women Pack* | Quaternius | CC0 1.0 | idem, `public/glb/modular_women` | idem |
| `models/anims/ual1.glb` | *Universal Animation Library — Standard* (45 animations, 34 conservées) | Quaternius | CC0 1.0 | copie publique GitHub (LFS) `aswinkumarks/IONFALL`, `art/characters/ual/UAL1_Standard.glb` ; licence CC0 indiquée dans `art/ASSETS.csv` du dépôt | mannequin retiré (squelette conservé), animations inutilisées retirées, rééchantillonnage ; retargeting à l'exécution vers les personnages |
| `models/cars/*.glb` (13 véhicules, 4 roues) | *Car Kit* | Kenney | CC0 1.0 (kenney.nl) | copie publique GitHub `kidscancode/3d_car_sphere`, dossier `assets/kenney_car_kit` | compression meshopt ; repeints et renommés avec des marques fictives en jeu |
| `models/boats/boat.glb`, `lifeboat`, `boatwsail` | *Ships Pack* | Quaternius | CC0 1.0 | `trebeljahr/quaternius-showcase`, `public/glb/ships_pack` | compression meshopt |

Limite de vérification : les sites d'origine (quaternius.com, kenney.nl) n'étaient pas accessibles depuis l'environnement de construction ; la licence a été vérifiée dans les fichiers de licence des dépôts miroirs. Quaternius et Kenney publient l'ensemble de ces packs sous CC0.

Les autres éléments 3D (arbres, lampadaires, abribus, bus, trams, ferry, rame de métro, monuments, Ombrière, îles, hélicoptère, appartement) sont **modélisés par code** dans le jeu (œuvres originales du projet).

## Textures (Poly Haven, CC0 1.0)

Téléchargées par l'API publique de Poly Haven (`tools/assets/fetch_polyhaven.py`), résolution 1K, recompressées en JPEG (`optimize_textures.py`). Auteurs tels que renvoyés par l'API (`tools/assets/polyhaven_manifest.json`).

| Fichiers `textures/` | Asset | Auteur(s) |
| --- | --- | --- |
| `roof_*` | Clay Roof Tiles 02 | Amal Kumar |
| `asphalt_*` | Asphalt 02 | Rob Tuytel |
| `sidewalk_*` | Concrete Pavement | Charlotte Baglioni |
| `cobble_*` | Cobblestone Floor 04 | Rob Tuytel |
| `plaster_*` | White Rough Plaster | Rob Tuytel |
| `stone_*` | Large Sandstone Blocks 01 | Rob Tuytel |
| `fortwall_*` | Old Stone Wall | Charlotte Baglioni |
| `rock_*` | Rock Face 03 | Dario Barresi, Rico Cilliers |
| `grass_*` | Sparse Grass | Amal Kumar |
| `sand_*` | Coast Sand 01 | Rob Tuytel |
| `concrete_*` | Concrete Wall 003 | Dimitrios Savva, Rico Cilliers |

## Sons et musiques

Aucun fichier audio : tous les sons (moteur, klaxon, sirènes, ville, mouettes, vagues, cigales, vent, pluie, tonnerre, pas, coups, interface) et les musiques des six radios fictives sont **synthétisés en temps réel** par le code du jeu (Web Audio API). Les annonces et flashs radio utilisent la synthèse vocale du navigateur (voix du système de l'utilisateur, non distribuée).

## Polices

Polices système uniquement (aucune police distribuée).
