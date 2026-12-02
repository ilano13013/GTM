# GTM — Grand Theft Marseille

> *Une ville. Mille histoires. Ta destinée.*

Jeu d'action-aventure en monde ouvert, jouable dans le navigateur, qui reconstruit **la vraie Marseille à l'échelle 1:1** à partir des données publiques de l'IGN (bâtiments, hauteurs, routes, sens de circulation, relief) et des horaires officiels du réseau RTM (GTFS).

Version actuelle : **phase 5 — « Mode histoire complet »** : la campagne « La Cité Phocéenne » (40 missions principales, 2 choix, 3 fins, 30 missions secondaires), sur la base de la phase 4 — « Monde vivant » : toute la commune (contour officiel IGN, 237,8 km², 16 arrondissements, Frioul et Château d'If), avec deux-roues et bateaux, commerces jouables, routines des habitants, couverture et ragdoll, pétanque, pêche et chauffeur de bus.

![Le Vieux-Port et Notre-Dame de la Garde dans GTM](docs/captures/vieux-port.jpg)

*Capture réelle du jeu (rendu logiciel, qualité « élevé »). Autres captures : [vue aérienne](docs/captures/vue-aerienne.jpg), [quai du Port](docs/captures/quai-du-port.jpg), [mission 1](docs/captures/mission1-cours-lieutaud.jpg), [écran de lancement](docs/captures/ecran-lancement.jpg), [Euroméditerranée](docs/captures/euromediterranee.jpg), [Vélodrome un soir de match](docs/captures/velodrome-soir-de-match.jpg), [quai du métro](docs/captures/quai-metro-castellane.jpg), [rame M1](docs/captures/rame-metro-m1.jpg), [Les Goudes](docs/captures/les-goudes.jpg), [L'Estaque](docs/captures/estaque.jpg), [bar des Pointus](docs/captures/bar-des-pointus.jpg), [terrasse quai de Rive-Neuve](docs/captures/terrasse-rive-neuve.jpg), [semi-rigide au Vieux-Port](docs/captures/semi-rigide-vieux-port.jpg), [vélo quai des Belges](docs/captures/velo-quai-des-belges.jpg), [salle de sport](docs/captures/salle-de-sport.jpg), [football au J4](docs/captures/football-j4.jpg), [vélo en virage](docs/captures/velo-virage.jpg), [ragdoll](docs/captures/ragdoll-joueur.jpg), [devanture](docs/captures/devanture-bar.jpg), [supérette](docs/captures/superette-interieur.jpg), [choix 1](docs/captures/choix-1.jpg), [écran de fin](docs/captures/fin-phare-noir.jpg), [application Missions](docs/captures/telephone-missions.jpg), [données de la zone](docs/preview_phase1.png).*

## Lancer le jeu

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # production dans dist/
npm test             # 49 tests automatisés (géographie, graphe, GTFS, géométrie, physique)
```

Aucun compte, aucune API payante : toutes les données sont préparées à l'avance et livrées avec le jeu (`public/data/`).

Paramètres d'URL utiles : `?zone=marseille` (zone de données, par défaut), `?auto=libre` ou `?auto=histoire` (démarrage direct), `?q=auto|economie|faible|moyen|eleve|ultra` (qualité ; par défaut automatique, « economie » pour les PC sans carte graphique), `?h=18` (heure de départ).

## Ce qui est réellement jouable

Voir **[docs/FONCTIONNALITES.md](docs/FONCTIONNALITES.md)** pour la liste vérifiée, et ce qui n'existe pas encore. En résumé :

- Marseille réelle : 262 688 bâtiments IGN avec hauteurs réelles (cours intérieures comprises), 48 586 tronçons de route avec sens uniques et noms de rues, relief RGE ALTI au pas de 2 m, mer, quais et 14 plages.
- Tout le réseau RTM (M1, M2, T1–T3, 115 lignes de bus, ferry-boat) et la navette maritime vers le Château d'If et le Frioul, aux horaires officiels.
- Personnage animé (marche, course, sprint, saut, escalade d'obstacles, accroupi, nage, coups, esquive, parade, conduite), IK des jambes sur le relief.
- Véhicules à suspensions (Rapier) : accélération, freinage, marche arrière, frein à main, phares, clignotants, klaxon, dégâts avec déformation, recharge aux 150 bornes réelles.
- Circulation sur le graphe IGN (sens uniques, feux), piétons avec réactions et dialogues, police à 5 niveaux.
- Bus, trams, ferry-boat circulant aux horaires GTFS réels, montée à bord ; métro M1/M2 utilisable.
- GPS (voiture / piéton) sur le vrai graphe, minicarte, carte plein écran avec noms de rues.
- Campagne « La Cité Phocéenne » : 40 missions principales en 4 actes, 2 choix, 3 fins, 30 missions secondaires, réputation (voir [docs/HISTOIRE.md](docs/HISTOIRE.md)).
- Téléphone (12 applications fonctionnelles), économie (espèces, banque), 4 emplois, carnet photo, appartement (sauvegarde, tenues, repas).
- Scooters, motos, vélos et bateaux (pointus, semi-rigides) dans les vrais ports ; 6 commerces jouables avec intérieurs, achats, braquage et gestion (recettes quotidiennes).
- Habitants aux terrasses, sur les plages, sur les chantiers et en route vers le métro selon l'heure, le jour et la météo.
- Couverture (G), ragdoll physique (piétons et joueur, limites articulaires), football 3 contre 3, pétanque, pêche, musculation, chauffeur de bus sur une ligne RTM réelle.
- Habitants persistants à emploi du temps quotidien (on les retrouve aux mêmes endroits chaque jour, ils se souviennent de vous).
- Cycle jour/nuit astronomique, 7 météos (soleil, nuages, pluie, orage, brouillard, mistral, canicule), audio et radios entièrement synthétisés.

## Commandes

| Clavier / souris | Action |
| --- | --- |
| Z Q S D (ou W A S D, flèches) | Se déplacer / conduire |
| Souris | Caméra |
| Maj | Sprint |
| Espace | Saut, escalade · frein à main en véhicule |
| F | Monter / descendre d'un véhicule |
| E | Interagir (parler, bus, métro, portes, bornes) |
| Clic gauche / droit | Frapper ou tirer / parer ou viser |
| Alt | Esquive |
| G | Se mettre à couvert / quitter l'abri |
| K | Utiliser une trousse de soins |
| V | Vue 1re / 3e personne (habitacle en véhicule) |
| P | Téléphone · M : carte · N : radio · H : klaxon · L : phares |
| Échap | Pause |

Manette : disposition standard (voir le menu « Commandes »).

## Documentation

| Document | Contenu |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Organisation du code, flux de données, préparation du multijoueur |
| [DATA_SOURCES.md](DATA_SOURCES.md) | Sources, licences, pipeline de données |
| [ASSET_LICENSES.md](ASSET_LICENSES.md) | Chaque modèle, texture et son |
| [docs/RAPPORT_FIDELITE.md](docs/RAPPORT_FIDELITE.md) | Rapport de fidélité géographique (généré) |
| [docs/FONCTIONNALITES.md](docs/FONCTIONNALITES.md) | Fonctionnalités réellement opérationnelles |
| [docs/HISTOIRE.md](docs/HISTOIRE.md) | Campagne « La Cité Phocéenne » (conception) |
| [PERFORMANCE.md](PERFORMANCE.md) | Mesures et niveaux graphiques |
| [ROADMAP.md](ROADMAP.md) | Phases de développement |
| [DEPLOIEMENT.md](DEPLOIEMENT.md) | Mise en ligne gratuite |
| [CHANGELOG.md](CHANGELOG.md) | Historique |

## Régénérer les données

```bash
pip install pyproj shapely numpy pillow
python3 tools/data/fetch_ign.py marseille     # IGN BD TOPO V3 (WFS) ; zones : phase1, centre, marseille
python3 tools/data/fetch_dem.py marseille        # IGN RGE ALTI (WMS)
python3 tools/data/fetch_gtfs.py              # GTFS RTM (transport.data.gouv.fr) ; navette du Frioul : data_raw/gtfs_frioul (DATA_SOURCES.md)
python3 tools/data/build_world.py marseille      # chunks, graphe, mer
python3 tools/data/build_transit.py marseille    # lignes, arrêts, horaires
python3 tools/data/render_map.py marseille       # carte du jeu
python3 tools/data/fidelity_report.py marseille  # rapport de fidélité
bash tools/assets/fetch_sources.sh && node tools/assets/build_models.mjs   # modèles 3D CC0
python3 tools/assets/fetch_polyhaven.py && python3 tools/assets/optimize_textures.py
```

## Avertissement

GTM est une œuvre de fiction. Personnages, organisations, marques et intrigues sont inventés ; aucun quartier réel n'est associé à la criminalité. Le jeu s'inspire de mécaniques de jeux en monde ouvert sans en reprendre les personnages, logos, interfaces ou contenus. Les données géographiques sont © IGN (Licence Ouverte Etalab 2.0) ; les horaires proviennent du GTFS de la RTM publié sur transport.data.gouv.fr.
