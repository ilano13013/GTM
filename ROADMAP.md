# Feuille de route

## Phase 1 — GTM : Vieux-Port ✅ (version 0.1.0)
Zone réelle de 10 km² (Vieux-Port, Panier, Canebière, Noailles, Joliette, Notre-Dame de la Garde, Pharo, Saint-Charles, Castellane), personnage animé, véhicules, circulation, piétons, police, transports GTFS (bus, tram, ferry, métro), GPS, minicarte, jour/nuit, météo, 3 missions, emplois, téléphone, économie, sauvegarde. Détail : `docs/FONCTIONNALITES.md`.

Reste à faire pour clore la phase : mesures de performance sur GPU réel, test manette sur matériel, vérification automatisée des missions 2–3 et des emplois.

## Phase 2 — Extension du centre-ville ✅ (version 0.2.0)
Fait : zone « centre » de 28 km² (Joliette/Euroméditerranée, Belle de Mai, Longchamp, la Plaine, Cours Julien, Castellane, Prado, Vélodrome, Endoume, Catalans), 74 lignes RTM, tours d'Euroméditerranée, Vélodrome, cours intérieures, quais de métro génériques, soirs de match, identité sonore des quartiers, missions 2–3 et emplois vérifiés.

Reporté :
- Tunnels routiers (Prado-Carénage, Vieux-Port, Saint-Laurent) : géométrie souterraine non documentée dans les données utilisées.
- Import OpenStreetMap (commerces, feux, passages piétons, arbres d'alignement) : Overpass et Geofabrik toujours injoignables depuis l'environnement de construction.
- Format binaire des chunks, textures KTX2.

## Phase 3 — Marseille complète ✅ (version 0.3.0)
Fait : commune entière (237,8 km², 16 arrondissements, Frioul, If), 6 980 chunks compressés (relief prédit sur 8 bits), carte en tuiles, réseau RTM complet et navette du Frioul, plages, sites naturels dans le GPS, monuments supplémentaires.

Reste de la phase :
- Monuments encore génériques : Hôpital Caroline et Château Borély (emprises non identifiées avec certitude), Corniche Kennedy et Vallon des Auffes (rendus par les données, sans traitement spécifique).
- Végétation des massifs (Calanques, Étoile) : densité d'arbres réduite pour le poids des données.

## Phase 4 — Monde vivant ✅ (version 0.4.0)
Fait : deux-roues et bateaux, 6 commerces jouables et leur gestion, routines des habitants, couverture, ragdoll des piétons, teintures de vêtements, pétanque, pêche, musculation, chauffeur de bus.

Complément (version 0.4.1) : football 3 contre 3, ragdoll du joueur et limites articulaires, deux-roues physiques (Rapier) aux modèles détaillés, intérieurs dimensionnés sur les bâtiments IGN réels avec devantures, habitants à emploi du temps persistant, bus détaillés.

Limites connues :
- Aménagement intérieur des commerces inventé (aucune donnée publique ne décrit l'intérieur des commerces réels).
- Bateaux en physique arcade (pas de simulation hydrodynamique).
- Habitants : 5 par cellule de 300 m, trajets approximés (interpolation puis marche sur le graphe piéton).

## Phase 5 — Mode histoire complet ✅ (version 0.5.0)
Fait : moteur de scénario déclaratif, 40 missions principales en 4 actes, 2 choix, 3 fins, 30 missions secondaires, réputation, lancement sur place, pilote automatique de test qui joue toute la campagne.

Limites connues :
- Le pilote automatique vérifie l'enchaînement et les conditions ; la difficulté réelle (poursuites, bagarres, courses) n'a été éprouvée à la main que sur un échantillon.
- Courses contre la montre (pas d'adversaires IA qui suivent le tracé).
- Doublage : sous-titres seulement (aucune voix enregistrée).

## Phase 6 — GTM Online
Sessions privées, coopération, courses. Point de départ : `Game.simulate()` (simulation sans rendu), couche d'entrées abstraite, état sérialisable.
