// Missions secondaires (30) : fil « Momo » (6), fil « Maman » (5), courses de rue (6), défis chronométrés (5),
// carnet photo des monuments (1), tournoi de pétanque (1), concours de pêche (1), tournoi de football (1),
// régate du Frioul (1), enquêtes de la commandante Varenne (3). Personnages fictifs, lieux réels.
import type { StoryDef, Pt } from './Script';
import { P } from './places';

const out: StoryDef[] = [];
const S = (d: Omit<StoryDef, 'kind'>) => out.push({ ...d, kind: 'secondaire' });

// ---------------------------------------------------------------- Fil « Momo » : objets perdus (6)
const momo: [string, string, Pt, [Pt, string][], string][] = [
  ['La boussole du capitaine', 'Un vieux marin a perdu sa boussole en laiton entre le Fort Saint-Jean et la cathédrale de la Major.', P.fortSJ, [[P.fortSJ, 'Boussole près des remparts'], [P.major, 'Étui au pied de la Major']], 'Il a pleuré en la récupérant. Moi aussi, un peu.'],
  ['Le santon de Noël', 'Une santonnière du Panier a égaré le santon du ravi, le plus précieux de sa crèche.', P.lenche, [[P.charite, 'Sous un banc de la Vieille Charité'], [P.lenche, 'Dans un pot de fleurs, place de Lenche']], 'Le ravi est sauvé. La crèche peut ouvrir.'],
  ['La guitare du Cours Julien', 'Un musicien de rue s\'est fait prendre sa guitare. Le voleur l\'a cachée en route.', P.coursJulien, [[P.noailles, 'Étui au marché de Noailles'], [P.reformes, 'Guitare aux Réformés']], 'Il m\'a promis une chanson. Je crains le pire.'],
  ['Les photos de famille', 'Une dame a perdu un album de photos dans le métro, entre Saint-Charles et la Joliette.', P.stCharles, [[P.stCharles, 'Objets trouvés de Saint-Charles'], [P.joliette, 'Banc de la place de la Joliette']], 'Cinquante ans de souvenirs. Ça n\'a pas de prix.'],
  ['Le chapeau du Mistral', 'Le mistral a emporté le chapeau de Monsieur Fabre… et ses lunettes, et son journal.', P.pharo, [[P.pharo, 'Chapeau dans les jardins du Pharo'], [P.catalans, 'Lunettes sur la plage des Catalans'], [P.auffes, 'Journal au Vallon des Auffes']], 'Le mistral, il rend toujours ce qu\'il prend. Avec un peu d\'aide.'],
  ['Le trésor de Momo', 'Momo jure qu\'un trésor de corsaire est caché dans la ville. Personne n\'y croit, sauf lui.', P.panier, [[P.ndg, 'Indice à la Bonne Mère'], [P.longchamp, 'Indice au palais Longchamp'], [P.borely, 'Le « trésor » au parc Borély']], 'Une boîte de biscuits de 1962 avec une lettre d\'amour de mon grand-père. C\'est mieux qu\'un trésor.'],
];
momo.forEach(([title, intro, start, items, end], i) => S({ id: `s_momo${i + 1}`, title: `Momo ${i + 1} : ${title}`, arc: 'Fil Momo', start, requires: i ? [`s_momo${i}`] : ['m5_noailles'], steps: [
  { t: 'meet', who: 'Momo', model: 'm_casual2', at: start, label: 'Momo a une affaire', lines: [['Momo', intro]] },
  { t: 'collect', label: title, items, time: 120 + items.length * 90 },
  { t: 'say', lines: [['Momo', end]] },
  { t: 'rep', who: 'quartier', d: 5 }, { t: 'pay', amount: 150 + i * 50, label: `Momo : ${title}` },
] }));

// ---------------------------------------------------------------- Fil « Maman » : livraisons solidaires (5)
const maman: [string, Pt, string][] = [
  ['Les repas de la Belle de Mai', P.friche, 'Une association de quartier distribue des repas ce soir.'],
  ['Le pain de la Major', P.major, 'Un foyer d\'accueil manque de pain pour le petit-déjeuner.'],
  ['Les couvertures de Saint-Charles', P.stCharles, 'Les maraudes de la gare ont besoin de couvertures.'],
  ['La soupe du Prado', P.bonneveine, 'Une maison de retraite a invité Maman à cuisiner pour ses pensionnaires.'],
  ['La fête des voisins', P.lenche, 'La place de Lenche organise un grand repas partagé.'],
];
maman.forEach(([title, to, intro], i) => S({ id: `s_maman${i + 1}`, title: `Maman ${i + 1} : ${title}`, arc: 'Fil Maman', start: P.cantine, requires: i ? [`s_maman${i}`] : ['m4_maman'], steps: [
  { t: 'meet', who: 'Maman', model: 'f_formal', at: P.cantine, label: 'Maman a besoin de vous', lines: [['Maman', `${intro} La camionnette est chargée, ne traîne pas.`]] },
  { t: 'getCar', model: 'van', at: P.cantine, label: 'Camionnette de la cantine' },
  { t: 'drive', to, label: title, time: 200 + i * 30, careful: 300 },
  { t: 'say', lines: [['Bénévole', 'Merci ! Dites à Fatima qu\'elle est la reine de Marseille.']] },
  { t: 'rep', who: 'quartier', d: 8 }, { t: 'stat', key: 'solidaire', d: 1 },
] }));

