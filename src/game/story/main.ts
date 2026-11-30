// La Cité Phocéenne — missions principales 4 à 40 (les missions 1 à 3 sont écrites dans Missions.ts).
// Personnages, entreprises et bandes fictifs ; lieux réels. Aucun quartier n'est présenté comme criminel :
// les Goélands sont une bande inventée de racketteurs du port.
import type { StoryDef, Step } from './Script';
import { P } from './places';

type Def = Omit<StoryDef, 'kind' | 'requires'> & { requires?: string[] };
const defs: Def[] = [];
const M = (d: Def) => defs.push(d);

// ================================================================ ACTE I — LE RETOUR (4–10)
M({ id: 'm4_maman', title: '4. Dimanche chez Maman', start: P.cantine, steps: [
  { t: 'meet', who: 'Maman', model: 'f_formal', at: P.cantine, label: 'Retrouver Maman à la cantine', hint: 'Cantine associative (fictive), Belsunce', lines: [
    ['Maman', 'Mon fils ! Tu as maigri. Lyon, ça nourrit pas son homme.'],
    ['Nassim', 'Moi aussi je suis content de te voir, Maman.'],
    ['Maman', 'La camionnette de l\'association est en panne. Il me faut les cagettes du marché de Noailles avant midi.'],
  ] },
  { t: 'getCar', model: 'van', at: P.cantine, label: 'La camionnette de Gaby (prêtée)' },
  { t: 'drive', to: P.noailles, label: 'Marché de Noailles', hint: 'Les commerçants ont mis les cagettes de côté', time: 240 },
  { t: 'say', lines: [['Primeur', 'C\'est pour Fatima ? Tiens, je rajoute des clémentines, elle me nourrit le jeudi.']] },
  { t: 'drive', to: P.cantine, label: 'Retour à la cantine', careful: 250, hint: 'Doucement : les œufs sont fragiles' },
  { t: 'say', lines: [['Maman', 'Bravo. Et maintenant tu manges. Pas de discussion.'], ['Nassim', 'Pas de discussion…']] },
  { t: 'rep', who: 'quartier', d: 10 }, { t: 'pay', amount: 150, label: 'Maman glisse un billet « pour l\'essence »' },
] });

M({ id: 'm5_noailles', title: '5. Au voleur !', start: P.noailles, steps: [
  { t: 'meet', who: 'Momo', model: 'm_casual2', at: P.noailles, label: 'Momo vous fait signe', hint: 'Brocanteur du Panier, toujours au courant de tout', lines: [
    ['Momo', 'Nassim ! Le petit Rinaldi ! On m\'a dit que t\'étais revenu. Tu tombes bien.'],
    ['Momo', 'Y a un pickpocket qui fait les touristes depuis ce matin. Regarde, là-bas, le blouson rouge !'],
  ] },
  { t: 'runner', label: 'Rattraper le pickpocket', model: 'm_punk', from: P.canebiere, time: 80 },
  { t: 'say', lines: [['Nassim', 'Le sac, maintenant. Et va réfléchir à ta vie.'], ['Touriste', 'Oh thank you ! Merci, monsieur !']] },
  { t: 'rep', who: 'quartier', d: 10 }, { t: 'rep', who: 'police', d: 5 }, { t: 'contact', name: 'Momo' },
  { t: 'pay', amount: 100, label: 'Récompense de la touriste' },
] });

M({ id: 'm6_estaque', title: '6. Pièces de rechange', start: P.garage, steps: [
  { t: 'meet', who: 'Tonton Gaby', model: 'm_worker', at: P.garage, label: 'Passer au garage', car: true, lines: [
    ['Tonton Gaby', 'J\'ai acheté une épave à la casse de l\'Estaque. Une vraie, une berline des années fastes.'],
    ['Tonton Gaby', 'Ramène-la sans la finir. Elle n\'a presque plus de freins.'],
  ] },
  { t: 'go', at: P.casse, label: 'Casse de l\'Estaque (fictive)', car: true, hint: 'Par le littoral : la vue vaut le détour' },
  { t: 'getCar', model: 'sedan', at: P.casse, label: 'L\'épave de Gaby', paint: 0x6b5d4a },
  { t: 'drive', to: P.garage, label: 'Rapporter l\'épave au garage', careful: 300, hint: 'Conduite souple : chaque choc coûte cher' },
  { t: 'say', lines: [['Tonton Gaby', 'Elle respire encore ! Dans trois semaines, elle roulera mieux que ta voiture.']] },
  { t: 'rep', who: 'gaby', d: 10 }, { t: 'pay', amount: 300, label: 'Convoyage pour Gaby' },
] });

M({ id: 'm7_pharenoir', title: '7. Le Phare Noir', start: P.phareNoir, steps: [
  { t: 'hour', from: 19, to: 3, label: 'Le club ouvre le soir' },
  { t: 'meet', who: 'Inès', model: 'f_formal', at: P.phareNoir, label: 'Rejoindre Inès au Phare Noir', lines: [
    ['Inès', 'Ponctuel. J\'aime ça.'],
    ['Inès', 'Un des Goélands boit un verre au Vieux-Port tous les soirs, puis il rentre « au nid ». Je veux savoir où est ce nid.'],
    ['Nassim', 'Et pourquoi moi ?'],
    ['Inès', 'Parce que personne ne vous connaît encore.'],
  ] },
  { t: 'tail', label: 'Suivre la voiture du Goéland', from: P.quaiPort, time: 75, min: 14, max: 95 },
  { t: 'go', at: P.entrepot, label: 'Repérer l\'entrepôt (fictif) d\'Arenc', car: true },
  { t: 'photo', at: P.entrepot, label: 'Entrepôt des Goélands' },
  { t: 'msg', from: 'Inès', text: 'Arenc… Je m\'en doutais. Merci, Nassim. Votre virement est parti.' },
  { t: 'rep', who: 'ines', d: 10 }, { t: 'pay', amount: 500, label: 'Inès : filature' },
] });

