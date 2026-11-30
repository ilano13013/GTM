# Fonctionnalités réellement opérationnelles — version 0.3.0 (phase 3)

Légende : ✅ fonctionnel et vérifié · 🟡 partiel (limites indiquées) · ❌ absent (prévu).
« Vérifié » signifie testé par un test automatisé (`npm test`) ou par un scénario de bout en bout dans Chromium (`tools/qa/scenario.mjs`), sauf mention « vérifié visuellement ».

## Monde

| Fonction | État | Détails |
| --- | --- | --- |
| Géographie réelle 1:1 (commune entière, 237,8 km²) | ✅ | IGN BD TOPO V3 découpée au contour officiel (INSEE 13055, marge 120 m) ; 6 980 chunks ; îles du Frioul et d'If ; distances vérifiées (écart < 0,1 %) |
| Bâtiments réels avec hauteurs | ✅ | 262 688 polygones, hauteurs IGN, cours intérieures |
| Relief réel | ✅ | RGE ALTI 2 m ; routes collées au relief (test) |
| Routes, noms, sens uniques, ponts | ✅ | 48 586 tronçons ; tunnels non rendus (🟡) |
| Trottoirs, carrefours, passages piétons, marquages | 🟡 | trottoirs de largeur forfaitaire, passages piétons générés aux carrefours (non issus de données) |
| Feux tricolores | 🟡 | 2 phases sur les grands carrefours estimés ; pas de mâts de feux visibles |
| Mer, Vieux-Port, quais | ✅ | trait de côte IGN, murs de quai |
| Végétation méditerranéenne | 🟡 | emprises IGN réelles, arbres placés aléatoirement dedans |
| Monuments | 🟡 | phase 3 : Château d'If, Cité radieuse, Château de la Buzine, Porte de l'Orient, Marégraphe, église de l'Estaque appariés aux emprises IGN ; emprises IGN + volumes approximatifs (Notre-Dame de la Garde, Major, Ombrière, pelouse et gradins du Vélodrome) ; tours CMA CGM et La Marseillaise à leur hauteur IGN en mur-rideau ; voir rapport de fidélité |
| Streaming par chunks, LOD, workers | ✅ | |
| 16 arrondissements | ✅ | vérifié par test (codes INSEE 13201 à 13216) ; plages réelles (14) en sable ; calanques, plages et belvédères dans le GPS |
| Cycle jour/nuit astronomique | ✅ | soleil réel pour Marseille, éclairage nocturne, fenêtres allumées, lampadaires |
| Météo : soleil, nuages, pluie, orage, brouillard, mistral, canicule | ✅ | influence circulation, piétons, sols mouillés, vent, vagues ; vêtements des PNJ non adaptés (❌) |
| Événements dynamiques | 🟡 | marché des Capucins le matin, soir de match au Vélodrome (samedi 20 h 30 – 23 h : projecteurs, foule, chants synthétisés, trafic chargé), feu d'artifice le samedi soir ; concerts et manifestations ❌ |

## Personnage

| Fonction | État | Détails |
| --- | --- | --- |
| Marcher, courir, sprinter (endurance) | ✅ | scénario : 23 m en 5 s, endurance consommée |
| Sauter, s'accroupir, nager | ✅ | nage dans la mer (polygones IGN) |
| Escalader des obstacles bas (≤ 1,6 m) | ✅ | |
| Combat à mains nues, esquive, parade | ✅ | scénario : PNJ touché, police alertée |
| Arme fictive (pistolet « Calanque-9 »), visée, rechargement | 🟡 | disponible en mode libre ; pas de modèle 3D d'arme |
| Couverture | ❌ | |
| Animations fluides et transitions | ✅ | 34 animations UAL retargetées, mélange synchronisé |
| IK des jambes (pieds sur le relief) | 🟡 | IK analytique à deux os ; mains non contraintes |
| Ragdoll | ❌ | remplacé par animations de chute |
| Entrer / sortir des véhicules, conduire | ✅ | |
| Téléphone, PNJ, commerces, s'asseoir, manger, s'habiller | 🟡 | manger et s'habiller dans l'appartement ; pas d'intérieurs de commerces ; « s'asseoir » seulement pour les PNJ |
| Personnalisation | 🟡 | 11 tenues (modèles complets) ; pas d'éditeur |

## Véhicules

| Fonction | État | Détails |
| --- | --- | --- |
| 13 modèles (citadine, berline, sport, SUV, luxe, utilitaires, camion, taxi, secours, police) | ✅ | modèles Kenney, marques fictives |
| Scooters, motos, vélos, bateaux conduisibles | ❌ | |
| Physique : accélération, frein, marche arrière, frein à main, suspensions, adhérence | ✅ | 6 tests Rapier |
| Phares, feux stop, clignotants, klaxon, sirènes | ✅ | |
| Bruit moteur | ✅ | synthétisé selon le régime |
| Portières animées | ❌ | les modèles n'ont pas de portières séparées |
| Dégâts | ✅ | déformation locale, fumée, panne |
| Caméras extérieure / habitacle / capot | ✅ | |
| Énergie et recharge | ✅ | 150 bornes réelles IGN |
| Achat, stockage, livraison | ✅ | application AutoPhocée ; véhicules possédés sauvegardés |
| Revente, personnalisation | ❌ | |
| Vol de véhicule (arcade) | ✅ | voitures garées ou de la circulation |

