// Missions : histoire « La Cité Phocéenne » (personnages et organisations fictifs) et emplois.
// Chaque mission est une suite d'étapes avec marqueurs, dialogues, cinématiques et récompenses.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { Vehicle } from '../actors/Vehicle';
import { Character } from '../actors/Character';
import { lonLatToLocal } from '../world/Landmarks';
import { EdgeFlag } from '../world/types';
import { makeBus } from './Transit';
import type { Game, GameSystem } from './Game';
import type { HUD } from '../ui/HUD';
import type { Navigation } from './Navigation';
import type { PlayerSystem } from './PlayerSystem';
import type { Phone } from '../ui/Phone';
import type { MapView } from '../ui/MapView';
import type { Traffic, AICar } from './Traffic';
import type { Police } from './Police';
import type { Pedestrians, Ped } from './Pedestrians';
import type { Ride, RideKind } from '../actors/Ride';
import type { CarModel } from '../assets/Assets';
import { toMission, autoMove, L as LP, type StoryState, type StoryDef } from './story/Script';
import { MAIN_STORY } from './story/main';
import { SIDE_STORY } from './story/side';

interface Marker { pos: THREE.Vector3; mesh: THREE.Mesh; radius: number; label: string; color: string; vehicleOnly?: boolean; footOnly?: boolean }

export interface MissionDef {
  id: string;
  title: string;
  kind: 'histoire' | 'emploi' | 'secondaire';
  story?: StoryDef;
  requires?: string[];
  run: (ctx: MissionContext) => Promise<void>;
}

class Abort extends Error {}

/** API offerte aux scripts de mission. */
export class MissionContext {
  markers: Marker[] = [];
  spawned: { v: Vehicle[]; c: Character[] } = { v: [], c: [] };
  /** piétons de mission (adversaires, fuyards) */
  peds: Ped[] = [];
  /** variables du script */
  vars: Record<string, unknown> = {};
  /** voitures IA de mission (rendues au trafic à la fin) */
  aiCars: AICar[] = [];
  aborted = false;
  constructor(public m: Missions, public game: Game) {}

  check(): void { if (this.aborted) throw new Abort(); }

  objective(title: string, sub = ''): void { this.m.hud.setObjective(title, sub); }

