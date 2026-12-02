// Streaming de la ville par carrés de 200 m : chargement autour du joueur (le plus proche d'abord),
// déchargement des zones lointaines, niveaux de détail, enregistrement du relief et des collisions.
import * as THREE from 'three';
import type { ChunkGeometry, GeoArrays } from './ChunkBuilder';
import type { WorldMaterials } from './Materials';
import type { PropSystem } from './Props';
import type { WorldData } from './WorldData';

export interface LoadedChunk {
  key: string;
  i: number;
  j: number;
  group: THREE.Group;
  detail: THREE.Object3D[]; // routes, trottoirs, rails : masqués au loin
  geo: ChunkGeometry;
  physics: boolean;
}

function toGeometry(a: GeoArrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3));
  if (a.uv) g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
  if (a.color) g.setAttribute('color', new THREE.BufferAttribute(a.color, 3));
  for (const [k, v] of Object.entries(a.attrs ?? {})) g.setAttribute(k, new THREE.BufferAttribute(v.array, v.size));
  g.setIndex(new THREE.BufferAttribute(a.index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export class ChunkManager {
  loaded = new Map<string, LoadedChunk>();
  private pending = new Set<string>();
  private workers: Worker[] = [];
  private nextWorker = 0;
  private reqId = 0;
  private callbacks = new Map<number, (g: ChunkGeometry | null) => void>();
  root = new THREE.Group();
  onLoad: ((c: LoadedChunk) => void) | null = null;
  onUnload: ((c: LoadedChunk) => void) | null = null;
  viewDistance = 750;
  detailDistance = 320;
  physicsDistance = 230;
  shadows = true;
  /** relief allégé partout (qualité Économie) */
  lowTerrain = false;
  private terrains = new Set<THREE.Mesh>();

  /** Change le niveau de détail du relief de tous les morceaux chargés. */
  setLowTerrain(v: boolean): void {
    this.lowTerrain = v;
    for (const t of this.terrains) { if (!t.parent) { this.terrains.delete(t); continue; } t.geometry.setIndex(v ? t.userData.low : t.userData.full); }
  }
  private maxConcurrent = 3;

  constructor(private world: WorldData, private mats: WorldMaterials, private props: PropSystem) {
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    for (let k = 0; k < n; k++) {
      const w = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; geo?: ChunkGeometry; error?: string }>) => {
        const cb = this.callbacks.get(e.data.id);
        this.callbacks.delete(e.data.id);
        if (!e.data.ok) console.warn('Chunk non chargé :', e.data.error);
        cb?.(e.data.ok ? e.data.geo! : null);
      };
      this.workers.push(w);
    }
    this.maxConcurrent = n + 1;
  }

  private request(i: number, j: number): Promise<ChunkGeometry | null> {
    return new Promise((res) => {
      const id = ++this.reqId;
      this.callbacks.set(id, res);
      const w = this.workers[this.nextWorker++ % this.workers.length];
      w.postMessage({ id, url: new URL(`${this.world.base}chunks/${i}_${j}.json.gz`, location.href).href });
    });
  }

  /** Chunks à moins de r mètres de (x, z), triés par distance. */
  private wanted(x: number, z: number, r: number): [number, number, number][] {
    const S = this.world.meta.chunkSize;
    const out: [number, number, number][] = [];
    const ci = Math.floor(x / S), cj = Math.floor(z / S);
    const n = Math.ceil(r / S) + 1;
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
      if (!this.world.chunkExists(i, j)) continue;
      const dx = Math.max(i * S - x, 0, x - (i + 1) * S), dz = Math.max(j * S - z, 0, z - (j + 1) * S);
      const d = Math.hypot(dx, dz);
      if (d <= r) out.push([i, j, d]);
    }
    return out.sort((a, b) => a[2] - b[2]);
  }

  /** Charge en priorité tout ce qui est à moins de r mètres ; renvoie une promesse résolue quand c'est prêt. */
  async preload(x: number, z: number, r: number, progress?: (p: number) => void): Promise<void> {
    const list = this.wanted(x, z, r);
    let done = 0;
    const queue = [...list];
    const run = async () => {
      while (queue.length) {
        const [i, j] = queue.shift()!;
        await this.loadChunk(i, j);
        done++;
        progress?.(done / list.length);
      }
    };
    await Promise.all(Array.from({ length: this.maxConcurrent }, run));
  }

  private async loadChunk(i: number, j: number): Promise<void> {
    const key = `${i}_${j}`;
    if (this.loaded.has(key) || this.pending.has(key)) return;
    this.pending.add(key);
    const geo = await this.request(i, j);
    this.pending.delete(key);
    if (!geo) return;
    const group = new THREE.Group();
    group.name = `chunk_${key}`;
    const mk = (a: GeoArrays, mat: THREE.Material, cast: boolean, receive: boolean) => {
      if (!a.index.length) return null;
      const m = new THREE.Mesh(toGeometry(a), mat);
      m.castShadow = cast && this.shadows; m.receiveShadow = receive;
      m.matrixAutoUpdate = false;
      group.add(m);
      return m;
    };
    const terr = mk(geo.terrain, this.mats.terrain, false, true);
    if (terr) {
      // relief allégé (une maille sur deux) : qualité Économie et morceaux éloignés
      const full = terr.geometry.index!;
      const N = Math.round(Math.sqrt(geo.terrain.position.length / 3));
      if (N * N * 3 === geo.terrain.position.length) {
        const low: number[] = [];
        for (let r = 0; r < N - 2; r += 2) for (let q = 0; q < N - 2; q += 2) { const a = r * N + q, b = a + 2, d = a + 2 * N, e = d + 2; low.push(a, d, b, b, d, e); }
        terr.userData.full = full;
        terr.userData.low = new THREE.BufferAttribute(new Uint32Array(low), 1);
        terr.userData.isTerrain = true;
        this.terrains.add(terr);
        terr.geometry.setIndex(this.lowTerrain ? terr.userData.low : full);
      }
    }
    mk(geo.walls, this.mats.walls, true, true);
    mk(geo.roofs, this.mats.roofs, true, true);
    mk(geo.quays, this.mats.quays, false, true);
    const detail = [mk(geo.roads, this.mats.roads, false, true), mk(geo.sidewalks, this.mats.sidewalks, false, true), mk(geo.rails, this.mats.rails, false, false)]
      .filter((m) => !!m) as THREE.Mesh[];
    this.root.add(group);
    this.world.heights.setChunk(i, j, geo.heights);
    this.props.setChunk(key, geo.trees, geo.lamps);
    const c: LoadedChunk = { key, i, j, group, detail, geo, physics: false };
    this.loaded.set(key, c);
    this.onLoad?.(c);
  }

  private unload(c: LoadedChunk): void {
    this.root.remove(c.group);
    c.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { this.terrains.delete(o as THREE.Mesh); (o as THREE.Mesh).geometry.dispose(); } });
    this.props.removeChunk(c.key);
    this.loaded.delete(c.key);
    this.onUnload?.(c);
  }

  update(x: number, z: number): void {
    const want = this.wanted(x, z, this.viewDistance);
    const wantSet = new Set(want.map(([i, j]) => `${i}_${j}`));
    let started = 0;
    for (const [i, j] of want) {
      if (this.pending.size >= this.maxConcurrent || started > 2) break;
      const key = `${i}_${j}`;
      if (!this.loaded.has(key) && !this.pending.has(key)) { this.loadChunk(i, j); started++; }
    }
    const S = this.world.meta.chunkSize;
    for (const c of [...this.loaded.values()]) {
      const cx = (c.i + 0.5) * S, cz = (c.j + 0.5) * S;
      const d = Math.hypot(cx - x, cz - z) - S * 0.7;
      if (!wantSet.has(c.key) && d > this.viewDistance + 200) { this.unload(c); continue; }
      const showDetail = d < this.detailDistance + 120;
      for (const m of c.detail) m.visible = showDetail;
    }
  }

  get pendingCount(): number { return this.pending.size; }
}
