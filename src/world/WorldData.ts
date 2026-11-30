// Chargement des données préparées (public/data/<zone>/) : aucune API publique n'est sollicitée en jeu.
import { decodeInt16, Heightfield } from './Heightfield';
import { RoadGraph } from './RoadGraph';
import type { ChunkData, GraphData, TransitData, WorldMeta } from './types';

export interface MapMeta { minX: number; minZ: number; pxPerM: number; w: number; h: number; file?: string }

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
    const get = async <T>(f: string): Promise<T> => {
      const r = await fetch(this.base + f);
      if (!r.ok) throw new Error(`Données manquantes : ${f} (${r.status})`);
      return r.json() as Promise<T>;
    };
    progress(0.05, 'Relief et métadonnées de Marseille (IGN)…');
    this.meta = await get<WorldMeta>('world.json');
    const c = this.meta.coarse;
    this.heights = new Heightfield({ ...c, data: decodeInt16(c.data) }, this.meta.chunkSize, 101);
    progress(0.25, 'Graphe routier (IGN BD TOPO)…');
    this.graph = new RoadGraph(await get<GraphData>('graph.json'));
    progress(0.45, 'Réseau RTM (GTFS)…');
    this.transit = await get<TransitData>('transit.json');
    progress(0.55, 'Carte…');
    this.mapMeta = await get<MapMeta>('map.json');
    this.mapImage = await new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('carte introuvable'));
      img.src = this.base + (this.mapMeta.file ?? 'map.png');
    });
    for (const s of this.meta.sea) this.seaPolys.push(new Float32Array(s.p.map((v) => v / 10)));
  }

  async loadChunk(i: number, j: number): Promise<ChunkData | null> {
    const r = await fetch(`${this.base}chunks/${i}_${j}.json`);
    if (!r.ok) return null;
    return r.json() as Promise<ChunkData>;
  }

  chunkExists(i: number, j: number): boolean {
    const [i0, i1, j0, j1] = this.meta.chunkRange;
    return i >= i0 && i <= i1 && j >= j0 && j <= j1;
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
