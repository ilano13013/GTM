# Architecture

## Vue d'ensemble

```
tools/data (Python)            public/data/phase1           src/ (TypeScript, navigateur)
┌──────────────────┐           ┌──────────────────┐         ┌──────────────────────────────┐
│ fetch_ign.py     │  IGN WFS  │ world.json       │ fetch   │ world/WorldData  RoadGraph   │
│ fetch_dem.py     │  IGN WMS  │ graph.json       │────────▶│ world/ChunkManager ──▶ Worker │
│ fetch_gtfs.py    │  GTFS RTM │ transit.json     │         │   (ChunkBuilder : géométries)│
│ build_world.py   │──────────▶│ chunks/i_j.json  │         │ physics/Physics (Rapier)     │
│ build_transit.py │           │ map.png          │         │ actors/ Player Vehicle Char. │
│ render_map.py    │           └──────────────────┘         │ game/ systèmes de jeu        │
└──────────────────┘                                        │ ui/ HUD Map Phone Menu       │
                                                            │ audio/ synthèse Web Audio    │
                                                            └──────────────────────────────┘
```

Les données sont préparées hors ligne et servies statiquement : le jeu n'interroge **aucune API publique** pendant la partie. Elles sont compressées en gzip (`core/fetchJson.ts`, décompression par `DecompressionStream`) ; le relief de chaque chunk est stocké en résidus 8 bits d'une prédiction 2D avec échappements exacts (`Heightfield.decodeHeights`) ; la carte est découpée en tuiles WebP chargées à la demande (`WorldData.mapTile`). Seuls les chunks qui touchent le contour communal existent (`WorldData.chunkExists`).

## Repère

Projection Transverse Mercator locale (`+proj=tmerc`, facteur 1) centrée sur le Vieux-Port : l'échelle est exacte (écart < 0,1 % sur 2 km, vérifié par `tests/world.test.ts` et `docs/RAPPORT_FIDELITE.md`). Axes du jeu : x = est, y = altitude NGF, z = −nord. Coordonnées stockées en décimètres entiers dans les chunks.

À l'échelle de la commune (~20 km), les coordonnées restent < 15 km de l'origine : la précision `float32` (≈ 1 mm) suffit sans origine flottante. Le module `RoadGraph`/`ChunkManager` n'emploie que des positions relatives à l'origine ; une origine flottante pourra être ajoutée en recentrant `ChunkManager.root` si l'emprise s'étend.

## Monde streamé

- **Chunks de 200 m** (`world/ChunkManager.ts`) : chargés par distance croissante dans le rayon de vue (500 à 1 400 m selon la qualité), déchargés au-delà ; les routes, trottoirs et rails sont masqués au-delà du rayon de détail (niveau de détail).
- **Web Workers** (`world/chunk.worker.ts`) : téléchargement JSON et construction de toute la géométrie hors du fil principal (`world/ChunkBuilder.ts`, sans DOM, testé en Node). Les tableaux typés sont transférés sans copie.
- **Géométries fusionnées** : un maillage par catégorie et par chunk (relief, murs, toits, routes, trottoirs, rails, quais) ; culling par frustum de three.js sur les sphères englobantes.
- **Instanciation** (`world/Props.ts`) : arbres (6 essences) et lampadaires dans des `InstancedMesh` globaux reconstruits quand le joueur se déplace.
- **Relief** : la hauteur est interpolée exactement selon la triangulation du maillage (`world/Heightfield.ts`), d'où l'absence de flottement des acteurs.
- **Horizon** : grille IGN de 8 m sur toute la zone, mer infinie, silhouettes des îles.

## Rendu

three.js r187, WebGL 2. Matériaux PBR (`world/Materials.ts`) étendus par `onBeforeCompile` :
- façades : fenêtres, persiennes, balcons, devantures, éclairage nocturne calculés dans le shader à partir de la longueur du mur et de la hauteur IGN ;
- routes : enrobé, pavés, marquages, passages piétons à l'approche des carrefours, chaussée mouillée ;
- relief : mélange dalles / herbe / roche (pente) / sable sous-marin ;
- mer : normales animées, intensité selon le vent.

Post-traitement : bornage HDR, GTAO (élevé/ultra), bloom, sortie ACES, étalonnage colorimétrique et vignettage. Ombres du soleil avec caméra d'ombre alignée sur les texels. Ciel de Preetham, position du soleil astronomique pour Marseille, carte d'environnement PMREM régénérée périodiquement.

## Simulation

