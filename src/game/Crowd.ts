// Foule : des milliers de passants dessinés par instances (InstancedMesh) à partir de vrais modèles de personnages
// figés en poses de marche (et poses arrêtées : discussions, attente). Trois niveaux de détail : modèle complet
// près du joueur, versions simplifiées au loin (même topologie réduite appliquée à chaque pose). Les passants
// marchent sur les trottoirs du graphe piéton réel, souvent en petits groupes, plus nombreux selon l'heure, le jour
// et la météo, concentrés près du joueur et sur les artères, et deviennent de vrais piétons animés à l'approche.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { Character } from '../actors/Character';
import type { CharacterModel } from '../assets/Assets';
import { EdgeFlag } from '../world/types';
import type { Edge } from '../world/RoadGraph';
import type { Game } from './Game';
import type { Pedestrians } from './Pedestrians';

const MODELS: CharacterModel[] = ['m_casual', 'm_casual2', 'f_casual', 'f_formal', 'm_suit', 'f_suit', 'm_worker', 'f_punk', 'm_beach', 'm_punk', 'f_worker'];
const FRAMES = 6;
const IDLE = FRAMES; // index de la pose arrêtée (debout / discussion)
const NEAR = 46; // en deçà : conversion en piéton animé
const FAR = 300; // rayon de la foule
const LOD_D = [55, 130]; // au-delà de 55 m : modèle simplifié ; au-delà de 130 m : très simplifié
const LOD_KEEP = [1, 0.2, 0.08];
const LOD_SHARE = [0.12, 0.4, 0.6]; // part maximale attendue des passants par niveau (dimensionnement des tampons) // part des sommets conservés par niveau

interface Agent {
  lane: number; model: number; edge: Edge; s: number; dir: 1 | -1; side: 1 | -1; speed: number; phase: number;
  x: number; y: number; z: number; heading: number; converting: boolean;
  /** arrêté (discussion, attente) : durée restante ; face à quelqu'un */
  stop: number; face?: number;
  /** décalage latéral sur une zone piétonne, vérifié une fois par tronçon (jamais dans la mer) */
  pedOff?: number;
  pedFull?: boolean;
}

const tmp = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();

/** Réduit une géométrie avec meshoptimizer en conservant les sommets d'origine : l'index obtenu vaut pour toutes
 *  les poses (même topologie). Les sommets confondus (coutures entre pièces du modèle) sont d'abord soudés. */