  marker(x: number, z: number, label: string, opts: { radius?: number; color?: string; vehicleOnly?: boolean; footOnly?: boolean; gps?: boolean } = {}): Marker {
    const color = opts.color ?? '#f2b632';
    const y = this.game.world.heights.height(x, z);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(opts.radius ?? 3, opts.radius ?? 3, 60, 24, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    mesh.position.set(x, y + 30, z);
    mesh.renderOrder = 5;
    this.game.scene.add(mesh);
    const mk: Marker = { pos: new THREE.Vector3(x, y, z), mesh, radius: opts.radius ?? 3, label, color, vehicleOnly: opts.vehicleOnly, footOnly: opts.footOnly };
    this.markers.push(mk);
    if (opts.gps !== false) this.m.nav.setTarget(x, z, label);
    return mk;
  }

  removeMarker(mk: Marker): void {
    this.game.scene.remove(mk.mesh);
    mk.mesh.geometry.dispose();
    this.markers = this.markers.filter((x) => x !== mk);
  }

  /** Attend qu'une condition soit vraie (vérifiée à chaque image). */
  until(cond: () => boolean, timeoutS = Infinity, onTick?: (dt: number) => void): Promise<boolean> {
    return new Promise((res, rej) => {
      let t = 0;
      const tick = (dt: number) => {
        if (this.aborted) { this.m.tickers.delete(tick); rej(new Abort()); return; }
        onTick?.(dt);
        t += dt;
        if (cond()) { this.m.tickers.delete(tick); res(true); }
        else if (t > timeoutS) { this.m.tickers.delete(tick); res(false); }
      };
      this.m.tickers.add(tick);
    });
  }

  async reach(x: number, z: number, label: string, opts: { radius?: number; vehicleOnly?: boolean; footOnly?: boolean; timeout?: number } = {}): Promise<boolean> {
    const mk = this.marker(x, z, label, opts);
    if (this.m.autoplay) autoMove(this, x, z, !!opts.vehicleOnly);
    const ok = await this.until(() => {
      const p = this.game.focus;
      const inV = !!this.game.player.vehicle;
      if (opts.vehicleOnly && !inV) return false;
      if (opts.footOnly && inV) return false;
      if (inV && this.game.player.vehicle!.speed > 4 && opts.vehicleOnly) return false;
      return Math.hypot(p.x - x, p.z - z) < (opts.radius ?? 3) + (inV ? 2 : 0);
    }, opts.timeout ?? Infinity);
    this.removeMarker(mk);
    this.m.nav.clear();
    return ok;
  }

  wait(s: number): Promise<boolean> { return this.until(() => false, s).then(() => true); }

  async say(speaker: string, text: string, ms?: number): Promise<void> {
    const dur = this.m.autoplay ? 50 : ms ?? Math.max(2200, text.length * 55);
    bus.emit('subtitle', { speaker, text, ms: dur });
    await this.wait(dur / 1000);
  }

  /** Cinématique : bandes noires, caméra fixe vers une cible, contrôles bloqués. */
  async cutscene(camPos: THREE.Vector3, target: THREE.Vector3, script: () => Promise<void>): Promise<void> {
    const g = this.game;
    document.body.classList.add('cinematic');
    g.rig.cinematic = { pos: camPos, target };
    g.player.frozen = true;
    try { await script(); } finally {
      document.body.classList.remove('cinematic');
      g.rig.cinematic = null;
      g.player.frozen = false;
    }
  }

  async spawnVehicle(model: Vehicle['model'], x: number, z: number, heading: number, paint?: number): Promise<Vehicle> {
    const v = new Vehicle(model, paint);
    v.buildVisual();
    this.game.addVehicle(v);
    v.spawnPhysics(this.game.phys, new THREE.Vector3(x, this.game.world.heights.height(x, z) + 0.2, z), heading);
    this.spawned.v.push(v);
    return v;
  }

  /** Création synchrone d'un véhicule (scripts, pilote automatique). */
  spawnVehicleNow(model: CarModel, x: number, z: number, heading: number, paint?: number): Vehicle {
    const v = new Vehicle(model, paint);
    v.buildVisual();
    this.game.addVehicle(v);
    v.spawnPhysics(this.game.phys, new THREE.Vector3(x, this.game.world.heights.height(x, z) + 0.2, z), heading);
    this.spawned.v.push(v);
    return v;
  }

  async spawnNpc(model: Parameters<typeof Character.create>[0], x: number, z: number, heading: number, pose: 'talk' | 'none' = 'none'): Promise<Character> {
    const c = await Character.create(model);
    c.root.position.set(x, this.game.world.heights.height(x, z), z);
    c.root.rotation.y = heading;
    if (pose === 'talk') c.setPose('talk');
    this.game.scene.add(c.root);
    this.spawned.c.push(c);
    this.m.animated.add(c);
    return c;
  }

  timer(label: string, seconds: number): () => boolean {
    const until = this.game.time + seconds;
    this.m.hud.timer = { label, until };
    return () => this.game.time > until;
  }

  clearTimer(): void { this.m.hud.timer = null; }

  reward(amount: number, label: string): void {
    this.game.economy.earn(amount, label, 'bank');
    bus.emit('notify', { text: `+${amount} € — ${label}`, kind: 'money' });
  }

  cleanup(keepVehicles = false): void {
    for (const mk of [...this.markers]) this.removeMarker(mk);
    if (!keepVehicles) for (const v of this.spawned.v) if (this.game.player.vehicle !== v) this.game.removeVehicle(v);
    for (const c of this.spawned.c) { this.m.animated.delete(c); c.dispose(); }
    for (const p of this.peds) { p.keep = false; if (this.m.peds.peds.includes(p)) this.m.peds.remove(p); }
    this.peds = [];
    for (const car of this.aiCars) { car.mission = false; car.flee = false; if (car.maxSpeed === 0) car.maxSpeed = 8; }
    this.aiCars = [];
    this.m.hud.timer = null;
    this.m.nav.clear();
    this.m.hud.setObjective('');
  }
}

const L = (lon: number, lat: number) => lonLatToLocal(lon, lat);

export class Missions implements GameSystem {
  defs: MissionDef[] = [];
  completed = new Set<string>();
  active: { def: MissionDef; ctx: MissionContext } | null = null;
  tickers = new Set<(dt: number) => void>();
  animated = new Set<Character>();
  stats: Record<string, number> = { taxi: 0, delivery: 0, raceBest: 0 };
  onComplete: ((id: string) => void) | null = null;
  /** pilote automatique (tests) : chaque étape s'accomplit seule */
  autoplay = false;
  /** choix 1 et 2, réputations, fin obtenue */
  story: StoryState = { choices: {}, rep: { gaby: 0, ines: 0, police: 0, quartier: 0 }, ending: null };
  banner: ((title: string, sub: string) => void) | null = null;
  spawnRide: ((k: RideKind, x: number, z: number) => Ride) | null = null;
  /** compteurs d'activités (pétanque gagnée, poissons, matchs) ; `add` sert au pilote automatique */
  activityCount: ((k: 'petanque' | 'peche' | 'foot', add?: number) => number) | null = null;
  /** réponse automatique aux choix en pilote automatique (index par clé) */
  autoChoices: Record<string, number> = {};