M({ id: 'm8_racket', title: '8. Racket au port', start: P.belges, steps: [
  { t: 'msg', from: 'Momo', text: 'Les Goélands secouent les pêcheurs du quai des Belges. Viens vite, ils sont trois.' },
  { t: 'fight', at: P.belges, label: 'Chasser les Goélands du quai', n: 3 },
  { t: 'meet', who: 'Pêcheuse', model: 'f_worker', at: P.belges, label: 'Parler à la pêcheuse', lines: [
    ['Pêcheuse', 'Trente ans que je vends mon poisson ici. Jamais vu des minots pareils.'],
    ['Pêcheuse', 'Prends ça. Et dis à ta mère que la daurade est offerte.'],
  ] },
  { t: 'rep', who: 'quartier', d: 15 }, { t: 'pay', amount: 120, label: 'Merci des pêcheurs' },
] });

M({ id: 'm9_varenne', title: '9. La commandante', start: P.ombriere, steps: [
  { t: 'meet', who: 'Commandante Varenne', model: 'f_suit', at: P.ombriere, label: 'Quelqu\'un vous attend sous l\'Ombrière', lines: [
    ['Varenne', 'Nassim Rinaldi. Commandante Varenne. On parle de vous sur le port.'],
    ['Nassim', 'En bien, j\'espère.'],
    ['Varenne', 'Ça dépend des gens. Une voiture des Goélands vient de forcer un barrage. Vous conduisez bien, paraît-il.'],
  ] },
  { t: 'chase', label: 'Immobiliser la voiture des Goélands', from: P.canebiere, speed: 15, time: 170 },
  { t: 'say', lines: [['Varenne', 'Joli. Je n\'ai rien vu, évidemment. Gardez mon numéro.']] },
  { t: 'contact', name: 'Varenne' }, { t: 'rep', who: 'police', d: 15 }, { t: 'pay', amount: 400, label: 'Prime (fictive) de la commandante' },
] });

M({ id: 'm10_yanis', title: '10. Le scooter de Yanis', start: P.coursJulien, steps: [
  { t: 'msg', from: 'Yanis', text: 'Frère, on m\'a volé mon scooter de livraison devant le Cours Julien !! Sans lui je perds mon boulot.' },
  { t: 'meet', who: 'Yanis', model: 'm_casual2', at: P.coursJulien, label: 'Retrouver Yanis au Cours Julien', lines: [
    ['Yanis', 'Un mec en survêt\' l\'a poussé vers la Plaine. Il doit encore être dans le coin !'],
  ] },
  { t: 'runner', label: 'Rattraper le voleur', model: 'm_punk', from: P.coursJulien, time: 75 },
  { t: 'say', lines: [['Nassim', 'Les clés.'], ['Voleur', 'C\'est bon, c\'est bon ! Il est rue des Trois-Rois.']] },
  { t: 'race', label: 'Livraison de Yanis', rival: 'La montre de Phocée Eats', pts: [P.coursJulien, P.castellane, P.prefecture, P.ombriere], par: 150 },
  { t: 'say', lines: [['Yanis', 'T\'es un frère. Un vrai. Ce soir, pizza au feu de bois, c\'est pour moi.']] },
  { t: 'banner', title: 'Fin de l\'acte I', sub: 'Le retour' },
  { t: 'rep', who: 'quartier', d: 10 }, { t: 'pay', amount: 250, label: 'Livraison sauvée' },
] });

// ================================================================ ACTE II — L'ASCENSION (11–22)
M({ id: 'm11_transports', title: '11. Phocée Transports', start: P.joliette, steps: [
  { t: 'banner', title: 'Acte II', sub: 'L\'ascension' },
  { t: 'meet', who: 'Tonton Gaby', model: 'm_worker', at: P.joliette, label: 'Gaby vous attend à la Joliette', lines: [
    ['Tonton Gaby', 'J\'ai un ami qui vend une camionnette. Tu montes ta boîte : « Phocée Transports ». Moi je t\'envoie les clients.'],
    ['Nassim', 'Patron, à vingt-quatre ans. Maman va pleurer.'],
  ] },
  { t: 'getCar', model: 'delivery', at: P.joliette, label: 'Votre camionnette', paint: 0x2c9ad6 },
  { t: 'drive', to: P.terrasses, label: 'Livraison : Les Terrasses du Port', time: 120 },
  { t: 'drive', to: P.stCharles, label: 'Livraison : gare Saint-Charles', time: 160 },
  { t: 'drive', to: P.castellane, label: 'Livraison : place Castellane', time: 200 },
  { t: 'say', lines: [['Nassim', 'Trois clients, trois sourires. Phocée Transports est née.']] },
  { t: 'rep', who: 'gaby', d: 10 }, { t: 'pay', amount: 700, label: 'Premières livraisons de Phocée Transports' },
] });

M({ id: 'm12_docks', title: '12. Les Docks', start: P.j4, steps: [
  { t: 'msg', from: 'Varenne', text: 'Un cargo suspect est à quai au J4. Si vous passez par là, une photo m\'aiderait. Discrètement.' },
  { t: 'photo', at: P.j4, label: 'Cargo suspect au J4' },
  { t: 'say', lines: [['Guetteur', 'Hé ! Toi ! Qu\'est-ce que tu photographies ?']] },
  { t: 'runner', label: 'Rattraper le guetteur avant qu\'il prévienne la bande', model: 'm_casual', from: P.mucem, time: 70 },
  { t: 'msg', from: 'Varenne', text: 'Reçu. Ça confirme ce que je pensais. Merci.' },
  { t: 'rep', who: 'police', d: 10 }, { t: 'pay', amount: 300, label: 'Indic (fictif)' },
] });

