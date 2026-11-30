// Smartphone du personnage : chaque application est fonctionnelle et reliée au jeu.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { SaveStore } from '../core/SaveStore';
import { SPECS, Vehicle } from '../actors/Vehicle';
import { CAR_MODELS, type CarModel } from '../assets/Assets';
import { STATIONS } from '../audio/Radio';
import type { Game } from '../game/Game';
import type { Navigation } from '../game/Navigation';
import type { Transit } from '../game/Transit';
import type { PlayerSystem } from '../game/PlayerSystem';
import type { AudioSystem } from '../audio/AudioSystem';
import type { MapView } from './MapView';
import type { Missions } from '../game/Missions';
import { EdgeFlag } from '../world/types';
import { RIDE_SPECS, type RideKind } from '../actors/Ride';
import type { Shops } from '../game/Shops';

export interface Message { from: string; text: string; t: number; read: boolean }
export interface Post { author: string; text: string; likes: number; t: number; img?: string }
export interface Property { id: string; name: string; street: string; x: number; z: number; price: number; rooms: string }

const APPS: [string, string, string][] = [
  ['contacts', 'Contacts', '👥'], ['messages', 'Messages', '💬'], ['gps', 'GPS', '🧭'], ['transport', 'Horaires', '🚇'],
  ['bank', 'Banque', '💶'], ['camera', 'Photo', '📷'], ['social', 'Phocéagram', '🌊'], ['cars', 'AutoPhocée', '🚗'],
  ['estate', 'Immobilier', '🏠'], ['jobs', 'Emplois', '💼'], ['missions', 'Missions', '⭐'], ['radio', 'Radio', '📻'],
];

export class Phone {
  el: HTMLDivElement;
  private screen: HTMLDivElement;
  open = false;
  app = 'home';
  messages: Message[] = [];
  posts: Post[] = [];
  photos: string[] = [];
  contacts = ['Yanis', 'Maman', 'Tonton Gaby'];
  properties: Property[] = [];
  owned = new Set<string>(['panier']);
  onCall: ((contact: string) => void) | null = null;
  onBuyProperty: ((p: Property) => void) | null = null;
  onBuyRide: ((k: RideKind) => boolean) | null = null;
  shops: Shops | null = null;
  /** lieux d'activités (terrains de foot, boulodromes) ajoutés au GPS */
  extraPlaces: (() => [string, number, number][]) | null = null;
  photographed = new Set<string>();

  constructor(private game: Game, private nav: Navigation, private transit: Transit, private ps: PlayerSystem, private audio: AudioSystem, private map: MapView, private missions: () => Missions, parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'phone hidden';
    this.el.innerHTML = '<div class="ph-notch"></div><div class="ph-status"><span class="ph-time"></span><span>GTM Mobile 5G</span></div><div class="ph-screen"></div><div class="ph-home" title="Accueil"></div>';
    parent.appendChild(this.el);
    this.screen = this.el.querySelector('.ph-screen')!;
    this.el.querySelector('.ph-home')!.addEventListener('click', () => this.show('home'));
    this.buildProperties();
    bus.on('crime', (c) => { if (c.severity >= 2 && Math.random() < 0.5) this.post(this.randomUser(), this.crimePost(c.kind)); });
    bus.on('wanted', (w) => { if (w.level >= 3) this.post('MarseilleInfo_Trafic', `Gros déploiement de police en cours, évitez le secteur ! #niveau${w.level}`); });
    this.post('Phocéagram', 'Bienvenue sur Phocéagram, le réseau social 100 % fictif de la cité phocéenne ☀️');
    this.post('LaBonneMèreFan', 'Coucher de soleil depuis Notre-Dame de la Garde… on ne s\'en lasse pas 😍 #Marseille');
  }

  private randomUser(): string { return ['Nono13', 'Cagole_du_Prado', 'MinotDuPanier', 'FadaDeLaPétanque', 'Pistou_et_Basilic', 'MarseilleInfo_Trafic'][Math.floor(Math.random() * 6)]; }
  private crimePost(kind: string): string {
    return ({ carjack: 'Un fou vient de voler une voiture en plein milieu de la rue 😱', hitPed: 'Quelqu\'un a renversé un passant, c\'est n\'importe quoi !', shooting: 'Des coups de feu ?! Tout le monde court…', copAssault: 'Ça part en vrille avec la police là-bas 🚓', assault: 'Bagarre dans la rue, ambiance…', theft: 'Encore une voiture forcée dans le quartier…' } as Record<string, string>)[kind] ?? 'Il se passe des choses bizarres en ville…';
  }