  constructor(public game: Game, public hud: HUD, public nav: Navigation, public ps: PlayerSystem, public phone: Phone, public map: MapView, public traffic: Traffic, public police: Police, public peds: Pedestrians) {
    this.defs = [missionRetour, missionLivraison, missionGoelands, ...MAIN_STORY.map(toMission), ...SIDE_STORY.map(toMission), jobVTC, jobLivraison, jobChrono, jobBus];
    // lancement en se rendant au point de départ (E)
    for (const d of this.defs) {
      const st = d.story ?? LEGACY_START[d.id];
      if (!st) continue;
      const start = 'start' in st ? st.start : st;
      const [x, z] = LP(start as [number, number]);
      const pos = new THREE.Vector3(x, game.world.heights.height(x, z), z);
      const n = game.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped), 150);
      if (n) pos.set(n.px, game.world.heights.height(n.px, n.pz), n.pz);
      this.startPos.set(d.id, pos);
      ps.interactables.push({ id: `mstart_${d.id}`, pos, radius: 3, label: `${d.kind === 'histoire' ? 'mission' : 'mission secondaire'} : ${d.title}`, active: () => this.canStart(d), action: () => this.start(d.id) });
    }
  }
  startPos = new Map<string, THREE.Vector3>();

  canStart(d: MissionDef): boolean {
    if (this.active || this.completed.has(d.id) || d.kind === 'emploi') return false;
    if (!(d.requires ?? []).every((r) => this.completed.has(r))) return false;
    return !d.story?.when || d.story.when(this.story);
  }

  /** Choix narratif : fenêtre avec 2–3 options (touches 1–3 ou clic). */
  choose(title: string, options: [string, string][]): Promise<string> {
    if (this.autoplay) {
      const key = title;
      const i = this.autoChoices[key] ?? this.autoChoices['*'] ?? 0;
      return Promise.resolve(options[Math.min(i, options.length - 1)][0]);
    }
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'choice-box';
      el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(5,8,12,.55);z-index:40';
      el.innerHTML = `<div style="background:#101820;color:#fff;padding:22px 26px;border-radius:12px;max-width:560px;font:16px system-ui;box-shadow:0 10px 40px #000">
        <div style="font-weight:700;font-size:19px;margin-bottom:14px">${title}</div>
        ${options.map(([, label], i) => `<button data-i="${i}" style="display:block;width:100%;text-align:left;margin:8px 0;padding:12px 14px;border-radius:8px;border:1px solid #3a4a5a;background:#1b2836;color:#fff;font:15px system-ui;cursor:pointer"><b>${i + 1}.</b> ${label}</button>`).join('')}
      </div>`;
      document.body.appendChild(el);
      document.exitPointerLock?.();
      this.game.player.frozen = true;
      const done = (i: number) => { el.remove(); window.removeEventListener('keydown', key); this.game.player.frozen = false; this.game.input.requestLock?.(); resolve(options[i][0]); };
      const key = (e: KeyboardEvent) => { const i = Number(e.key) - 1; if (i >= 0 && i < options.length) done(i); };
      window.addEventListener('keydown', key);
      el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => done(Number((b as HTMLElement).dataset.i))));
    });
  }

  /** Écran de fin : titre, épilogue, générique. */
  showEnding(title: string, text: string[], auto: boolean): Promise<void> {
    if (auto) return Promise.resolve();
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;background:#05080c;color:#f4efe4;z-index:45;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font:18px Georgia,serif;opacity:0;transition:opacity 2s;padding:24px';
      el.innerHTML = `<div style="font-size:38px;letter-spacing:2px;margin-bottom:24px">${title}</div>${text.map((t) => `<p style="max-width:680px;line-height:1.6;margin:8px">${t}</p>`).join('')}
        <p style="margin-top:36px;font:14px system-ui;opacity:.7">GTM — La Cité Phocéenne · personnages et organisations fictifs · Marseille réelle (IGN, RTM)</p>
        <button style="margin-top:20px;padding:10px 20px;border-radius:8px;border:0;background:#f2b632;font:600 15px system-ui;cursor:pointer">Continuer à explorer Marseille</button>`;
      document.body.appendChild(el);
      document.exitPointerLock?.();
      requestAnimationFrame(() => { el.style.opacity = '1'; });
      el.querySelector('button')!.addEventListener('click', () => { el.remove(); this.game.input.requestLock?.(); resolve(); });
    });
  }

  update(dt: number): void {
    for (const t of [...this.tickers]) t(dt);
    for (const c of this.animated) c.update(dt, 0);
    // repères de carte
    const blips = this.map.blips.filter((b) => !b.label?.startsWith('★') && !b.label?.startsWith('◆'));
    if (!this.active) for (const d of this.defs) if (this.canStart(d)) { const p = this.startPos.get(d.id); if (p) blips.push({ x: p.x, z: p.z, color: d.kind === 'histoire' ? '#f2b632' : '#5fb7ff', label: `◆ ${d.title}`, size: d.kind === 'histoire' ? 11 : 8 }); }
    if (this.active) for (const mk of this.active.ctx.markers) blips.push({ x: mk.pos.x, z: mk.pos.z, color: '#e04a3a', label: `★ ${mk.label}`, pulse: true, size: 11 });
    else {
      const next = this.list().find((m) => m.canStart && m.kind === 'histoire');
      if (next) {
        const def = this.defs.find((d) => d.id === next.id)!;
        void def;
      }
    }
    this.map.blips = blips;
    if (this.active) for (const mk of this.active.ctx.markers) {
      (mk.mesh.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.08 * Math.sin(this.game.time * 3);
    }
    // échec si le joueur meurt ou est interpellé pendant une mission
    if (this.active && this.game.player.dead) this.fail('Mission échouée : vous êtes K.O.');
  }

  list(): { id: string; title: string; kind: string; status: string; canStart: boolean; arc?: string }[] {
    return this.defs.filter((d) => d.kind !== 'emploi').filter((d) => !d.story?.when || d.story.when(this.story) || this.completed.has(d.id)).map((d) => {
      const done = this.completed.has(d.id);
      const ok = (d.requires ?? []).every((r) => this.completed.has(r));
      return { id: d.id, title: d.title, kind: d.kind, arc: d.story?.arc, status: done ? 'Terminée ✓' : this.active?.def.id === d.id ? 'En cours' : ok ? 'Disponible' : 'Verrouillée', canStart: this.canStart(d) };
    });
  }

  /** Avancement : missions principales et secondaires terminées. */
  progress(): { main: number; mainTotal: number; side: number; sideTotal: number } {
    const main = this.defs.filter((d) => d.kind === 'histoire' && !d.id.startsWith('m40'));
    const side = this.defs.filter((d) => d.kind === 'secondaire');
    const endDone = this.defs.some((d) => d.id.startsWith('m40') && this.completed.has(d.id));
    return { main: main.filter((d) => this.completed.has(d.id)).length + (endDone ? 1 : 0), mainTotal: main.length + 1, side: side.filter((d) => this.completed.has(d.id)).length, sideTotal: side.length };
  }

  jobs(): { id: string; title: string; desc: string }[] {
    return [
      { id: 'job_vtc', title: 'Chauffeur VTC Phocée', desc: `Courses en ville (${this.stats.taxi} effectuées)` },
      { id: 'job_livraison', title: 'Livreur Phocée Eats', desc: `Livraisons de repas (${this.stats.delivery} effectuées)` },
      { id: 'job_bus', title: 'Chauffeur de bus (ligne réelle RTM)', desc: `Desservez 6 arrêts réels d'une ligne proche (${this.stats.bus ?? 0} services)` },
      { id: 'job_chrono', title: 'Défi : Tour du Vieux-Port', desc: this.stats.raceBest ? `Record : ${this.stats.raceBest.toFixed(1)} s` : 'Défi chronométré' },
    ];
  }

  start(id: string): void {
    if (this.active) { bus.emit('notify', { text: 'Une mission est déjà en cours.', kind: 'warn' }); return; }
    const def = this.defs.find((d) => d.id === id);
    if (!def) return;
    const ctx = new MissionContext(this, this.game);
    this.active = { def, ctx };
    bus.emit('notify', { text: `${def.kind === 'histoire' ? 'Mission' : 'Emploi'} : ${def.title}`, kind: 'mission', ms: 4000 });
    def.run(ctx).then(() => {
      if (ctx.aborted) return;
      if (def.kind !== 'emploi') this.completed.add(def.id);
      ctx.cleanup(true);
      this.active = null;
      bus.emit('missionComplete', { id: def.id });
      this.onComplete?.(def.id);
    }).catch((e) => {
      if (!(e instanceof Abort)) { console.error(e); this.fail('Mission interrompue (erreur).'); }
    });
  }

  fail(reason: string): void {
    if (!this.active) return;
    const { ctx } = this.active;
    ctx.aborted = true;
    ctx.cleanup();
    document.body.classList.remove('cinematic');
    this.game.rig.cinematic = null;
    this.game.player.frozen = false;
    this.active = null;
    bus.emit('notify', { text: reason, kind: 'warn', ms: 5000 });
  }
}

