# Journal des modifications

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
