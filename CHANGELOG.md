# Journal des modifications

## 0.5.3 — 2 décembre 2026 — Qualité automatique et mode Économie
- Qualité « Automatique » (par défaut) : détection de la carte graphique (rendu logiciel, puce intégrée, carte dédiée) pour choisir le palier de départ et le plafond, puis ajustement continu selon les images/s mesurées : résolution de rendu d'abord (de 100 % à 50 %), palier ensuite (Ultra → Élevé → Moyen → Faible → Économie) ; remontée prudente quand la machine a de la marge.
- Nouveau palier « Économie » pour les PC sans carte graphique dédiée : rendu direct sans post-traitement, sans ombres, relief allégé (une maille sur deux, horizon compris), distance de vue 340 m, 350 passants, 5 modèles de foule ; « Faible » passe aussi en rendu direct.
- Correctif : le compteur d'images/s plafonnait à 20 sur les machines lentes (pas de temps limité à 50 ms) ; il mesure désormais le temps réel.
- Mesure sans carte graphique (rendu logiciel, pire cas) : 1,7 image/s en « Moyen » contre 6,5 en automatique (Économie, 50 %) ; triangles dessinés 1,02 M → 0,55 M. Les PC à puce intégrée (Intel UHD/Iris, AMD Radeon Graphics) sont nettement plus rapides que ce rendu logiciel : non mesuré faute de matériel.
- Réglages enregistrés réinitialisés une fois (passage de tous les joueurs en « Automatique »).
- 53 tests.

## 0.5.2 — 1er décembre 2026 — Rues bondées
- Foule quadruplée : 900 à 4 500 passants selon la qualité (« moyen », réglage par défaut : 1 800), concentrés près du joueur (≈ 300 à moins de 60 m, ≈ 780 à moins de 100 m à midi), en groupes de 1 à 4, parfois arrêtés à discuter ou à attendre.
- Trois niveaux de détail par passant (6 206, 1 110 et 434 triangles, réduction meshoptimizer appliquée à toutes les poses) : ≈ 0,2 à 1,3 million de triangles pour la foule visible.
- Piétons animés : 40 à 130 selon la qualité, désormais gardés autour du joueur (les plus éloignés retournent dans la foule) ; ≈ 60 à 70 à moins de 40 m à midi en « moyen ».
- Quais, places et rues piétonnes occupés sur toute leur largeur libre (murs détectés par rayon physique, mer exclue), fini la file indienne le long du quai.
- Tenue de plage réservée à l'été.

## 0.5.1 — 1er décembre 2026 — Une ville vivante
- Correctif majeur : depuis l'extension à toute la commune (0.3.0), piétons et voitures étaient tirés au hasard parmi les dizaines de milliers de rues de la ville et presque jamais près du joueur (mesure : 9 piétons et 12 voitures à midi au Vieux-Port en qualité « élevé »). Ils apparaissent désormais dans une couronne autour du joueur.
- Foule lointaine : 220 à 1 100 passants selon la qualité, vrais modèles de personnages figés en 6 poses de marche et dessinés par instances (≈ 0,1 ms de calcul par image), qui deviennent des piétons animés en approchant et inversement, sans apparition visible.
- Quotas relevés : 24 à 75 piétons animés, 22 à 60 voitures ; affluence selon l'heure, le week-end et la météo ; artères (Canebière, quais, cours) privilégiées ; chacun marche sur sa propre trajectoire du trottoir.
- Mesure après correctif (« élevé », Vieux-Port, midi) : 56 piétons animés, environ 280 passants à moins de 150 m, 36 à 46 voitures ; à 23 h, la foule tombe à environ 130 passants à moins de 150 m.

## 0.5.0 — 30 novembre 2026 — Phase 5 « Mode histoire complet »
- Moteur de scénario déclaratif (`src/game/story/Script.ts`) : dialogues, cinématiques, trajets, poursuites, courses à pied, filatures, bagarres (adversaires mis K.O.), fuite de la police, courses, bateau, collectes, photos, passagers, activités, choix, embranchements, réputation, heure imposée, écran de fin.
- Campagne « La Cité Phocéenne » complète : 40 missions principales en 4 actes, 2 choix (missions 22 et 32), 3 fins (« La Bonne Mère », « Le Phare Noir », « Le large »), sur des lieux réels de toute la commune.
- 30 missions secondaires : fils Momo et Maman, courses de rue, défis chronométrés, carnet photo, tournois de pétanque et de football, concours de pêche, régate du Frioul, enquêtes de la commandante Varenne.
- Réputation (Gaby, Inès, police, quartier), choix et fin sauvegardés ; application Missions refaite (avancement, réputation, GPS) ; marqueurs de départ sur la carte et lancement sur place.
- Temps imposés recalculés sur l'itinéraire routier réel (les premiers temps écrits exigeaient 100 à 180 km/h de moyenne).
- Pilote automatique de test (`tools/qa/story.mjs`) : 72/72 missions terminées (39 + 30 + 3 finales), aucune erreur JavaScript.
- Correctifs : véhicules de mission retirés en impasse ou à l'écart (demi-tour désormais) ; indicateur « arrivé à destination » des habitants posé au mauvais endroit (phase 4.1).
- 49 tests.