// ------------------------------------------------------------------------------------------------
// Lieux (coordonnées réelles)
export const PLACES = {
  apartmentDoor: L(5.36705, 43.29875), // rue du Panier (studio fictif)
  ombriere: L(5.37435, 43.29525),
  carSpot: L(5.37155, 43.29595), // quai du Port
  garage: L(5.38295, 43.29355), // garage fictif, secteur Cours Julien
  rest1: L(5.36925, 43.29275), // quai Rive-Neuve
  repu: L(5.36885, 43.30165), // rue de la République
  castellane: L(5.38345, 43.28595), // place Castellane
  phareNoir: L(5.36585, 43.29215), // club fictif, côté Pharo
};

/** Points de départ des trois premières missions (écrites à la main). */
const LEGACY_START: Record<string, [number, number]> = { m1_retour: [5.36705, 43.29875], m2_livraison: [5.38295, 43.29355], m3_goelands: [5.36585, 43.29215] };

function nearestRoad(game: Game, x: number, z: number): { x: number; z: number; heading: number } {
  const n = game.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 4, 120);
  if (!n) return { x, z, heading: 0 };
  const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
  game.world.graph.sample(n.edge, n.s, p);
  // garée sur le côté droit
  return { x: p.x - p.dz * (n.edge.width / 2 - 1.2), z: p.z + p.dx * (n.edge.width / 2 - 1.2), heading: Math.atan2(p.dx, p.dz) };
}

function nearestWalk(game: Game, x: number, z: number): { x: number; z: number } {
  const n = game.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped), 120);
  return n ? { x: n.px, z: n.pz } : { x, z };
}