## Ville vivante

| Fonction | État | Détails |
| --- | --- | --- |
| Circulation IA sur le graphe réel | ✅ | sens uniques, vitesses IGN, distance de sécurité, feux, heures de pointe |
| Apparition hors champ | ✅ | |
| Embouteillages | 🟡 | émergent de la densité ; pas d'événement scripté |
| Piétons : trottoirs, traversées, pauses, discussions | ✅ | |
| Réactions : véhicules, crimes, coups, météo | ✅ | fuite, esquive, riposte (12 %), moins nombreux sous la pluie |
| Routines quotidiennes (travail, courses, plage) | ❌ | densité variable selon l'heure seulement |
| Dialogues en français | ✅ | répliques originales, expressions marseillaises |
| Identité sonore des quartiers | 🟡 | port (cornes de navires, mouettes, vagues), gare Saint-Charles (trains), marché de Noailles (brouhaha), Vélodrome (foule) ; identité architecturale : verre à Euroméditerranée, enduits au Panier, pierre des monuments |

## Police (fictive)

| Fonction | État |
| --- | --- |
| 5 niveaux, témoins, zone de recherche, retour au calme | ✅ |
| Patrouilles routées par A*, agents à pied, interpellation, riposte (niveau 3+), hélicoptère (niveau 4+) | ✅ (comportements simples) |

## Transports en commun (GTFS RTM réel)

| Fonction | État | Détails |
| --- | --- | --- |
| Bus, trams T1/T2/T3, ferry-boat aux horaires réels | ✅ | position interpolée entre arrêts selon `stop_times` |
| Monter, demander l'arrêt, descendre | ✅ | titre de transport fictif 1,70 € |
| Métro M1/M2 : choix de station, prochain départ réel, trajet en rame, annonces | ✅ | vérifié : Vieux-Port → Colbert | stations hors zone grisées ; intérieurs génériques |
| Quais de métro | 🟡 | quai générique (nom de la station, afficheur, rame qui entre en gare) pendant l'attente du départ réel ; couloirs et accès ❌ |
| Horaires dans le téléphone | ✅ | |
| Navette maritime Vieux-Port – Château d'If – Frioul | ✅ | GTFS « Frioul If Express » (horaires réels) ; tracé reconstitué d'arrêt en arrêt (pas de tracé dans le GTFS) |
| Ensemble du réseau RTM | ✅ | 121 lignes, 2 748 arrêts ; métro sur ses 29 stations |

## Interface

| Fonction | État |
| --- | --- |
| Écran de lancement, menu principal sur panorama du moteur, paramètres, commandes, crédits, pause | ✅ |
| HUD : santé, armure, endurance, argent, étoiles, heure, météo, rue, quartier, arrondissement, compteur, objectif, sous-titres, notifications | ✅ |
| Minicarte rotative, carte plein écran (zoom, noms de rues, quartiers, stations, bornes), destination au clic | ✅ |
| GPS voiture / piéton, recalcul | ✅ | (GPS « transports » ❌) |
| Téléphone : 12 applications | ✅ | Contacts/appels, Messages, GPS, Horaires, Banque, Photo, Phocéagram, AutoPhocée, Immobilier, Emplois, Missions, Radio |
| Manette | 🟡 | disposition standard, non testée sur matériel |

## Histoire et activités

| Fonction | État |
| --- | --- |
| Mission 1 « Retour au Panier » | ✅ vérifiée de bout en bout |
| Missions 2 « Livraison express » et 3 « Les Goélands » | ✅ vérifiées de bout en bout (la percussion du fuyard est déclenchée par le script de test) ; voiture en fuite : grille les feux, double par la voie opposée |
| 40 missions principales, 30 secondaires, choix, fins multiples | ❌ conçues dans `docs/HISTOIRE.md`, non implémentées |
| Emplois : VTC, livraison de repas, défi chronométré | ✅ vérifiés de bout en bout |
| Carnet photo des monuments | ✅ |
| Football, pétanque, musculation, pêche, navigation, chauffeur de bus, gestion de commerces | ❌ |

## Économie et sauvegarde

| Fonction | État |
| --- | --- |
| Espèces, compte bancaire, dépôts/retraits (bureaux de poste IGN), historique | ✅ |
| Revenus de missions et d'emplois, achats (véhicules, immobilier, repas, recharge), amendes fictives, frais médicaux | ✅ |
| Sauvegarde IndexedDB (lit de l'appartement, fin de mission, pause, menu) | ✅ |

## Technique

| Fonction | État |
| --- | --- |
| Niveaux graphiques faible / moyen / élevé / ultra | ✅ |
| 60 i/s sur PC de jeu | ❓ non mesuré : aucun GPU matériel disponible dans l'environnement de construction (voir PERFORMANCE.md) |
| Compression Draco / textures KTX2 | ❌ (meshopt pour les modèles, JPEG pour les textures) |
| Occlusion culling | ❌ (frustum culling seulement) |
| Multijoueur | ❌ (architecture préparée, voir ARCHITECTURE.md) |
| Déploiement | voir DEPLOIEMENT.md |
