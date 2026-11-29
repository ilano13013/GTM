# Performances

## Ce qui a été mesuré (et comment)

Les mesures ci-dessous viennent de `tools/qa/scenario.mjs` (Chromium headless, rendu **logiciel** SwiftShader, sans GPU), mode libre au Vieux-Port, 15 h, après 20 s de streaming. Les nombres d'appels de rendu et de triangles sont ceux d'une image complète (ombres et post-traitement inclus).

| Qualité | Chunks chargés | Appels de rendu / image | Triangles / image | Temps CPU de simulation | Mémoire JS |
| --- | --- | --- | --- | --- | --- |
| Faible | 36 | 504 | 1,15 M | 4,6 ms | 109 Mo |
| Moyen | 60 | 1 220 | 1,91 M | 4,2 ms | 139 Mo |
| Ultra | 116 | 2 082 | 5,35 M | 11,4 ms | 199 Mo |

« Temps CPU de simulation » : moyenne glissante du temps passé dans la boucle hors rendu (streaming, IA, physique, interface). Il laisse de la marge pour 60 i/s côté CPU sur la machine de construction.

**Le nombre d'images par seconde sur un PC de jeu n'a pas pu être mesuré** : l'environnement de construction n'a pas de GPU, et le rendu logiciel (≈ 1 à 4 i/s) n'est pas représentatif. L'objectif de 60 i/s en qualité « Élevé » sur un PC de jeu reste donc **à vérifier** avec le compteur intégré (Paramètres → « Afficher les images/s »).

## Poids du téléchargement

| Ressource | Taille | Compressée (gzip) |
| --- | --- | --- |
| Code (JS + CSS) | 3,2 Mo | ≈ 1,1 Mo (dont Rapier/WASM 0,83 Mo) |
| Données Marseille (289 chunks + graphe + GTFS + monde) | 13,9 Mo JSON | ≈ 4,0 Mo ; un chunk ≈ 12 Ko (max 25 Ko) |
| Carte (map.png) | 2,1 Mo | — |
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
