# Rapport de fidélité géographique — zone « marseille »

*Généré automatiquement le 2026-11-30 par `tools/data/fidelity_report.py` à partir des données du jeu.*

## 1. Emprise et échelle

| Élément | Valeur |
| --- | --- |
| Zone | Commune de Marseille (16 arrondissements) |
| Emprise WGS84 | 5.228–5.533 E, 43.169–43.392 N |
| Surface couverte | 613.34 km² (objectif final : ~240 km² pour les 16 arrondissements) |
| Projection | Transverse Mercator locale, facteur d'échelle 1, origine 43.2951 N / 5.374 E |
| Découpage | 6980 chunks de 200 m |

### Distances de contrôle (repère du jeu vs calcul géodésique sur l'ellipsoïde GRS80)

| De | À | Distance dans le jeu | Distance géodésique | Écart |
| --- | --- | --- | --- | --- |
| Basilique Notre-Dame de la Garde | Gare Saint-Charles | 2239.8 m | 2239.8 m | 0.000 % |
| Mucem — J4 | Église Saint-Vincent-de-Paul (les Réformés) | 1966.3 m | 1966.3 m | 0.000 % |
| Palais du Pharo | Les Docks de la Joliette | 1451.5 m | 1451.5 m | 0.000 % |
| Cathédrale de la Major | Préfecture des Bouches-du-Rhône | 1524.4 m | 1524.4 m | 0.000 % |

L'échelle est donc 1:1 à mieux que 0,1 % près dans la zone.

## 2. Relief

Source : IGN RGE ALTI® (WMS-R Géoplateforme, couche `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES`), rééchantillonné au pas de **2 m** dans chaque chunk et de **8 m** pour l'horizon. Les dénivelés (colline de Notre-Dame de la Garde, Panier, Belle de Mai) sont ceux du MNT.

Sous la mer, le fond est abaissé artificiellement (−4 m sous le niveau) pour afficher le plan d'eau : **la bathymétrie n'est pas reproduite**.

## 3. Bâtiments

| Élément | Valeur |
| --- | --- |
| Bâtiments (polygones IGN BD TOPO V3) | 262688 |
| Hauteur issue de l'IGN | 258232 (98.3 %) — les autres reçoivent une hauteur par défaut (3 à 9 m) |
| Emprise au sol | contour IGN simplifié à 25 cm |
| Altitude du sol | `altitude_minimale_sol` IGN |

Répartition des styles de façade attribués (règles sur la nature, l'usage et la hauteur IGN) :

| Style | Bâtiments |
| --- | --- |
| old | 175475 |
| annex | 74097 |
| industrial | 9440 |
| haussmann | 1737 |
| modern | 1352 |
| stone | 390 |
| glass | 67 |
| fort | 64 |
| joliette_docks_sud | 8 |
| reformes | 5 |
| notre_dame_garde | 5 |
| saint_ferreol | 4 |
| opera | 4 |
| longchamp | 3 |
| palais_bourse | 3 |
| eglise_estaque | 3 |
| abbaye_saint_victor | 3 |
| sacre_coeur | 3 |
| saint_charles | 3 |
| cite_radieuse | 2 |
| prefecture | 2 |
| hotel_de_ville | 2 |
| fort_saint_jean | 2 |
| silo | 2 |
| villa_mediterranee | 1 |
| pharo | 1 |
| maregraphe | 1 |
| monument_orient | 1 |
| chateau_if | 1 |
| buzine | 1 |
| vieille_charite | 1 |
| velodrome | 1 |
| mucem | 1 |
| docks | 1 |
| terrasses_port | 1 |
| major | 1 |

**Générés, non issus de données** : fenêtres, persiennes, devantures, couleurs d'enduit, toits en pente (l'IGN donne une hauteur mais pas la forme du toit) et intérieurs. Ils sont produits de façon déterministe à partir des dimensions réelles.

### Monuments

