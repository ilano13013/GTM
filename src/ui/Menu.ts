// Menus : écran de lancement, menu principal (panorama rendu en direct par le moteur), paramètres,
// commandes, crédits et licences, pause. Identité visuelle originale.
import type { Settings, QualityChoice } from '../core/Settings';

export interface MenuActions {
  continueStory?: () => void;
  newStory: () => void;
  freeMode: () => void;
}

const LOGO = `<div class="logo"><span class="g">G</span><span class="t">T</span><span class="m">M</span></div>`;

export const CONTROLS: [string, string][] = [
  ['Z/W Q/A S D ou flèches', 'Se déplacer / conduire'], ['Souris', 'Caméra'], ['Maj', 'Sprint'], ['Espace', 'Sauter / escalader · frein à main'],
  ['C / Ctrl', 'S\'accroupir'], ['F', 'Monter / descendre d\'un véhicule (vol arcade)'], ['E', 'Interagir / parler / prendre le bus'],
  ['Clic gauche', 'Frapper / tirer'], ['Clic droit', 'Parer (mains nues) / viser'], ['Alt', 'Esquive (roulade)'], ['R', 'Recharger'], ['Tab', 'Changer d\'arme'],
  ['V', 'Caméra 1re / 3e personne (habitacle en véhicule)'], ['H', 'Klaxon'], ['L', 'Phares'], [', / .', 'Clignotants'], ['N', 'Radio suivante'],
  ['B', 'Regarder derrière (véhicule)'], ['P', 'Téléphone'], ['M', 'Carte'], ['Échap', 'Pause'],
  ['Manette', 'Stick G : déplacement · Stick D : caméra · RT/LT : accélérer/freiner · A : sauter · B : esquive · X : frapper · Y : véhicule · LB : téléphone · RB : frein à main · Select : carte · Start : pause'],
];

export class Menu {
  root: HTMLDivElement;
  /** nom de la puce graphique détectée (affiché dans les paramètres) */
  gpuName = '';

  constructor(parent: HTMLElement, private settings: Settings) {
    this.root = document.createElement('div');
    this.root.className = 'menu';
    parent.appendChild(this.root);
  }

  clear(): void { this.root.innerHTML = ''; this.root.className = 'menu'; }

  splash(onContinue: () => void): void {
    this.root.className = 'menu splash';
    this.root.innerHTML = `<div class="splash-inner">${LOGO}<h1>Grand Theft Marseille</h1><p class="tag">Une ville. Mille histoires. Ta destinée.</p><p class="press">Cliquez ou appuyez sur une touche</p>
      <p class="legal">Jeu de fiction. Personnages, marques, organisations et intrigues fictifs. Géographie : IGN (Etalab 2.0). Transports : GTFS RTM.</p></div>`;
    const go = () => { window.removeEventListener('keydown', go); this.root.removeEventListener('click', go); onContinue(); };
    window.addEventListener('keydown', go);
    this.root.addEventListener('click', go);
  }

  loading(label: string, p: number): void {
    this.root.className = 'menu loading-screen';
    if (!this.root.querySelector('.ls')) {
      this.root.innerHTML = `<div class="ls">${LOGO}<div class="bar"><i></i></div><p class="lbl"></p><p class="tip"></p></div>`;
      const tips = [
        'Toutes les rues, bâtiments et dénivelés viennent des données de l\'IGN : la Marseille du jeu est à l\'échelle 1:1.',
        'Les bus, trams, métros et le ferry-boat suivent les horaires officiels RTM du jour de référence.',
        'Les sens uniques sont ceux de la BD TOPO : le GPS en tient compte.',
        'Le mistral fait tanguer les arbres et creuse la mer. Attention en scooter… quand il y en aura.',
        'Le téléphone (P) donne les prochains passages des transports à moins de 300 m.',
        'Photographiez les monuments avec le téléphone pour compléter votre Carnet de Marseille.',
      ];
      this.root.querySelector('.tip')!.textContent = tips[Math.floor(Math.random() * tips.length)];
    }
    (this.root.querySelector('.bar i') as HTMLElement).style.width = `${Math.round(p * 100)}%`;
    this.root.querySelector('.lbl')!.textContent = label;
  }