const missionRetour: MissionDef = {
  id: 'm1_retour', title: '1. Retour au Panier', kind: 'histoire',
  async run(c) {
    const g = c.game;
    c.m.phone.message('Yanis', 'Wesh Nassim ! Alors, de retour à Marseille ? Rejoins-moi sous l\'Ombrière du Vieux-Port, j\'ai une surprise.');
    const [ox, oz] = PLACES.ombriere;
    const o = nearestWalk(g, ox, oz);
    c.objective('Rejoindre Yanis', 'Sous l\'Ombrière du Vieux-Port');
    const yanis = await c.spawnNpc('m_casual2', o.x + 1.5, o.z, 0, 'talk');
    await c.reach(o.x, o.z, 'Yanis (Ombrière)', { radius: 4, footOnly: false });
    c.check();
    const cam = new THREE.Vector3(o.x + 6, g.world.heights.height(o.x, o.z) + 3, o.z + 6);
    await c.cutscene(cam, yanis.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), async () => {
      await c.say('Yanis', 'Nassim ! Ça fait combien, trois ans ? T\'as pas changé, toujours la même tête de minot.');
      await c.say('Nassim', 'Trois ans à Lyon, Yanis. Il pleut tout le temps là-haut. J\'avais besoin de voir la mer.');
      await c.say('Yanis', 'Bon, écoute. Ta vieille Phocéa, je l\'ai gardée. Elle tousse un peu, mais elle roule.');
      await c.say('Yanis', 'Elle est garée sur le quai du Port. Va voir Tonton Gaby à son garage, il cherche quelqu\'un de confiance.');
      await c.say('Nassim', 'Gaby… Il me doit encore une pétanque, celui-là. J\'y vais.');
    });
    c.check();
    const [cx, cz] = PLACES.carSpot;
    const spot = nearestRoad(g, cx, cz);
    const car = await c.spawnVehicle('sedan', spot.x, spot.z, spot.heading, 0x2e5e3a);
    car.ownedId = 'own_brio';
    car.health = 620;
    c.m.ps.ownedVehicles.push(car);
    c.objective('Récupérer votre voiture', 'Phocéa Brio verte, quai du Port');
    const mk = c.marker(spot.x, spot.z, 'Votre voiture', { radius: 2.5 });
    if (c.m.autoplay) c.m.ps.enterVehicleNow(car);
    await c.until(() => g.player.vehicle === car);
    c.removeMarker(mk);
    const [gx, gz] = PLACES.garage;
    const gr = nearestRoad(g, gx, gz);
    c.objective('Aller au garage de Tonton Gaby', 'Suivez le GPS (sens uniques réels !)');
    c.m.phone.message('Tonton Gaby', 'Nassim ? Yanis m\'a dit que t\'étais rentré. Passe au garage, je t\'attends.');
    await c.reach(gr.x, gr.z, 'Garage de Tonton Gaby', { radius: 4, vehicleOnly: true });
    c.check();
    const gaby = await c.spawnNpc('m_worker', gr.x + 3, gr.z + 2, 0, 'talk');
    if (g.player.vehicle) c.m.ps.exitVehicle();
    await c.cutscene(new THREE.Vector3(gr.x - 5, g.world.heights.height(gr.x, gr.z) + 2.5, gr.z - 5), gaby.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), async () => {
      await c.say('Tonton Gaby', 'Regardez-moi qui voilà ! Le petit Nassim, devenu grand. Ta mère va être contente.');
      await c.say('Tonton Gaby', 'Le garage tourne bien, mais j\'ai plus de livraisons que de bras. Tu sais conduire, non ?');
      await c.say('Nassim', 'Je connais chaque ruelle de cette ville, Gaby. Même celles en sens interdit.');
      await c.say('Tonton Gaby', 'Ha ! Alors reviens me voir quand tu veux. Et voilà de quoi faire le plein de ta batterie.');
    });
    c.reward(200, 'Avance de Tonton Gaby');
    g.economy.earn(0, 'Mission terminée : Retour au Panier');
    c.m.phone.message('Maman', 'Mon fils, tu es rentré et tu ne passes même pas ? Viens manger dimanche, j\'ai fait des panisses.');
    bus.emit('notify', { text: 'Nouveaux emplois disponibles dans le téléphone (Emplois).', kind: 'mission', ms: 6000 });
  },
};

