// Session : relie le moteur, les systèmes de jeu, l'interface et la sauvegarde.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { SaveStore, type SaveGame } from '../core/SaveStore';
import type { Game } from './Game';
import { Traffic } from './Traffic';
import { Pedestrians } from './Pedestrians';
import { Police } from './Police';
import { Transit } from './Transit';
import { PlayerSystem } from './PlayerSystem';
import { Navigation } from './Navigation';
import { Missions, PLACES } from './Missions';
import { Interior } from './Interior';
import { Shops } from './Shops';
import { Routines } from './Routines';
import { Activities } from './Activities';
import { Football } from './Football';
import { Residents } from './Residents';
import { Crowd } from './Crowd';
import { MetroRide } from './MetroRide';
import { emptySave } from './GameState';
import { AudioSystem } from '../audio/AudioSystem';
import { HUD } from '../ui/HUD';
import { MapView } from '../ui/MapView';
import { Phone } from '../ui/Phone';
import type { Menu } from '../ui/Menu';
import { Vehicle, PAINTS } from '../actors/Vehicle';
import { Ride, RIDE_SPECS, type RideKind } from '../actors/Ride';
import { lonLatToLocal } from '../world/Landmarks';
import type { Weather } from '../world/Environment';
import { EdgeFlag } from '../world/types';
import type { CarModel } from '../assets/Assets';

export class Session {
  traffic!: Traffic;
  peds!: Pedestrians;
  police!: Police;
  transit!: Transit;
  ps!: PlayerSystem;
  nav!: Navigation;
  missions!: Missions;
  audio!: AudioSystem;
  hud!: HUD;
  map!: MapView;
  phone!: Phone;
  interior!: Interior;
  shops!: Shops;
  routines!: Routines;
  activities!: Activities;
  football!: Football;
  residents!: Residents;
  crowd!: Crowd;
  metro!: MetroRide;
  mode: 'histoire' | 'libre' = 'libre';
  private paused = false;
  private weatherTimer = 0;
  private parked: Vehicle[] = [];
  private parkTimer = 0;
  private fireworks: THREE.Points | null = null;
  private market: THREE.Group | null = null;
  private hudRoot: HTMLDivElement;
  started = false;
  onQuit: (() => void) | null = null;

  constructor(public game: Game, private menu: Menu, uiRoot: HTMLElement) {
    this.hudRoot = document.createElement('div');
    this.hudRoot.className = 'game-ui hidden';
    uiRoot.appendChild(this.hudRoot);
  }