  main(a: MenuActions, info: string): void {
    this.root.className = 'menu main';
    this.root.innerHTML = `<div class="main-side">${LOGO}<h2>Grand Theft Marseille</h2>
      <nav>
        ${a.continueStory ? '<button data-a="continue" class="primary">Continuer l\'histoire</button>' : ''}
        <button data-a="new" class="${a.continueStory ? '' : 'primary'}">Mode histoire — La Cité Phocéenne</button>
        <button data-a="free">Mode libre</button>
        <button data-a="settings">Paramètres</button>
        <button data-a="controls">Commandes</button>
        <button data-a="credits">Crédits, données et licences</button>
      </nav>
      <p class="info">${info}</p>
      <p class="online">GTM Online : prévu pour une phase ultérieure (non disponible).</p></div>`;
    this.root.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.a;
      if (k === 'continue') a.continueStory?.();
      if (k === 'new') a.newStory();
      if (k === 'free') a.freeMode();
      if (k === 'settings') this.settingsPanel(() => this.main(a, info));
      if (k === 'controls') this.controlsPanel(() => this.main(a, info));
      if (k === 'credits') this.creditsPanel(() => this.main(a, info));
    }));
  }

  settingsPanel(back: () => void): void {
    const s = this.settings.data;
    this.root.className = 'menu panel-wrap';
    const q: [QualityChoice, string][] = [['auto', 'Automatique (recommandé)'], ['economie', 'Économie — PC sans carte graphique'], ['faible', 'Faible'], ['moyen', 'Moyen'], ['eleve', 'Élevé'], ['ultra', 'Ultra']];
    this.root.innerHTML = `<div class="panel"><h2>Paramètres</h2>
      <label>Qualité graphique <select data-k="quality">${q.map(([v, l]) => `<option value="${v}" ${s.quality === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Sensibilité de la souris <input type="range" min="0.2" max="3" step="0.1" data-k="mouseSensitivity" value="${s.mouseSensitivity}"></label>
      <label>Inverser l'axe vertical <input type="checkbox" data-k="invertY" ${s.invertY ? 'checked' : ''}></label>
      <label>Champ de vision <input type="range" min="50" max="90" step="1" data-k="fov" value="${s.fov}"></label>
      <label>Volume général <input type="range" min="0" max="1" step="0.05" data-k="masterVolume" value="${s.masterVolume}"></label>
      <label>Volume de la radio <input type="range" min="0" max="1" step="0.05" data-k="musicVolume" value="${s.musicVolume}"></label>
      <label>Sous-titres <input type="checkbox" data-k="subtitles" ${s.subtitles ? 'checked' : ''}></label>
      <label>Afficher les images/s <input type="checkbox" data-k="showFps" ${s.showFps ? 'checked' : ''}></label>
      <label>Vitesse du temps (minutes de jeu / seconde) <input type="range" min="0.1" max="4" step="0.1" data-k="timeScale" value="${s.timeScale}"></label>
      <p class="note">« Automatique » détecte votre carte graphique puis ajuste en continu la résolution et le niveau de détail pour rester fluide (objectif : au moins 30 images/s). « Économie » convient aux PC sans carte graphique dédiée (puce Intel, AMD intégrée).${this.gpuName ? ` Carte détectée : ${this.gpuName}.` : ''}</p>
      <button class="back">Retour</button></div>`;
    this.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.k as keyof typeof s;
      const v = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el instanceof HTMLInputElement && el.type === 'range' ? Number(el.value) : el.value;
      this.settings.update({ [k]: v } as Partial<typeof s>);
    }));
    this.root.querySelector('.back')!.addEventListener('click', back);
  }

  controlsPanel(back: () => void): void {
    this.root.className = 'menu panel-wrap';
    this.root.innerHTML = `<div class="panel"><h2>Commandes</h2><table>${CONTROLS.map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table><button class="back">Retour</button></div>`;
    this.root.querySelector('.back')!.addEventListener('click', back);
  }

  creditsPanel(back: () => void): void {
    this.root.className = 'menu panel-wrap';
    this.root.innerHTML = `<div class="panel credits"><h2>Crédits, données et licences</h2>
      <h3>Données géographiques</h3>
      <p>IGN — BD TOPO® V3 (bâtiments, hauteurs, routes, sens de circulation, voies ferrées, végétation, toponymes) et RGE ALTI® (relief, 2 m). Licence Ouverte Etalab 2.0. Service WFS/WMS de la Géoplateforme (data.geopf.fr).</p>
      <h3>Transports</h3>
      <p>GTFS RTM (Régie des Transports Métropolitains), jeu de données de la Métropole d'Aix-Marseille-Provence publié sur transport.data.gouv.fr. Les véhicules, livrées et prix des titres du jeu sont fictifs.</p>
      <h3>Modèles 3D</h3>
      <p>Personnages <i>Ultimate Modular Men / Women</i> et <i>Universal Animation Library</i> : Quaternius (CC0). Véhicules <i>Car Kit</i> : Kenney (CC0). Bateaux : Quaternius (CC0).</p>
      <h3>Textures</h3>
      <p>Poly Haven (CC0) : Clay Roof Tiles 02, Asphalt 02, Concrete Pavement, Cobblestone Floor 04, White Rough Plaster, Large Sandstone Blocks 01, Old Stone Wall, Rock Face 03, Sparse Grass, Coast Sand 01, Concrete Wall 003.</p>
      <h3>Sons et musiques</h3>
      <p>Entièrement synthétisés en temps réel par le jeu (Web Audio). Aucune œuvre protégée.</p>
      <h3>Fiction</h3>
      <p>Les personnages, organisations (« les Goélands »), commerces, marques de véhicules (Phocéa, Calanca, Garrigue, Massilia, Estaque) et événements sont fictifs. Aucun quartier réel n'est associé à la criminalité.</p>
      <p>Détail complet : ASSET_LICENSES.md et DATA_SOURCES.md.</p>
      <button class="back">Retour</button></div>`;
    this.root.querySelector('.back')!.addEventListener('click', back);
  }

  pause(opts: { resume: () => void; save?: () => void; map: () => void; quit: () => void }): void {
    this.root.className = 'menu pause';
    this.root.innerHTML = `<div class="panel pause-panel">${LOGO}<h2>Pause</h2><nav>
      <button data-a="resume" class="primary">Reprendre</button>
      ${opts.save ? '<button data-a="save">Sauvegarder</button>' : ''}
      <button data-a="map">Carte</button>
      <button data-a="settings">Paramètres</button>
      <button data-a="controls">Commandes</button>
      <button data-a="quit">Quitter vers le menu principal</button></nav></div>`;
    const back = () => this.pause(opts);
    this.root.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.a;
      if (k === 'resume') opts.resume();
      if (k === 'save') opts.save?.();
      if (k === 'map') opts.map();
      if (k === 'settings') this.settingsPanel(back);
      if (k === 'controls') this.controlsPanel(back);
      if (k === 'quit') opts.quit();
    }));
  }

  banner(title: string, sub: string, ms = 3500): void {
    this.root.className = 'menu banner';
    this.root.innerHTML = `<div class="banner-inner"><h1>${title}</h1><p>${sub}</p></div>`;
    setTimeout(() => { if (this.root.classList.contains('banner')) this.clear(); }, ms);
  }
}