const missionLivraison: MissionDef = {
  id: 'm2_livraison', title: '2. Livraison express', kind: 'histoire', requires: ['m1_retour'],
  async run(c) {
    const g = c.game;
    const [gx, gz] = PLACES.garage;
    const gr = nearestRoad(g, gx, gz);
    c.objective('Retrouver Tonton Gaby au garage');
    await c.reach(gr.x, gr.z, 'Garage de Tonton Gaby', { radius: 6 });
    c.check();
    const van = await c.spawnVehicle('delivery', gr.x, gr.z, gr.heading, 0xe8e6e1);
    await c.say('Tonton Gaby', 'Trois colis de pièces détachées, trois clients pressés. Prends l\'utilitaire. Et pas une rayure, hein !');
    c.objective('Monter dans l\'utilitaire');
    const mk = c.marker(gr.x, gr.z, 'Utilitaire', { radius: 2.5, gps: false });
    if (c.m.autoplay) c.m.ps.enterVehicleNow(van);
    await c.until(() => g.player.vehicle === van);
    c.removeMarker(mk);
    const stops: [string, [number, number]][] = [['Restaurant, quai Rive-Neuve', PLACES.rest1], ['Boutique, rue de la République', PLACES.repu], ['Atelier, place Castellane', PLACES.castellane]];
    const expired = c.timer('Livraisons', 330);
    for (let i = 0; i < stops.length; i++) {
      const [label, [x, z]] = stops[i];
      const r = nearestRoad(g, x, z);
      c.objective(`Livraison ${i + 1}/3`, label);
      const mk2 = c.marker(r.x, r.z, label, { radius: 5 });
      if (c.m.autoplay) autoMove(c, r.x, r.z, true);
      await c.until(() => {
        const p = g.focus;
        return !!g.player.vehicle && g.player.vehicle.speed < 3 && Math.hypot(p.x - r.x, p.z - r.z) < 8;
      }, Infinity, () => {
        if (expired()) c.m.fail('Trop tard ! Les clients sont partis.');
        else if (van.health <= 0) c.m.fail('L\'utilitaire est détruit.');
      });
      c.removeMarker(mk2);
      bus.emit('notify', { text: `Colis livré : ${label}`, kind: 'info' });
    }
    c.clearTimer();
    c.markers.forEach((m) => c.removeMarker(m));
    c.objective('Ramener l\'utilitaire au garage');
    await c.reach(gr.x, gr.z, 'Garage de Tonton Gaby', { radius: 6, vehicleOnly: true });
    const bonus = Math.round((van.health / 1000) * 200);
    c.reward(400 + bonus, `Livraisons pour Gaby (bonus état du véhicule ${bonus} €)`);
    await c.say('Tonton Gaby', bonus > 150 ? 'Impeccable, pas une égratignure ! Tu vas aller loin, toi.' : 'Bon… le camion a pris cher, mais les clients sont contents.');
    c.m.phone.message('Inès', 'Bonjour Nassim. Gaby m\'a parlé de vous. J\'ai un problème que la police ne réglera pas assez vite. Appelez-moi.');
    if (!c.m.phone.contacts.includes('Inès')) c.m.phone.contacts.push('Inès');
  },
};

const missionGoelands: MissionDef = {
  id: 'm3_goelands', title: '3. Les Goélands', kind: 'histoire', requires: ['m2_livraison'],
  async run(c) {
    const g = c.game;
    const [px, pz] = PLACES.phareNoir;
    const w = nearestWalk(g, px, pz);
    c.objective('Rencontrer Inès', 'Devant le Phare Noir (club fictif), près du Pharo');
    const ines = await c.spawnNpc('f_formal', w.x, w.z, 0, 'talk');
    await c.reach(w.x, w.z, 'Inès', { radius: 4 });
    c.check();
    await c.cutscene(new THREE.Vector3(w.x + 5, g.world.heights.height(w.x, w.z) + 2.6, w.z + 4), ines.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)), async () => {
      await c.say('Inès', 'Merci d\'être venu. Une bande qui se fait appeler « les Goélands » rackette les commerçants du port.');
      await c.say('Inès', 'Ce soir, ils ont embarqué la caisse de mon club dans leur voiture. Elle vient de partir vers la Canebière.');
      await c.say('Nassim', 'Une voiture, des goélands… et moi qui voulais une vie tranquille.');
      await c.say('Inès', 'Arrêtez-les avant qu\'ils ne disparaissent. Personne ne doit être blessé.');
    });
    c.check();
    // voiture en fuite : véhicule IA rapide sur le graphe
    const n = g.world.graph.nearestEdge(w.x + 60, w.z - 40, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 6, 200);
    if (!n) { c.m.fail('Impossible de placer la voiture en fuite.'); return; }
    const fugitive: AICar = c.m.traffic.spawnAt(n.edge, n.s, n.edge.flags & EdgeFlag.OneWay ? 1 : 1, 'sedanSports');
    fugitive.maxSpeed = 15;
    fugitive.flee = true;
    fugitive.v.setHazard(false);
    const mk: { x: number; z: number } = fugitive.pos;
    c.objective('Arrêter la voiture des Goélands', 'Percutez-la pour l\'immobiliser');
    const expired = c.timer('Fuite', 180);
    if (c.m.autoplay) { autoMove(c, fugitive.pos.x - 8, fugitive.pos.z, true); c.m.traffic.wreck(fugitive); }
    const ok = await c.until(() => fugitive.state === 'wreck', Infinity, () => {
      // le repère suit la voiture
      c.m.map.blips = c.m.map.blips.filter((b) => b.label !== '★ Goélands');
      c.m.map.blips.push({ x: mk.x, z: mk.z, color: '#e04a3a', label: '★ Goélands', pulse: true, size: 12 });
      fugitive.maxSpeed = 16; // elle accélère toujours
      if (!c.m.traffic.cars.includes(fugitive)) c.m.fail('Les Goélands se sont échappés.');
      if (expired()) c.m.fail('Les Goélands se sont échappés.');
    });
    if (!ok) return;
    c.clearTimer();
    c.m.map.blips = c.m.map.blips.filter((b) => b.label !== '★ Goélands');
    c.objective('Récupérer la caisse', 'Approchez de la voiture immobilisée');
    if (c.m.autoplay) { c.m.ps.exitVehicle(); autoMove(c, fugitive.pos.x + 2.5, fugitive.pos.z); }
    await c.until(() => g.player.position.distanceTo(fugitive.pos) < 4 && !g.player.vehicle);
    bus.emit('notify', { text: 'Caisse récupérée. Les Goélands ont filé à pied.', kind: 'info' });
    c.objective('Rapporter la caisse à Inès');
    await c.reach(w.x, w.z, 'Inès', { radius: 4 });
    await c.say('Inès', 'Vous êtes plus efficace que tous mes vigiles réunis. Gardez ça, et gardez mon numéro.');
    c.reward(800, 'Récompense d\'Inès');
    c.m.phone.message('Inès', 'Les Goélands ne vont pas en rester là. Passez me voir au Phare Noir quand vous pourrez.');
  },
};