// ---------------------------------------------------------------- Courses de rue (6) — chronos à battre, tracés réels
const races: [string, string, Pt[], number][] = [
  ['Tour du Panier', 'Kader', [P.mairie, P.major, P.charite, P.porteAix, P.quaiPort], 120],
  ['Canebière – Longchamp', 'Sandra', [P.belges, P.canebiere, P.reformes, P.longchamp, P.cinqAv], 150],
  ['Euroméditerranée', 'Malik', [P.joliette, P.terrasses, P.silo, P.cmacgm, P.arenc], 130],
  ['Prado – Borély', 'Julie', [P.castellane, P.velodrome, P.borely, P.prado], 170],
  ['La Corniche de nuit', 'Le fantôme de la Corniche', [P.catalans, P.kennedy, P.malmousque, P.prado], 160],
  ['Route des Goudes', 'Titin', [P.pointeRouge, P.madrague, P.goudes, P.callelongue], 190],
];
races.forEach(([title, rival, pts, par], i) => S({ id: `s_course${i + 1}`, title: `Course ${i + 1} : ${title}`, arc: 'Courses de rue', start: pts[0], requires: i ? [`s_course${i}`] : ['m10_yanis'], steps: [
  { t: 'say', lines: [[rival, i === 4 ? 'On dit que je n\'existe pas. Prouve-le.' : `Tu veux courir contre moi ? Mon temps : ${par} secondes. Bonne chance.`]] },
  { t: 'race', label: title, rival, pts, par },
  { t: 'pay', amount: 300 + i * 100, label: `Course gagnée : ${title}` }, { t: 'stat', key: 'courses', d: 1 },
] }));

// ---------------------------------------------------------------- Défis chronométrés (5) — véhicules imposés
const chronos: [string, Pt[], number, 'race' | 'sedanSports' | 'suvLuxury' | 'truck' | 'taxi'][] = [
  ['Taxi express Saint-Charles – Vieux-Port', [P.stCharles, P.porteAix, P.quaiPort], 75, 'taxi'],
  ['Le camion de l\'Estaque', [P.estaque, P.arenc, P.joliette], 220, 'truck'],
  ['Montée à la Bonne Mère', [P.prefecture, P.castellane, P.ndg], 110, 'sedanSports'],
  ['Calanques par la route', [P.bonneveine, P.luminy], 170, 'suvLuxury'],
  ['Le grand tour', [P.quaiPort, P.joliette, P.longchamp, P.castellane, P.prado, P.pharo, P.quaiPort], 420, 'race'],
];
chronos.forEach(([title, pts, par, car], i) => S({ id: `s_chrono${i + 1}`, title: `Défi ${i + 1} : ${title}`, arc: 'Défis chronométrés', start: pts[0], requires: ['m11_transports'], steps: [
  { t: 'race', label: title, rival: 'Le record du défi', pts, par, car },
  { t: 'pay', amount: 250 + i * 100, label: `Défi réussi : ${title}` },
] }));

// ---------------------------------------------------------------- Carnet photo (1)
S({ id: 's_carnet', title: 'Le carnet de Marseille', arc: 'Carnet photo', start: P.ombriere, requires: ['m3_goelands'], steps: [
  { t: 'msg', from: 'Phocéagram', text: 'Concours photo : « Les monuments de Marseille ». Six clichés, un prix.' },
  { t: 'photo', at: P.ndg, label: 'Notre-Dame de la Garde' }, { t: 'photo', at: P.mucem, label: 'Le MuCEM' },
  { t: 'photo', at: P.longchamp, label: 'Le palais Longchamp' }, { t: 'photo', at: P.major, label: 'La Major' },
  { t: 'photo', at: P.stCharles, label: 'La gare Saint-Charles' }, { t: 'photo', at: P.velodrome, label: 'Le Vélodrome' },
  { t: 'pay', amount: 1000, label: 'Concours Phocéagram : premier prix' },
] });

