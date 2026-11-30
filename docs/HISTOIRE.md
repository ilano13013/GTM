# La Cité Phocéenne — conception de la campagne

> Campagne implémentée (phase 5). Les tableaux ci-dessous sont générés à partir des définitions du jeu. Vérification : `node tools/qa/story.mjs` (rapport `docs/RAPPORT_MISSIONS.json`).

## Pitch

**Nassim Rinaldi**, 24 ans, a grandi au Panier. Après trois ans à Lyon, il revient à Marseille avec une voiture fatiguée, un studio minuscule et l'envie de « réussir ici, pas ailleurs ». Entre son ami d'enfance **Yanis**, le garagiste **Tonton Gaby** qui le prend sous son aile, et **Inès Caradec**, entrepreneuse de la nuit aux ambitions démesurées, il devra choisir quel genre d'homme il veut devenir dans une ville où tout se sait.

Tous les personnages, entreprises et organisations sont fictifs. Les « Goélands » sont une bande inventée ; aucun quartier réel n'est présenté comme criminel.

## Personnages

| Personnage | Rôle |
| --- | --- |
| Nassim Rinaldi | protagoniste, pilote doué, loyal mais ambitieux |
| Yanis Bouaziz | ami d'enfance, livreur, comique, conscience du héros |
| Gabriel « Tonton Gaby » Mercadier | garagiste, mentor, ancien pilote de rallye |
| Fatima Rinaldi (« Maman ») | mère de Nassim, tient une cantine associative |
| Inès Caradec | propriétaire du club fictif « le Phare Noir », alliée ambiguë |
| Les Goélands | bande fictive de racketteurs du port |
| Commandante Héloïse Varenne | enquêtrice fictive, adversaire puis alliée possible |
| Momo | brocanteur du Panier, informateur, ressort comique |

## Missions principales (40)

### Acte I — Le retour (1–10)

| # | Mission | Étapes de jeu |
| --- | --- | --- |
| 1 | Retour au Panier | rencontre, véhicule, trajet, cinématique |
| 2 | Livraison express | véhicule, livraisons chronométrées |
| 3 | Les Goélands | rencontre, cinématique, poursuite |
| 4 | Dimanche chez Maman | rencontre, véhicule, conduite |
| 5 | Au voleur ! | rencontre, course à pied |
| 6 | Pièces de rechange | rencontre, trajet, véhicule, conduite |
| 7 | Le Phare Noir | heure imposée, rencontre, filature, trajet, photo |
| 8 | Racket au port | bagarre, rencontre |
| 9 | La commandante | rencontre, poursuite |
| 10 | Le scooter de Yanis | rencontre, course à pied, course |

### Acte II — L'ascension (11–22)

| # | Mission | Étapes de jeu |
| --- | --- | --- |
| 11 | Phocée Transports | rencontre, véhicule, conduite |
| 12 | Les Docks | photo, course à pied |
| 13 | La Friche | rencontre, véhicule, conduite |
| 14 | Le trésor de Longchamp | rencontre, collecte |
| 15 | Le contrat d'Inès | rencontre, conduite, filature |
| 16 | Le défi de Castellane | rencontre, course |
| 17 | Nuit d'orage | trajet, conduite |
| 18 | Le témoin de Saint-Charles | rencontre, conduite |
| 19 | Le garage brûle | bagarre, poursuite, rencontre |
| 20 | L'offre d'Inès | rencontre, collecte, trajet |
| 21 | L'entrepôt d'Arenc | filature, bagarre, photo, fuite |
| 22 | Le carrefour | rencontre, CHOIX, embranchement |

### Acte III — La tempête (23–32)

| # | Mission | Étapes de jeu |
| --- | --- | --- |
| 23 | La Corniche | embranchement |
| 24 | Le Vallon des Auffes | rencontre, bateau, photo, bateau |
| 25 | Le Prado | filature, trajet, photo |
| 26 | Pointe-Rouge | bagarre, bateau |
| 27 | Les Goudes | rencontre, collecte, embranchement |
| 28 | Maman | trajet, conduite |
| 29 | La trahison | embranchement |
| 30 | Course vers le Frioul | bateau, bagarre |
| 31 | Le château d'If | bateau, rencontre, photo |
| 32 | Le second choix | rencontre, CHOIX, embranchement |

### Acte IV — La Cité (33–39)

