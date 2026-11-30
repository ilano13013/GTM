// Moteur de scénario déclaratif : une mission est une liste d'étapes (dialogues, trajets, poursuites, filatures,
// bagarres, fuites, courses, bateau, collectes, photos, passagers, choix, embranchements, réputation…).
// Chaque étape s'appuie sur les primitives de MissionContext. Un mode « pilote automatique » (tests) accomplit
// chaque étape à la place du joueur en passant par les mêmes objets du jeu (véhicules, PNJ, police).
import * as THREE from 'three';
import { bus } from '../../core/EventBus';
import { lonLatToLocal } from '../../world/Landmarks';
import { EdgeFlag } from '../../world/types';
import type { CharacterModel, CarModel } from '../../assets/Assets';
import type { Weather } from '../../world/Environment';
import type { MissionContext, MissionDef } from '../Missions';
import type { Ped } from '../Pedestrians';
import type { Vehicle } from '../../actors/Vehicle';

export type Pt = [number, number]; // longitude, latitude (WGS84)
export type Rep = 'gaby' | 'ines' | 'police' | 'quartier';
type Line = [string, string];

export type Step =
  | { t: 'msg'; from: string; text: string }
  | { t: 'say'; lines: Line[] }
  | { t: 'meet'; who: string; model: CharacterModel; at: Pt; label?: string; hint?: string; lines: Line[]; car?: boolean }
  | { t: 'go'; at: Pt; label: string; hint?: string; car?: boolean; foot?: boolean; r?: number; time?: number }
  | { t: 'getCar'; model: CarModel; at: Pt; label: string; paint?: number }
  | { t: 'drive'; to: Pt; label: string; hint?: string; time?: number; careful?: number; passenger?: { name: string; model: CharacterModel; lines?: Line[] } }
  | { t: 'chase'; label: string; hint?: string; model?: CarModel; from: Pt; speed?: number; time?: number }
  | { t: 'runner'; label: string; model: CharacterModel; from: Pt; time?: number }
  | { t: 'tail'; label: string; hint?: string; model?: CarModel; from: Pt; time: number; min?: number; max?: number }
  | { t: 'fight'; at: Pt; label: string; n: number; models?: CharacterModel[] }
  | { t: 'escape'; level: number }
  | { t: 'race'; label: string; rival: string; pts: Pt[]; par: number; car?: CarModel }
  | { t: 'boat'; to: Pt; label: string; kind?: 'pointu' | 'semirigide'; from?: Pt; time?: number }
  | { t: 'collect'; label: string; items: [Pt, string][]; time?: number }
  | { t: 'photo'; at: Pt; label: string }
  | { t: 'choice'; key: string; title: string; options: [string, string][] }
  | { t: 'if'; key: string; is: string | string[]; then: Step[]; else?: Step[] }
  | { t: 'ifRep'; who: Rep; min: number; then: Step[]; else?: Step[] }
  | { t: 'rep'; who: Rep; d: number }
  | { t: 'pay'; amount: number; label: string }
  | { t: 'hour'; from: number; to: number; label: string }
  | { t: 'weather'; w: Weather }
  | { t: 'banner'; title: string; sub: string }
  | { t: 'contact'; name: string }
  | { t: 'wait'; s: number }
  | { t: 'ending'; id: 'bonnemere' | 'pharenoir' | 'large'; title: string; text: string[] }
  | { t: 'stat'; key: string; d: number }
  | { t: 'activity'; kind: 'petanque' | 'peche' | 'foot'; n: number; label: string; at: Pt };

export interface StoryDef {
  id: string; title: string; kind: 'histoire' | 'secondaire';
  /** point de départ (marqueur sur la carte, lancement en s'y rendant) */
  start: Pt;
  requires?: string[];
  /** condition supplémentaire (choix) */
  when?: (s: StoryState) => boolean;
  /** catégorie affichée (fil Momo, courses…) */
  arc?: string;
  steps: Step[];
}

export interface StoryState {
  choices: Record<string, string>;
  rep: Record<Rep, number>;
  ending: string | null;
}