M({ id: 'm13_friche', title: '13. La Friche', start: P.phareNoir, steps: [
  { t: 'meet', who: 'Inès', model: 'f_formal', at: P.phareNoir, label: 'Inès a du travail pour Phocée Transports', lines: [
    ['Inès', 'J\'organise une soirée à la Friche la Belle de Mai. Il me faut le matériel son. Entier.'],
  ] },
  { t: 'getCar', model: 'van', at: P.phareNoir, label: 'Utilitaire chargé de matériel' },
  { t: 'drive', to: P.friche, label: 'Livrer à la Friche la Belle de Mai', careful: 200, time: 300, hint: 'Pas de choc : les enceintes valent une fortune' },
  { t: 'say', lines: [['Régisseur', 'Tout est nickel ! Dis à Inès que la balance son commence à 20 h.']] },
  { t: 'rep', who: 'ines', d: 10 }, { t: 'pay', amount: 600, label: 'Livraison pour Inès' },
] });

M({ id: 'm14_longchamp', title: '14. Le trésor de Longchamp', start: P.longchamp, steps: [
  { t: 'meet', who: 'Momo', model: 'm_casual2', at: P.longchamp, label: 'Momo a une piste', lines: [
    ['Momo', 'Les Goélands planquent des objets volés autour du palais Longchamp avant de les revendre. Trois cachettes.'],
    ['Momo', 'On rend tout aux propriétaires, hein. Je suis brocanteur, pas receleur.'],
  ] },
  { t: 'collect', label: 'Récupérer les objets volés', time: 240, items: [[P.longchamp, 'Sac sous un banc'], [P.observatoire, 'Boîte près de l\'Observatoire'], [P.cinqAv, 'Carton aux Cinq-Avenues']] },
  { t: 'say', lines: [['Momo', 'Une montre, un appareil photo, et… un dentier ? Les Goélands volent n\'importe quoi.']] },
  { t: 'rep', who: 'quartier', d: 10 }, { t: 'pay', amount: 250, label: 'Commission de Momo' },
] });

M({ id: 'm15_contrat', title: '15. Le contrat d\'Inès', start: P.phareNoir, steps: [
  { t: 'meet', who: 'Inès', model: 'f_formal', at: P.phareNoir, label: 'Chauffeur d\'Inès pour la soirée', car: true, lines: [
    ['Inès', 'Rendez-vous d\'affaires au pied de la tour CMA CGM. Conduisez comme si vous transportiez du cristal.'],
  ] },
  { t: 'drive', to: P.cmacgm, label: 'Conduire Inès à la tour CMA CGM', careful: 150, passenger: { name: 'Inès', model: 'f_formal', lines: [['Inès', 'Vous savez ce qui manque à cette ville, Nassim ? Des gens qui osent.']] } },
  { t: 'say', lines: [['Inès', 'L\'homme au costume gris qui sort maintenant : suivez-le. Je veux savoir qui il voit.']] },
  { t: 'tail', label: 'Suivre l\'homme d\'affaires', from: P.cmacgm, time: 70, model: 'suvLuxury' },
  { t: 'msg', from: 'Inès', text: 'Il a rencontré les Goélands ? Intéressant. Très intéressant.' },
  { t: 'rep', who: 'ines', d: 10 }, { t: 'pay', amount: 800, label: 'Contrat d\'Inès' },
] });

M({ id: 'm16_castellane', title: '16. Le défi de Castellane', start: P.castellane, steps: [
  { t: 'meet', who: 'Rico', model: 'm_suit', at: P.castellane, label: 'Le vieux rival de Gaby', car: true, lines: [
    ['Rico', 'Alors c\'est toi le protégé de Gabriel ? Il me doit une revanche depuis 1998. Tu courras pour lui.'],
  ] },
  { t: 'race', label: 'Castellane – Prado – Rond-point', rival: 'Rico', pts: [P.castellane, P.velodrome, P.sainteMarguerite, P.castellane], par: 200 },
  { t: 'say', lines: [['Rico', 'Tss… Dis à Gabriel qu\'il a bien choisi.']] },
  { t: 'rep', who: 'gaby', d: 15 }, { t: 'pay', amount: 1000, label: 'Pari gagné contre Rico' },
] });

M({ id: 'm17_tempete', title: '17. Nuit d\'orage', start: P.cantine, steps: [
  { t: 'weather', w: 'orage' },
  { t: 'msg', from: 'Maman', text: 'Nassim, le frigo de la cantine a lâché avec l\'orage. Les médicaments de Mme Haddad doivent rester au froid !' },
  { t: 'go', at: P.cantine, label: 'Aller à la cantine', car: true },
  { t: 'drive', to: P.timone, label: 'Porter la glacière au service de garde (Timone)', time: 260, careful: 300 },
  { t: 'drive', to: P.cantine, label: 'Rentrer à la cantine' },
  { t: 'say', lines: [['Maman', 'Tu sais ce que dit Mme Haddad ? « Votre fils, c\'est un ange avec un pied de plomb. »']] },
  { t: 'weather', w: 'nuageux' }, { t: 'rep', who: 'quartier', d: 10 },
] });

