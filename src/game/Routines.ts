// Routines des habitants selon l'heure, le jour, la saison et la météo :
//  - terrasses de cafés (Vieux-Port, cours d'Estienne-d'Orves, place de Lenche, cours Julien, la Plaine, Vallon des Auffes)
//  - plages (sites réels issus des données) : serviettes et parasols, surtout l'été par beau temps
//  - chantiers de voirie en semaine (ouvriers au travail)
//  - trajets à destination : heure de pointe vers les stations de métro, courses vers les commerces ouverts
import * as THREE from 'three';
import { Character } from '../actors/Character';
import type { CharacterModel } from '../assets/Assets';
import { lonLatToLocal } from '../world/Landmarks';
import { EdgeFlag } from '../world/types';
import type { Game } from './Game';
import type { Pedestrians, Ped } from './Pedestrians';
import type { Transit } from './Transit';
import type { Shops } from './Shops';

const TERRACES: [string, number, number][] = [
  ['Quai de Rive-Neuve', 5.37180, 43.29285], ['Quai du Port', 5.36990, 43.29600], ['Cours d\'Estienne-d\'Orves', 5.37150, 43.29330],
  ['Place de Lenche', 5.36700, 43.29845], ['Cours Julien', 5.38300, 43.29420], ['Place Jean-Jaurès', 5.38720, 43.29400],
  ['Vallon des Auffes', 5.34905, 43.28565], ['Place Castellane', 5.38345, 43.28630], ['Pointe-Rouge', 5.36800, 43.24520],
];
const CASUAL: CharacterModel[] = ['m_casual', 'm_casual2', 'f_casual', 'f_formal', 'm_suit', 'f_suit', 'm_punk', 'f_punk'];
const BEACH: CharacterModel[] = ['m_beach', 'f_casual', 'm_casual', 'f_punk'];

interface Scene { key: string; group: THREE.Group; peds: Ped[]; x: number; z: number; want: number; spots: { p: THREE.Vector3; h: number }[]; kind: 'terrasse' | 'plage' | 'chantier'; timer: number }

export class Routines {
  private scenes = new Map<string, Scene>();
  private timer = 0;
  private terraces: { name: string; x: number; z: number; dx: number; dz: number }[] = [];
  private creating = 0;
  enabled = true;
  get terraceList(): { name: string; x: number; z: number }[] { return this.terraces; }

