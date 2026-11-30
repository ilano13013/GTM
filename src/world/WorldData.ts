// Chargement des données préparées (public/data/<zone>/) : aucune API publique n'est sollicitée en jeu.
import { decodeInt16, Heightfield } from './Heightfield';
import { RoadGraph } from './RoadGraph';
import { fetchJson } from '../core/fetchJson';
import type { ChunkData, GraphData, TransitData, WorldMeta } from './types';

export interface MapMeta {
  minX: number; minZ: number; tilePx: number; tilePxPerM: number; tiles: [number, number][];
  overview: string; overviewPxPerM: number; w: number; h: number;
}

export class WorldData {
  meta!: WorldMeta;
  graph!: RoadGraph;
  transit!: TransitData;
  heights!: Heightfield;
  mapImage!: HTMLImageElement;
  mapMeta!: MapMeta;
  base: string;
  seaPolys: Float32Array[] = [];

  constructor(public zone = 'centre') {
    this.base = `${import.meta.env.BASE_URL}data/${zone}/`;
  }

  async load(progress: (p: number, label: string) => void): Promise<void> {
    const get = <T>(f: string): Promise<T> => fetchJson<T>(this.base + f);
    progress(0.05, 'Relief et métadonnées de Marseille (IGN)…');
    this.meta = await get<WorldMeta>('world.json');
    const c = this.meta.coarse;
    this.heights = new Heightfield({ ...c, data: decodeInt16(c.data) }, this.meta.chunkSize, 101);
    progress(0.25, 'Graphe routier (IGN BD TOPO)…');
    this.graph = new RoadGraph(await get<GraphData>('graph.json'));
    progress(0.45, 'Réseau RTM (GTFS)…');
    this.transit = await get<TransitData>('transit.json');
    progress(0.55, 'Carte…');
    const mr = await fetch(this.base + 'map.json');
    this.mapMeta = (await mr.json()) as MapMeta;
    this.mapImage = await this.loadImage(this.mapMeta.overview);
    for (const s of this.meta.sea) this.seaPolys.push(new Float32Array(s.p.map((v) => v / 10)));
  }

  loadImage(file: string): Promise<HTMLImageElement> {
    return new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error(`image introuvable : ${file}`));
      img.src = this.base + file;
    });
  }

  /** Tuiles de carte (chargées à la demande, mises en cache). */
  private tileCache = new Map<string, HTMLImageElement | null>();
  private tileSet: Set<string> | null = null;
  mapTile(tx: number, tz: number): HTMLImageElement | null {
    if (!this.tileSet) this.tileSet = new Set(this.mapMeta.tiles.map(([a, b]) => `${a}_${b}`));
    const k = `${tx}_${tz}`;
    if (!this.tileSet.has(k)) return null;
    if (!this.tileCache.has(k)) {
      this.tileCache.set(k, null);
      this.loadImage(`map/tiles/${k}.webp`).then((img) => this.tileCache.set(k, img)).catch(() => undefined);
    }
    return this.tileCache.get(k) ?? null;
  }

  async loadChunk(i: number, j: number): Promise<ChunkData | null> {
    try { return await fetchJson<ChunkData>(`${this.base}chunks/${i}_${j}.json.gz`); } catch { return null; }
  }

  private chunkSet: Set<string> | null = null;
  /** Le chunk existe-t-il (zones irrégulières : seuls les carrés utiles de la commune sont générés) ? */
  chunkExists(i: number, j: number): boolean {
    if (!this.chunkSet) this.chunkSet = new Set(this.meta.chunks.map(([a, b]) => `${a}_${b}`));
    return this.chunkSet.has(`${i}_${j}`);
  }

  inBounds(x: number, z: number, margin = 0): boolean {
    const b = this.meta.bounds;
    return x > b.minX + margin && x < b.maxX - margin && z > b.minZ + margin && z < b.maxZ - margin;
  }

  /** Point dans la mer (polygones IGN : trait de côte + bassins portuaires). */
  isSea(x: number, z: number): boolean {
    for (const p of this.seaPolys) if (pointInPoly(p, x, z)) return !this.inHole(x, z);
    return false;
  }

  private inHole(x: number, z: number): boolean {
    for (const s of this.meta.sea) for (const h of s.h) if (pointInPoly(new Float32Array(h.map((v) => v / 10)), x, z)) return true;
    return false;
  }

  /** Quartier le plus proche (toponymes IGN « zone d'habitation »). */
  districtAt(x: number, z: number): string {
    let best = '', bd = Infinity;
    for (const d of this.meta.districts) {
      const dd = (d.x - x) ** 2 + (d.z - z) ** 2;
      if (dd < bd) { bd = dd; best = d.name; }
    }
    return bd < 900 * 900 ? best : '';
  }

  arrondissementAt(x: number, z: number): string {
    for (const a of this.meta.arrondissements) if (pointInPoly(new Float32Array(a.p.map((v) => v / 10)), x, z)) return a.name;
    return '';
  }
}

export function pointInPoly(p: ArrayLike<number>, x: number, z: number): boolean {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