async function simplifyIndex(geo: THREE.BufferGeometry, keep: number): Promise<Uint32Array> {
  await MeshoptSimplifier.ready;
  const P = geo.attributes.position;
  const n = P.count;
  const canon = new Uint32Array(n);
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`;
    const c = seen.get(k);
    if (c === undefined) { seen.set(k, i); canon[i] = i; } else canon[i] = c;
  }
  const src = geo.index!;
  const idx = new Uint32Array(src.count);
  for (let i = 0; i < src.count; i++) idx[i] = canon[src.getX(i)];
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { positions[i * 3] = P.getX(i); positions[i * 3 + 1] = P.getY(i); positions[i * 3 + 2] = P.getZ(i); }
  const target = Math.max(3, Math.floor((idx.length * keep) / 3) * 3);
  // simplification « sloppy » : les modèles low-poly ont des sommets dupliqués par facette (ombrage plat), que
  // l'algorithme classique refuse de fusionner ; la version sloppy regroupe par grille et atteint la cible
  return MeshoptSimplifier.simplifySloppy(idx, positions, 3, null, target, 0.2)[0];
}

function withIndex(geo: THREE.BufferGeometry, index: Uint32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position);
  g.setAttribute('color', geo.attributes.color);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

export class Crowd {
  agents: Agent[] = [];
  /** [modèle][niveau de détail][pose] (la dernière pose est la pose arrêtée) */
  private meshes: THREE.InstancedMesh[][][] = [];
  private durations: number[] = [];
  private ready = false;
  private time = 0;
  private frustum = new THREE.Frustum();
  enabled = true;
  /** densité supplémentaire (événements, réglages) */
  density = 1;
  /** triangles par passant et par niveau (mesure) */
  trisPerLod: number[] = [];

  constructor(private game: Game, private peds: Pedestrians) {
    peds.toCrowd = (p) => this.adopt(p.model, p.edge, p.s, p.dir, p.side);
    peds.freeWidth = (e) => this.freeWidth(e);
    void this.init();
  }

  private async init(): Promise<void> {
    const total = this.game.settings.preset.crowd;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    // nombre de modèles selon la qualité (le précalcul est coûteux sur une petite machine)
    for (const key of MODELS.slice(0, Math.max(3, this.game.settings.preset.crowdModels))) {
      try {
        const ch = await Character.create(key);
        const walk = ch.bakeWalk(FRAMES);
        const idle = ch.bakeWalk(1, Math.random() < 0.5 ? 'Idle_Talking_Loop' : 'Idle_Loop');
        ch.dispose();
        const poses = [...walk.frames, idle.frames[0]];
        const lods: THREE.InstancedMesh[][] = [];
        for (let l = 0; l < LOD_KEEP.length; l++) {
          let geos = poses;
          if (LOD_KEEP[l] < 1) {
            await new Promise((r) => setTimeout(r, 0)); // réduction étalée : pas de saccade au chargement
            const index = await simplifyIndex(poses[0], LOD_KEEP[l]);
            geos = poses.map((p) => withIndex(p, index));
          }
          if (this.trisPerLod.length <= l) this.trisPerLod.push(Math.round((geos[0].index?.count ?? 0) / 3));
          lods.push(geos.map((geo, pi) => {
            const cap = Math.ceil((total * LOD_SHARE[l] / MODELS.length / FRAMES) * (pi === IDLE ? 6 : 3)) + 24;
            const im = new THREE.InstancedMesh(geo, mat, cap);
            im.count = 0;
            im.frustumCulled = false;
            im.castShadow = false;
            im.receiveShadow = false;
            im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.game.scene.add(im);
            return im;
          }));
        }
        this.meshes.push(lods);
        this.durations.push(walk.duration);
      } catch { /* modèle indisponible : ignoré */ }
      await new Promise((r) => setTimeout(r, 0));
    }
    this.ready = this.meshes.length > 0;
  }

  /** Nombre d'agents voulu : réglage de qualité × heure × météo (même rythme que les piétons proches). */
  targetCount(): number {
    return Math.round(this.game.settings.preset.crowd * this.peds.densityFactor() * this.density);
  }

  adopt(modelKey: CharacterModel, edge: Edge, s: number, dir: 1 | -1, side: 1 | -1): void {
    const mi = Math.max(0, MODELS.indexOf(modelKey));
    const a = this.make(mi < this.meshes.length ? mi : 0, edge, s, dir, side);
    this.place(a);
    this.agents.push(a);
  }

  private make(model: number, edge: Edge, s: number, dir: 1 | -1, side: 1 | -1): Agent {
    return { lane: (Math.random() - 0.5) * 1.4, model, edge, s, dir, side, speed: 1.05 + Math.random() * 0.5, phase: Math.random(), x: 0, y: 0, z: 0, heading: 0, converting: false, stop: 0 };
  }

  private nextEdge(a: Agent): void {
    const g = this.game.world.graph;
    const node = a.dir > 0 ? a.edge.b : a.edge.a;
    const opts = g.incident[node].map((id) => g.edges[id]).filter((e) => e !== a.edge && e.flags & EdgeFlag.Ped && !(e.flags & EdgeFlag.Tunnel));
    if (!opts.length) { a.dir = (a.dir * -1) as 1 | -1; return; }
    // on reste plutôt sur les artères (là où il y a du monde)
    let e = opts[Math.floor(Math.random() * opts.length)];
    if (Math.random() < 0.6) e = opts.reduce((b, o) => (o.width > b.width ? o : b), e);
    a.edge = e;
    a.pedOff = undefined;
    a.dir = e.a === node ? 1 : -1;
    a.s = a.dir > 0 ? 0 : e.length;
    if (Math.random() < 0.3) a.side = (a.side * -1) as 1 | -1;
  }

  private place(a: Agent): void {
    const g = this.game.world.graph;
    // zones piétonnes (quais, places, rues piétonnes) : on occupe toute la largeur, pas une seule file
    if (a.pedOff === undefined) { a.pedOff = this.fitPedOffset(a); a.pedFull = this.freeCache.has(a.edge.id); } // (avant l'échantillonnage : réutilise tmp)
    g.sample(a.edge, a.s, tmp);
    const dx = tmp.dx * a.dir, dz = tmp.dz * a.dir;
    const wide = a.edge.flags & EdgeFlag.Car && a.edge.width >= 4.5;
    const off = wide ? a.side * a.dir * (a.edge.width / 2 + 1.3 + a.lane * 0.7) : a.edge.flags & EdgeFlag.Car ? a.side * a.dir * Math.max(0.6, a.edge.width / 2 - 0.6) : a.pedOff * a.dir;
    a.x = tmp.x - dz * off; a.z = tmp.z + dx * off;
    a.y = this.game.world.heights.height(a.x, a.z) + (wide ? 0.16 : 0);
    a.heading = a.face ?? Math.atan2(dx, dz);
  }

  /** Largeur libre de chaque côté d'une voie piétonne (quai, place, rue piétonne), calculée une fois par tronçon :
   *  murs détectés par rayon physique (là où les collisions sont chargées), mer exclue, 14 m au plus. */
  private freeCache = new Map<number, [number, number]>();
  freeWidth(e: Edge): [number, number] {
    const got = this.freeCache.get(e.id);
    if (got) return got;
    const w = this.game.world, phys = this.game.phys;
    // collisions des bâtiments chargées seulement près du joueur : au-delà, valeur prudente non mémorisée
    const mid = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
    w.graph.sample(e, e.length / 2, mid);
    if (!phys.isReady || Math.hypot(mid.x - this.game.focus.x, mid.z - this.game.focus.z) > 140) return [1.5, 1.5];
    const res: [number, number] = [14, 14];
    for (const f of [0.2, 0.5, 0.8]) {
      w.graph.sample(e, e.length * f, tmp);
      const nx = -tmp.dz, nz = tmp.dx, y = w.heights.height(tmp.x, tmp.z) + 1;
      [1, -1].forEach((sgn, k) => {
        let lim = res[k];
        if (phys.isReady) { const hit = phys.ray(tmp.x, y, tmp.z, nx * sgn, 0, nz * sgn, lim); if (hit) lim = Math.min(lim, hit.toi - 0.8); }
        for (let d = 1; d <= lim; d += 1) if (w.isSea(tmp.x + nx * sgn * d, tmp.z + nz * sgn * d)) { lim = d - 1.5; break; }
        res[k] = Math.max(0, lim);
      });
    }
    if (this.freeCache.size > 20000) this.freeCache.clear();
    this.freeCache.set(e.id, res);
    return res;
  }

  /** Décalage sur une voie piétonne, réparti sur la largeur libre (jamais dans la mer ni dans un mur). */
  private fitPedOffset(a: Agent): number {
    const e = a.edge;
    if (e.flags & EdgeFlag.Car) return 0;
    const [l, r] = this.freeWidth(e);
    const u = a.lane / 0.7; // -1..1
    return u >= 0 ? u * l : u * r;
  }

  /** Modèle de passant : tenue de plage seulement l'été (ou par canicule). */
  private pickModel(): number {
    const summer = (this.game.clock.dayOfYear > 150 && this.game.clock.dayOfYear < 260) || this.game.env.weather === 'canicule';
    for (let k = 0; k < 6; k++) {
      const m = Math.floor(Math.random() * this.meshes.length);
      if (MODELS[m] !== 'm_beach' || summer) return m;
    }
    return 0;
  }

  /** Rue d'apparition : distance biaisée vers le joueur (densité visible), artères privilégiées. */
  private pickStreet(x: number, z: number, ok: (e: Edge) => boolean): { edge: Edge; s: number; px: number; pz: number } | null {
    const g = this.game.world.graph;
    let best: { edge: Edge; s: number; px: number; pz: number } | null = null, bw = -1;
    for (let k = 0; k < 3; k++) {
      const u = Math.random() ** 2.4;
      const r = 32 + u * (FAR - 60);
      const n = g.randomEdgeNear(x, z, r * 0.9, r * 1.1, ok, 1);
      if (!n) continue;
      const w = (n.edge.flags & EdgeFlag.Car ? n.edge.width : n.edge.width * 1.5 + 3) + Math.random() * 5;
      if (w > bw) { bw = w; best = n; }
    }
    return best;
  }

  update(dt: number): void {
    if (!this.ready || !this.enabled) return;
    const g = this.game, f = g.focus, cam = g.camera.position;
    this.time += dt;
    if (g.indoor) { for (const m of this.meshes) for (const l of m) for (const im of l) im.count = 0; return; }
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse));
    const target = this.targetCount();
    const pedOk = (e: Edge) => !!(e.flags & EdgeFlag.Ped) && !(e.flags & EdgeFlag.Tunnel) && e.length > 6;
    // apparitions (par petits groupes de 1 à 4 personnes, parfois arrêtées à discuter)
    for (let k = 0; k < 60 && this.agents.length < target; k++) {
      const hs = this.peds.hotspots.length && Math.random() < 0.15 ? this.peds.hotspots[Math.floor(Math.random() * this.peds.hotspots.length)] : null;
      const n = hs && Math.hypot(hs.x - f.x, hs.z - f.z) < FAR
        ? g.world.graph.nearestEdge(hs.x + (Math.random() - 0.5) * hs.r * 3, hs.z + (Math.random() - 0.5) * hs.r * 3, pedOk, 60)
        : this.pickStreet(f.x, f.z, pedOk);
      if (!n) continue;
      const dn = Math.hypot(n.px - cam.x, n.pz - cam.z);
      if (dn < 30) continue;
      if (dn < NEAR + 6) { pv.set(n.px, 1, n.pz); if (this.frustum.containsPoint(pv)) continue; } // pas d'apparition sous les yeux
      const r = Math.random();
      const size = r < 0.45 ? 1 : r < 0.75 ? 2 : r < 0.92 ? 3 : 4;
      const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1, side: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const talking = size >= 2 && Math.random() < 0.25;
      const speed = 1.0 + Math.random() * 0.5;
      for (let i = 0; i < size; i++) {
        const a = this.make(this.pickModel(), n.edge, Math.max(0, Math.min(n.edge.length, n.s + (i - size / 2) * 0.9)), dir, side);
        a.speed = speed; a.lane = (i - (size - 1) / 2) * 0.75 + (Math.random() - 0.5) * 0.2;
        if (talking) { a.stop = 15 + Math.random() * 60; a.face = Math.random() * Math.PI * 2; a.lane = Math.cos((i / size) * Math.PI * 2) * 0.6; a.s += Math.sin((i / size) * Math.PI * 2) * 0.6; }
        else if (size === 1 && Math.random() < 0.12) { a.stop = 10 + Math.random() * 40; a.face = Math.random() * Math.PI * 2; } // quelqu'un qui attend
        this.place(a);
        if (talking) a.heading = Math.atan2(n.px - a.x, n.pz - a.z);
        this.agents.push(a);
      }
    }
    // affluence en baisse (soir, pluie) : on retire d'abord des agents hors champ
    let excess = this.agents.length - Math.round(target * 1.05);
    const counts = this.meshes.map((m) => m.map((l) => l.map(() => 0)));
    const rain = g.env.rainAmount > 0.3;
    const keep: Agent[] = [];
    for (const a of this.agents) {
      if (a.stop > 0) {
        a.stop -= dt;
        if (a.stop <= 0) { a.face = undefined; }
      } else {
        a.s += a.speed * (rain ? 1.4 : 1) * dt * a.dir;
        if (a.s < 0 || a.s > a.edge.length) this.nextEdge(a);
        this.place(a);
      }
      const d = Math.hypot(a.x - cam.x, a.z - cam.z);
      if (!a.pedFull && d < 135 && !(a.edge.flags & EdgeFlag.Car)) a.pedOff = undefined; // largeur réelle connue de près
      if (Math.hypot(a.x - f.x, a.z - f.z) > FAR + 30 && !a.converting) continue;
      pv.set(a.x, a.y + 0.9, a.z);
      const inView = this.frustum.containsPoint(pv);
      if (excess > 0 && !a.converting && d > 60 && !inView) { excess--; continue; }
      if (d < NEAR && !a.converting && a.stop <= 0 && this.peds.canAdopt()) {
        a.converting = true;
        const agent = a;
        void this.peds.spawnWalker(MODELS[a.model] ?? 'm_casual', a.edge, a.s, a.dir, a.side).finally(() => { this.agents = this.agents.filter((x) => x !== agent); });
      }
      keep.push(a);
      if (!inView && d > 8) continue;
      const lod = d < LOD_D[0] ? 0 : d < LOD_D[1] ? 1 : 2;
      const fi = a.stop > 0 ? IDLE : Math.floor(((this.time * a.speed) / (1.25 * this.durations[a.model]) + a.phase) * FRAMES) % FRAMES;
      const im = this.meshes[a.model][lod][fi];
      const c = counts[a.model][lod][fi]++;
      if (c >= im.instanceMatrix.count) continue;
      q.setFromAxisAngle(up, a.heading);
      m4.compose(pv.set(a.x, a.y, a.z), q, one);
      im.setMatrixAt(c, m4);
    }
    this.agents = keep;
    for (let i = 0; i < this.meshes.length; i++) for (let l = 0; l < this.meshes[i].length; l++) for (let j = 0; j < this.meshes[i][l].length; j++) {
      const im = this.meshes[i][l][j];
      im.count = Math.min(counts[i][l][j], im.instanceMatrix.count);
      im.instanceMatrix.needsUpdate = true;
    }
  }

  /** Statistiques (tests) : agents, visibles par niveau de détail, triangles dessinés. */
  stats(): { agents: number; drawn: number[]; tris: number } {
    const drawn = [0, 0, 0];
    let tris = 0;
    for (const m of this.meshes) m.forEach((l, li) => l.forEach((im) => { drawn[li] += im.count; tris += im.count * ((im.geometry.index?.count ?? 0) / 3); }));
    return { agents: this.agents.length, drawn, tris };
  }

  clear(): void { this.agents = []; }
}