// ---------------------------------------------------------------- Tournoi de pétanque, concours de pêche, tournoi de foot, régate
S({ id: 's_petanque', title: 'Tournoi de pétanque de la Plaine', arc: 'Activités', start: [5.38800, 43.29330], requires: ['m8_racket'], steps: [
  { t: 'meet', who: 'Dédé', model: 'm_casual2', at: [5.38800, 43.29330], label: 'Le tournoi de la place Jean-Jaurès', lines: [['Dédé', 'Trois victoires et la coupe est à toi. Mais je te préviens : ici, on ne plaisante pas avec le cochonnet.']] },
  { t: 'activity', kind: 'petanque', n: 3, label: 'Gagner trois parties', at: [5.38800, 43.29330] },
  { t: 'say', lines: [['Dédé', 'Peuchère… Prends la coupe. Et reviens nous voir le dimanche.']] }, { t: 'pay', amount: 500, label: 'Coupe de pétanque' },
] });
S({ id: 's_peche', title: 'Concours de pêche du Vallon des Auffes', arc: 'Activités', start: P.auffes, requires: ['m24_auffes'], steps: [
  { t: 'meet', who: 'Titin', model: 'm_beach', at: P.auffes, label: 'Le concours de Titin', lines: [['Titin', 'Cinq poissons avant le soir et tu gagnes la canne en bambou de mon père. Pas de bottes, hein.']] },
  { t: 'activity', kind: 'peche', n: 5, label: 'Pêcher cinq prises', at: P.auffes },
  { t: 'pay', amount: 400, label: 'Concours de pêche' },
] });
S({ id: 's_foot', title: 'Tournoi du J4', arc: 'Activités', start: P.j4, requires: ['m12_docks'], steps: [
  { t: 'meet', who: 'Yanis', model: 'm_casual2', at: P.j4, label: 'Yanis a inscrit l\'équipe', lines: [['Yanis', 'On est inscrits au tournoi du J4 ! Une victoire et on passe en finale… enfin, une victoire suffit.']] },
  { t: 'activity', kind: 'foot', n: 1, label: 'Gagner un match du tournoi', at: P.j4 },
  { t: 'say', lines: [['Yanis', 'CHAM-PIONS ! CHAM-PIONS !']] }, { t: 'pay', amount: 400, label: 'Tournoi du J4' },
] });
S({ id: 's_regate', title: 'Régate du Frioul', arc: 'Activités', start: P.quaiPort, requires: ['m30_frioul'], steps: [
  { t: 'say', lines: [['Titin', 'Régate maison : Vieux-Port, If, Frioul et retour. Sept minutes, c\'est le record.']] },
  { t: 'boat', kind: 'semirigide', from: P.quaiPort, to: P.chateauIf, label: 'Bouée du château d\'If', time: 420 },
  { t: 'boat', to: P.frioul, label: 'Bouée du port du Frioul' },
  { t: 'boat', to: P.quaiPort, label: 'Arrivée au Vieux-Port' },
  { t: 'pay', amount: 700, label: 'Régate du Frioul' },
] });

// ---------------------------------------------------------------- Enquêtes de la commandante Varenne (3)
S({ id: 's_varenne1', title: 'Enquête 1 : les vols de scooters', arc: 'Enquêtes de Varenne', start: P.hotelPolice, requires: ['m9_varenne'], steps: [
  { t: 'meet', who: 'Commandante Varenne', model: 'f_suit', at: P.hotelPolice, label: 'Varenne vous demande un service', lines: [['Varenne', 'Une série de vols de scooters à Castellane. Le receleur se déplace en camionnette. Suivez-la.']] },
  { t: 'tail', label: 'Suivre la camionnette du receleur', from: P.castellane, time: 70, model: 'van' },
  { t: 'photo', at: P.timone, label: 'Le garage clandestin (fictif)' },
  { t: 'rep', who: 'police', d: 10 }, { t: 'pay', amount: 400, label: 'Enquête 1' },
] });
S({ id: 's_varenne2', title: 'Enquête 2 : le faux livreur', arc: 'Enquêtes de Varenne', start: P.joliette, requires: ['s_varenne1'], steps: [
  { t: 'msg', from: 'Varenne', text: 'Un faux livreur cambriole les appartements de la Joliette. Il porte un gilet orange. Attrapez-le.' },
  { t: 'runner', label: 'Rattraper le faux livreur', model: 'm_worker', from: P.joliette, time: 80 },
  { t: 'rep', who: 'police', d: 10 }, { t: 'pay', amount: 450, label: 'Enquête 2' },
] });
S({ id: 's_varenne3', title: 'Enquête 3 : la course-poursuite de la Timone', arc: 'Enquêtes de Varenne', start: P.timone, requires: ['s_varenne2'], steps: [
  { t: 'msg', from: 'Varenne', text: 'Les complices du receleur s\'enfuient en voiture depuis la Timone. Ils ne doivent pas atteindre l\'autoroute.' },
  { t: 'chase', label: 'Arrêter les complices', from: P.timone, speed: 15, time: 170 },
  { t: 'say', lines: [['Varenne', 'Dossier bouclé. Vous devriez passer le concours, Rinaldi.']] },
  { t: 'rep', who: 'police', d: 15 }, { t: 'pay', amount: 700, label: 'Enquête 3' },
] });

export const SIDE_STORY: StoryDef[] = out;