  post(author: string, text: string, img?: string): void {
    this.posts.unshift({ author, text, likes: Math.floor(Math.random() * 300), t: this.game.clock.minutes, img });
    if (this.posts.length > 40) this.posts.length = 40;
    if (this.open && this.app === 'social') this.show('social');
  }

  message(from: string, text: string): void {
    this.messages.unshift({ from, text, t: this.game.clock.day * 1440 + this.game.clock.minutes, read: false });
    bus.emit('notify', { text: `💬 ${from} : ${text.length > 60 ? text.slice(0, 57) + '…' : text}`, kind: 'info', ms: 5000 });
    this.audio.ui('phone');
    if (!this.contacts.includes(from) && !/^(Banque|Phocée|AutoPhocée|Agence)/.test(from)) this.contacts.push(from);
  }

  get unread(): number { return this.messages.filter((m) => !m.read).length; }

  /** Biens immobiliers fictifs, situés sur de vraies rues de la zone. */
  private buildProperties(): void {
    const g = this.game.world.graph;
    const wanted = [
      ['panier', 'Studio du Panier (votre appartement)', 'Rue du Panier', 0, 'Studio'],
      ['rive_neuve', 'T2 avec vue sur le port', 'Quai Rive-Neuve', 185000, 'T2'],
      ['canebiere', 'T3 haussmannien', 'La Canebière', 240000, 'T3'],
      ['cours_julien', 'Loft d\'artiste', 'Cours Julien', 210000, 'Loft'],
      ['corniche', 'Appartement face à la mer', 'Rue d\'Endoume', 320000, 'T3'],
      ['joliette', 'T2 neuf aux Docks', 'Rue de la République', 265000, 'T2'],
    ] as const;
    for (const [id, name, street, price, rooms] of wanted) {
      const e = g.edges.find((ed) => g.edgeName(ed).startsWith(street) && ed.flags & EdgeFlag.Ped) ?? g.edges.find((ed) => g.edgeName(ed).includes(street.split(' ').pop()!));
      if (!e) continue;
      const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
      g.sample(e, e.length / 2, p);
      this.properties.push({ id, name, street: g.edgeName(e), x: p.x - p.dz * (e.width / 2 + 2.5), z: p.z + p.dx * (e.width / 2 + 2.5), price, rooms });
    }
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    this.el.classList.toggle('hidden', !this.open);
    this.game.input.enabled = !this.open;
    if (this.open) { this.game.input.releaseLock(); this.show('home'); this.audio.ui('click'); }
  }