M({ id: 'm18_temoin', title: '18. Le témoin de Saint-Charles', start: P.stCharles, steps: [
  { t: 'msg', from: 'Varenne', text: 'Un témoin arrive par le train de 18 h à Saint-Charles. Les Goélands le cherchent. Amenez-le à l\'hôtel de police.' },
  { t: 'meet', who: 'Témoin', model: 'm_casual', at: P.stCharles, label: 'Récupérer le témoin à Saint-Charles', car: true, lines: [['Témoin', 'C\'est vous, Rinaldi ? Démarrez. Vite.']] },
  { t: 'drive', to: P.hotelPolice, label: 'Hôtel de police (fictif)', time: 150, passenger: { name: 'Témoin', model: 'm_casual', lines: [['Témoin', 'Une voiture noire nous suit, je crois…']] } },
  { t: 'say', lines: [['Varenne', 'Merci. Il est en sécurité. Vous, en revanche, faites attention à vous.']] },
  { t: 'rep', who: 'police', d: 15 }, { t: 'pay', amount: 500, label: 'Escorte du témoin' },
] });

M({ id: 'm19_garage', title: '19. Le garage brûle', start: P.garage, steps: [
  { t: 'msg', from: 'Tonton Gaby', text: 'NASSIM. Les Goélands sont au garage. Ils cassent tout !' },
  { t: 'fight', at: P.garage, label: 'Défendre le garage de Gaby', n: 4 },
  { t: 'say', lines: [['Tonton Gaby', 'Le dernier s\'enfuit en voiture ! Rattrape-le !']] },
  { t: 'chase', label: 'Rattraper le dernier Goéland', from: P.coursJulien, speed: 14, time: 150 },
  { t: 'meet', who: 'Tonton Gaby', model: 'm_worker', at: P.garage, label: 'Retour au garage', lines: [
    ['Tonton Gaby', 'Le pont élévateur est mort. L\'assurance ne paiera pas avant des mois…'],
    ['Nassim', 'On trouvera, Gaby. On trouve toujours.'],
  ] },
  { t: 'rep', who: 'gaby', d: 15 },
] });

M({ id: 'm20_dettes', title: '20. L\'offre d\'Inès', start: P.phareNoir, steps: [
  { t: 'meet', who: 'Inès', model: 'f_formal', at: P.phareNoir, label: 'Inès vous convoque', lines: [
    ['Inès', 'J\'ai appris pour le garage. Je peux payer les réparations. Tout de suite.'],
    ['Inès', 'En échange, ramassez la recette de mes trois établissements ce soir. Rien d\'illégal : juste de l\'argent liquide et des gens qui ont peur des Goélands.'],
  ] },
  { t: 'collect', label: 'Récupérer les recettes d\'Inès', time: 300, items: [[P.coursJulien, 'Bar du Cours Julien'], [P.riveNeuve, 'Restaurant de Rive-Neuve'], [P.corderie, 'Salle de la Corderie']] },
  { t: 'go', at: P.phareNoir, label: 'Rapporter les recettes au Phare Noir' },
  { t: 'say', lines: [['Inès', 'Le compte est bon. Pour le garage, c\'est réglé. Réfléchissez à la suite, Nassim.']] },
  { t: 'rep', who: 'ines', d: 15 }, { t: 'pay', amount: 1500, label: 'Commission d\'Inès' },
] });

M({ id: 'm21_arenc', title: '21. L\'entrepôt d\'Arenc', start: P.arenc, steps: [
  { t: 'msg', from: 'Varenne', text: 'Il me faut une preuve que les Goélands stockent le butin du racket à Arenc. Je ne peux pas entrer sans mandat. Vous, si.' },
  { t: 'tail', label: 'Suivre la camionnette jusqu\'à l\'entrepôt', from: P.joliette, time: 60, model: 'van' },
  { t: 'fight', at: P.entrepot, label: 'Neutraliser les gardes de l\'entrepôt', n: 3 },
  { t: 'photo', at: P.entrepot, label: 'Les registres du racket' },
  { t: 'escape', level: 1 },
  { t: 'msg', from: 'Varenne', text: 'Les photos sont parfaites. Je ne vous ai jamais vu là-bas, bien sûr.' },
  { t: 'rep', who: 'police', d: 10 },
] });

M({ id: 'm22_choix', title: '22. Le carrefour', start: P.ndg, steps: [
  { t: 'meet', who: 'Tonton Gaby', model: 'm_worker', at: P.ndg, label: 'Gaby vous attend au pied de Notre-Dame de la Garde', lines: [
    ['Tonton Gaby', 'Inès t\'a payé le garage. Je sais. Je ne suis pas idiot.'],
    ['Tonton Gaby', 'Cette femme ne donne rien gratuitement. Si tu travailles pour elle, tu finiras par lui appartenir.'],
    ['Nassim', 'Elle m\'a aidé quand personne d\'autre ne pouvait.'],
    ['Tonton Gaby', 'Alors choisis, fiston. Le garage avec moi et Yanis, honnête et lent… ou la nuit avec elle.'],
  ] },
  { t: 'choice', key: 'c1', title: 'Choix 1 — À qui confiez-vous votre avenir ?', options: [['gaby', 'Rester avec Gaby : relancer le garage et Phocée Transports, honnêtement.'], ['ines', 'Devenir le bras droit d\'Inès : l\'argent, le pouvoir, la nuit marseillaise.']] },
  { t: 'if', key: 'c1', is: 'gaby', then: [
    { t: 'say', lines: [['Tonton Gaby', 'Je savais que t\'étais un bon petit. On va le faire, ce garage.']] }, { t: 'rep', who: 'gaby', d: 25 }, { t: 'rep', who: 'ines', d: -20 },
    { t: 'msg', from: 'Inès', text: 'Dommage. Les gens qui choisissent la sécurité finissent rarement en haut de la colline.' },
  ], else: [
    { t: 'say', lines: [['Tonton Gaby', 'Alors va. Mais la porte du garage restera ouverte. Pour toi, toujours.']] }, { t: 'rep', who: 'ines', d: 25 }, { t: 'rep', who: 'gaby', d: -20 },
    { t: 'msg', from: 'Inès', text: 'Bienvenue dans la famille, Nassim. Demain, on change d\'échelle.' },
  ] },
  { t: 'banner', title: 'Fin de l\'acte II', sub: 'L\'ascension' },
] });

