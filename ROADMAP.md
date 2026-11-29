# Feuille de route

## Phase 1 — GTM : Vieux-Port ✅ (version 0.1.0)
Zone réelle de 10 km² (Vieux-Port, Panier, Canebière, Noailles, Joliette, Notre-Dame de la Garde, Pharo, Saint-Charles, Castellane), personnage animé, véhicules, circulation, piétons, police, transports GTFS (bus, tram, ferry, métro), GPS, minicarte, jour/nuit, météo, 3 missions, emplois, téléphone, économie, sauvegarde. Détail : `docs/FONCTIONNALITES.md`.

Reste à faire pour clore la phase : mesures de performance sur GPU réel, test manette sur matériel, vérification automatisée des missions 2–3 et des emplois.

## Phase 2 — Extension du centre-ville
- Générer la Belle de Mai, la Plaine, le Cours Julien complet, Castellane–Prado (agrandissement de l'emprise `phase1` ou zone `centre`).
- Quais et intérieurs de stations de métro génériques, tunnels routiers (Prado-Carénage, Vieux-Port).
- Import OpenStreetMap (commerces, feux, passages piétons, arbres d'alignement) si l'accès réseau le permet.
- Format binaire des chunks, textures KTX2.

## Phase 3 — Marseille complète
- Zone `marseille` (16 arrondissements, ~240 km²) : pipeline déjà paramétré ; prévoir ~7 000 chunks, découpage en paquets et chargement progressif ; vérifier les quotas d'hébergement (voir DEPLOIEMENT.md).
- Monuments : Vélodrome, tour CMA CGM, La Marseillaise, Palais Longchamp, Corniche, Vallon des Auffes, Calanques, Frioul et If réels.

## Phase 4 — Monde vivant
Intérieurs (boulangeries, bars, salles de sport…), routines des PNJ, scooters/motos/vélos/bateaux, couverture, ragdoll, personnalisation, activités (pétanque, football, pêche, chauffeur de bus).

## Phase 5 — Mode histoire complet
40 missions principales, 30 secondaires, choix et fins (`docs/HISTOIRE.md`).

## Phase 6 — GTM Online
Sessions privées, coopération, courses. Point de départ : `Game.simulate()` (simulation sans rendu), couche d'entrées abstraite, état sérialisable.