  constructor(private game: Game, private peds: Pedestrians, private transit: Transit, private shops: () => Shops | null) {
    for (const [name, lon, lat] of TERRACES) {
      const [x, z] = lonLatToLocal(lon, lat);
      const n = game.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped), 80);
      if (!n) continue;
      const t = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
      game.world.graph.sample(n.edge, n.s, t);
      // terrasse sur le trottoir, côté opposé à la chaussée
      const off = n.edge.flags & EdgeFlag.Car ? n.edge.width / 2 + 2.2 : 1.5;
      this.terraces.push({ name, x: t.x - t.dz * off, z: t.z + t.dx * off, dx: t.dx, dz: t.dz });
    }
    peds.destinationFor = (p) => this.destination(p);
  }

  /** Taux d'occupation (0–1) d'un type de lieu à l'instant présent. */
  occupancy(kind: Scene['kind']): number {
    const g = this.game, h = g.clock.hours, w = g.env.weather;
    const wet = w === 'pluie' || w === 'orage';
    const weekend = g.clock.dayOfWeek === 0 || g.clock.dayOfWeek === 6;
    const summer = g.clock.dayOfYear > 150 && g.clock.dayOfYear < 270;
    if (kind === 'terrasse') {
      if (wet || h < 7 || h >= 24) return 0;
      const peak = (h >= 12 && h < 14.5) || (h >= 18.5 && h < 22.5) ? 1 : h < 10 ? 0.45 : 0.6;
      return peak * (w === 'mistral' ? 0.5 : 1) * (weekend ? 1.15 : 1);
    }
    if (kind === 'plage') {
      if (wet || w === 'brouillard' || h < 9 || h > 20) return 0;
      const base = summer ? 1 : 0.12;
      return Math.min(1, base * (w === 'canicule' ? 1.3 : w === 'soleil' ? 1 : w === 'mistral' ? 0.3 : 0.5) * (weekend ? 1.3 : 1));
    }
    // chantier : jours ouvrés, 8 h – 17 h, pas sous la pluie
    return !weekend && !wet && h >= 8 && h < 17 && !(h >= 12 && h < 13.5) ? 1 : 0;
  }

  /** Destination de marche (heure de pointe : métro ; journée : commerces ouverts). */
  private destination(p: Ped): { x: number; z: number; label: string } | null {
    const g = this.game, h = g.clock.hours;
    const rush = (h >= 7 && h < 9.5) || (h >= 17 && h < 19.5);
    const r = Math.random();
    if (rush && r < 0.45 && this.transit.metroStations.length) {
      const st = nearest(this.transit.metroStations, p.pos.x, p.pos.z, 600);
      if (st) return { x: st.x, z: st.z, label: `métro ${st.name}` };
    }
    const sh = this.shops();
    if (sh && r < (rush ? 0.55 : 0.2)) {
      const open = sh.list.filter((s) => sh.isOpen(s.def));
      const s = nearest(open.map((o) => ({ x: o.door.x, z: o.door.z, name: o.def.name })), p.pos.x, p.pos.z, 500);
      if (s) return { x: s.x, z: s.z, label: s.name };
    }
    return null;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1.5;
    const g = this.game, f = g.focus;
    const wanted: { key: string; kind: Scene['kind']; x: number; z: number; build: () => { p: THREE.Vector3; h: number }[] }[] = [];
    for (const t of this.terraces) if (Math.hypot(t.x - f.x, t.z - f.z) < 160) wanted.push({ key: `t:${t.name}`, kind: 'terrasse', x: t.x, z: t.z, build: () => this.buildTerrace(t) });
    for (const s of g.world.meta.sites ?? []) if (s.k === 'plage' && Math.hypot(s.x - f.x, s.z - f.z) < 170) wanted.push({ key: `p:${s.name}`, kind: 'plage', x: s.x, z: s.z, build: () => this.buildBeach(s.x, s.z) });
    // chantier : un par zone de 400 m, position stable (hachage de la cellule)
    const cx = Math.round(f.x / 400), cz = Math.round(f.z / 400);
    const hash = Math.abs(Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1;
    if (hash < 0.6) {
      const x = cx * 400 + (hash - 0.3) * 300, z = cz * 400 + (((hash * 7) % 1) - 0.5) * 300;
      if (Math.hypot(x - f.x, z - f.z) < 200) wanted.push({ key: `c:${cx},${cz}`, kind: 'chantier', x, z, build: () => this.buildWorks(x, z) });
    }
    const keys = new Set(wanted.map((w) => w.key));
    for (const [k, sc] of this.scenes) if (!keys.has(k)) this.dropScene(sc);
    for (const w of wanted) {
      let sc = this.scenes.get(w.key);
      if (!sc) {
        const group = new THREE.Group();
        g.scene.add(group);
        sc = { key: w.key, group, peds: [], x: w.x, z: w.z, want: 0, spots: [], kind: w.kind, timer: 0 };
        this.scenes.set(w.key, sc);
        const prev = this.building; this.building = group;
        sc.spots = w.build();
        this.building = prev;
      }
      // personnes encore présentes (les autres ont fui ou ont été retirées)
      sc.peds = sc.peds.filter((p) => this.peds.peds.includes(p) && (p.mood === 'sit' || p.mood === 'idle'));
      sc.want = Math.round(sc.spots.length * this.occupancy(sc.kind));
      if (sc.peds.length > sc.want) { const p = sc.peds.pop()!; p.char.setPose('none'); p.mood = 'walk'; p.timer = 10; }
      else if (sc.peds.length < sc.want && this.creating < 2) void this.seat(sc);
    }
  }

  private building: THREE.Group | null = null;
  private add(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true;
    this.building!.add(m);
    return m;
  }

  private static mats: Record<string, THREE.Material> | null = null;
  private get mats(): Record<string, THREE.Material> {
    return Routines.mats ??= {
      table: new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.5 }), metal: new THREE.MeshStandardMaterial({ color: 0x3b3f44, metalness: 0.7, roughness: 0.4 }),
      chair: new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.7 }), parasol: new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9, side: THREE.DoubleSide }),
      parasol2: new THREE.MeshStandardMaterial({ color: 0x2c7fb8, roughness: 0.9, side: THREE.DoubleSide }), cone: new THREE.MeshStandardMaterial({ color: 0xff6a13, roughness: 0.6 }),
      barrier: new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.6 }), towel: new THREE.MeshStandardMaterial({ color: 0xe0574f, roughness: 1 }),
      towel2: new THREE.MeshStandardMaterial({ color: 0x3aa6a0, roughness: 1 }), sand: new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 }),
    };
  }

  private buildTerrace(t: { x: number; z: number; dx: number; dz: number }): { p: THREE.Vector3; h: number }[] {
    const g = this.game, M = this.mats;
    const spots: { p: THREE.Vector3; h: number }[] = [];
    const h0 = Math.atan2(t.dx, t.dz);
    for (let i = 0; i < 4; i++) {
      const along = (i - 1.5) * 2.6;
      const x = t.x + t.dx * along, z = t.z + t.dz * along;
      if (g.world.isSea(x, z)) continue;
      const y = g.world.heights.height(x, z) + 0.16;
      this.add(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 16), M.table, x, y + 0.74, z);
      this.add(new THREE.CylinderGeometry(0.04, 0.04, 0.74, 6), M.metal, x, y + 0.37, z);
      this.add(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), M.metal, x, y + 1.15, z);
      this.add(new THREE.ConeGeometry(1.3, 0.5, 8, 1, true), i % 2 ? M.parasol : M.parasol2, x, y + 2.2, z);
      for (const s of [-1, 1]) {
        const cx = x + t.dz * 0.65 * s, cz = z - t.dx * 0.65 * s;
        this.add(new THREE.BoxGeometry(0.42, 0.05, 0.42), M.chair, cx, y + 0.45, cz, h0);
        this.add(new THREE.BoxGeometry(0.42, 0.45, 0.05), M.chair, cx + t.dz * 0.2 * s, y + 0.68, cz - t.dx * 0.2 * s, h0 + Math.PI / 2);
        // assis face à la table
        spots.push({ p: new THREE.Vector3(cx, y, cz), h: Math.atan2(x - cx, z - cz) });
      }
    }
    return spots;
  }

  private buildBeach(sx: number, sz: number): { p: THREE.Vector3; h: number }[] {
    const g = this.game, M = this.mats;
    const spots: { p: THREE.Vector3; h: number }[] = [];
    // la mer la plus proche donne l'orientation (on regarde la mer)
    let sea: [number, number] | null = null;
    for (let r = 10; r < 160 && !sea; r += 10) for (let a = 0; a < 16; a++) { const x = sx + Math.cos(a / 16 * Math.PI * 2) * r, z = sz + Math.sin(a / 16 * Math.PI * 2) * r; if (g.world.isSea(x, z)) { sea = [x, z]; break; } }
    for (let k = 0; k < 40 && spots.length < 10; k++) {
      const x = sx + (Math.random() - 0.5) * 70, z = sz + (Math.random() - 0.5) * 70;
      const y = g.world.heights.height(x, z);
      if (g.world.isSea(x, z) || y < 0.3 || y > 4) continue;
      if (spots.some((s) => Math.hypot(s.p.x - x, s.p.z - z) < 3)) continue;
      const h = sea ? Math.atan2(sea[0] - x, sea[1] - z) : 0;
      this.add(new THREE.PlaneGeometry(0.9, 1.8), spots.length % 2 ? M.towel : M.towel2, x, y + 0.03, z, h).rotation.x = -Math.PI / 2;
      if (spots.length % 3 === 0) {
        this.add(new THREE.CylinderGeometry(0.025, 0.025, 2, 6), M.metal, x + 0.8, y + 1, z);
        this.add(new THREE.ConeGeometry(1.1, 0.4, 8, 1, true), spots.length % 2 ? M.parasol : M.parasol2, x + 0.8, y + 1.95, z);
      }
      spots.push({ p: new THREE.Vector3(x, y - 0.42, z), h });
    }
    return spots;
  }

  private buildWorks(x: number, z: number): { p: THREE.Vector3; h: number }[] {
    const g = this.game, M = this.mats;
    const n = g.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Car) && e.width >= 6 && !(e.flags & EdgeFlag.Tunnel), 120);
    if (!n) return [];
    const t = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
    g.world.graph.sample(n.edge, n.s, t);
    const off = n.edge.width / 2 - 1.2;
    const cx = t.x - t.dz * off, cz = t.z + t.dx * off;
    const y = g.world.heights.height(cx, cz);
    const h = Math.atan2(t.dx, t.dz);
    // tranchée et barrières
    this.add(new THREE.BoxGeometry(1.6, 0.06, 4), M.sand, cx, y + 0.03, cz, h);
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.06, 1, 4.4), M.barrier, cx + Math.cos(h) * 1.1 * s, y + 0.5, cz - Math.sin(h) * 1.1 * s, h);
    for (let i = -3; i <= 3; i += 2) this.add(new THREE.ConeGeometry(0.18, 0.6, 10), M.cone, cx + t.dx * (i * 1.3) - t.dz * 1.8, y + 0.3, cz + t.dz * (i * 1.3) + t.dx * 1.8);
    return [{ p: new THREE.Vector3(cx + t.dx * 1, y, cz + t.dz * 1), h: h + Math.PI / 2 }, { p: new THREE.Vector3(cx - t.dx * 1.2, y, cz - t.dz * 1.2), h: h - Math.PI / 2 }];
  }

  private async seat(sc: Scene): Promise<void> {
    const free = sc.spots.filter((s) => !sc.peds.some((p) => p.pos.distanceTo(s.p) < 0.3));
    if (!free.length) return;
    const spot = free[Math.floor(Math.random() * free.length)];
    const models = sc.kind === 'plage' ? BEACH : sc.kind === 'chantier' ? (['m_worker', 'f_worker'] as CharacterModel[]) : CASUAL;
    const model = models[Math.floor(Math.random() * models.length)];
    this.creating++;
    try {
      const char = await Character.create(model);
      if (!this.scenes.has(sc.key)) { char.dispose(); return; }
      const mood = sc.kind === 'chantier' ? 'idle' : 'sit';
      const p = this.peds.adopt(char, model, spot.p, spot.h, mood);
      if (sc.kind === 'chantier') { p.timer = 1e9; p.work = true; } else char.setPose('sit');
      sc.peds.push(p);
    } finally { this.creating--; }
  }

  private dropScene(sc: Scene): void {
    for (const p of sc.peds) if (p.mood === 'sit' || p.mood === 'idle') this.peds.remove(p);
    sc.group.removeFromParent();
    sc.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.scenes.delete(sc.key);
  }

  /** Nombre de personnes installées (tests, débogage). */
  stats(): Record<string, number> {
    const out: Record<string, number> = { terrasse: 0, plage: 0, chantier: 0, scenes: this.scenes.size };
    for (const sc of this.scenes.values()) out[sc.kind] += sc.peds.length;
    return out;
  }
}

function nearest<T extends { x: number; z: number }>(list: T[], x: number, z: number, max: number): T | null {
  let best: T | null = null, bd = max;
  for (const s of list) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
  return best;
}