// ================================================================ ACTE III — LA TEMPÊTE (23–32)
M({ id: 'm23_corniche', title: '23. La Corniche', start: P.catalans, steps: [
  { t: 'banner', title: 'Acte III', sub: 'La tempête' },
  { t: 'weather', w: 'mistral' },
  { t: 'if', key: 'c1', is: 'gaby', then: [
    { t: 'say', lines: [['Tonton Gaby', 'L\'épave de l\'Estaque est prête. Une course sur la Corniche pour la tester ?']] },
    { t: 'race', label: 'Corniche Kennedy', rival: 'Le chrono de Gaby en 1998', pts: [P.catalans, P.auffes, P.malmousque, P.prado], par: 190, car: 'sedanSports' },
  ], else: [
    { t: 'say', lines: [['Inès', 'Un concurrent prétend que ses pilotes sont meilleurs que les miens. Prouvez-lui le contraire sur la Corniche.']] },
    { t: 'race', label: 'Corniche Kennedy', rival: 'Le pilote du concurrent', pts: [P.catalans, P.auffes, P.malmousque, P.prado], par: 185, car: 'race' },
  ] },
  { t: 'weather', w: 'soleil' }, { t: 'pay', amount: 800, label: 'Course de la Corniche' },
] });

M({ id: 'm24_auffes', title: '24. Le Vallon des Auffes', start: P.auffes, steps: [
  { t: 'meet', who: 'Titin', model: 'm_beach', at: P.auffes, label: 'Le cousin pêcheur de Momo', lines: [
    ['Titin', 'Les Goélands passent la nuit en mer avec un semi-rigide. Ils déposent quelque chose au large de Malmousque.'],
    ['Titin', 'Prends mon pointu. Il est lent, mais personne ne se méfie d\'un pointu.'],
  ] },
  { t: 'boat', kind: 'pointu', from: P.auffes, to: P.malmousque, label: 'Naviguer jusqu\'au large de Malmousque' },
  { t: 'photo', at: P.malmousque, label: 'Bouée de dépôt des Goélands' },
  { t: 'boat', to: P.auffes, label: 'Ramener le pointu au Vallon des Auffes' },
  { t: 'say', lines: [['Titin', 'Une bouée pleine de cartouches de cigarettes ? Ces minots ont tous les vices.']] },
  { t: 'rep', who: 'quartier', d: 10 }, { t: 'pay', amount: 300, label: 'Coup de main à Titin' },
] });

M({ id: 'm25_prado', title: '25. Le Prado', start: P.prado, steps: [
  { t: 'msg', from: 'Varenne', text: 'Le chef des Goélands, « le Cormoran », déjeune aux plages du Prado. Suivez-le jusqu\'à sa planque.' },
  { t: 'tail', label: 'Suivre le Cormoran', from: P.prado, time: 90, model: 'suvLuxury' },
  { t: 'go', at: P.pointeRouge, label: 'Planque du Cormoran : port de la Pointe-Rouge', car: true },
  { t: 'photo', at: P.pointeRouge, label: 'Le bateau du Cormoran' },
  { t: 'rep', who: 'police', d: 10 }, { t: 'pay', amount: 400, label: 'Renseignement' },
] });

M({ id: 'm26_pointerouge', title: '26. Pointe-Rouge', start: P.pointeRouge, steps: [
  { t: 'msg', from: 'Momo', text: 'Titin s\'est fait prendre son pointu par les Goélands à la Pointe-Rouge ! Ils le gardent sur le ponton.' },
  { t: 'fight', at: P.pointeRouge, label: 'Libérer le ponton', n: 4 },
  { t: 'boat', kind: 'pointu', from: P.pointeRouge, to: P.goudes, label: 'Mettre le pointu à l\'abri aux Goudes' },
  { t: 'say', lines: [['Titin', 'Tu m\'as rendu mon bateau. À Marseille, ça vaut plus qu\'une médaille.']] },
  { t: 'rep', who: 'quartier', d: 15 },
] });

M({ id: 'm27_goudes', title: '27. Les Goudes', start: P.goudes, steps: [
  { t: 'meet', who: 'Contact', model: 'm_worker', at: P.goudes, label: 'Un contact attend au port des Goudes', lines: [
    ['Contact', 'Les Goélands ont caché trois caisses dans les rochers entre les Goudes et Callelongue. Le butin du racket.'],
  ] },
  { t: 'collect', label: 'Trouver les caisses', time: 300, items: [[P.goudes, 'Caisse derrière le cabanon'], [[5.3490, 43.2125], 'Caisse sous les rochers'], [P.callelongue, 'Caisse au bout de la route']] },
  { t: 'if', key: 'c1', is: 'gaby', then: [{ t: 'msg', from: 'Varenne', text: 'Déposez les caisses chez Gaby, je passerai les récupérer officiellement.' }, { t: 'rep', who: 'police', d: 10 }],
    else: [{ t: 'msg', from: 'Inès', text: 'Ces caisses valent une fortune. Gardez-les. Les commerçants n\'en sauront rien.' }, { t: 'rep', who: 'ines', d: 10 }, { t: 'pay', amount: 2000, label: 'Part du butin (Inès)' }] },
] });