`game/Game.ts` exécute à chaque image : entrées → systèmes (`GameSystem.update`) → pas physique Rapier → synchronisation des visuels → caméra → rendu. Les systèmes :

| Système | Rôle |
| --- | --- |
| `PlayerSystem` | à pied / véhicule, vol, combat, recharge, invites, mort |
| `Traffic` | véhicules IA sur le graphe : voies, sens uniques, feux, distance de sécurité, apparition hors champ |
| `Pedestrians` | trottoirs, traversées, pauses, discussions, fuite, bagarre |
| `Police` | recherche 5 niveaux, témoins, patrouilles routées par A*, agents à pied, hélicoptère |
| `Transit` | bus, tram, ferry selon les horaires GTFS ; montée à bord |
| `Navigation` | GPS A* voiture/piéton, recalcul |
| `Missions` | scripts asynchrones (étapes, marqueurs, cinématiques, minuteries) |
| `AudioSystem` | synthèse sonore spatialisée, radios génératives |
| `Session` | composition, sauvegarde, météo, événements, voitures garées |

Physique : Rapier (`@dimforge/rapier3d-compat`). Collisions statiques (relief, murs, ponts) uniquement dans un rayon de 230 m autour du joueur. Véhicule joueur : `DynamicRayCastVehicleController`. Véhicules IA : corps cinématiques à proximité (le joueur les percute physiquement). Personnage : `KinematicCharacterController` (marches automatiques, pentes, glissement).

## Préparation de GTM Online

- L'état de jeu sérialisable (`core/SaveStore.ts` : `SaveGame`, `game/GameState.ts`) est séparé du rendu.
- Les entrées passent par une couche d'actions abstraites (`core/Input.ts`), forçables par programme (`input.forced`) : c'est le point d'injection prévu pour des entrées distantes.
- `Game.simulate(n, dt)` fait avancer la simulation **sans rendu**, à pas fixe : base d'une simulation faisant autorité côté serveur, utilisée aujourd'hui par les tests automatisés.
- Les systèmes communiquent par un bus d'événements typé (`core/EventBus.ts`), sérialisable.

Aucune infrastructure réseau n'est déployée (coût nul) ; le multijoueur relève de la phase 6.

## Tests

- `tests/world.test.ts` : emprise, positions et distances réelles, mer, noms de rues, sens uniques, A*, géométries des chunks, routes posées sur le relief, GTFS (lignes, horaires monotones, ferry).
- `tests/vehicle.test.ts` : stabilité, accélération, freinage, virage, marche arrière, vitesse maximale, dégâts de choc (Rapier en Node).
- `tools/qa/scenario.mjs` : scénarios de bout en bout dans Chromium (mission 1 complète, conduite, police, transports, téléphone), en simulation pas à pas.

## Phase 4 — modules ajoutés
- `src/actors/Mount.ts` : interface commune voiture / deux-roues / bateau (caméra, HUD, audio, trafic, piétons lisent `player.mount`).
- `src/actors/Ride.ts` : deux-roues et bateaux (physique arcade, collisions par rayons Rapier, mer / terre).
- `src/actors/Ragdoll.ts` : ragdoll Rapier (11 corps, articulations sphériques), restauration du squelette à la libération.
- `src/game/Shops.ts` : commerces (intérieurs hors du monde visible à y = −600, horaires, achats, braquage, gestion).
- `src/game/Routines.ts` : scènes de vie (terrasses, plages, chantiers) et destinations des piétons.
- `src/game/Activities.ts` : pétanque et pêche ; chauffeur de bus dans `Missions.ts` (`job_bus`).
- `src/game/Football.ts` : terrains, ballon Rapier, IA de match.
- `src/game/Residents.ts` : habitants déterministes par cellule, emplois du temps, mémoire sauvegardée.

## Phase 5 — campagne
- `src/game/story/Script.ts` : moteur de scénario déclaratif (types d'étapes, exécution, pilote automatique de test, délais recalculés sur l'itinéraire réel).
- `src/game/story/places.ts` : lieux réels (et établissements fictifs posés sur des rues réelles).
- `src/game/story/main.ts` (missions 4 à 40, trois finales), `src/game/story/side.ts` (30 secondaires).
- `Missions.ts` : choix (fenêtre), écran de fin, réputation, marqueurs de départ, sauvegarde de l'état narratif.
- `tools/qa/story.mjs` : joue toute la campagne dans Chromium (rendu suspendu via `game.headless`) et écrit `docs/RAPPORT_MISSIONS.json`.