// ------------------------------------------------------------------------------------------------ emplois
function randomDest(game: Game, minD: number, maxD: number, mode: 'car' | 'walk'): { x: number; z: number; label: string } | null {
  const f = game.focus;
  const cands = [...game.world.meta.pois, ...game.world.meta.landmarks.map((l) => ({ name: l.name, x: l.x, z: l.z }))]
    .filter((p) => { const d = Math.hypot(p.x - f.x, p.z - f.z); return d > minD && d < maxD; });
  if (!cands.length) return null;
  const p = cands[Math.floor(Math.random() * cands.length)];
  const r = mode === 'car' ? nearestRoad(game, p.x, p.z) : nearestWalk(game, p.x, p.z);
  return { x: r.x, z: r.z, label: p.name };
}

const jobVTC: MissionDef = {
  id: 'job_vtc', title: 'Chauffeur VTC Phocée', kind: 'emploi',
  async run(c) {
    const g = c.game;
    for (let k = 0; k < 3; k++) {
      if (!g.player.vehicle) { c.objective('Montez dans un véhicule'); await c.until(() => !!g.player.vehicle); }
      const pick = randomDest(g, 150, 600, 'car');
      const dest = randomDest(g, 500, 1600, 'car');
      if (!pick || !dest) { c.m.fail('Aucune course disponible ici.'); return; }
      c.objective(`Course ${k + 1}/3 : récupérer le client`, pick.label);
      const client = await c.spawnNpc(Math.random() < 0.5 ? 'f_casual' : 'm_suit', pick.x, pick.z, 0);
      await c.reach(pick.x, pick.z, `Client — ${pick.label}`, { radius: 5, vehicleOnly: true });
      c.spawned.c = c.spawned.c.filter((x) => x !== client);
      c.m.animated.delete(client);
      client.dispose();
      const start = g.time;
      const dist = Math.hypot(dest.x - pick.x, dest.z - pick.z);
      c.objective(`Conduire le client`, dest.label);
      bus.emit('subtitle', { speaker: 'Client', text: `Bonjour ! ${dest.label}, s'il vous plaît. Et pas trop vite, j'ai mangé une bouillabaisse.`, ms: 4000 });
      const hp0 = g.player.vehicle!.health;
      await c.reach(dest.x, dest.z, dest.label, { radius: 6, vehicleOnly: true });
      const time = g.time - start;
      const dmg = Math.max(0, hp0 - (g.player.vehicle?.health ?? hp0));
      const fare = Math.round(8 + dist * 0.012 + Math.max(0, 60 - time / 3) * 0.2 - dmg * 0.05);
      g.economy.earn(Math.max(5, fare), 'Course VTC Phocée');
      bus.emit('notify', { text: `Course terminée : ${Math.max(5, fare)} € ${dmg > 80 ? '(client secoué…)' : '★★★★★'}`, kind: 'money' });
      c.m.stats.taxi++;
    }
  },
};

const jobLivraison: MissionDef = {
  id: 'job_livraison', title: 'Livreur Phocée Eats', kind: 'emploi',
  async run(c) {
    const g = c.game;
    const resto = randomDest(g, 80, 500, 'walk');
    if (!resto) { c.m.fail('Aucun restaurant à proximité.'); return; }
    c.objective('Récupérer la commande', resto.label);
    await c.reach(resto.x, resto.z, `Commande — ${resto.label}`, { radius: 4 });
    const dest = randomDest(g, 300, 1100, 'walk');
    if (!dest) { c.m.fail('Adresse introuvable.'); return; }
    const expired = c.timer('Livraison', 150 + Math.hypot(dest.x - resto.x, dest.z - resto.z) * 0.08);
    c.objective('Livrer la commande encore chaude', dest.label);
    const ok = await c.until(() => Math.hypot(g.focus.x - dest.x, g.focus.z - dest.z) < 6 && !g.player.vehicle, Infinity, () => {
      if (!c.markers.length) c.marker(dest.x, dest.z, dest.label, { radius: 4 });
      if (expired()) c.m.fail('Commande livrée trop tard : remboursement du client.');
    });
    if (!ok) return;
    c.clearTimer();
    const tip = Math.round(Math.random() * 6);
    g.economy.earn(9 + tip, 'Livraison Phocée Eats');
    bus.emit('notify', { text: `Livraison réussie : ${9 + tip} € (pourboire ${tip} €)`, kind: 'money' });
    c.m.stats.delivery++;
  },
};