M({ id: 'm28_timone', title: '28. Maman', start: P.cantine, steps: [
  { t: 'weather', w: 'pluie' },
  { t: 'msg', from: 'Yanis', text: 'Nassim… ta mère a fait un malaise à la cantine. Elle va bien, mais il faut l\'emmener à la Timone. VIENS.' },
  { t: 'go', at: P.cantine, label: 'Aller à la cantine', car: true, time: 240 },
  { t: 'drive', to: P.timone, label: 'Conduire Maman à l\'hôpital de la Timone', careful: 200, time: 300, passenger: { name: 'Maman', model: 'f_formal', lines: [['Maman', 'Arrête de faire cette tête. C\'est juste la fatigue… et la chaleur des fourneaux.']] } },
  { t: 'say', lines: [['Médecin', 'Rien de grave. Du repos, beaucoup de repos.'], ['Maman', 'Tu entends, Nassim ? Repos. Toi aussi, d\'ailleurs.']] },
  { t: 'weather', w: 'nuageux' },
] });

M({ id: 'm29_trahison', title: '29. La trahison', start: P.panier, steps: [
  { t: 'if', key: 'c1', is: 'gaby', then: [
    { t: 'msg', from: 'Momo', text: 'C\'est Inès qui a donné l\'adresse du garage aux Goélands, l\'autre fois. Je l\'ai entendue au téléphone. Sa voiture part du Phare Noir.' },
    { t: 'chase', label: 'Rattraper la voiture d\'Inès', from: P.phareNoir, speed: 15, time: 170, model: 'suvLuxury' },
    { t: 'meet', who: 'Inès', model: 'f_formal', at: P.pharo, label: 'Confronter Inès', lines: [
      ['Inès', 'Vous croyez que les Goélands seraient tombés sans un peu d\'aide de l\'intérieur ? Je voulais le port. Pas vous blesser.'],
      ['Nassim', 'Tu as fait casser le garage de Gaby.'],
      ['Inès', 'Et je l\'ai payé. Nous sommes quittes, Nassim.'],
    ] }, { t: 'rep', who: 'ines', d: -25 },
  ], else: [
    { t: 'msg', from: 'Inès', text: 'Yanis parle à la commandante Varenne. Il va tout lui raconter sur nous. Trouvez-le.' },
    { t: 'tail', label: 'Suivre la voiture de Yanis', from: P.coursJulien, time: 70, model: 'hatchbackSports' },
    { t: 'meet', who: 'Yanis', model: 'm_casual2', at: P.prefecture, label: 'Confronter Yanis', lines: [
      ['Yanis', 'Oui, je lui parle ! Parce que tu deviens quelqu\'un que je ne reconnais pas, frère !'],
      ['Nassim', 'Tu m\'as trahi.'],
      ['Yanis', 'Non. J\'essaie de te sauver. Nuance.'],
    ] }, { t: 'rep', who: 'quartier', d: -10 },
  ] },
] });

M({ id: 'm30_frioul', title: '30. Course vers le Frioul', start: P.quaiPort, steps: [
  { t: 'msg', from: 'Titin', text: 'Le Cormoran file vers le Frioul en semi-rigide avec la caisse principale ! Mon autre bateau t\'attend au Vieux-Port.' },
  { t: 'boat', kind: 'semirigide', from: P.quaiPort, to: P.frioul, label: 'Rattraper le Cormoran au port du Frioul', time: 240 },
  { t: 'fight', at: P.frioul, label: 'Affronter l\'équipage du Cormoran', n: 3 },
  { t: 'say', lines: [['Nassim', 'La caisse est là. Le Cormoran, lui, a filé vers le château d\'If…']] },
  { t: 'pay', amount: 600, label: 'Caisse récupérée' },
] });

M({ id: 'm31_if', title: '31. Le château d\'If', start: P.frioul, steps: [
  { t: 'boat', kind: 'semirigide', from: P.frioul, to: P.chateauIf, label: 'Aborder l\'île d\'If' },
  { t: 'meet', who: 'Le Cormoran', model: 'm_suit', at: P.chateauIf, label: 'Le Cormoran vous attend devant le château', lines: [
    ['Le Cormoran', 'Rinaldi. Le petit chauffeur du Panier. Tu sais combien de prisonniers sont restés ici ? Beaucoup.'],
    ['Nassim', 'Edmond Dantès en est sorti, lui.'],
    ['Le Cormoran', 'Dans un roman. Écoute : je te donne la moitié du port. Tu deviens le roi de la ville. Ou tu m\'oublies, et moi je t\'oublie.'],
  ] },
  { t: 'photo', at: P.chateauIf, label: 'Le Cormoran, preuve de la rencontre' },
] });

M({ id: 'm32_choix2', title: '32. Le second choix', start: P.mucem, steps: [
  { t: 'meet', who: 'Commandante Varenne', model: 'f_suit', at: P.mucem, label: 'Varenne vous attend sur la passerelle du MuCEM', lines: [
    ['Varenne', 'Avec vos photos, je peux arrêter le Cormoran et toute sa bande. Mais il faudra témoigner. Publiquement.'],
    ['Nassim', 'Et si je règle ça moi-même ?'],
    ['Varenne', 'Alors vous deviendrez ce que vous combattez. Ou vous partez, loin. Certains le font.'],
  ] },
  { t: 'choice', key: 'c2', title: 'Choix 2 — Comment en finir avec les Goélands ?', options: [
    ['police', 'Tout donner à Varenne et témoigner : la justice, à visage découvert.'],
    ['seul', 'Régler ça soi-même, à la marseillaise, sans la police.'],
    ['large', 'Tout quitter : les Goélands, Inès, la ville. Prendre le large.'],
  ] },
  { t: 'if', key: 'c2', is: 'police', then: [{ t: 'rep', who: 'police', d: 30 }, { t: 'say', lines: [['Varenne', 'Merci. La ville ne vous le dira pas, mais moi si.']] }] },
  { t: 'if', key: 'c2', is: 'seul', then: [{ t: 'rep', who: 'police', d: -20 }, { t: 'say', lines: [['Varenne', 'Je n\'ai rien entendu. Et la prochaine fois, je ne pourrai plus fermer les yeux.']] }] },
  { t: 'if', key: 'c2', is: 'large', then: [{ t: 'say', lines: [['Varenne', 'Je comprends. Prenez soin de vous, Nassim.']] }] },
  { t: 'banner', title: 'Fin de l\'acte III', sub: 'La tempête' },
] });

