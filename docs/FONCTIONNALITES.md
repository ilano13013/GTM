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
| Couverture | ✅ | touche G contre un mur ou un véhicule : accroupi, déplacement le long de l'abri, visée au-dessus d'un abri bas ; les tirs de la police tiennent compte de l'occlusion |
| Animations fluides et transitions | ✅ | 34 animations UAL retargetées, mélange synchronisé |
| IK des jambes (pieds sur le relief) | 🟡 | IK analytique à deux os ; mains non contraintes |
| Ragdoll | ✅ | piétons tués et joueur : ragdoll Rapier à 11 segments ; limites articulaires (charnières orientées pour genoux et coudes, cônes pour tête, buste, épaules, hanches) ; la caméra suit le corps |
| Entrer / sortir des véhicules, conduire | ✅ | |
| Téléphone, PNJ, commerces, s'asseoir, manger, s'habiller | ✅ | 6 commerces avec intérieur ; trousse de soins (K) ; danser en boîte ; « s'asseoir » sur commande seulement pour les PNJ |
| Personnalisation | 🟡 | 11 tenues et 7 teintures à l'Atelier Saint-Ferréol ; pas d'éditeur de visage |

## Véhicules

| Fonction | État | Détails |
| --- | --- | --- |
| 13 modèles (citadine, berline, sport, SUV, luxe, utilitaires, camion, taxi, secours, police) | ✅ | modèles Kenney, marques fictives |
| Scooters, motos, vélos, bateaux conduisibles | ✅ | deux-roues : corps rigide Rapier sur 2 roues à suspensions, propulsion arrière, roulis stabilisé vers l'inclinaison de virage ; modèles détaillés (scooter carrossé, roadster bicylindre à cadre treillis, vélo à rayons et pédalier animé) ; bateaux (7 vrais ports) en physique arcade de flottaison |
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
| Densité de population | ✅ | qualité faible → ultra : 40/70/100/130 piétons animés autour du joueur + foule de 900/1 800/3 000/4 500 passants (vrais modèles figés en 6 poses de marche et 1 pose arrêtée, 3 niveaux de détail : 6 206 / 1 110 / 434 triangles), en petits groupes, parfois arrêtés à discuter, répartis sur toute la largeur des quais et places ; conversion en piétons animés à l'approche ; affluence selon l'heure, le jour et la météo |
| Réactions : véhicules, crimes, coups, météo | ✅ | fuite, esquive, riposte (12 %), moins nombreux sous la pluie |
| Routines quotidiennes (travail, courses, plage) | ✅ | terrasses de 9 vraies places, plages selon saison et météo, chantiers en semaine, trajets vers le métro et les commerces |
| Habitants à emploi du temps individuel | ✅ | 5 résidents fictifs par cellule de 300 m, générés de façon déterministe (nom, métier, domicile, travail, loisirs) ; on les retrouve aux mêmes endroits aux mêmes heures chaque jour ; mémoire sauvegardée (rencontre, blessure → convalescence, décès) ; dialogues personnalisés ; habitants rencontrés dans le GPS |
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
| 40 missions principales (4 actes), 2 choix, 3 fins | ✅ toutes terminées par le pilote automatique (`tools/qa/story.mjs`, rapport `docs/RAPPORT_MISSIONS.json`) ; choix et écran de fin vérifiés à l'écran. Le pilote automatique valide l'enchaînement, pas la difficulté réelle |
| 30 missions secondaires (Momo, Maman, courses de rue, défis chronométrés, carnet photo, pétanque, pêche, football, régate, enquêtes de Varenne) | ✅ même vérification |
| Réputation (Gaby, Inès, police, quartier) influençant les dialogues | ✅ | affichée dans l'application Missions |
| Lancement des missions sur place (marqueurs ◆ sur la carte et E) ou depuis le téléphone, GPS vers le point de départ | ✅ |
| Temps imposés des courses et livraisons | ✅ | calculés sur l'itinéraire routier réel (≈ 43–50 km/h de moyenne), jamais en dessous de la valeur du scénario |
| Emplois : VTC, livraison de repas, défi chronométré | ✅ vérifiés de bout en bout |
| Carnet photo des monuments | ✅ |
| Pétanque (4 places réelles), pêche (quais et rochers), musculation, navigation en bateau, chauffeur de bus (ligne RTM réelle), gestion de commerces | ✅ vérifiés par scénario automatisé |
| Football 3 contre 3 | ✅ | plage du Prado, esplanade du J4, parc Borély (zones plates détectées dans le relief réel) ; ballon physique, IA simple (gardien, porteur, soutien) |
| 6 commerces jouables (boulangerie, bar, supérette, salle de sport, vêtements, boîte de nuit) : intérieurs, horaires, achats, braquage, rachat, recettes quotidiennes | ✅ | enseignes fictives dans de vraies rues ; devanture posée sur la façade du vrai bâtiment IGN ; salle aux dimensions de son emprise réelle (bornée à 8–16 × 9–18 m). L'aménagement intérieur reste inventé : aucune donnée publique ne décrit l'intérieur des commerces |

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