export const L = (p: Pt): [number, number] => lonLatToLocal(p[0], p[1]);

function road(c: MissionContext, x: number, z: number): { x: number; z: number; heading: number } {
  const g = c.game;
  const n = g.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 4 && !(e.flags & EdgeFlag.Tunnel), 200);
  if (!n) return { x, z, heading: 0 };
  const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
  g.world.graph.sample(n.edge, n.s, p);
  const off = n.edge.width / 2 - 1.2;
  return { x: p.x - p.dz * off, z: p.z + p.dx * off, heading: Math.atan2(p.dx, p.dz) };
}
function walk(c: MissionContext, x: number, z: number): { x: number; z: number } {
  const n = c.game.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped), 150);
  return n ? { x: n.px, z: n.pz } : { x, z };
}
function sea(c: MissionContext, x: number, z: number): { x: number; z: number } {
  const w = c.game.world;
  for (let r = 0; r < 300; r += 6) for (let k = 0; k < 16; k++) {
    const px = x + Math.cos(k / 16 * Math.PI * 2) * r, pz = z + Math.sin(k / 16 * Math.PI * 2) * r;
    if (w.isSea(px, pz) && w.isSea(px + 5, pz) && w.isSea(px - 5, pz) && w.isSea(px, pz + 5) && w.isSea(px, pz - 5)) return { x: px, z: pz };
  }
  return { x, z };
}

/** Délai réaliste : itinéraire routier depuis la position actuelle, ~43 km/h de moyenne, jamais moins que la valeur écrite. */
function fairTime(c: MissionContext, x: number, z: number, min: number): number {
  const f = c.game.focus;
  const r = c.game.world.graph.route(f.x, f.z, x, z, 'car');
  const len = r ? r.length : Math.hypot(x - f.x, z - f.z) * 1.4;
  return Math.max(min, Math.round((len / 12 + 25) / 5) * 5);
}

/** Pilote automatique : déplace le joueur (et sa monture) au point voulu. */
export function autoMove(c: MissionContext, x: number, z: number, needCar = false): void {
  const g = c.game, p = g.player;
  const y = g.world.heights.height(x, z);
  if (needCar && !p.vehicle) {
    const r = road(c, x, z);
    const v = c.spawnVehicleNow('sedan', r.x, r.z, r.heading);
    c.m.ps.enterVehicleNow(v);
  }
  const v = p.vehicle;
  if (v?.body) {
    v.body.setTranslation({ x, y: y + 0.8, z }, true);
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  } else if (p.ride) {
    p.ride.disablePhysics();
    p.ride.place(new THREE.Vector3(x, p.ride.spec.boat ? 0.2 : y, z), p.ride.heading);
    p.ride.enablePhysics(g.phys);
  } else p.teleport(new THREE.Vector3(x, y, z));
  // (pas de pas de simulation ici : l'appel peut venir d'un pas en cours — monde Rapier non réentrant)
}

export class StoryRunner {
  constructor(private c: MissionContext) {}
  private get g() { return this.c.game; }
  private get auto(): boolean { return this.c.m.autoplay; }
  private get st(): StoryState { return this.c.m.story; }

  async run(steps: Step[]): Promise<void> {
    for (const s of steps) { this.c.check(); await this.step(s); }
  }