| Monument | Apparié à une emprise IGN | Distance au point de référence | Hauteur IGN | Volume ajouté |
| --- | --- | --- | --- | --- |
| Basilique Notre-Dame de la Garde | oui | 0.0 m | 8.0 m | clocher, nef, dôme et statue dorée (approximation) |
| Cathédrale de la Major | oui | 0.0 m | 10.4 m | dômes et tours (approximation) |
| Mucem — J4 | oui | 0.0 m | 17.7 m | matériau spécifique |
| Fort Saint-Jean | oui | 9.8 m | 11.8 m | matériau spécifique |
| Palais du Pharo | oui | 0.0 m | 21.8 m | matériau spécifique |
| Gare Saint-Charles | oui | 0.0 m | 18.9 m | matériau spécifique |
| Hôtel de Ville | oui | 0.1 m | 20.9 m | matériau spécifique |
| Palais de la Bourse | oui | 17.6 m | 21.4 m | matériau spécifique |
| Église Saint-Ferréol les Augustins | oui | 16.6 m | 26.6 m | matériau spécifique |
| Centre de la Vieille Charité | oui | 0.0 m | 10.8 m | matériau spécifique |
| Fort Saint-Nicolas | non | 50.4 m | — m | matériau spécifique |
| Abbaye Saint-Victor | oui | 6.7 m | 15.4 m | matériau spécifique |
| Opéra de Marseille | oui | 0.0 m | 22.7 m | matériau spécifique |
| Préfecture des Bouches-du-Rhône | oui | 11.0 m | 26.6 m | matériau spécifique |
| Église Saint-Vincent-de-Paul (les Réformés) | oui | 4.4 m | 22.6 m | matériau spécifique |
| Villa Méditerranée | oui | 12.5 m | 5.5 m | matériau spécifique |
| Les Docks de la Joliette | oui | 1.9 m | 21.4 m | matériau spécifique |
| Tour CMA CGM | oui | 0.0 m | 143.9 m | matériau spécifique |
| Tour La Marseillaise | oui | 0.0 m | 135.5 m | matériau spécifique |
| Les Terrasses du Port | oui | 0.0 m | 21.4 m | matériau spécifique |
| Le Silo d'Arenc | oui | 0.0 m | 48.1 m | matériau spécifique |
| Palais Longchamp | oui | 0.0 m | 17.4 m | matériau spécifique |
| Stade Vélodrome | oui | 42.4 m | 67.3 m | matériau spécifique |
| Basilique du Sacré-Cœur | oui | 0.0 m | 30.7 m | matériau spécifique |
| Place de la Joliette | oui | 0.0 m | 12.6 m | matériau spécifique |
| Château d'If | oui | 0.0 m | 16.6 m | matériau spécifique |
| Cité radieuse (Le Corbusier) | oui | 0.0 m | 55.3 m | matériau spécifique |
| Monument aux morts de l'Armée d'Orient (Porte de l'Orient) | oui | 2.3 m | 4.4 m | matériau spécifique |
| Marégraphe de Marseille | oui | 0.0 m | 5.8 m | matériau spécifique |
| Château de la Buzine | oui | 0.0 m | 13.7 m | matériau spécifique |
| Église de l'Estaque | oui | 0.0 m | 17.3 m | matériau spécifique |

Autres éléments ajoutés hors données IGN : Ombrière du Vieux-Port (dimensions publiques approximatives, 46 × 22 m, placée sur le quai de la Fraternité), phares (positions IGN), silhouettes du Château d'If et des îles du Frioul (**hors zone de données, formes approximatives**).

## 4. Réseau routier

| Élément | Valeur |
| --- | --- |
| Tronçons (arcs) | 48586 |
| Nœuds | 37796 |
| Longueur totale | 4004.9 km |
| Tronçons accessibles en voiture | 33274 |
| Sens uniques (IGN `sens_de_circulation`) | 10723 |
| Tronçons nommés | 28740 (59.2 %) — noms IGN, accents restitués par dictionnaire |
| Feux tricolores | 329 (**estimés** : carrefours de degré ≥ 4 entre voies larges ; l'IGN ne recense pas les feux) |

Largeurs de chaussée : `largeur_de_chaussee` IGN si renseignée, sinon nombre de voies × 3,1 m, sinon valeur par nature. Trottoirs : largeur forfaitaire de 2,2 m sur les voies urbaines (**non issue de données**). Tunnels : présents dans le graphe, non rendus ni empruntés par le trafic en phase 1.

## 5. Mer, ports et végétation

* Mer : 279.366 km² dans la zone, reconstruite en polygonisant le trait de côte IGN (`limite_terre_mer`) et les bassins portuaires (`surface_hydrographique`). Murs de quai générés le long du trait de côte là où le sol dépasse 0,7 m.
* Végétation : emprises IGN (`zone_de_vegetation`, haies, bois) ; les 510222 arbres y sont **placés aléatoirement (graine fixe)** — l'IGN ne fournit pas la position des arbres. Palmiers des quais : décor.

## 6. Transports en commun (GTFS RTM)

| Élément | Valeur |
| --- | --- |
| Flux | 20261128 → 20270127 (version 29/11/2026-04:21) |
| Jours de référence | dimanche 2026-11-29, semaine 2026-12-01, samedi 2026-12-05 |
| Lignes desservant la zone | {'bus': 115, 'ferry': 2, 'metro': 2, 'tram': 3} |
| Lignes | 1, 2, 3, 4, 5, 6, 7, 9, 10, 12, 15, 16, 17, 18, 19, 20, 22, 23, 24, 25, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 44, 45, 46, 47, 48, 49, 4B, 50, 51, 52, 53, 54, 55, 56, 59, 60, 61, 62, 63, 64, 67, 70, 72, 73, 74, 7B, 80, 81, 83, 84, 86, 88, 89, 91, 95, 96, 98, B1, B2, B3, B4, B5, M1, M2, N1, N2, S1, S2, S3, S4, S5, S6, S7, S8, T1, T2, T3, 107, 121, 122, 12B, 12S, 142, 144, 15S, 22S, 28B, 35T, 36B, 42T, 509, 518, 530, 533, 535, 540, 582, 82S, B14, B1E, BM2, 1100, BM1A, BM1B, FERRY, Frioul |
| Arrêts dans la zone | 2689 |
| Départs conservés (3 jours types) | 28638 |

Tracés : `shapes.txt` ; arrêts : `stops.txt` ; temps de parcours et départs : `stop_times.txt`, `trips.txt`, `calendar*.txt`. Les véhicules circulent selon ces horaires. Les entrées de métro sont placées à la position GTFS des quais (approximation : les accès réels ne sont pas dans le GTFS). Les intérieurs souterrains sont **fictifs et génériques**.

## 7. Limites connues

* Zone limitée au centre-ville (phase 1). Le pipeline est prêt pour l'emprise communale (`python3 tools/data/fetch_ign.py marseille`), non encore générée ni testée en jeu.
* OpenStreetMap (Overpass, Geofabrik) était inaccessible depuis l'environnement de construction : commerces, terrasses, passages piétons réels, feux et arbres d'alignement ne sont donc pas importés.
* Pas de bathymétrie, pas de toits réels (formes), pas de façades photographiées.
