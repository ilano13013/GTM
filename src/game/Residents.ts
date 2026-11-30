// Habitants persistants : chaque cellule de 300 m de la ville abrite quelques résidents fictifs, générés de façon
// déterministe (même graine → mêmes personnes, chaque partie, chaque jour). Chacun a un nom, un métier, un domicile,
// un lieu de travail et des loisirs, et un emploi du temps selon le jour de la semaine (avec de petites variations
// quotidiennes). Sa position découle de l'heure : il dort chez lui, part travailler, déjeune en terrasse, joue
// aux boules, va à la plage le week-end… On le retrouve donc au même endroit d'un jour à l'autre.
// Mémoire sauvegardée : rencontre (il se souvient du joueur), blessure (il reste chez lui le lendemain), décès.
import * as THREE from 'three';
import type { CharacterModel } from '../assets/Assets';
import { EdgeFlag } from '../world/types';
import type { Game } from './Game';
import type { Pedestrians, Ped } from './Pedestrians';
import type { Shops } from './Shops';

const CELL = 300;
const PER_CELL = 5;
const FIRST_M = ['Marius', 'César', 'Karim', 'Nordine', 'Jules', 'Mehdi', 'Antoine', 'Lucas', 'Rachid', 'Thomas', 'Paul', 'Hugo'];
const FIRST_F = ['Fanny', 'Honorine', 'Sofia', 'Léa', 'Inès', 'Chloé', 'Yasmine', 'Manon', 'Camille', 'Amina', 'Zoé', 'Nadia'];
const FEM: Record<string, string> = { 'commerçant': 'commerçante', 'employé de bureau': 'employée de bureau', ouvrier: 'ouvrière', 'étudiant': 'étudiante', 'retraité': 'retraitée', serveur: 'serveuse' };
const LAST = ['Fabre', 'Martin', 'Benali', 'Rossi', 'Garcia', 'Nguyen', 'Mercier', 'Haddad', 'Blanc', 'Giraud', 'Ferrandi', 'Coste', 'Durand', 'Ouali', 'Peyre', 'Santini'];
const MODELS: CharacterModel[] = ['m_casual', 'm_casual2', 'f_casual', 'f_formal', 'm_suit', 'f_suit', 'm_worker', 'f_worker', 'm_punk', 'f_punk', 'm_beach'];

type Job = 'commerçant' | 'employé de bureau' | 'ouvrier' | 'étudiant' | 'retraité' | 'serveur';
type Place = 'home' | 'work' | 'lunch' | 'leisure' | 'shop';
interface Slot { from: number; to: number; at: Place; label: string }
export interface Resident {
  id: string; name: string; model: CharacterModel; job: Job;
  home: [number, number]; work: [number, number]; lunch: [number, number]; leisure: [number, number]; shop: [number, number];
  leisureLabel: string; workLabel: string;
  /** féminin (accords) */
  fem: boolean;
}
export interface ResidentMemory { met?: number; hurtDay?: number; dead?: boolean }

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (a: number, b: number, c = 0) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0;

export class Residents {
  private cells = new Map<string, Resident[]>();
  private spawned = new Map<string, Ped>();
  /** arrivé à destination pour ce créneau (id → clé jour/créneau) : il est entré dans le bâtiment */
  private arrived = new Map<string, string>();
  memory: Record<string, ResidentMemory> = {};
  private timer = 0;
  private creating = 0;

  constructor(private game: Game, private peds: Pedestrians, private shops: () => Shops | null, private terraces: () => { name: string; x: number; z: number }[], private bouleSpots: () => { name: string; x: number; z: number }[]) {
    peds.onHit = (p, killed) => {
      const r = p.resident;
      if (!r) return;
      const m = (this.memory[r.id] ??= {});
      if (killed) m.dead = true; else m.hurtDay = this.game.clock.day;
    };
    peds.talkHook = (p) => this.talk(p);
  }