// ================================================================ ACTE IV — LA CITÉ (33–39)
M({ id: 'm33_estaque', title: '33. L\'Estaque', start: P.estaque, steps: [
  { t: 'banner', title: 'Acte IV', sub: 'La Cité' },
  { t: 'msg', from: 'Momo', text: 'Le lieutenant du Cormoran se cache à l\'Estaque. Il mange des panisses tous les midis sur le port.' },
  { t: 'go', at: P.estaque, label: 'Port de l\'Estaque', car: true },
  { t: 'runner', label: 'Rattraper le lieutenant', model: 'm_punk', from: P.estaque, time: 80 },
  { t: 'if', key: 'c2', is: 'police', then: [{ t: 'say', lines: [['Nassim', 'Varenne arrive. Tu lui raconteras tout, à elle.']] }, { t: 'rep', who: 'police', d: 10 }],
    else: [{ t: 'say', lines: [['Nassim', 'Dis au Cormoran que c\'est fini. Et disparais.']] }] },
] });

M({ id: 'm34_gombert', title: '34. Château-Gombert', start: P.gombert, steps: [
  { t: 'meet', who: 'Lulu', model: 'f_worker', at: P.gombert, label: 'L\'ancienne copilote de Gaby, à Château-Gombert', car: true, lines: [
    ['Lulu', 'Gaby m\'a dit que tu allais en avoir besoin. Elle est préparée pour les collines et pour la ville.'],
  ] },
  { t: 'getCar', model: 'hatchbackSports', at: P.gombert, label: 'La voiture préparée de Lulu', paint: 0x1e3a8a },
  { t: 'race', label: 'Descente des collines', rival: 'Lulu en 1996', pts: [P.gombert, P.stBarnabe, P.cinqAv, P.reformes], par: 260 },
  { t: 'rep', who: 'gaby', d: 10 }, { t: 'pay', amount: 500, label: 'Essai réussi' },
] });

M({ id: 'm35_valentine', title: '35. Le convoi de la Valentine', start: P.valentine, steps: [
  { t: 'msg', from: 'Varenne', text: 'Le Cormoran déplace son argent par la route, depuis la zone de la Valentine. Un seul véhicule. Arrêtez-le.' },
  { t: 'go', at: P.valentine, label: 'La Valentine', car: true },
  { t: 'chase', label: 'Immobiliser le convoi', from: P.valentine, speed: 16, time: 200, model: 'van' },
  { t: 'if', key: 'c2', is: 'seul', then: [{ t: 'pay', amount: 3000, label: 'Butin du convoi' }, { t: 'escape', level: 2 }], else: [{ t: 'say', lines: [['Varenne', 'Belle prise. Le Cormoran est aux abois.']] }] },
] });

M({ id: 'm36_retour', title: '36. Maman rentre', start: P.timone, steps: [
  { t: 'meet', who: 'Maman', model: 'f_formal', at: P.timone, label: 'Maman sort de l\'hôpital', car: true, lines: [['Maman', 'Ramène-moi au Panier. Et passe par la Corniche, je veux voir la mer.']] },
  { t: 'drive', to: P.kennedy, label: 'Par la Corniche Kennedy', careful: 150, passenger: { name: 'Maman', model: 'f_formal', lines: [['Maman', 'Ton père et moi, on venait ici le dimanche. Il disait que la mer lave tout.']] } },
  { t: 'drive', to: P.panier, label: 'Ramener Maman au Panier', careful: 150 },
  { t: 'ifRep', who: 'quartier', min: 40, then: [{ t: 'say', lines: [['Maman', 'Tout le quartier me parle de toi. En bien. Je suis fière, mon fils.']] }], else: [{ t: 'say', lines: [['Maman', 'Les voisins disent des choses sur toi… Fais attention à qui tu deviens.']] }] },
] });

M({ id: 'm37_piege', title: '37. Le piège', start: P.arenc, steps: [
  { t: 'msg', from: 'Le Cormoran', text: 'Dernière chance, Rinaldi. Viens seul à l\'entrepôt. On discute.' },
  { t: 'fight', at: P.entrepot, label: 'C\'était un piège : 5 Goélands', n: 5 },
  { t: 'escape', level: 2 },
  { t: 'msg', from: 'Yanis', text: 'J\'ai entendu ce qui s\'est passé à Arenc. Quoi qu\'il arrive, je suis là. Rendez-vous à la Bonne Mère.' },
] });

M({ id: 'm38_bonnemere', title: '38. Sous la Bonne Mère', start: P.ndg, steps: [
  { t: 'meet', who: 'Yanis', model: 'm_casual2', at: P.ndg, label: 'Retrouver Yanis sur le parvis de Notre-Dame de la Garde', lines: [
    ['Yanis', 'Regarde-la, la ville. D\'ici on dirait qu\'elle ne se bat jamais.'],
    ['Nassim', 'Elle se bat tout le temps. C\'est pour ça qu\'on l\'aime.'],
  ] },
  { t: 'if', key: 'c1', is: 'gaby', then: [{ t: 'say', lines: [['Yanis', 'Gaby a repeint l\'enseigne : « Garage Mercadier & Rinaldi ». Il fait semblant que c\'est rien, mais il pleure en cachette.']] }],
    else: [{ t: 'say', lines: [['Yanis', 'Inès t\'attend pour la grande soirée. Moi je ne viendrai pas. Mais je serai là après, si tu veux.']] }] },
  { t: 'photo', at: P.ndg, label: 'Marseille depuis la Bonne Mère' },
] });