  show(app: string): void {
    this.app = app;
    const g = this.game;
    const s = this.screen;
    const h = (html: string) => { s.innerHTML = `<div class="ph-app"><div class="ph-title">${app === 'home' ? '' : `<button class="ph-back">‹</button>`}${APPS.find((a) => a[0] === app)?.[1] ?? ''}</div>${html}</div>`; s.querySelector('.ph-back')?.addEventListener('click', () => this.show('home')); };
    const btn = (sel: string, fn: (el: HTMLElement) => void) => s.querySelectorAll<HTMLElement>(sel).forEach((el) => el.addEventListener('click', () => { this.audio.ui('click'); fn(el); }));
    switch (app) {
      case 'home': {
        s.innerHTML = `<div class="ph-grid">${APPS.map(([id, label, icon]) => `<button class="ph-icon" data-app="${id}"><span>${icon}</span><small>${label}</small>${id === 'messages' && this.unread ? `<em>${this.unread}</em>` : ''}</button>`).join('')}</div>
          <div class="ph-wallpaper">Marseille · ${g.clock.dayLabel()} ${g.clock.label()}</div>`;
        btn('.ph-icon', (el) => this.show(el.dataset.app!));
        break;
      }
      case 'contacts':
        h(`<ul class="ph-list">${this.contacts.map((c) => `<li><span>👤 ${c}</span><button data-c="${c}">Appeler</button></li>`).join('')}
          <li><span>🔧 Garage Gaby (livraison de votre véhicule)</span><button data-c="__deliver">Appeler</button></li></ul>`);
        btn('button[data-c]', (el) => {
          const c = el.dataset.c!;
          if (c === '__deliver') { this.deliverCar(); return; }
          this.toggle(false);
          bus.emit('phoneCall', { contact: c });
          this.onCall?.(c);
        });
        break;
      case 'messages':
        this.messages.forEach((m) => (m.read = true));
        h(this.messages.length ? `<ul class="ph-msgs">${this.messages.map((m) => `<li><b>${m.from}</b><p>${m.text}</p></li>`).join('')}</ul>` : '<p class="ph-empty">Aucun message.</p>');
        break;
      case 'gps': {
        const lm = g.world.meta.landmarks;
        const items: [string, number, number][] = [
          ...lm.map((l) => [l.name, l.x, l.z] as [string, number, number]),
          ...this.transit.metroStations.map((m) => [`Métro ${m.name}`, m.x, m.z] as [string, number, number]),
          ...(this.extraPlaces?.() ?? []),
          ...(g.world.meta.sites ?? []).map((x) => [`${x.k === 'plage' ? '🏖️' : x.k === 'calanque' ? '🪨' : '🔭'} ${x.name}`, x.x, x.z] as [string, number, number]),
          ...this.properties.filter((p) => this.owned.has(p.id)).map((p) => [`🏠 ${p.name}`, p.x, p.z] as [string, number, number]),
          ...(this.shops?.list ?? []).map((s) => [`🛍️ ${s.def.name}`, s.door.x, s.door.z] as [string, number, number]),
        ];
        const f = g.focus;
        const charger = [...g.world.meta.services].filter((x) => x.k === 'charge').sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];
        const parking = [...g.world.meta.services].filter((x) => x.k === 'parking').sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];
        items.sort((a, b) => Math.hypot(a[1] - f.x, a[2] - f.z) - Math.hypot(b[1] - f.x, b[2] - f.z));
        if (charger) items.unshift(['⚡ Borne de recharge la plus proche', charger.x, charger.z]);
        if (parking) items.unshift([`🅿️ Parking le plus proche${parking.name ? ' (' + parking.name + ')' : ''}`, parking.x, parking.z]);
        h(`<button class="ph-wide" data-map="1">🗺️ Ouvrir la carte plein écran</button>${this.nav.target ? '<button class="ph-wide" data-clear="1">✖ Effacer la destination</button>' : ''}
          <ul class="ph-list">${items.map(([n, x, z], i) => `<li><span>${n}</span><small>${(Math.hypot(x - f.x, z - f.z) / 1000).toFixed(1).replace('.', ',')} km</small><button data-i="${i}">Aller</button></li>`).join('')}</ul>`);
        btn('[data-map]', () => { this.toggle(false); this.map.toggleBig(true); });
        btn('[data-clear]', () => { this.nav.clear(); this.show('gps'); });
        btn('button[data-i]', (el) => { const it = items[Number(el.dataset.i)]; this.nav.setTarget(it[1], it[2], it[0]); this.toggle(false); bus.emit('notify', { text: `GPS : ${it[0]}`, kind: 'info' }); });
        break;
      }
      case 'transport': {
        const f = g.focus;
        const deps = this.transit.departuresNear(f.x, f.z, 300, 14);
        const fmt = (t: number) => { const m = Math.max(0, Math.round((t - g.clock.seconds) / 60)); return m === 0 ? 'à quai' : `${m} min`; };
        h(`<p class="ph-note">Prochains passages à moins de 300 m (GTFS RTM, ${g.clock.dayType}).</p>
          ${deps.length ? `<ul class="ph-deps">${deps.map((d) => `<li><b style="background:${d.color}">${d.line}</b><span>${d.headsign}<small>${d.stop}</small></span><em>${fmt(d.t)}</em></li>`).join('')}</ul>` : '<p class="ph-empty">Aucun passage dans l\'heure à proximité.</p>'}
          <p class="ph-note">Le métro se prend aux entrées de station (totem M). Titre de transport : 1,70 € (prix fictif du jeu).</p>`);
        break;
      }
      case 'bank': {
        const near = g.world.meta.pois.find((p) => p.nature === 'Poste' && Math.hypot(p.x - g.focus.x, p.z - g.focus.z) < 40);
        h(`<div class="ph-bank"><div><small>Espèces</small><b>${g.economy.cash.toLocaleString('fr-FR')} €</b></div><div><small>Compte Banque Phocée</small><b>${g.economy.bank.toLocaleString('fr-FR')} €</b></div></div>
          ${near ? `<p class="ph-note">Distributeur : ${near.name}</p><div class="ph-row"><button data-op="dep">Déposer 100 €</button><button data-op="wd">Retirer 100 €</button></div>` : '<p class="ph-note">Dépôts et retraits : rendez-vous à un bureau de poste (carte).</p>'}
          <ul class="ph-tx">${g.economy.transactions.slice(0, 20).map((t) => `<li><span>${t.label}</span><b class="${t.amount < 0 ? 'neg' : 'pos'}">${t.amount ? (t.amount > 0 ? '+' : '') + t.amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' €' : ''}</b></li>`).join('')}</ul>`);
        btn('[data-op]', (el) => { if (el.dataset.op === 'dep') g.economy.deposit(Math.min(100, g.economy.cash)); else g.economy.withdraw(100); this.show('bank'); });
        break;
      }
      case 'camera':
        h(`<p class="ph-note">Cadrez puis prenez la photo. Les monuments photographiés de près rejoignent votre « Carnet de Marseille » (${this.photographed.size}/${g.world.meta.landmarks.length}).</p>
          <button class="ph-wide" data-shot="1">📸 Prendre une photo</button>
          <div class="ph-photos">${this.photos.slice(0, 9).map((p) => `<img src="${p}" alt="photo">`).join('')}</div>`);
        btn('[data-shot]', () => this.takePhoto());
        break;
      case 'social':
        h(`<ul class="ph-feed">${this.posts.map((p) => `<li><b>@${p.author}</b>${p.img ? `<img src="${p.img}">` : ''}<p>${p.text}</p><small>♥ ${p.likes}</small></li>`).join('')}</ul>`);
        break;
      case 'cars': {
        const models = CAR_MODELS.filter((m) => SPECS[m].price > 0);
        h(`<p class="ph-note">Véhicules livrés au parking le plus proche. Marques fictives.</p><ul class="ph-list">${models.map((m) => `<li><span>${SPECS[m].label}<small>${SPECS[m].category} · ${Math.round(SPECS[m].maxSpeed * 3.6)} km/h</small></span><button data-m="${m}">${SPECS[m].price.toLocaleString('fr-FR')} €</button></li>`).join('')}</ul>`);
        const rides = (Object.keys(RIDE_SPECS) as RideKind[]).filter((k) => RIDE_SPECS[k].price > 0);
        this.el.querySelector('.ph-list')!.insertAdjacentHTML('beforeend', rides.map((k) => `<li><span>${RIDE_SPECS[k].label}<small>${RIDE_SPECS[k].boat ? 'bateau · livré au port le plus proche' : 'deux-roues'} · ${Math.round(RIDE_SPECS[k].maxSpeed * 3.6)} km/h</small></span><button data-k="${k}">${RIDE_SPECS[k].price.toLocaleString('fr-FR')} €</button></li>`).join(''));
        btn('button[data-m]', (el) => this.buyCar(el.dataset.m as CarModel));
        btn('button[data-k]', (el) => {
          const k = el.dataset.k as RideKind, sp = RIDE_SPECS[k];
          if (g.economy.cash + g.economy.bank < sp.price) { bus.emit('notify', { text: 'Fonds insuffisants.', kind: 'warn' }); return; }
          if (!this.onBuyRide?.(k)) { bus.emit('notify', { text: sp.boat ? 'Aucun port à moins de 1,5 km : rapprochez-vous de la mer.' : 'Livraison impossible ici.', kind: 'warn' }); return; }
          g.economy.pay(sp.price, `Achat : ${sp.label}`);
          bus.emit('notify', { text: `${sp.label} livré à proximité !`, kind: 'money' });
          this.toggle(false);
        });
        break;
      }
      case 'estate':
        h(`<ul class="ph-list">${this.properties.map((p) => `<li><span>${p.name}<small>${p.rooms} · ${p.street}</small></span>${this.owned.has(p.id) ? '<em>Acquis</em>' : `<button data-p="${p.id}">${p.price.toLocaleString('fr-FR')} €</button>`}<button data-go="${p.id}">GPS</button></li>`).join('')}</ul>
          <p class="ph-note">Un bien acheté devient un point de sauvegarde et de réapparition.</p>
          <h4>Commerces</h4><ul class="ph-list">${(this.shops?.list ?? []).map((s) => `<li><span>${s.def.name}<small>${s.def.street} · ${this.shops!.isOpen(s.def) ? 'ouvert' : 'fermé'} · ${this.shops!.owned.has(s.def.id) ? `à vous — ${Math.round(this.shops!.pending.get(s.def.id) ?? 0)} € en caisse` : `${s.def.price.toLocaleString('fr-FR')} € (sur place)`}</small></span><button data-shop="${s.def.id}">GPS</button></li>`).join('')}</ul>`);
        btn('button[data-shop]', (el) => { const s = this.shops!.list.find((x) => x.def.id === el.dataset.shop)!; this.nav.setTarget(s.door.x, s.door.z, s.def.name); this.toggle(false); });
        btn('button[data-p]', (el) => {
          const p = this.properties.find((x) => x.id === el.dataset.p)!;
          if (!g.economy.pay(p.price, `Achat : ${p.name}`)) { bus.emit('notify', { text: 'Fonds insuffisants.', kind: 'warn' }); return; }
          this.owned.add(p.id);
          this.onBuyProperty?.(p);
          bus.emit('notify', { text: `Félicitations ! Vous êtes propriétaire : ${p.name}`, kind: 'money' });
          this.show('estate');
        });
        btn('button[data-go]', (el) => { const p = this.properties.find((x) => x.id === el.dataset.go)!; this.nav.setTarget(p.x, p.z, p.name); this.toggle(false); });
        break;
      case 'jobs': {
        const m = this.missions();
        h(`<ul class="ph-list">${m.jobs().map((j) => `<li><span>${j.title}<small>${j.desc}</small></span><button data-j="${j.id}" ${m.active ? 'disabled' : ''}>Accepter</button></li>`).join('')}</ul>${m.active ? '<p class="ph-note">Terminez d\'abord la mission en cours.</p>' : ''}`);
        btn('button[data-j]', (el) => { this.toggle(false); m.start(el.dataset.j!); });
        break;
      }
      case 'missions': {
        const m = this.missions();
        const pr = m.progress(), st = m.story;
        const rep = (k: 'gaby' | 'ines' | 'police' | 'quartier', n: string) => `<span style="margin-right:8px">${n} ${st.rep[k] > 0 ? '+' : ''}${st.rep[k]}</span>`;
        const all = m.list();
        const visible = all.filter((x) => x.status !== 'Verrouillée' || x.kind === 'histoire');
        const nextMain = visible.findIndex((x) => x.kind === 'histoire' && x.status !== 'Terminée ✓');
        const rows = visible.filter((x, i) => x.kind !== 'histoire' || x.status === 'Terminée ✓' || i === nextMain || x.status === 'En cours');
        h(`<p class="ph-note">Histoire ${pr.main}/${pr.mainTotal} · Secondaires ${pr.side}/${pr.sideTotal}${st.ending ? ` · Fin : ${({ bonnemere: 'La Bonne Mère', pharenoir: 'Le Phare Noir', large: 'Le large' } as Record<string, string>)[st.ending]}` : ''}</p>
          <p class="ph-note">Réputation : ${rep('gaby', 'Gaby')}${rep('ines', 'Inès')}${rep('police', 'Police')}${rep('quartier', 'Quartier')}</p>
          <ul class="ph-list">${rows.map((x) => `<li><span>${x.title}<small>${x.arc ? `${x.arc} · ` : x.kind === 'histoire' ? 'Histoire · ' : ''}${x.status}</small></span>${x.canStart ? `<button data-s="${x.id}">Lancer</button>` : ''}<button data-gs="${x.id}">GPS</button></li>`).join('')}</ul>
          ${m.active ? `<button class="ph-wide" data-abort="1">Abandonner la mission en cours</button>` : ''}`);
        btn('button[data-gs]', (el) => { const p = m.startPos.get(el.dataset.gs!); if (p) { this.nav.setTarget(p.x, p.z, m.defs.find((d) => d.id === el.dataset.gs)!.title); this.toggle(false); } });
        btn('button[data-s]', (el) => { this.toggle(false); m.start(el.dataset.s!); });
        btn('[data-abort]', () => { m.fail('Mission abandonnée.'); this.show('missions'); });
        break;
      }
      case 'radio':
        h(`<ul class="ph-list">${STATIONS.map((st, i) => `<li><span>${st.name}<small>${st.genre}</small></span><button data-r="${i}">${this.audio.radioIndex === i ? 'En écoute' : 'Écouter'}</button></li>`).join('')}<li><span>Éteindre</span><button data-r="-1">Off</button></li></ul>
          <p class="ph-note">Musiques originales générées en temps réel. La radio s'entend en véhicule (touche N).</p>`);
        btn('button[data-r]', (el) => { this.audio.setRadio(Number(el.dataset.r)); this.show('radio'); });
        break;
    }
    const t = this.el.querySelector('.ph-time');
    if (t) t.textContent = g.clock.label();
  }

  private buyCar(m: CarModel): void {
    const g = this.game;
    const spec = SPECS[m];
    if (!g.economy.pay(spec.price, `Achat : ${spec.label}`)) { bus.emit('notify', { text: 'Fonds insuffisants.', kind: 'warn' }); return; }
    const v = new Vehicle(m);
    this.spawnNear(v);
    v.ownedId = `own_${Date.now()}`;
    this.ps.ownedVehicles.push(v);
    bus.emit('notify', { text: `${spec.label} livrée à proximité ! (repère sur la carte)`, kind: 'money' });
    this.toggle(false);
  }

  /** Livraison d'un véhicule à côté du joueur, sur la chaussée la plus proche. */
  spawnNear(v: Vehicle): void {
    const g = this.game;
    const f = g.focus;
    const n = g.world.graph.nearestEdge(f.x + 8, f.z + 8, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 4, 150);
    const pos = n ? new THREE.Vector3(n.px, 0, n.pz) : f.clone();
    pos.y = g.world.heights.height(pos.x, pos.z) + 0.3;
    v.buildVisual();
    g.addVehicle(v);
    let heading = 0;
    if (n) { const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }; g.world.graph.sample(n.edge, n.s, p); heading = Math.atan2(p.dx, p.dz); }
    v.spawnPhysics(g.phys, pos, heading);
  }

  private deliverCar(): void {
    const g = this.game;
    const own = this.ps.ownedVehicles[0] ?? this.ps.lastVehicle;
    if (!own) { bus.emit('notify', { text: 'Gaby : « Tu n\'as pas de voiture à toi, minot ! »', kind: 'info' }); return; }
    if (!g.economy.pay(50, 'Livraison du véhicule (Garage Gaby)')) return;
    const f = g.focus;
    const n = g.world.graph.nearestEdge(f.x + 6, f.z + 6, (e) => !!(e.flags & EdgeFlag.Car), 150);
    if (!n || !own.body) return;
    own.body.setTranslation({ x: n.px, y: g.world.heights.height(n.px, n.pz) + 0.8, z: n.pz }, true);
    own.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    own.repair();
    own.fuel = 1;
    bus.emit('notify', { text: 'Gaby a livré votre véhicule, réparé et rechargé (50 €).', kind: 'money' });
    this.toggle(false);
  }

  /** Photo déclenchée par une mission. */
  snap(): void { this.takePhoto(); }

  private takePhoto(): void {
    const g = this.game;
    this.el.classList.add('hidden');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      g.composer.render();
      const url = g.renderer.domElement.toDataURL('image/jpeg', 0.82);
      this.el.classList.toggle('hidden', !this.open);
      this.photos.unshift(url);
      void SaveStore.addPhoto(url);
      bus.emit('photo', { dataUrl: url });
      // monument dans le cadre et à moins de 250 m ?
      const cam = g.camera;
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      let caught = '';
      for (const l of g.world.meta.landmarks) {
        const p = new THREE.Vector3(l.x, l.y + 10, l.z);
        if (fr.containsPoint(p) && p.distanceTo(cam.position) < 250 && !this.photographed.has(l.key)) { this.photographed.add(l.key); caught = l.name; break; }
      }
      if (caught) {
        g.economy.earn(150, `Carnet de Marseille : ${caught}`);
        bus.emit('notify', { text: `📸 ${caught} ajouté au Carnet de Marseille (+150 €)`, kind: 'money' });
        this.post('Vous', `Petite photo de ${caught} 😎 #Marseille`, url);
      } else this.post('Vous', 'Photo du jour 📷', url);
      this.show('camera');
    }));
  }
}