  /** Résidents d'une cellule (génération déterministe). */
  cell(cx: number, cz: number): Resident[] {
    const key = `${cx},${cz}`;
    const got = this.cells.get(key);
    if (got) return got;
    const g = this.game, out: Resident[] = [];
    const R = rng(hash(cx, cz, 13055));
    const walk = (x: number, z: number, max = 160) => g.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped) && !(e.flags & EdgeFlag.Tunnel), max);
    for (let k = 0; k < PER_CELL; k++) {
      const hx = (cx + R()) * CELL, hz = (cz + R()) * CELL;
      const h = walk(hx, hz);
      if (!h || g.world.isSea(h.px, h.pz)) { R(); R(); R(); continue; }
      const jobs: Job[] = ['commerçant', 'employé de bureau', 'ouvrier', 'étudiant', 'retraité', 'serveur'];
      const job = jobs[Math.floor(R() * jobs.length)];
      const firstR = R(), last = LAST[Math.floor(R() * LAST.length)];
      let model = MODELS[Math.floor(R() * MODELS.length)];
      if (job === 'ouvrier') model = R() < 0.7 ? 'm_worker' : 'f_worker'; else R();
      const fem = model.startsWith('f_');
      const first = fem ? FIRST_F[Math.floor(firstR * FIRST_F.length)] : FIRST_M[Math.floor(firstR * FIRST_M.length)];
      // lieu de travail : un commerce de la ville pour commerçants et serveurs, sinon un point à 0,3–2 km
      let work: [number, number], workLabel = 'au travail';
      const sh = this.shops();
      const ang = R() * Math.PI * 2, dist = 300 + R() * 1700;
      const w = walk(h.px + Math.cos(ang) * dist, h.pz + Math.sin(ang) * dist, 400);
      work = w ? [w.px, w.pz] : [h.px, h.pz];
      if (sh && (job === 'commerçant' || job === 'serveur')) {
        const cand = sh.list.filter((s) => (job === 'serveur' ? s.def.kind === 'bar' || s.def.kind === 'club' : s.def.kind !== 'club'));
        const s = cand[Math.floor(R() * cand.length)];
        if (s) { work = [s.door.x, s.door.z]; workLabel = `à ${s.def.name}`; }
      } else if (job === 'étudiant') workLabel = 'en cours'; else if (job === 'employé de bureau') workLabel = 'au bureau'; else if (job === 'ouvrier') workLabel = 'sur le chantier';
      const near = <T extends { x: number; z: number }>(l: T[]) => l.slice().sort((a, b) => Math.hypot(a.x - h.px, a.z - h.pz) - Math.hypot(b.x - h.px, b.z - h.pz))[0];
      const ter = near(this.terraces()) ?? { name: 'une terrasse', x: h.px, z: h.pz };
      const boule = near(this.bouleSpots());
      const beach = near((g.world.meta.sites ?? []).filter((s) => s.k === 'plage'));
      const leisureKind = R();
      let leisure: [number, number] = [ter.x, ter.z], leisureLabel = `en terrasse (${ter.name})`;
      if (leisureKind < 0.35 && boule) { leisure = [boule.x, boule.z]; leisureLabel = `aux boules (${boule.name})`; }
      else if (leisureKind < 0.6 && beach) { leisure = [beach.x, beach.z]; leisureLabel = `à la plage (${beach.name})`; }
      const shopSpot = sh ? near(sh.list.map((s) => ({ x: s.door.x, z: s.door.z, name: s.def.name }))) : null;
      out.push({
        id: `r${cx}_${cz}_${k}`, name: `${first} ${last}`, model, job, home: [h.px, h.pz], work, lunch: [ter.x, ter.z], leisure,
        shop: shopSpot ? [shopSpot.x, shopSpot.z] : [h.px, h.pz], leisureLabel, workLabel, fem,
      });
    }
    this.cells.set(key, out);
    return out;
  }

  /** Emploi du temps du jour (semaine / week-end), décalé de quelques minutes selon la personne et le jour. */
  schedule(r: Resident, day: number): Slot[] {
    const R = rng(hash(r.id.length * 7919 + r.name.charCodeAt(0), day, r.home[0] | 0));
    const j = () => (R() - 0.5) * 0.5; // ± 15 min
    const dow = (2 + day) % 7; // 0 = dimanche
    const weekend = dow === 0 || dow === 6;
    const home = r.fem ? 'chez elle' : 'chez lui';
    const m = this.memory[r.id];
    if (m?.hurtDay !== undefined && day - m.hurtDay <= 1) return [{ from: 0, to: 24, at: 'home', label: `${home}, en convalescence` }];
    if (weekend || r.job === 'retraité') {
      return [
        { from: 0, to: 9 + j(), at: 'home', label: home },
        { from: 9, to: 11.5 + j(), at: 'shop', label: 'aux courses' },
        { from: 11.5, to: 12.5, at: 'home', label: home },
        { from: 12.5, to: 14.5 + j(), at: 'lunch', label: 'au restaurant' },
        { from: 14.5, to: 15.5, at: 'home', label: `${home} (sieste)` },
        { from: 15.5, to: 19 + j(), at: 'leisure', label: r.leisureLabel },
        { from: 19, to: 24, at: 'home', label: home },
      ].map((s, i, a) => ({ ...s, from: i ? a[i - 1].to : 0 })) as Slot[];
    }
    const start = r.job === 'commerçant' ? 6.5 : r.job === 'ouvrier' ? 7.5 : 8.5;
    return [
      { from: 0, to: start + j(), at: 'home', label: home },
      { from: 0, to: 12 + j(), at: 'work', label: r.workLabel },
      { from: 0, to: 13.5 + j(), at: 'lunch', label: 'en pause déjeuner' },
      { from: 0, to: (r.job === 'commerçant' ? 19 : 17.5) + j(), at: 'work', label: r.workLabel },
      { from: 0, to: 19.5 + j(), at: 'leisure', label: r.leisureLabel },
      { from: 0, to: 24, at: 'home', label: home },
    ].map((s, i, a) => ({ ...s, from: i ? a[i - 1].to : 0 })) as Slot[];
  }

  /** Où se trouve le résident (et ce qu'il fait) à l'instant donné. Les 25 premières minutes d'un créneau sont un trajet. */
  whereIs(r: Resident, day = this.game.clock.day, hours = this.game.clock.hours): { x: number; z: number; slot: number; label: string; travelling: boolean; dest: [number, number]; at: Place } {
    const sch = this.schedule(r, day);
    const i = Math.max(0, sch.findIndex((s) => hours >= s.from && hours < s.to));
    const s = sch[i];
    const dest = r[s.at];
    const prev = i > 0 ? r[sch[i - 1].at] : r.home;
    const travel = 25 / 60;
    const t = (hours - s.from) / travel;
    if (i > 0 && t < 1 && (prev[0] !== dest[0] || prev[1] !== dest[1])) {
      return { x: prev[0] + (dest[0] - prev[0]) * t, z: prev[1] + (dest[1] - prev[1]) * t, slot: i, label: `en route (${s.label})`, travelling: true, dest, at: s.at };
    }
    return { x: dest[0], z: dest[1], slot: i, label: s.label, travelling: false, dest, at: s.at };
  }

  update(dt: number): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1;
    const g = this.game, f = g.focus;
    const cx0 = Math.floor(f.x / CELL), cz0 = Math.floor(f.z / CELL);
    const day = g.clock.day;
    const visible = new Set<string>();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const r of this.cell(cx0 + dx, cz0 + dz)) {
        if (this.memory[r.id]?.dead) continue;
        const w = this.whereIs(r);
        // à l'intérieur (chez lui, au bureau, dans un commerce) : invisible
        const outdoors = w.travelling || w.at === 'lunch' || w.at === 'leisure' || (w.at === 'work' && r.job === 'ouvrier');
        const key = `${day}:${w.slot}`;
        if (!outdoors || this.arrived.get(r.id) === key) continue;
        if (Math.hypot(w.x - f.x, w.z - f.z) > 170) continue;
        visible.add(r.id);
        const p = this.spawned.get(r.id);
        if (p && this.peds.peds.includes(p)) continue;
        if (p) { // retiré par les piétons (arrivé à destination) : il est entré
          this.spawned.delete(r.id);
          if (w.travelling && p.arrived) this.arrived.set(r.id, key);
          continue;
        }
        if (this.creating < 2 && Math.hypot(w.x - f.x, w.z - f.z) > 25) void this.spawn(r, w);
      }
    }
    // ceux qui ne doivent plus être dehors rentrent (on les laisse marcher vers chez eux)
    for (const [id, p] of this.spawned) {
      if (!this.peds.peds.includes(p)) { this.spawned.delete(id); continue; }
      if (!visible.has(id) && p.mood !== 'flee' && p.mood !== 'dead' && p.mood !== 'down') {
        const r = p.resident!;
        if (p.mood === 'sit' || p.mood === 'idle') { p.char.setPose('none'); p.mood = 'walk'; p.timer = 10; }
        p.dest = { x: r.home[0], z: r.home[1], label: 'domicile' };
      }
    }
  }

  private async spawn(r: Resident, w: ReturnType<Residents['whereIs']>): Promise<void> {
    this.creating++;
    try {
      const pos = new THREE.Vector3(w.x, 0, w.z);
      const n = this.game.world.graph.nearestEdge(w.x, w.z, (e) => !!(e.flags & EdgeFlag.Ped), 80);
      if (n) pos.set(n.px, 0, n.pz);
      pos.y = this.game.world.heights.height(pos.x, pos.z);
      const sitting = !w.travelling && (w.at === 'lunch' || (w.at === 'leisure' && /terrasse|plage/.test(r.leisureLabel)));
      const p = await this.peds.spawnAs(r.model, pos, sitting ? 'sit' : w.travelling ? 'walk' : 'idle');
      if (!p) return;
      p.resident = r;
      if (w.travelling) p.dest = { x: w.dest[0], z: w.dest[1], label: w.label };
      else { p.dest = null; p.timer = 1e9; if (sitting) p.char.setPose('sit'); if (w.at === 'work' && r.job === 'ouvrier') p.work = true; }
      this.spawned.set(r.id, p);
    } finally { this.creating--; }
  }

  private talk(p: Ped): string | null {
    const r = p.resident;
    if (!r) return null;
    const g = this.game, m = (this.memory[r.id] ??= {});
    const w = this.whereIs(r);
    const next = this.schedule(r, g.clock.day).find((s) => s.from > g.clock.hours);
    const hello = m.met !== undefined
      ? (m.hurtDay !== undefined && g.clock.day - m.hurtDay <= 3 ? `Encore toi ?! Je me remets à peine de la dernière fois…` : `Oh, re-bonjour ! On s'est vus ${g.clock.day - m.met === 0 ? 'tout à l\'heure' : g.clock.day - m.met === 1 ? 'hier' : `il y a ${g.clock.day - m.met} jours`}.`)
      : `Bonjour ! Moi c'est ${r.name}, ${r.fem ? FEM[r.job] : r.job}.`;
    m.met = g.clock.day;
    const now = w.travelling ? `Je file, je suis ${w.label}.` : `Là je suis ${w.label}.`;
    const later = next ? ` Vers ${Math.floor(next.from)} h ${String(Math.round((next.from % 1) * 60)).padStart(2, '0')}, je serai ${next.label}.` : '';
    return `${hello} ${now}${later}`;
  }

  /** Habitants rencontrés (pour le téléphone). */
  known(): { name: string; job: string; where: string; x: number; z: number }[] {
    const out: { name: string; job: string; where: string; x: number; z: number }[] = [];
    for (const [id, m] of Object.entries(this.memory)) {
      if (m.met === undefined || m.dead) continue;
      const [, cx, cz] = /^r(-?\d+)_(-?\d+)_/.exec(id) ?? [];
      const r = this.cell(Number(cx), Number(cz)).find((x) => x.id === id);
      if (!r) continue;
      const w = this.whereIs(r);
      out.push({ name: r.name, job: r.fem ? FEM[r.job] : r.job, where: w.label, x: w.x, z: w.z });
    }
    return out;
  }
}