M({ id: 'm39_veille', title: '39. La veille', start: P.panier, steps: [
  { t: 'msg', from: 'Momo', text: 'Demain, tout se joue. Passe voir les amis, ça porte chance.' },
  { t: 'collect', label: 'Rendre visite à ceux qui comptent', items: [[P.cantine, 'Maman à la cantine'], [P.garage, 'Gaby au garage'], [P.coursJulien, 'Yanis au Cours Julien'], [P.lenche, 'Momo place de Lenche']] },
  { t: 'say', lines: [['Nassim', 'Demain, la ville choisira avec moi.']] },
] });

// ================================================================ FINALES (40)
const notLarge = (c2: string | undefined) => c2 !== 'large';
M({ id: 'm40_bonnemere', title: '40. La Bonne Mère', start: P.velodrome, when: (s) => notLarge(s.choices.c2) && !(s.choices.c1 === 'ines' && s.choices.c2 === 'seul'), steps: [
  { t: 'hour', from: 20, to: 23, label: 'Soir de match au Vélodrome' },
  { t: 'msg', from: 'Varenne', text: 'Le Cormoran tente de fuir la ville en profitant de la foule du match. Il sort par le boulevard Michelet.' },
  { t: 'go', at: P.velodrome, label: 'Le Vélodrome', car: true },
  { t: 'chase', label: 'Arrêter le Cormoran', from: P.velodrome, speed: 16, time: 200, model: 'suvLuxury' },
  { t: 'fight', at: P.sainteMarguerite, label: 'Le Cormoran et ses gardes du corps', n: 3 },
  { t: 'say', lines: [['Varenne', 'Le Cormoran est menotté. Les Goélands, c\'est fini.'], ['Nassim', 'Le port est aux pêcheurs. Comme avant.']] },
  { t: 'ending', id: 'bonnemere', title: 'La Bonne Mère', text: [
    'Le Cormoran a été jugé, les Goélands dispersés. Les pêcheurs du quai des Belges vendent de nouveau leur poisson en paix.',
    'Le « Garage Mercadier & Rinaldi » a rouvert au Cours Julien. Yanis y fait les livraisons, Maman y apporte des panisses le vendredi.',
    'Nassim n\'est pas devenu riche. Il est devenu quelqu\'un sur qui la ville peut compter.',
  ] },
  { t: 'pay', amount: 10000, label: 'Fin de l\'histoire : nouveau départ' },
] });

M({ id: 'm40_pharenoir', title: '40. Le Phare Noir', start: P.quaiPort, when: (s) => s.choices.c1 === 'ines' && s.choices.c2 === 'seul', steps: [
  { t: 'hour', from: 21, to: 24, label: 'Soir de feu d\'artifice sur le Vieux-Port' },
  { t: 'meet', who: 'Inès', model: 'f_formal', at: P.quaiPort, label: 'Inès vous attend sur le quai du Port', lines: [['Inès', 'Ce soir, pendant le feu d\'artifice, le Cormoran signe la cession du port. Ou il tombe. À vous de voir.']] },
  { t: 'tail', label: 'Suivre la voiture du Cormoran', from: P.belges, time: 60, model: 'suvLuxury' },
  { t: 'fight', at: P.fortSJ, label: 'Les derniers fidèles du Cormoran', n: 4 },
  { t: 'say', lines: [['Inès', 'Le port est à nous. La nuit aussi.'], ['Nassim', 'Et le reste ?'], ['Inès', 'Le reste suivra.']] },
  { t: 'ending', id: 'pharenoir', title: 'Le Phare Noir', text: [
    'Les Goélands ont disparu, remplacés par d\'autres, mieux habillés. Le Phare Noir est devenu le club le plus couru de la ville.',
    'Nassim roule désormais dans une voiture que Gaby n\'a jamais réparée. Yanis ne répond plus à ses messages. Maman prie pour lui à la Bonne Mère.',
    'Il règne sur la nuit marseillaise. Mais la nuit, à Marseille, finit toujours par se lever.',
  ] },
  { t: 'pay', amount: 50000, label: 'Fin de l\'histoire : l\'empire de la nuit' },
] });

M({ id: 'm40_large', title: '40. Le large', start: P.quaiPort, when: (s) => s.choices.c2 === 'large', steps: [
  { t: 'hour', from: 6, to: 9, label: 'Au lever du soleil' },
  { t: 'meet', who: 'Titin', model: 'm_beach', at: P.quaiPort, label: 'Titin vous a préparé son pointu', lines: [['Titin', 'Le plein est fait. Tu sais où tu vas ?'], ['Nassim', 'Au Frioul. Après… on verra.']] },
  { t: 'boat', kind: 'pointu', from: P.quaiPort, to: P.frioul, label: 'Une dernière traversée vers le Frioul' },
  { t: 'ending', id: 'large', title: 'Le large', text: [
    'Au lever du soleil, un pointu blanc a quitté le Vieux-Port. La Bonne Mère brillait sur la colline, et la ville dormait encore.',
    'Varenne a arrêté les Goélands sans lui. Inès a pris le port sans lui. Gaby a gardé une place à l\'atelier, au cas où.',
    'On raconte qu\'on le voit parfois aux Goudes, réparant des bateaux, une radio posée sur le ponton.',
  ] },
] });

// chaînage : chaque mission principale suit la précédente (les trois finales suivent la 39)
export const MAIN_STORY: StoryDef[] = defs.map((d, i) => {
  const prev = i === 0 ? 'm3_goelands' : d.id.startsWith('m40') ? 'm39_veille' : defs[i - 1].id;
  return { ...d, kind: 'histoire', requires: d.requires ?? [prev], arc: d.id.startsWith('m40') ? 'Finale' : undefined } as StoryDef;
});
export type { Step };
