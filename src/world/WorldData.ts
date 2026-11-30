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

  constructor(public zone = 'marseille') {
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
  private seaIdx: { poly: Float32Array; holes: Float32Array[]; bb: [number, number, number, number] }[] | null = null;
  private arrIdx: { name: string; poly: Float32Array; bb: [number, number, number, number] }[] | null = null;

  /** Point dans la mer (polygones IGN : trait de côte + bassins portuaires). Index avec boîtes englobantes. */
  isSea(x: number, z: number): boolean {
    if (!this.seaIdx) {
      this.seaIdx = this.meta.sea.map((s) => {
        const poly = new Float32Array(s.p.map((v) => v / 10));
        return { poly, holes: s.h.map((h) => new Float32Array(h.map((v) => v / 10))), bb: bbox(poly) };
      });
    }
    for (const s of this.seaIdx) {
      if (x < s.bb[0] || x > s.bb[2] || z < s.bb[1] || z > s.bb[3]) continue;
      if (!pointInPoly(s.poly, x, z)) continue;
      for (const h of s.holes) if (pointInPoly(h, x, z)) return false;
      return true;
    }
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
    if (!this.arrIdx) this.arrIdx = this.meta.arrondissements.map((a) => { const poly = new Float32Array(a.p.map((v) => v / 10)); return { name: a.name, poly, bb: bbox(poly) }; });
    for (const a of this.arrIdx) if (x >= a.bb[0] && x <= a.bb[2] && z >= a.bb[1] && z <= a.bb[3] && pointInPoly(a.poly, x, z)) return a.name;
    return '';
  }
}

function bbox(p: Float32Array): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); }
  return [a, b, c, d];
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