## 0.4.1 — 30 novembre 2026 — Compléments de la phase 4
- Football 3 contre 3 : terrains sur des zones plates détectées dans le relief réel (plage du Prado, esplanade du J4, parc Borély), ballon physique Rapier, buts, IA (gardien, porteur, soutien), tir, passe, dribble, score et chronomètre.
- Ragdoll du joueur à sa mort (caméra qui suit le corps) ; limites articulaires des ragdolls (charnières pour genoux et coudes, cônes ailleurs).
- Deux-roues physiques : corps rigide Rapier, contrôleur à rayons sur deux roues (suspensions, adhérence), roulis stabilisé vers l'inclinaison de virage ; nouveaux modèles détaillés.
- Intérieurs des commerces aux dimensions du rez-de-chaussée réel (emprise IGN), devantures sur la façade réelle.
- Habitants persistants : noms, métiers, domicile, travail, loisirs, emploi du temps quotidien déterministe, mémoire sauvegardée.
- Bus : face arrière détaillée, portes, rétroviseurs, plaque et publicité fictives.
- Correctif : l'animation du joueur n'était plus mise à jour après sa mort.
- 45 tests.

## 0.4.0 — 30 novembre 2026 — Phase 4 « Monde vivant »
- Deux-roues et bateaux conduisibles : scooter, moto, vélo garés le long des rues ; pointus et semi-rigides au mouillage dans 7 ports réels (Vieux-Port, Vallon des Auffes, Pointe-Rouge, Goudes, Estaque, Frioul, Madrague) ; achat dans AutoPhocée, sauvegarde. Interface `Mount` commune voiture / deux-roues / bateau.
- 6 commerces fictifs dans de vraies rues (rue du Panier, quai de Rive-Neuve, Canebière, Prado, rue Saint-Ferréol, cours Julien) : intérieurs, personnel, horaires, achats (nourriture, trousses de soins, canne à pêche, tenues et teintures), braquage de caisse, rachat et recettes quotidiennes selon météo et jour.
- Routines des habitants : terrasses de 9 places réelles aux heures des repas, plages selon saison et météo, chantiers en semaine, trajets vers le métro et les commerces.
- Combat : couverture (G), ragdoll Rapier à 11 segments pour les piétons tués, tirs de la police avec occlusion vers le buste.
- Activités : pétanque (4 places réelles), pêche, musculation (forme physique : endurance et coups), danse, chauffeur de bus sur une ligne RTM réelle (arrêts GTFS consécutifs).
- Correctif : personnages accroupis à l'intérieur (sol intérieur pris en compte par l'IK).
- 42 tests.

## 0.3.0 — 30 novembre 2026 — Phase 3 « Marseille complète »
- Commune entière découpée au contour officiel IGN (INSEE 13055, 237,8 km², 70 parties dont les îles) : 262 688 bâtiments, 48 586 tronçons, 6 980 chunks.
- Formats : JSON gzip décompressé dans le navigateur, relief encodé en résidus 8 bits d'une prédiction 2D (−60 % de poids), carte en 102 tuiles WebP + vue d'ensemble.
- Réseau RTM complet (121 lignes, 2 748 arrêts) + navette Vieux-Port – If – Frioul (second GTFS officiel).
- Plages (sable autour des 14 plages IGN), sites naturels (calanques, belvédères) dans le GPS, monuments : Château d'If, Cité radieuse, Buzine, Porte de l'Orient, Marégraphe, église de l'Estaque.
- Correctif majeur : le plan d'eau passait au-dessus du sol près de la caméra (géométrie trop grande), cause des « flaques ».
- Recherches « mer » et « arrondissement » indexées (boîtes englobantes).
- 39 tests ; missions et emplois revérifiés sur la commune entière.

## 0.2.0 — 30 novembre 2026 — Phase 2 « Extension du centre-ville »
- Zone « centre » de 28 km² (750 chunks, 66 540 bâtiments, 8 311 tronçons, 74 lignes RTM, 730 arrêts) ; la zone phase 1 est remplacée.
- Monuments : tours CMA CGM et La Marseillaise (murs-rideaux de verre), Terrasses du Port, Silo d'Arenc, Palais Longchamp, basilique du Sacré-Cœur, Vélodrome (anneau, pelouse, gradins, projecteurs) ; positions de référence recalées sur les toponymes IGN (le Palais du Pharo était décalé d'environ 400 m en phase 1).
- Cours intérieures des bâtiments (murs et toits avec trous).
- Sol terrestre jamais sous le plan d'eau (terrains bas d'Arenc).
- Métro : quai générique pendant l'attente du départ réel, arrivée de la rame.
- Soir de match au Vélodrome (samedi) ; foule et lieux animés (marché, stade) ; identité sonore des quartiers.
- Mission 3 : la voiture des Goélands fuit vraiment (feux grillés, dépassements) ; défi chronométré à trois points de passage.
- Carte en WebP (0,8 px/m) ; éclairage nocturne rééquilibré.
- 34 tests ; missions 2–3 et emplois vérifiés de bout en bout.

## 0.1.0 — 29 novembre 2026 — Phase 1 « GTM : Vieux-Port »
- Pipeline de données : IGN BD TOPO V3 (WFS), RGE ALTI (WMS), GTFS RTM ; chunks, graphe routier, mer, quais, carte, rapport de fidélité.
- Moteur : streaming par Web Workers, façades et toits procéduraux, routes et marquages, relief, mer, ciel astronomique, 7 météos, végétation, monuments, post-traitement.
- Personnage : 11 tenues, 34 animations retargetées, IK des jambes, nage, escalade, combat.
- Véhicules : 13 modèles, physique Rapier, dégâts, énergie et bornes réelles.
- Systèmes : trafic, piétons, police 5 niveaux, bus/tram/ferry/métro aux horaires réels, GPS, téléphone (12 applications), économie, missions 1–3, 3 emplois, appartement, sauvegarde IndexedDB, audio et radios synthétisés.
- Tests : 22 tests automatisés, scénarios Chromium de bout en bout.
