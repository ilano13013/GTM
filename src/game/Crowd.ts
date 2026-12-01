// Foule lointaine : des centaines de passants dessinés par instances (InstancedMesh) à partir de vrais modèles de
// personnages figés en 6 poses du cycle de marche. Ils marchent sur les trottoirs du graphe piéton réel, plus
// nombreux selon l'heure, le jour et la météo, et deviennent de vrais piétons animés quand le joueur s'approche
// (et inversement en s'éloignant), sans apparition ni disparition visible.
import * as THREE from 'three';
import { Character } from '../actors/Character';
import type { CharacterModel } from '../assets/Assets';
import { EdgeFlag } from '../world/types';
import type { Edge } from '../world/RoadGraph';
import type { Game } from './Game';
import type { Pedestrians } from './Pedestrians';

const MODELS: CharacterModel[] = ['m_casual', 'm_casual2', 'f_casual', 'f_formal', 'm_suit', 'f_suit', 'm_worker', 'f_punk', 'm_beach', 'm_punk'];
const FRAMES = 6;
const NEAR = 40; // en deçà : conversion en piéton animé
const FAR = 330; // au-delà : l'agent disparaît (hors champ de la foule)

interface Agent { lane: number; model: number; edge: Edge; s: number; dir: 1 | -1; side: 1 | -1; speed: number; phase: number; x: number; y: number; z: number; heading: number; converting: boolean }

const tmp = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();

export class Crowd {
  agents: Agent[] = [];
  private meshes: THREE.InstancedMesh[][] = []; // [modèle][pose]
  private durations: number[] = [];
  private ready = false;
  private time = 0;
  private frustum = new THREE.Frustum();
  enabled = true;
  /** densité supplémentaire (événements, réglages) */
  density = 1;

  constructor(private game: Game, private peds: Pedestrians) {
    peds.toCrowd = (p) => this.adopt(p.model, p.edge, p.s, p.dir, p.side);
    void this.init();
  }

  private async init(): Promise<void> {
    const cap = Math.max(64, this.game.settings.preset.crowd);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    for (const key of MODELS) {
      try {
        const ch = await Character.create(key);
        const { frames, duration } = ch.bakeWalk(FRAMES);
        ch.dispose();
        const list = frames.map((geo) => {
          const im = new THREE.InstancedMesh(geo, mat, cap);
          im.count = 0;
          im.frustumCulled = false;
          im.castShadow = false;
          im.receiveShadow = false;
          im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          this.game.scene.add(im);
          return im;
        });
        this.meshes.push(list);
        this.durations.push(duration);
      } catch { /* modèle indisponible : ignoré */ }
    }
    this.ready = this.meshes.length > 0;
  }

  /** Nombre d'agents voulu : réglage de qualité × heure × météo (même rythme que les piétons proches). */
  targetCount(): number {
    return Math.round(this.game.settings.preset.crowd * this.peds.densityFactor() * this.density);
  }

  adopt(modelKey: CharacterModel, edge: Edge, s: number, dir: 1 | -1, side: 1 | -1): void {
    const mi = Math.max(0, MODELS.indexOf(modelKey));
    this.agents.push(this.make(mi < this.meshes.length ? mi : 0, edge, s, dir, side));
  }

  private make(model: number, edge: Edge, s: number, dir: 1 | -1, side: 1 | -1): Agent {
    return { lane: (Math.random() - 0.5) * 1.4, model, edge, s, dir, side, speed: 1.1 + Math.random() * 0.5, phase: Math.random(), x: 0, y: 0, z: 0, heading: 0, converting: false };
  }

  private nextEdge(a: Agent): void {
    const g = this.game.world.graph;
    const node = a.dir > 0 ? a.edge.b : a.edge.a;
    const opts = g.incident[node].map((id) => g.edges[id]).filter((e) => e !== a.edge && e.flags & EdgeFlag.Ped && !(e.flags & EdgeFlag.Tunnel));
    if (!opts.length) { a.dir = (a.dir * -1) as 1 | -1; return; }
    const e = opts[Math.floor(Math.random() * opts.length)];
    a.edge = e;
    a.dir = e.a === node ? 1 : -1;
    a.s = a.dir > 0 ? 0 : e.length;
    if (Math.random() < 0.3) a.side = (a.side * -1) as 1 | -1;
  }

  private place(a: Agent): void {
    const g = this.game.world.graph;
    g.sample(a.edge, a.s, tmp);
    const dx = tmp.dx * a.dir, dz = tmp.dz * a.dir;
    const off = a.edge.flags & EdgeFlag.Car && a.edge.width >= 4.5 ? a.side * a.dir * (a.edge.width / 2 + 1.25 + a.lane * 0.6) : a.edge.flags & EdgeFlag.Car ? a.side * a.dir * Math.max(0.6, a.edge.width / 2 - 0.6) : a.side * a.dir * 0.35 + a.lane * Math.min(1.5, a.edge.width / 3);
    a.x = tmp.x - dz * off; a.z = tmp.z + dx * off;
    const sidewalk = a.edge.flags & EdgeFlag.Car && a.edge.width >= 4.5 ? 0.16 : 0;
    a.y = this.game.world.heights.height(a.x, a.z) + sidewalk;
    a.heading = Math.atan2(dx, dz);
  }