  /** Construit les systèmes (après le chargement du monde, avant la partie). */
  build(): void {
    const g = this.game;
    this.traffic = new Traffic(g);
    this.peds = new Pedestrians(g);
    this.police = new Police(g, this.traffic, this.peds);
    this.crowd = new Crowd(g, this.peds);
    (g as unknown as { police: Police }).police = this.police;
    this.ps = new PlayerSystem(g, this.traffic, this.peds);
    this.transit = new Transit(g, this.ps);
    this.nav = new Navigation(g);
    this.audio = new AudioSystem(g);
    this.map = new MapView(g, this.nav, this.police, this.transit, this.hudRoot);
    this.hud = new HUD(g, this.police, this.ps, this.nav, this.transit, this.audio, this.hudRoot);
    this.phone = new Phone(g, this.nav, this.transit, this.ps, this.audio, this.map, () => this.missions, this.hudRoot);
    this.missions = new Missions(g, this.hud, this.nav, this.ps, this.phone, this.map, this.traffic, this.police, this.peds);
    this.missions.banner = (t, s) => this.menu.banner(t, s);
    this.missions.spawnRide = (k, x, z) => { const r = this.addRide(new Ride(k), new THREE.Vector3(x, 0.2, z), 0); return r; };
    this.metro = new MetroRide(g, this.transit, this.ps, this.audio, this.hudRoot);
    this.map.onWaypoint = (x, z) => { this.nav.setTarget(x, z, g.world.graph.streetAt(x, z) || 'Destination'); bus.emit('notify', { text: 'Destination GPS définie.', kind: 'info', ms: 2000 }); };
    this.phone.onCall = (c) => this.call(c);
    this.phone.onBuyRide = (k) => {
      const f = g.focus;
      let pos: THREE.Vector3 | null = null, heading = 0;
      if (RIDE_SPECS[k].boat) {
        const ports = Session.PORTS.map(([, lo, la]) => lonLatToLocal(lo, la)).sort((a, b) => Math.hypot(a[0] - f.x, a[1] - f.z) - Math.hypot(b[0] - f.x, b[1] - f.z));
        const near = this.seaSpotNear(f.x, f.z, 4, 60);
        if (near) pos = near;
        else if (ports[0] && Math.hypot(ports[0][0] - f.x, ports[0][1] - f.z) < 1500) pos = this.seaSpotNear(ports[0][0], ports[0][1], 6, 70);
      } else {
        const n = g.world.graph.nearestEdge(f.x + 4, f.z + 4, (e) => !!(e.flags & EdgeFlag.Car), 120);
        if (n) { const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }; g.world.graph.sample(n.edge, n.s, p); pos = new THREE.Vector3(n.px, g.groundY(n.px, n.pz), n.pz); heading = Math.atan2(p.dx, p.dz); }
      }
      if (!pos) return false;
      const r = this.addRide(new Ride(k), pos, heading);
      this.ps.ownedRides.push(r);
      return true;
    };
    this.phone.onBuyProperty = (p) => { this.ps.respawnPoint.set(p.x, g.world.heights.height(p.x, p.z), p.z); void this.save(); };
    this.ps.onDeath = (r) => this.knockOut(r);
    this.police.onBusted = () => this.knockOut('busted');
    this.missions.onComplete = () => void this.save();
    bus.on('crime', (c) => { if (c.kind === 'shooting') this.audio.shot(); if (c.kind === 'assault') this.audio.punch(); });
    g.systems.push(this.ps, this.traffic, this.peds, this.police, this.transit, this.nav, this.missions, this.audio, {
      update: (dt) => this.update(dt),
    });
    g.onFrame.push((dt) => { if (this.started) { this.hud.update(dt); this.map.draw(); } });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.started) return;
    const g = this.game;
    if (e.code === 'Escape') {
      if (this.phone.open) { this.phone.toggle(false); return; }
      if (this.map.bigOpen) { this.map.toggleBig(false); return; }
      if (this.metro.panel && !this.metro.panel.classList.contains('hidden')) return;
      this.togglePause();
      return;
    }
    if (this.paused) return;
    if (e.code === 'KeyP' || e.code === 'Backquote') this.phone.toggle();
    if (e.code === 'KeyM' && !this.phone.open) this.map.toggleBig();
    if (e.code === 'KeyN') this.audio.nextRadio();
    if (this.mode === 'libre' && e.code === 'F8') {
      const ws: Weather[] = ['soleil', 'nuageux', 'pluie', 'orage', 'brouillard', 'mistral', 'canicule'];
      const w = ws[(ws.indexOf(g.env.weather) + 1) % ws.length];
      g.setWeather(w);
      bus.emit('notify', { text: `Météo : ${w}`, kind: 'info', ms: 2000 });
    }
    if (this.mode === 'libre' && e.code === 'F9') { g.clock.minutes = (g.clock.minutes + 60) % 1440; bus.emit('notify', { text: `Heure : ${g.clock.label()}`, kind: 'info', ms: 1500 }); }
  }

  togglePause(force?: boolean): void {
    const g = this.game;
    this.paused = force ?? !this.paused;
    g.paused = this.paused;
    if (this.paused) {
      g.input.releaseLock();
      this.menu.pause({
        resume: () => this.togglePause(false),
        save: this.mode === 'histoire' ? () => { void this.save().then(() => bus.emit('notify', { text: 'Partie sauvegardée.', kind: 'info' })); this.togglePause(false); } : undefined,
        map: () => { this.togglePause(false); this.map.toggleBig(true); },
        quit: () => { this.togglePause(false); void this.save(); this.onQuit?.(); },
      });
    } else this.menu.clear();
  }

  /** Démarre une partie. */
  async start(mode: 'histoire' | 'libre', save: SaveGame | null, progress: (p: number, l: string) => void): Promise<void> {
    const g = this.game;
    this.mode = mode;
    g.mode = mode;
    g.save = save;
    const fresh = !save;
    let s = save ?? emptySave(mode, mode);
    const [dx, dz] = PLACES.apartmentDoor;
    let pos: THREE.Vector3, heading = 0;
    if (fresh) {
      if (mode === 'histoire') { pos = new THREE.Vector3(dx, 0, dz + 1.5); g.clock.minutes = 9 * 60; }
      else {
        const [x, z] = lonLatToLocal(5.3738, 43.2953);
        pos = new THREE.Vector3(x, 0, z); g.clock.minutes = 11 * 60;
      }
      s = { ...s, clock: { day: 0, minutes: g.clock.minutes } };
    } else {
      pos = new THREE.Vector3(s.player.x, 0, s.player.z);
      heading = s.player.heading;
      g.clock.day = s.clock.day; g.clock.minutes = s.clock.minutes;
    }
    g.menuCamera = null;
    await g.spawn(pos, heading, progress);
    g.economy.cash = s.money.cash; g.economy.bank = s.money.bank; g.economy.transactions = s.money.transactions ?? [];
    if (s.player.tint != null) g.player.tint = s.player.tint;
    if (s.player.outfit && s.player.outfit !== g.player.outfit) await g.player.changeOutfit(s.player.outfit as never, g.scene);
    g.player.char.groundAt = g.groundY;
    g.player.stats.health = s.player.health || 100;
    this.missions.completed = new Set(s.missions.completed);
    if (s.story) this.missions.story = { choices: { ...s.story.choices }, rep: { gaby: 0, ines: 0, police: 0, quartier: 0, ...s.story.rep }, ending: s.story.ending };
    Object.assign(this.missions.stats, s.stats ?? {});
    this.phone.messages = s.messages ?? [];
    this.phone.contacts = [...new Set([...this.phone.contacts, ...(s.contactsUnlocked ?? [])])];
    this.phone.owned = new Set(s.properties ?? ['panier']);
    this.ps.respawnPoint.set(dx, g.world.heights.height(dx, dz), dz + 1.5);
    this.interior = new Interior(g, this.ps, PLACES.apartmentDoor);
    this.interior.onSleep = () => void this.save();
    this.shops = new Shops(g, this.ps, this.audio, this.police, this.missions.stats);
    this.shops.onChange = () => void this.save();
    this.routines ??= new Routines(g, this.peds, this.transit, () => this.shops);
    this.activities = new Activities(g, this.ps);
    this.football = new Football(g, this.ps);
    this.residents = new Residents(g, this.peds, () => this.shops, () => this.routines.terraceList, () => this.activities.places);
    this.residents.memory = s.residents ?? {};
    this.missions.activityCount = (k, add = 0) => {
      if (k === 'petanque') return (this.activities.petanqueWins += add);
      if (k === 'peche') return (this.activities.fishCaught += add);
      return (this.football.wins += add);
    };
    this.phone.extraPlaces = () => [...this.football.sites.map((x) => [`⚽ ${x.name}`, x.x, x.z] as [string, number, number]), ...this.activities.places.map((x) => [`🎯 Pétanque — ${x.name}`, x.x, x.z] as [string, number, number]), ...this.residents.known().map((x) => [`👤 ${x.name} (${x.job}) — ${x.where}`, x.x, x.z] as [string, number, number])];
    this.activities.hasRod = (s.inventory?.rod ?? 0) > 0;
    this.shops.onRod = () => { this.activities.hasRod = true; };
    this.phone.shops = this.shops;
    for (const id of s.shops?.owned ?? []) this.shops.owned.add(id);
    for (const [id, v] of Object.entries(s.shops?.pending ?? {})) this.shops.pending.set(id, v);
    this.shops.medkits = s.inventory?.medkit ?? 0;
    g.player.fitness = this.shops.fitness = s.player.fitness ?? 0;
    if (s.player.tint != null) g.player.setTint(s.player.tint);
    // véhicules possédés
    for (const ov of s.vehicles ?? []) {
      const v = new Vehicle(ov.model as CarModel, ov.color);
      v.buildVisual();
      g.addVehicle(v);
      v.spawnPhysics(g.phys, new THREE.Vector3(ov.x, g.world.heights.height(ov.x, ov.z) + 0.3, ov.z), ov.heading);
      v.fuel = ov.fuel; v.health = ov.health; v.ownedId = ov.id;
      this.ps.ownedVehicles.push(v);
    }
    for (const or of s.rides ?? []) {
      if (!(or.kind in RIDE_SPECS)) continue;
      const r = this.addRide(new Ride(or.kind as RideKind), new THREE.Vector3(or.x, RIDE_SPECS[or.kind as RideKind].boat ? 0.2 : g.world.heights.height(or.x, or.z), or.z), or.heading);
      r.fuel = or.fuel; r.health = or.health;
      this.ps.ownedRides.push(r);
    }
    if (mode === 'libre' && fresh) {
      g.player.ammo = { clip: 12, reserve: 36 };
      this.phone.contacts.push('Inès');
      const n = g.world.graph.nearestEdge(pos.x + 10, pos.z, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 5, 120);
      if (n) {
        const v = new Vehicle('sedanSports', 0xb3261e);
        this.phone.spawnNear(v);
        v.ownedId = 'own_free';
        this.ps.ownedVehicles.push(v);
      }
    }
    this.hudRoot.classList.remove('hidden');
    this.started = true;
    g.setWeather('soleil');
    this.audio.start();
    if (mode === 'histoire' && fresh) {
      this.menu.banner('La Cité Phocéenne', 'Mardi 1er décembre 2026 — Le Panier, 9 h');
      setTimeout(() => this.missions.start('m1_retour'), 3500);
    } else if (mode === 'libre' && fresh) {
      this.menu.banner('Mode libre', 'Marseille est à vous. F8 : météo · F9 : +1 h · P : téléphone');
    }
    g.input.requestLock();
  }

  /** Sauvegarde dans IndexedDB. */
  async save(): Promise<void> {
    const g = this.game;
    if (!this.started) return;
    const p = g.player.mount ? g.player.mount.root.position : g.player.position;
    const door = this.interior?.inside ? this.interior.door : this.shops?.current ? this.shops.current.door : null;
    const s: SaveGame = {
      version: 1, slot: this.mode, mode: this.mode, savedAt: Date.now(), playTime: g.playTime,
      player: { x: door ? door.x : p.x, y: door ? door.y : p.y, z: door ? door.z + 1.5 : p.z, heading: g.player.heading, health: g.player.stats.health, outfit: g.player.outfit, tint: g.player.tint, fitness: g.player.fitness },
      money: { cash: Math.round(g.economy.cash), bank: Math.round(g.economy.bank), transactions: g.economy.transactions.slice(0, 30) },
      clock: { day: g.clock.day, minutes: g.clock.minutes },
      missions: { completed: [...this.missions.completed], current: null, step: 0 },
      story: this.missions.story,
      vehicles: this.ps.ownedVehicles.filter((v) => v.hasPhysics).map((v) => ({ id: v.ownedId ?? `own_${v.id}`, model: v.model, color: v.paint, x: v.root.position.x, z: v.root.position.z, heading: v.heading, fuel: v.fuel, health: v.health })),
      rides: this.ps.ownedRides.map((r) => ({ kind: r.kind, x: r.root.position.x, z: r.root.position.z, heading: r.heading, fuel: r.fuel, health: r.health })),
      residents: this.residents?.memory ?? {},
      stats: { ...this.missions.stats }, properties: [...this.phone.owned], inventory: { medkit: this.shops?.medkits ?? 0, rod: this.activities?.hasRod ? 1 : 0 }, shops: { owned: [...(this.shops?.owned ?? [])], pending: Object.fromEntries(this.shops?.pending ?? []) }, photos: this.phone.photos.length,
      contactsUnlocked: this.phone.contacts, messages: this.phone.messages.slice(0, 30),
    };
    await SaveStore.save(s);
  }

  private call(contact: string): void {
    const lines: Record<string, string[]> = {
      Yanis: ['Wesh ! Ce soir pétanque aux Catalans ? Ah, t\'es occupé… Allez, à plus mon frère.', 'Tu savais que le 49 passe enfin à l\'heure ? Non je rigole.'],
      Maman: ['Tu manges bien au moins ? Passe à la maison, il reste de la daube.', 'Ne roule pas trop vite, mon fils, la Corniche c\'est pas un circuit.'],
      'Tonton Gaby': ['Si tu cherches du travail, regarde l\'appli Emplois. Et ramène-moi mes outils !'],
      'Inès': ['Je n\'ai rien pour vous ce soir. Restez joignable.'],
    };
    const l = lines[contact] ?? ['…Messagerie : « Laissez un message après le bip. »'];
    this.audio.ui('phone');
    setTimeout(() => bus.emit('subtitle', { speaker: contact, text: l[Math.floor(Math.random() * l.length)], ms: 5000 }), 1200);
  }

  private knockOut(reason: 'wasted' | 'busted'): void {
    const g = this.game;
    this.missions.fail(reason === 'busted' ? 'Mission échouée : interpellé.' : 'Mission échouée.');
    this.police.reset();
    if (reason === 'busted') {
      const fine = Math.max(100, Math.round(g.economy.cash * 0.1));
      g.economy.pay(Math.min(fine, g.economy.total), 'Amende (fictive)');
      g.player.weapon = 'poings'; g.player.ammo = { clip: 0, reserve: 0 };
      this.menu.banner('INTERPELLÉ', `Amende de ${fine} € — vous êtes relâché près de chez vous.`);
      this.ps.respawn();
    } else {
      const hosp = g.world.meta.pois.find((p) => p.cat === 'Santé' || /Hôpital/.test(p.nature));
      if (hosp) { this.ps.respawnPoint.set(hosp.x, g.world.heights.height(hosp.x, hosp.z), hosp.z); }
      g.economy.pay(Math.min(150, g.economy.total), 'Frais médicaux (fictifs)');
      this.menu.banner('K.O.', 'Vous vous réveillez à l\'hôpital. Frais : 150 €.');
      this.ps.respawn();
      const [dx, dz] = PLACES.apartmentDoor;
      this.ps.respawnPoint.set(dx, g.world.heights.height(dx, dz), dz + 1.5);
    }
  }

  private update(dt: number): void {
    const g = this.game;
    // météo dynamique (décembre : pas de canicule)
    this.weatherTimer -= dt * g.clock.scale;
    if (this.weatherTimer <= 0 && this.mode === 'histoire') {
      this.weatherTimer = 120 + Math.random() * 180; // minutes de jeu
      const summer = g.clock.dayOfYear > 160 && g.clock.dayOfYear < 250;
      const table: [Weather, number][] = summer
        ? [['soleil', 55], ['canicule', 20], ['nuageux', 10], ['mistral', 10], ['orage', 5]]
        : [['soleil', 40], ['nuageux', 25], ['mistral', 13], ['pluie', 12], ['brouillard', 6], ['orage', 4]];
      let r = Math.random() * 100;
      for (const [w, p] of table) { r -= p; if (r <= 0) { if (w !== g.env.weather) g.setWeather(w); break; } }
    }
    // radio en véhicule
    if (g.player.vehicle && this.audio.radioIndex < 0 && !this.radioAuto) { this.radioAuto = true; this.audio.setRadio(Math.floor(Math.random() * 5)); }
    this.updateParked(dt);
    this.updateEvents(dt);
    this.shops?.update(dt);
    this.routines?.update(dt);
    this.activities?.update(dt);
    this.football?.update(dt);
    this.residents?.update(dt);
    this.crowd?.update(dt);
    if (g.input.wasPressed('medkit')) this.shops?.useMedkit();
  }
  private radioAuto = false;
  private matchOn = false;

  /** Voitures garées le long des rues (volables), autour du joueur. */
  /** Ports réels où des bateaux sont au mouillage. */
  static PORTS: [string, number, number][] = [
    ['Vieux-Port', 5.3705, 43.2950], ['Vallon des Auffes', 5.3488, 43.2857], ['Port de la Pointe-Rouge', 5.3672, 43.2447],
    ['Port des Goudes', 5.3447, 43.2148], ['Port de l\'Estaque', 5.3168, 43.3600], ['Port du Frioul', 5.3080, 43.2803],
    ['Madrague de Montredon', 5.3570, 43.2292],
  ];
  private portBoats = new Map<string, Ride[]>();
  private rideTimer = 0;

  addRide(r: Ride, pos: THREE.Vector3, heading: number): Ride {
    r.place(pos, heading);
    this.game.scene.add(r.root);
    this.ps.rides.push(r);
    return r;
  }

  removeRide(r: Ride): void {
    r.dispose();
    this.ps.rides = this.ps.rides.filter((x) => x !== r);
  }

  /** Point de mer libre près d'un point (pour amarrer un bateau). */
  seaSpotNear(x: number, z: number, minD = 8, maxD = 80): THREE.Vector3 | null {
    const w = this.game.world;
    for (let k = 0; k < 60; k++) {
      const a = Math.random() * Math.PI * 2, r = minD + Math.random() * (maxD - minD);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (w.isSea(px, pz) && w.isSea(px + 4, pz) && w.isSea(px - 4, pz) && w.isSea(px, pz + 4) && w.isSea(px, pz - 4)) return new THREE.Vector3(px, 0.2, pz);
    }
    return null;
  }

  private updateRides(dt: number): void {
    const g = this.game;
    this.rideTimer -= dt;
    if (this.rideTimer > 0) return;
    this.rideTimer = 2;
    const f = g.focus;
    const keep = (r: Ride) => r.driver || this.ps.ownedRides.includes(r) || [...this.portBoats.values()].some((l) => l.includes(r));
    for (const r of [...this.ps.rides]) if (!keep(r) && r.root.position.distanceTo(f) > 230) this.removeRide(r);
    // bateaux au mouillage dans les ports proches
    for (const [name, lon, lat] of Session.PORTS) {
      const [x, z] = lonLatToLocal(lon, lat);
      const near = Math.hypot(x - f.x, z - f.z) < 450;
      const list = this.portBoats.get(name);
      if (near && !list) {
        const boats: Ride[] = [];
        for (let k = 0; k < 3; k++) {
          const p = this.seaSpotNear(x, z, 6, 70);
          if (!p) break;
          boats.push(this.addRide(new Ride(k === 2 ? 'semirigide' : 'pointu'), p, Math.random() * Math.PI * 2));
        }
        this.portBoats.set(name, boats);
      } else if (!near && list && Math.hypot(x - f.x, z - f.z) > 700) {
        for (const b of list) if (!b.driver && !this.ps.ownedRides.includes(b)) this.removeRide(b);
        this.portBoats.delete(name);
      }
    }
    // deux-roues garés le long des rues
    const parked = this.ps.rides.filter((r) => !r.spec.boat && !r.driver && !this.ps.ownedRides.includes(r));
    if (parked.length < 6) {
      const n = g.world.graph.nearestEdge(f.x + (Math.random() - 0.5) * 200, f.z + (Math.random() - 0.5) * 200, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 5, 60);
      if (n && Math.hypot(n.px - f.x, n.pz - f.z) > 35) {
        const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
        g.world.graph.sample(n.edge, n.s, p);
        const off = n.edge.width / 2 - 0.5;
        const x = p.x - p.dz * off, z = p.z + p.dx * off;
        const kinds: RideKind[] = ['scooter', 'scooter', 'moto', 'velo'];
        this.addRide(new Ride(kinds[Math.floor(Math.random() * kinds.length)]), new THREE.Vector3(x, g.groundY(x, z), z), Math.atan2(p.dx, p.dz) + Math.PI / 2);
      }
    }
  }

  private updateParked(dt: number): void {
    this.updateRides(dt);
    const g = this.game;
    this.parkTimer -= dt;
    if (this.parkTimer > 0) return;
    this.parkTimer = 1.5;
    const f = g.focus;
    for (const v of [...this.parked]) {
      if (v.root.position.distanceTo(f) > 220 && g.player.vehicle !== v && !this.ps.ownedVehicles.includes(v)) {
        g.removeVehicle(v);
        this.parked = this.parked.filter((x) => x !== v);
      }
      if (v.driver) this.parked = this.parked.filter((x) => x !== v);
    }
    if (this.parked.length >= Math.min(10, g.settings.preset.traffic / 3)) return;
    const graph = g.world.graph;
    for (let k = 0; k < 6; k++) {
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 100;
      const n = graph.nearestEdge(f.x + Math.cos(a) * r, f.z + Math.sin(a) * r, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 7 && !(e.flags & EdgeFlag.Bridge), 40);
      if (!n) continue;
      const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
      graph.sample(n.edge, n.s, p);
      const off = n.edge.width / 2 - 1.1;
      const x = p.x - p.dz * off, z = p.z + p.dx * off;
      if ([...g.vehicles].some((v) => Math.hypot(v.root.position.x - x, v.root.position.z - z) < 6)) continue;
      // pas dans un mur
      if (g.phys.ray(x, g.world.heights.height(x, z) + 1, z, 0, -1, 0, 0.5) === null && !g.chunks.loaded.has(`${Math.floor(x / 200)}_${Math.floor(z / 200)}`)) continue;
      const models: CarModel[] = ['sedan', 'hatchbackSports', 'suv', 'van', 'sedan', 'taxi', 'suvLuxury'];
      const v = new Vehicle(models[Math.floor(Math.random() * models.length)], PAINTS[Math.floor(Math.random() * PAINTS.length)]);
      v.buildVisual();
      g.addVehicle(v);
      v.spawnPhysics(g.phys, new THREE.Vector3(x, g.world.heights.height(x, z) + 0.1, z), Math.atan2(p.dx, p.dz));
      this.parked.push(v);
      break;
    }
  }

  /** Événements dynamiques : marché de Noailles (matin), feux d'artifice sur le Vieux-Port (samedi soir). */
  private updateEvents(dt: number): void {
    const g = this.game;
    const h = g.clock.hours;
    // marché des Capucins (Noailles) : 8 h – 13 h
    const marketOn = h >= 8 && h < 13 && g.clock.dayOfWeek !== 0;
    if (marketOn && !this.market) {
      const [mx, mz] = lonLatToLocal(5.37985, 43.29545);
      const grp = new THREE.Group();
      const colors = [0xd94f3d, 0xf2b632, 0x2f7de1, 0x3f9b55, 0xe8e6e1];
      for (let k = 0; k < 10; k++) {
        const sx = mx + (k % 5) * 4.2 - 8, sz = mz + Math.floor(k / 5) * 6 - 3;
        const y = g.world.heights.height(sx, sz);
        const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.4, 0.9, 4), new THREE.MeshStandardMaterial({ color: colors[k % colors.length], roughness: 0.8 }));
        canopy.position.set(sx, y + 2.6, sz); canopy.rotation.y = Math.PI / 4;
        const table = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 1.2), new THREE.MeshStandardMaterial({ color: 0x8a6a48 }));
        table.position.set(sx, y + 0.4, sz);
        const crates = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 0.9), new THREE.MeshStandardMaterial({ color: [0xe25b2a, 0x7cb342, 0xffca28][k % 3] }));
        crates.position.set(sx, y + 0.95, sz);
        grp.add(canopy, table, crates);
      }
      g.scene.add(grp);
      this.market = grp;
      if (g.focus.distanceTo(new THREE.Vector3(mx, 0, mz)) < 600) bus.emit('notify', { text: 'Le marché des Capucins (Noailles) est ouvert.', kind: 'info' });
    } else if (!marketOn && this.market) { g.scene.remove(this.market); this.market = null; }
    // soir de match au Vélodrome : samedi 20 h 30 – 23 h (match fictif)
    const vel = g.world.meta.landmarks.find((l) => l.key === 'velodrome');
    const match = !!vel && g.clock.dayOfWeek === 6 && h >= 20.5 && h < 23;
    if (match !== this.matchOn) {
      this.matchOn = match;
      g.landmarks.stadiumLit = match;
      this.traffic.density = match ? 1.3 : 1;
      if (match) {
        bus.emit('notify', { text: 'Soir de match au Vélodrome : ambiance garantie, circulation chargée sur le Prado.', kind: 'info', ms: 6000 });
        this.phone.post('MarseilleInfo_Trafic', 'Soir de match : ça bouchonne autour du Vélodrome, prenez le métro M2 (Rond-Point du Prado) !');
      }
    }
    this.audio.district.match = match;
    if (vel) this.audio.district.stadium = { x: vel.cx ?? vel.x, z: vel.cz ?? vel.z };
    const sc = g.world.meta.landmarks.find((l) => l.key === 'saint_charles');
    if (sc) this.audio.district.station = { x: sc.x, z: sc.z };
    {
      const [mx, mz] = lonLatToLocal(5.37985, 43.29545);
      this.audio.district.marketPos = marketOn ? { x: mx, z: mz } : null;
    }
    this.peds.hotspots = [];
    if (marketOn) { const [mx, mz] = lonLatToLocal(5.37985, 43.29545); this.peds.hotspots.push({ x: mx, z: mz, r: 60, w: 0.5 }); }
    if (match && vel) this.peds.hotspots.push({ x: vel.cx ?? vel.x, z: vel.cz ?? vel.z, r: 180, w: 0.7 });
    // feux d'artifice : samedi 22 h – 22 h 20
    const fw = g.clock.dayOfWeek === 6 && h >= 22 && h < 22.34;
    if (fw && !this.fireworks) {
      const n = 3000;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      this.fireworks = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      this.fireworks.frustumCulled = false;
      g.scene.add(this.fireworks);
      bus.emit('notify', { text: 'Feu d\'artifice sur le Vieux-Port !', kind: 'info' });
    } else if (!fw && this.fireworks) { g.scene.remove(this.fireworks); this.fireworks = null; }
    if (this.fireworks) {
      const [cx, cz] = lonLatToLocal(5.3705, 43.2950);
      const pos = this.fireworks.geometry.attributes.position as THREE.BufferAttribute;
      const col = this.fireworks.geometry.attributes.color as THREE.BufferAttribute;
      const t = g.time;
      const bursts = 10;
      for (let b = 0; b < bursts; b++) {
        const phase = ((t * 0.45 + b * 0.37) % 1);
        const seed = Math.floor(t * 0.45 + b * 0.37) * 13 + b;
        const bx = cx + Math.sin(seed * 12.9) * 120, bz = cz + Math.cos(seed * 7.1) * 60, by = 90 + Math.sin(seed) * 25;
        const c = new THREE.Color().setHSL((seed * 0.137) % 1, 0.9, 0.6);
        for (let i = 0; i < 300; i++) {
          const k = b * 300 + i;
          const th = (i * 2.399), ph = Math.acos(1 - 2 * ((i + 0.5) / 300));
          const r = phase * 45;
          pos.setXYZ(k, bx + Math.sin(ph) * Math.cos(th) * r, by + Math.cos(ph) * r - phase * phase * 20, bz + Math.sin(ph) * Math.sin(th) * r);
          const f = Math.max(0, 1 - phase) * 3;
          col.setXYZ(k, c.r * f, c.g * f, c.b * f);
        }
      }
      pos.needsUpdate = true; col.needsUpdate = true;
    }
    void dt;
  }

  stop(): void {
    this.started = false;
    this.hudRoot.classList.add('hidden');
  }
}