  private async step(s: Step): Promise<void> {
    const c = this.c, g = this.g;
    switch (s.t) {
      case 'msg': c.m.phone.message(s.from, s.text); if (!c.m.phone.contacts.includes(s.from)) c.m.phone.contacts.push(s.from); return;
      case 'say': for (const [w, t] of s.lines) await c.say(w, t, this.auto ? 50 : undefined); return;
      case 'contact': if (!c.m.phone.contacts.includes(s.name)) c.m.phone.contacts.push(s.name); return;
      case 'banner': c.m.banner?.(s.title, s.sub); return;
      case 'weather': g.setWeather(s.w); return;
      case 'wait': await c.wait(this.auto ? 0.05 : s.s); return;
      case 'rep': this.st.rep[s.who] = Math.max(-100, Math.min(100, (this.st.rep[s.who] ?? 0) + s.d)); if (Math.abs(s.d) >= 5) bus.emit('notify', { text: `Réputation ${({ gaby: 'Gaby', ines: 'Inès', police: 'police', quartier: 'quartier' } as const)[s.who]} ${s.d > 0 ? '+' : ''}${s.d}`, kind: 'info', ms: 2000 }); return;
      case 'stat': c.m.stats[s.key] = (c.m.stats[s.key] ?? 0) + s.d; return;
      case 'pay': c.reward(s.amount, s.label); return;
      case 'if': { const v = this.st.choices[s.key]; const ok = Array.isArray(s.is) ? s.is.includes(v) : v === s.is; await this.run(ok ? s.then : s.else ?? []); return; }
      case 'ifRep': await this.run((this.st.rep[s.who] ?? 0) >= s.min ? s.then : s.else ?? []); return;
      case 'choice': {
        const v = await c.m.choose(s.title, s.options);
        this.st.choices[s.key] = v;
        return;
      }
      case 'meet': {
        const [x, z] = L(s.at);
        const w = s.car ? road(c, x, z) : walk(c, x, z);
        c.objective(s.label ?? `Retrouver ${s.who}`, s.hint ?? '');
        const npc = await c.spawnNpc(s.model, w.x + 1.2, w.z, 0, 'talk');
        if (this.auto) autoMove(c, w.x, w.z);
        await c.reach(w.x, w.z, s.who, { radius: s.car ? 7 : 4 });
        if (g.player.vehicle && !s.car) c.m.ps.exitVehicle();
        const pos = npc.root.position;
        if (this.auto) { for (const [who, t] of s.lines) await c.say(who, t, 50); return; }
        await c.cutscene(new THREE.Vector3(pos.x + 4, pos.y + 2.4, pos.z + 3.5), pos.clone().add(new THREE.Vector3(0, 1.45, 0)), async () => {
          for (const [who, t] of s.lines) await c.say(who, t);
        });
        return;
      }
      case 'go': {
        const [x, z] = L(s.at);
        const w = s.car ? road(c, x, z) : walk(c, x, z);
        c.objective(s.label, s.hint ?? '');
        const expired = s.time ? c.timer(s.label, fairTime(c, w.x, w.z, s.time)) : null;
        if (this.auto) autoMove(c, w.x, w.z, s.car);
        const mk = c.marker(w.x, w.z, s.label, { radius: s.r ?? (s.car ? 6 : 3.5) });
        await c.until(() => {
          const p = g.focus, inV = !!g.player.mount;
          if (s.car && !inV) return false;
          if (s.foot && inV) return false;
          return Math.hypot(p.x - w.x, p.z - w.z) < (s.r ?? (s.car ? 6 : 3.5)) + (inV ? 2 : 0);
        }, Infinity, () => { if (expired?.()) c.m.fail('Trop tard !'); });
        c.removeMarker(mk);
        c.m.nav.clear();
        if (expired) c.clearTimer();
        return;
      }
      case 'getCar': {
        const [x, z] = L(s.at);
        const r = road(c, x, z);
        const v = await c.spawnVehicle(s.model, r.x, r.z, r.heading, s.paint);
        c.objective(s.label, 'Montez à bord (F)');
        const mk = c.marker(r.x, r.z, s.label, { radius: 2.5 });
        if (this.auto) { autoMove(c, r.x + 2, r.z); c.m.ps.enterVehicleNow(v); }
        await c.until(() => g.player.vehicle === v);
        c.removeMarker(mk);
        c.m.nav.clear();
        c.vars.car = v;
        return;
      }
      case 'drive': {
        const [x, z] = L(s.to);
        const r = road(c, x, z);
        let passenger: { name: string; model: CharacterModel; lines?: Line[] } | undefined = s.passenger;
        let expired: (() => boolean) | null = null;
        if (!g.player.vehicle) {
          c.objective('Montez dans un véhicule', s.label);
          if (this.auto) autoMove(c, g.focus.x, g.focus.z, true);
          await c.until(() => !!g.player.vehicle);
        }
        if (s.time) expired = c.timer(s.label, fairTime(c, r.x, r.z, s.time));
        const v0 = g.player.vehicle!;
        const hp0 = v0.health;
        c.objective(s.label, s.hint ?? (passenger ? `Passager : ${passenger.name}` : ''));
        if (passenger?.lines) for (const [w, t] of passenger.lines) bus.emit('subtitle', { speaker: w, text: t, ms: 3500 });
        if (this.auto) autoMove(c, r.x, r.z, true);
        const mk = c.marker(r.x, r.z, s.label, { radius: 7 });
        await c.until(() => {
          const v = g.player.vehicle;
          return !!v && v.speed < 4 && Math.hypot(g.focus.x - r.x, g.focus.z - r.z) < 9;
        }, Infinity, () => {
          if (expired?.()) c.m.fail('Trop tard !');
          if (s.careful && v0.health < hp0 - s.careful) c.m.fail(passenger ? `${passenger.name} est descendu, furieux : conduite trop brutale.` : 'Le chargement est abîmé.');
        });
        c.removeMarker(mk);
        c.m.nav.clear();
        if (expired) c.clearTimer();
        passenger = undefined;
        return;
      }
      case 'chase': {
        const [x, z] = L(s.from);
        const n = g.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 5 && !(e.flags & EdgeFlag.Tunnel), 300);
        if (!n) return;
        if (!g.player.vehicle) {
          c.objective('Prenez un véhicule', s.label);
          if (this.auto) autoMove(c, n.px + 15, n.pz + 15, true);
          await c.until(() => !!g.player.vehicle);
        }
        const car = c.m.traffic.spawnAt(n.edge, n.s, 1, s.model ?? 'sedanSports');
        car.flee = true;
        car.mission = true;
        c.aiCars.push(car);
        car.maxSpeed = s.speed ?? 15;
        c.objective(s.label, s.hint ?? 'Percutez le véhicule pour l\'immobiliser');
        const expired = c.timer('Poursuite', s.time ?? 180);
        let lastBlip = 0;
        const ok = await c.until(() => car.state === 'wreck', Infinity, () => {
          car.maxSpeed = s.speed ?? 15;
          if (g.time - lastBlip > 0.2) {
            lastBlip = g.time;
            c.m.map.blips = c.m.map.blips.filter((b) => b.label !== `★ ${s.label}`);
            c.m.map.blips.push({ x: car.pos.x, z: car.pos.z, color: '#e04a3a', label: `★ ${s.label}`, pulse: true, size: 12 });
          }
          if (this.auto && car.pos.distanceTo(g.focus) > 0) { autoMove(c, car.pos.x - 8, car.pos.z, true); c.m.traffic.wreck(car); }
          if (!c.m.traffic.cars.includes(car) || expired()) c.m.fail('Le véhicule s\'est échappé.');
        });
        c.m.map.blips = c.m.map.blips.filter((b) => b.label !== `★ ${s.label}`);
        c.clearTimer();
        if (ok) c.vars.chased = car.pos.clone();
        return;
      }
      case 'runner': {
        const [x, z] = L(s.from);
        const w = walk(c, x, z);
        const p = await c.m.peds.spawnAs(s.model, new THREE.Vector3(w.x, g.world.heights.height(w.x, w.z), w.z), 'flee');
        if (!p) return;
        p.keep = true; p.nonLethal = true; p.timer = 1e9;
        c.peds.push(p);
        c.objective(s.label, 'Rattrapez-le à pied (Maj : sprint)');
        if (this.auto) autoMove(c, w.x + 12, w.z + 12);
        const expired = c.timer('Course à pied', s.time ?? 90);
        await c.until(() => p.mood === 'down' || p.pos.distanceTo(g.player.position) < 1.6, Infinity, () => {
          if (p.mood === 'flee') { p.fleeFrom.copy(g.player.position); p.timer = 1e9; }
          if (this.auto) autoMove(c, p.pos.x + 1, p.pos.z);
          if (expired()) c.m.fail('Il vous a semé.');
        });
        c.clearTimer();
        p.mood = 'down'; p.timer = 1e9; p.char.play('Death01', { hold: true });
        bus.emit('notify', { text: 'Rattrapé !', kind: 'info', ms: 1500 });
        return;
      }
      case 'tail': {
        const [x, z] = L(s.from);
        const n = g.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 5 && !(e.flags & EdgeFlag.Tunnel), 300);
        if (!n) return;
        if (!g.player.vehicle) {
          c.objective('Prenez un véhicule', s.label);
          if (this.auto) autoMove(c, n.px + 20, n.pz + 20, true);
          await c.until(() => !!g.player.vehicle);
        }
        const car = c.m.traffic.spawnAt(n.edge, n.s, 1, s.model ?? 'suvLuxury');
        car.maxSpeed = 11;
        car.mission = true;
        c.aiCars.push(car);
        const min = s.min ?? 12, max = s.max ?? 90;
        let t = 0, tooClose = 0, lost = 0, lastMove = -9;
        c.objective(s.label, s.hint ?? `Suivez-le sans vous faire repérer (entre ${min} et ${max} m)`);
        await c.until(() => t >= s.time, Infinity, (dt) => {
          car.maxSpeed = 11;
          if (this.auto && g.time - lastMove > 1.5) { lastMove = g.time; autoMove(c, car.pos.x - 35 * Math.sin(car.heading), car.pos.z - 35 * Math.cos(car.heading), true); }
          const d = car.pos.distanceTo(g.focus);
          c.m.map.blips = c.m.map.blips.filter((b) => b.label !== `★ ${s.label}`);
          c.m.map.blips.push({ x: car.pos.x, z: car.pos.z, color: '#f2b632', label: `★ ${s.label}`, pulse: true, size: 11 });
          if (d < min) { tooClose += dt; if (tooClose > 3) c.m.fail('Vous avez été repéré !'); } else tooClose = Math.max(0, tooClose - dt);
          lost = d > max * 1.6 ? lost + dt : 0;
          if (lost > 5 || !c.m.traffic.cars.includes(car)) c.m.fail('Vous l\'avez perdu de vue.');
          if (d <= max || this.auto) t += dt * (this.auto ? 20 : 1); // pilote automatique : durée raccourcie
          c.m.hud.timer = { label: 'Filature', until: g.time + (s.time - t) };
        });
        c.clearTimer();
        c.m.map.blips = c.m.map.blips.filter((b) => b.label !== `★ ${s.label}`);
        car.maxSpeed = 0;
        c.vars.tailEnd = car.pos.clone();
        return;
      }
      case 'fight': {
        const [x, z] = L(s.at);
        const w = walk(c, x, z);
        c.objective(s.label, 'Rejoignez le lieu');
        if (this.auto) autoMove(c, w.x, w.z);
        await c.reach(w.x, w.z, s.label, { radius: 12 });
        if (g.player.vehicle) c.m.ps.exitVehicle();
        const foes: Ped[] = [];
        const models = s.models ?? ['m_punk', 'm_casual2', 'f_punk'];
        for (let k = 0; k < s.n; k++) {
          const a = (k / s.n) * Math.PI * 2;
          const p = await c.m.peds.spawnAs(models[k % models.length], new THREE.Vector3(w.x + Math.cos(a) * 5, g.world.heights.height(w.x, w.z), w.z + Math.sin(a) * 5), 'idle');
          if (!p) continue;
          p.keep = true; p.nonLethal = true; p.aggressive = true; p.mood = 'fight'; p.health = 54;
          foes.push(p); c.peds.push(p);
        }
        c.objective(s.label, `Mettez-les K.O. à mains nues (${foes.length})`);
        await c.until(() => foes.every((p) => p.mood === 'down' || p.mood === 'dead' || !c.m.peds.peds.includes(p)), Infinity, () => {
          for (const p of foes) if (p.mood === 'walk' || p.mood === 'flee') { p.mood = 'fight'; }
          if (this.auto) for (const p of foes) if (p.mood === 'fight') c.m.peds.hit(p, 60, g.player.position);
        });
        bus.emit('notify', { text: 'Bagarre gagnée.', kind: 'info', ms: 1500 });
        return;
      }
      case 'escape': {
        if (c.m.police.level < s.level) c.m.police.setLevel(s.level);
        c.objective('Semez la police', `Niveau de recherche ${s.level}`);
        if (this.auto) c.m.police.reset();
        await c.until(() => c.m.police.level === 0);
        return;
      }
      case 'race': {
        const pts = s.pts.map((p) => { const [x, z] = L(p); return road(c, x, z); });
        if (s.car) {
          const v = await c.spawnVehicle(s.car, pts[0].x, pts[0].z, pts[0].heading);
          c.objective(`Course : ${s.label}`, 'Montez dans la voiture de course');
          if (this.auto) c.m.ps.enterVehicleNow(v);
          await c.until(() => g.player.vehicle === v);
        } else {
          c.objective(`Course : ${s.label}`, 'Rejoignez la ligne de départ en véhicule');
          if (this.auto) autoMove(c, pts[0].x, pts[0].z, true);
          await c.reach(pts[0].x, pts[0].z, 'Départ', { radius: 8 });
          if (!g.player.mount) await c.until(() => !!g.player.mount);
        }
        // temps à battre : itinéraire routier réel (sens uniques compris) à ~50 km/h de moyenne + 8 s par point de passage
        let len = 0;
        for (let i = 1; i < pts.length; i++) {
          const r = g.world.graph.route(pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z, 'car');
          len += r ? r.length : Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) * 1.4;
        }
        const par = Math.max(s.par, Math.round((len / 14 + 8 * (pts.length - 1)) / 5) * 5);
        await c.say('Starter', `${s.rival} a établi ${par.toFixed(0)} s sur ${(len / 1000).toFixed(1)} km. 3… 2… 1… Partez !`, this.auto ? 50 : 2600);
        const t0 = g.time;
        for (let i = 1; i < pts.length; i++) {
          c.objective(`Course : ${s.label}`, `Point ${i}/${pts.length - 1} · Temps à battre : ${par.toFixed(0)} s`);
          c.m.hud.timer = { label: s.rival, until: t0 + par };
          if (this.auto) autoMove(c, pts[i].x, pts[i].z, true);
          await c.reach(pts[i].x, pts[i].z, `Point ${i}`, { radius: 10 });
        }
        const t = this.auto ? par * 0.9 : g.time - t0;
        c.clearTimer();
        if (t > par) { c.m.fail(`Course perdue : ${t.toFixed(1)} s contre ${par.toFixed(1)} s pour ${s.rival}.`); return; }
        bus.emit('notify', { text: `Victoire ! ${t.toFixed(1)} s (${s.rival} : ${par.toFixed(1)} s)`, kind: 'money', ms: 4000 });
        const key = `course_${s.label}`;
        if (!c.m.stats[key] || t < c.m.stats[key]) c.m.stats[key] = Math.round(t * 10) / 10;
        return;
      }
      case 'boat': {
        if (!g.player.ride?.spec.boat) {
          const [fx, fz] = s.from ? L(s.from) : [g.focus.x, g.focus.z];
          const p = sea(c, fx, fz);
          const r = c.m.spawnRide?.(s.kind ?? 'semirigide', p.x, p.z);
          c.objective('Montez dans le bateau', 'Approchez-vous et appuyez sur F');
          if (r) {
            const mk = c.marker(p.x, p.z, 'Bateau', { radius: 4 });
            if (this.auto) { autoMove(c, p.x, p.z); c.m.ps.mountRide(r, false); }
            await c.until(() => g.player.ride === r);
            c.removeMarker(mk);
          }
        }
        const [x, z] = L(s.to);
        const p = sea(c, x, z);
        c.objective(s.label, 'Naviguez jusqu\'au repère');
        const expired = s.time ? c.timer(s.label, Math.max(s.time, Math.round(Math.hypot(p.x - g.focus.x, p.z - g.focus.z) / 11 + 30))) : null;
        if (this.auto) autoMove(c, p.x, p.z);
        const mk = c.marker(p.x, p.z, s.label, { radius: 15 });
        await c.until(() => Math.hypot(g.focus.x - p.x, g.focus.z - p.z) < 17, Infinity, () => { if (expired?.()) c.m.fail('Trop tard : le bateau est arrivé avant vous.'); });
        c.removeMarker(mk);
        c.m.nav.clear();
        if (expired) c.clearTimer();
        return;
      }
      case 'collect': {
        const items = s.items.map(([pt, label]) => { const [x, z] = L(pt); const w = walk(c, x, z); return { ...w, label, done: false }; });
        let route = 0, px = g.focus.x, pz = g.focus.z;
        for (const it of items) { route += Math.hypot(it.x - px, it.z - pz) * 1.4; px = it.x; pz = it.z; }
        const expired = s.time ? c.timer(s.label, Math.max(s.time, Math.round(route / 10 + 30 * items.length))) : null;
        for (const it of items) {
          c.objective(s.label, `${it.label} (${items.filter((i) => i.done).length + 1}/${items.length})`);
          if (this.auto) autoMove(c, it.x, it.z);
          await c.until(() => Math.hypot(g.focus.x - it.x, g.focus.z - it.z) < 4, Infinity, () => {
            if (!c.markers.length) c.marker(it.x, it.z, it.label, { radius: 2.5 });
            if (expired?.()) c.m.fail('Temps écoulé.');
          });
          c.markers.forEach((m) => c.removeMarker(m));
          it.done = true;
          bus.emit('notify', { text: `Trouvé : ${it.label}`, kind: 'info', ms: 1500 });
        }
        if (expired) c.clearTimer();
        return;
      }
      case 'photo': {
        const [x, z] = L(s.at);
        const w = walk(c, x, z);
        c.objective(`Photographier : ${s.label}`, 'Approchez-vous puis appuyez sur E');
        if (this.auto) autoMove(c, w.x, w.z);
        await c.reach(w.x, w.z, s.label, { radius: 25 });
        if (!this.auto) { c.objective(`Photographier : ${s.label}`, 'Appuyez sur E'); await c.until(() => g.input.wasPressed('interact')); }
        c.m.phone.snap?.();
        bus.emit('notify', { text: `Photo : ${s.label}`, kind: 'info', ms: 1500 });
        return;
      }
      case 'hour': {
        const ok = () => { const h = g.clock.hours; return s.from < s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to; };
        if (ok()) return;
        c.objective(s.label, `Revenez entre ${s.from} h et ${s.to % 24} h (dormez chez vous ou F9 : +1 h)`);
        if (this.auto) { g.clock.minutes = s.from * 60 + 1; }
        await c.until(ok);
        return;
      }
      case 'activity': {
        const count = () => c.m.activityCount?.(s.kind) ?? 0;
        const [x, z] = L(s.at);
        const w = walk(c, x, z);
        c.objective(s.label, 'Rendez-vous sur place');
        if (this.auto) autoMove(c, w.x, w.z);
        await c.reach(w.x, w.z, s.label, { radius: 30 });
        const n0 = count();
        const what = { petanque: 'parties de pétanque gagnées', peche: 'poissons pêchés', foot: 'matchs de football gagnés' }[s.kind];
        await c.until(() => count() - n0 >= s.n, Infinity, () => {
          c.objective(s.label, `${Math.min(s.n, count() - n0)}/${s.n} ${what}`);
          if (this.auto) c.m.activityCount?.(s.kind, 1);
        });
        return;
      }
      case 'ending': {
        this.st.ending = s.id;
        c.m.stats[`fin_${s.id}`] = 1;
        await c.m.showEnding(s.title, s.text, this.auto);
        return;
      }
    }
  }
}

/** Convertit une définition déclarative en mission exécutable. */
export function toMission(d: StoryDef): MissionDef & { story: StoryDef } {
  return {
    id: d.id, title: d.title, kind: d.kind === 'histoire' ? 'histoire' : 'secondaire', requires: d.requires, story: d,
    async run(c) { await new StoryRunner(c).run(d.steps); },
  };
}

export type { Vehicle };