  /** Rue d'apparition : parmi trois tirages, on privilégie les artères (larges, longues) — Canebière, quais, cours. */
  private pickStreet(x: number, z: number, ok: (e: Edge) => boolean): { edge: Edge; s: number; px: number; pz: number } | null {
    const g = this.game.world.graph;
    let best: { edge: Edge; s: number; px: number; pz: number } | null = null, bw = -1;
    for (let k = 0; k < 3; k++) {
      const n = g.randomEdgeNear(x, z, NEAR + 15, FAR - 20, ok, 1);
      if (!n) continue;
      const w = (n.edge.flags & EdgeFlag.Car ? n.edge.width : n.edge.width * 1.5 + 3) + Math.random() * 4;
      if (w > bw) { bw = w; best = n; }
    }
    return best;
  }

  update(dt: number): void {
    if (!this.ready || !this.enabled) return;
    const g = this.game, f = g.focus, cam = g.camera.position;
    this.time += dt;
    if (g.indoor) { for (const l of this.meshes) for (const m of l) m.count = 0; return; }
    // apparitions dans une couronne autour du joueur (hors du rayon des piétons animés)
    const target = this.targetCount();
    const pedOk = (e: Edge) => !!(e.flags & EdgeFlag.Ped) && !(e.flags & EdgeFlag.Tunnel) && e.length > 6;
    for (let k = 0; k < 40 && this.agents.length < target; k++) {
      // la moitié des apparitions près des lieux animés (marché, stade, plages en été…)
      const hs = this.peds.hotspots.length && Math.random() < 0.4 ? this.peds.hotspots[Math.floor(Math.random() * this.peds.hotspots.length)] : null;
      const n = hs && Math.hypot(hs.x - f.x, hs.z - f.z) < FAR
        ? g.world.graph.nearestEdge(hs.x + (Math.random() - 0.5) * hs.r * 2, hs.z + (Math.random() - 0.5) * hs.r * 2, pedOk, 60)
        : this.pickStreet(f.x, f.z, pedOk);
      if (!n) continue;
      const p = 'px' in n ? n : null;
      if (p && Math.hypot(p.px - cam.x, p.pz - cam.z) < NEAR + 10) continue;
      const a = this.make(Math.floor(Math.random() * this.meshes.length), n.edge, n.s, Math.random() < 0.5 ? 1 : -1, Math.random() < 0.5 ? 1 : -1);
      this.place(a);
      this.agents.push(a);
    }
    // affluence en baisse (soir, pluie) : on retire d'abord des agents hors champ
    let excess = this.agents.length - Math.round(target * 1.05);
    // marche, conversion en piétons animés, retrait au loin
    const counts = this.meshes.map((l) => l.map(() => 0));
    const mat = new THREE.Matrix4().multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(mat);
    const rain = g.env.rainAmount > 0.3;
    const keep: Agent[] = [];
    for (const a of this.agents) {
      a.s += a.speed * (rain ? 1.4 : 1) * dt * a.dir;
      if (a.s < 0 || a.s > a.edge.length) this.nextEdge(a);
      this.place(a);
      const d = Math.hypot(a.x - cam.x, a.z - cam.z);
      if (Math.hypot(a.x - f.x, a.z - f.z) > FAR + 30 && !a.converting) continue;
      if (excess > 0 && !a.converting && d > 60) { pv.set(a.x, a.y + 0.9, a.z); if (!this.frustum.containsPoint(pv)) { excess--; continue; } }
      if (d < NEAR && !a.converting && this.peds.canAdopt()) {
        a.converting = true;
        const agent = a;
        void this.peds.spawnWalker(MODELS[a.model] ?? 'm_casual', a.edge, a.s, a.dir, a.side).finally(() => { this.agents = this.agents.filter((x) => x !== agent); });
      }
      keep.push(a);
      // dessin (hors champ : ignoré)
      pv.set(a.x, a.y + 0.9, a.z);
      if (!this.frustum.containsPoint(pv) && d > 8) continue;
      const fi = Math.floor(((this.time * a.speed) / (1.25 * this.durations[a.model]) + a.phase) * FRAMES) % FRAMES;
      const im = this.meshes[a.model][fi];
      const c = counts[a.model][fi]++;
      if (c >= im.instanceMatrix.count) continue;
      q.setFromAxisAngle(up, a.heading);
      m4.compose(pv.set(a.x, a.y, a.z), q, one);
      im.setMatrixAt(c, m4);
    }
    this.agents = keep;
    for (let i = 0; i < this.meshes.length; i++) for (let j = 0; j < FRAMES; j++) {
      const im = this.meshes[i][j];
      im.count = Math.min(counts[i][j], im.instanceMatrix.count);
      im.instanceMatrix.needsUpdate = true;
    }
  }

  clear(): void { this.agents = []; }
}