const jobBus: MissionDef = {
  id: 'job_bus', title: 'Chauffeur de bus', kind: 'emploi',
  async run(c) {
    const g = c.game, t = g.world.transit, f = g.focus;
    // ligne de bus réelle dont un arrêt est proche, et six arrêts consécutifs à desservir
    let best: { p: (typeof t.patterns)[number]; i: number; d: number } | null = null;
    for (const p of t.patterns) {
      if (t.routes[p.route]?.type !== 'bus') continue;
      for (let i = 0; i + 6 < p.stops.length; i++) {
        const s = t.stops[p.stops[i]];
        if (!s?.inZone) continue;
        const d = Math.hypot(s.x - f.x, s.z - f.z);
        if (!best || d < best.d) best = { p, i, d };
      }
    }
    if (!best || best.d > 1500) { c.m.fail('Aucune ligne de bus à proximité.'); return; }
    const route = t.routes[best.p.route];
    const stops = best.p.stops.slice(best.i, best.i + 7).map((id) => t.stops[id]);
    const first = stops[0];
    const r = nearestRoad(g, first.x, first.z);
    const bus_ = await c.spawnVehicle('truck', r.x, r.z, r.heading, 0xeceff1);
    for (const ch of [...bus_.root.children]) ch.visible = false;
    bus_.root.add(makeBus(route, best.p.headsign));
    bus_.halfExtents.set(1.3, 1.6, 6); // caméra et piétons : gabarit d'un bus standard
    bus_.spec = { ...bus_.spec, label: `Bus RTM — ligne ${route.short}` };
    c.objective(`Prendre le bus de la ligne ${route.short}`, `Arrêt ${first.name}`);
    await c.reach(r.x, r.z, `Bus ${route.short}`, { radius: 4 });
    await c.until(() => g.player.vehicle === bus_);
    let pay = 0, late = 0;
    for (let k = 1; k < stops.length; k++) {
      const s = stops[k];
      const n = nearestRoad(g, s.x, s.z);
      c.objective(`Ligne ${route.short} → ${best.p.headsign}`, `Arrêt ${k}/${stops.length - 1} : ${s.name} (arrêtez-vous au marqueur)`);
      const t0 = g.time;
      const mk = c.marker(n.x, n.z, s.name, { radius: 7 });
      await c.until(() => {
        if (g.player.vehicle !== bus_) return false;
        return Math.hypot(bus_.root.position.x - n.x, bus_.root.position.z - n.z) < 9 && bus_.speed < 1.2;
      });
      c.removeMarker(mk);
      const dur = g.time - t0;
      const expected = Math.hypot(s.x - stops[k - 1].x, s.z - stops[k - 1].z) / 7 + 20;
      if (dur > expected) late++;
      bus.emit('notify', { text: `${s.name} : ouverture des portes…`, kind: 'info', ms: 2000 });
      await c.wait(3);
      pay += 14;
    }
    const dmg = Math.max(0, 1000 - bus_.health);
    const total = Math.max(20, pay + (late === 0 ? 30 : 0) - Math.round(dmg * 0.05));
    g.economy.earn(total, `Service de bus ligne ${route.short}`);
    c.m.stats.bus = (c.m.stats.bus ?? 0) + 1;
    bus.emit('notify', { text: `Service terminé : ${total} € ${late === 0 ? '(ponctuel : prime de 30 €)' : `(${late} arrêt(s) en retard)`}`, kind: 'money', ms: 5000 });
  },
};

const jobChrono: MissionDef = {
  id: 'job_chrono', title: 'Défi : Tour du Vieux-Port', kind: 'emploi',
  async run(c) {
    const g = c.game;
    // points de passage le long des quais réels
    const names = ['Quai du Port', 'Quai des Belges', 'Quai Rive-Neuve'];
    const pts: { x: number; z: number; label: string }[] = [];
    for (const nm of names) {
      const e = g.world.graph.edges.find((ed) => g.world.graph.edgeName(ed).startsWith(nm.split(' ').slice(0, 3).join(' ')) && ed.flags & EdgeFlag.Car && ed.length > 40);
      if (!e) continue;
      const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
      g.world.graph.sample(e, e.length / 2, p);
      pts.push({ x: p.x, z: p.z, label: nm });
    }
    if (pts.length < 2) { c.m.fail('Parcours indisponible.'); return; }
    const start = pts[0];
    c.objective('Rejoindre la ligne de départ en véhicule', start.label);
    await c.reach(start.x, start.z, 'Départ', { radius: 6, vehicleOnly: true });
    const t0 = g.time;
    for (const p of [...pts.slice(1), start]) {
      c.objective('Défi chronométré', `Passez par : ${p.label}`);
      await c.reach(p.x, p.z, p.label, { radius: 9 });
    }
    const t = g.time - t0;
    const medal = t < 55 ? 'or' : t < 75 ? 'argent' : t < 100 ? 'bronze' : '';
    if (!c.m.stats.raceBest || t < c.m.stats.raceBest) c.m.stats.raceBest = t;
    const gain = medal === 'or' ? 300 : medal === 'argent' ? 150 : medal === 'bronze' ? 60 : 0;
    if (gain) g.economy.earn(gain, `Défi Vieux-Port (${medal})`);
    bus.emit('notify', { text: `Temps : ${t.toFixed(1)} s ${medal ? `— médaille d'${medal} (+${gain} €)` : '— pas de médaille'}`, kind: gain ? 'money' : 'info', ms: 6000 });
  },
};