| # | Mission | Étapes de jeu |
| --- | --- | --- |
| 33 | L'Estaque | trajet, course à pied, embranchement |
| 34 | Château-Gombert | rencontre, véhicule, course |
| 35 | Le convoi de la Valentine | trajet, poursuite, embranchement |
| 36 | Maman rentre | rencontre, conduite, selon réputation |
| 37 | Le piège | bagarre, fuite |
| 38 | Sous la Bonne Mère | rencontre, embranchement, photo |
| 39 | La veille | collecte |

### Finale (mission 40) — une seule selon les choix

| Fin | Condition | Étapes de jeu |
| --- | --- | --- |
| La Bonne Mère | tous les autres cas | heure imposée, trajet, poursuite, bagarre, FIN |
| Le Phare Noir | choix 1 = Inès et choix 2 = régler ça soi-même | heure imposée, rencontre, filature, bagarre, FIN |
| Le large | choix 2 = tout quitter | heure imposée, rencontre, bateau, FIN |

### Choix et réputation

- **Choix 1 (mission 22, « Le carrefour »)** : rester avec Gaby, ou devenir le bras droit d'Inès. Modifie les dialogues, la course de la Corniche (23), le sort du butin des Goudes (27) et la trahison (29 : Inès a vendu Nassim aux Goélands, ou Yanis parle à la police).
- **Choix 2 (mission 32, « Le second choix »)** : tout donner à la commandante Varenne, régler ça soi-même, ou tout quitter. Modifie les missions 33 et 35 et détermine la finale.
- **Réputation** (Gaby, Inès, police, quartier) : évolue au fil des missions, s'affiche dans l'application Missions et change certains dialogues (mission 36).

## Missions secondaires (30)

| Fil | Mission | Étapes de jeu |
| --- | --- | --- |
| Fil Momo | Momo 1 : La boussole du capitaine | rencontre, collecte |
| Fil Momo | Momo 2 : Le santon de Noël | rencontre, collecte |
| Fil Momo | Momo 3 : La guitare du Cours Julien | rencontre, collecte |
| Fil Momo | Momo 4 : Les photos de famille | rencontre, collecte |
| Fil Momo | Momo 5 : Le chapeau du Mistral | rencontre, collecte |
| Fil Momo | Momo 6 : Le trésor de Momo | rencontre, collecte |
| Fil Maman | Maman 1 : Les repas de la Belle de Mai | rencontre, véhicule, conduite |
| Fil Maman | Maman 2 : Le pain de la Major | rencontre, véhicule, conduite |
| Fil Maman | Maman 3 : Les couvertures de Saint-Charles | rencontre, véhicule, conduite |
| Fil Maman | Maman 4 : La soupe du Prado | rencontre, véhicule, conduite |
| Fil Maman | Maman 5 : La fête des voisins | rencontre, véhicule, conduite |
| Courses de rue | Course 1 : Tour du Panier | course |
| Courses de rue | Course 2 : Canebière – Longchamp | course |
| Courses de rue | Course 3 : Euroméditerranée | course |
| Courses de rue | Course 4 : Prado – Borély | course |
| Courses de rue | Course 5 : La Corniche de nuit | course |
| Courses de rue | Course 6 : Route des Goudes | course |
| Défis chronométrés | Défi 1 : Taxi express Saint-Charles – Vieux-Port | course |
| Défis chronométrés | Défi 2 : Le camion de l'Estaque | course |
| Défis chronométrés | Défi 3 : Montée à la Bonne Mère | course |
| Défis chronométrés | Défi 4 : Calanques par la route | course |
| Défis chronométrés | Défi 5 : Le grand tour | course |
| Carnet photo | Le carnet de Marseille | photo |
| Activités | Tournoi de pétanque de la Plaine | rencontre, activité |
| Activités | Concours de pêche du Vallon des Auffes | rencontre, activité |
| Activités | Tournoi du J4 | rencontre, activité |
| Activités | Régate du Frioul | bateau |
| Enquêtes de Varenne | Enquête 1 : les vols de scooters | rencontre, filature, photo |
| Enquêtes de Varenne | Enquête 2 : le faux livreur | course à pied |
| Enquêtes de Varenne | Enquête 3 : la course-poursuite de la Timone | poursuite |

## Mécaniques

Marqueurs de départ sur la carte (◆ or : histoire, ◆ bleu : secondaires), lancement sur place (E) ou depuis le téléphone, GPS vers le point de départ, cinématiques en moteur avec bandes noires et sous-titres, fenêtre de choix (touches 1 à 3), écran de fin avec épilogue, choix et réputation sauvegardés. Les temps imposés (courses, livraisons, bateau, collectes) sont recalculés sur l'itinéraire réel pour rester atteignables.
