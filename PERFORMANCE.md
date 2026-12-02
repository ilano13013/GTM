# Performances

## Ce qui a été mesuré (et comment)

Les mesures ci-dessous viennent de `tools/qa/scenario.mjs` (Chromium headless, rendu **logiciel** SwiftShader, sans GPU), mode libre au Vieux-Port, 15 h, après 20 s de streaming. Les nombres d'appels de rendu et de triangles sont ceux d'une image complète (ombres et post-traitement inclus).

| Qualité | Chunks chargés | Appels de rendu / image | Triangles / image | Temps CPU de simulation | Mémoire JS |
| --- | --- | --- | --- | --- | --- |
| Faible | 36 | 270 | 1,65 M | 2,4 ms | 157 Mo |
| Moyen | 60 | 750 | 2,28 M | 2,6 ms | 188 Mo |
| Ultra (phase 1) | 116 | 2 082 | 5,35 M | 11,4 ms | 199 Mo |

Commune entière (phase 3), sauf la ligne Ultra mesurée en phase 1. La mémoire inclut le graphe routier de la commune (48 586 tronçons). Le nombre de chunks chargés dépend du rayon de vue, pas de la taille de la ville.

« Temps CPU de simulation » : moyenne glissante du temps passé dans la boucle hors rendu (streaming, IA, physique, interface). Il laisse de la marge pour 60 i/s côté CPU sur la machine de construction.

**Le nombre d'images par seconde sur un PC de jeu n'a pas pu être mesuré** : l'environnement de construction n'a pas de GPU, et le rendu logiciel (≈ 1 à 4 i/s) n'est pas représentatif. L'objectif de 60 i/s en qualité « Élevé » sur un PC de jeu reste donc **à vérifier** avec le compteur intégré (Paramètres → « Afficher les images/s »).

## Poids du téléchargement

| Ressource | Taille | Compressée (gzip) |
| --- | --- | --- |
| Code (JS + CSS) | 3,2 Mo | ≈ 1,1 Mo (dont Rapier/WASM 0,83 Mo) |
| Données de la commune (6 980 chunks gzip) | 56 Mo | un chunk ≈ 8 Ko (max 72 Ko) ; seuls les chunks proches sont téléchargés |
| Démarrage (monde, graphe, transports) | ≈ 6,6 Mo gzip | graphe 3,5 Mo, monde 2,6 Mo, GTFS 0,5 Mo |
| Carte (102 tuiles WebP + vue d'ensemble) | ≈ 10 Mo | tuiles chargées à la demande |
| Textures (11 matériaux PBR 1K) | 7,6 Mo | — |
| Modèles 3D | 5,0 Mo | meshopt |

Au démarrage, seuls les chunks proches sont téléchargés (≈ 40 × 12 Ko), puis le streaming suit le joueur.

## Optimisations en place

- Découpage en chunks de 200 m, chargement par distance, déchargement, rayon de détail (routes, trottoirs, rails masqués au loin).
- Construction des géométries dans des Web Workers (transfert sans copie).
- Géométries fusionnées par chunk et par matériau ; `InstancedMesh` pour arbres et lampadaires.
- Frustum culling (sphères englobantes) ; caméra d'ombre limitée au voisinage et alignée sur les texels.
- Collisions Rapier seulement à moins de 230 m ; véhicules IA cinématiques seulement à moins de 90 m.
- Animations des PNJ décimées selon la distance (1 image sur 2 ou 4), PNJ masqués au-delà de 170 m.
- Lumières dynamiques des lampadaires limitées aux N plus proches (0 à 12 selon la qualité).
- Pool de véhicules du trafic et de personnages.

## Pistes pour la suite

- Fusionner murs et toits des chunks lointains (un seul appel par chunk) et réduire les appels du passage d'ombre.
- Personnages : fusionner les 4 maillages de chaque modèle en un seul.
- Textures KTX2 (Basis) et Draco/meshopt pour les géométries des chunks (format binaire au lieu de JSON).
- Occlusion culling par quartier (rues encaissées du Panier).

## Foule (0.5.1)
- Passants lointains : InstancedMesh par modèle et par pose (10 modèles × 6 poses = 60 appels de dessin au plus), sans ombres ; mise à jour ≈ 0,1 ms par image (mesure en navigateur sans GPU, 750 agents).
- Coût géométrique : ≈ 6 000 triangles par passant, soit ≈ 0,8 million de triangles pour la foule visible en qualité « élevé » (≈ 0,25 million en « faible »). Si une machine peine, baisser la qualité réduit directement la foule. Non mesuré sur carte graphique réelle.

## Foule (0.5.2)
- Niveaux de détail : 6 206 triangles à moins de 55 m, 1 110 jusqu'à 130 m, 434 au-delà (même réduction appliquée à toutes les poses).
- Mesure (« moyen », midi, navigateur sans GPU) : 1 800 agents, mise à jour de la foule ≈ 2 à 3 ms par image, piétons animés ≈ 1,5 à 2,3 ms ; 0,2 à 1,3 million de triangles dessinés pour la foule selon la vue. Non mesuré sur carte graphique réelle : si le jeu rame, la qualité « faible » divise la foule par deux.

## Qualité automatique (0.5.3)
- Seuils : en dessous de 28 images/s, la résolution baisse (−8 % ou −15 % si < 18 images/s) jusqu'à 50 %, puis le palier descend ; au-dessus de 52 images/s pendant 3 s, la résolution remonte (+5 %), et après 12 s à pleine résolution le palier monte d'un cran sans dépasser le plafond fixé par la carte graphique (logiciel : Économie ; puce intégrée : Moyen, Élevé pour Apple ; carte dédiée : Ultra).
- Mesures en rendu logiciel (SwiftShader, sans GPU) : Moyen 1,7 image/s, 577 appels de dessin, 1,02 M triangles ; Automatique (Économie 50 %) 6,5 images/s, 0,55 M triangles.
