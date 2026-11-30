import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
const readJ = (f: string) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f.endsWith('.gz') ? f : f + '.gz')).toString('utf8'));
import { RoadGraph } from '../src/world/RoadGraph';
import { buildChunk, offsetRing } from '../src/world/ChunkBuilder';
import { gridHeight, decodeHeights } from '../src/world/Heightfield';
import type { ChunkData, GraphData, WorldMeta, TransitData } from '../src/world/types';
import { EdgeFlag } from '../src/world/types';

const D = path.resolve(__dirname, '../public/data/marseille');
const world = readJ(path.join(D, 'world.json')) as WorldMeta;
const graphData = readJ(path.join(D, 'graph.json')) as GraphData;
const graph = new RoadGraph(graphData);
const transit = readJ(path.join(D, 'transit.json')) as TransitData;

// Repère local : Transverse Mercator centré sur 43.29510 N, 5.37400 E (échelle 1).
// Conversion approchée WGS84 -> local pour les vérifications (erreur < 0,5 m dans la zone).
const R = 6378137;
const lat0 = (43.2951 * Math.PI) / 180;
function local(lon: number, lat: number): [number, number] {
  const x = ((lon - 5.374) * Math.PI / 180) * R * Math.cos(lat0) / Math.sqrt(1 - 0.00669438 * Math.sin(lat0) ** 2);
  const n = ((lat - 43.2951) * Math.PI / 180) * R * (1 - 0.00669438) / Math.pow(1 - 0.00669438 * Math.sin(lat0) ** 2, 1.5);
  return [x, -n];
}

describe('géographie réelle', () => {
  it('couvre la zone du Vieux-Port (≈ 3,2 × 3,1 km)', () => {
    const b = world.bounds;
    expect(b.maxX - b.minX).toBeGreaterThan(3000);
    expect(b.maxZ - b.minZ).toBeGreaterThan(3000);
    expect(world.stats.buildings).toBeGreaterThan(30000);
  });

  it('place les monuments à leur position réelle', () => {
    const ndg = world.landmarks.find((l) => l.key === 'notre_dame_garde')!;
    const [x, z] = local(5.37128, 43.28395);
    expect(Math.hypot(ndg.x - x, ndg.z - z)).toBeLessThan(2);
    // Notre-Dame de la Garde est sur la colline (≈ 150 m NGF)
    expect(ndg.y).toBeGreaterThan(120);
  });

  it('distance Notre-Dame de la Garde – Gare Saint-Charles ≈ 2,3 km (vol d’oiseau)', () => {
    const a = world.landmarks.find((l) => l.key === 'notre_dame_garde')!;
    const b = world.landmarks.find((l) => l.key === 'saint_charles')!;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    // Valeur de référence : distance géodésique entre les points WGS84 utilisés (haversine).
    const hv = (lo1: number, la1: number, lo2: number, la2: number) => {
      const r = Math.PI / 180;
      const dl = (la2 - la1) * r, dn = (lo2 - lo1) * r;
      const h = Math.sin(dl / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dn / 2) ** 2;
      return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
    };
    const ref = hv(5.37128, 43.28395, 5.3807, 43.3029);
    expect(Math.abs(d - ref) / ref).toBeLessThan(0.003);
  });

  it('le Vieux-Port est de l’eau et la Canebière de la terre', () => {
    const inPoly = (p: number[], x: number, z: number) => {
      let ins = false;
      const n = p.length / 2;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = p[i * 2] / 10, zi = p[i * 2 + 1] / 10, xj = p[j * 2] / 10, zj = p[j * 2 + 1] / 10;
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
      }
      return ins;
    };
    const sea = (x: number, z: number) => world.sea.some((s) => inPoly(s.p, x, z) && !s.h.some((h) => inPoly(h, x, z)));
    // l'origine est au fond du port (quai des Belges) : on teste le centre du plan d'eau
    const [px, pz] = local(5.3712, 43.2945);
    expect(sea(px, pz)).toBe(true);
    const [cx, cz] = local(5.379, 43.2975);
    expect(sea(cx, cz)).toBe(false);
  });
});

describe('graphe routier', () => {
  it('contient des rues nommées réelles', () => {
    expect(graph.names).toContain('La Canebière');
    expect(graph.names.some((n) => n.startsWith('Quai du Port'))).toBe(true);
    expect(graph.names.some((n) => n.startsWith('Quai Rive'))).toBe(true);
  });

  it('respecte les sens uniques', () => {
    const one = graph.edges.find((e) => e.flags & EdgeFlag.OneWay && e.flags & EdgeFlag.Car)!;
    expect(graph.canTraverse(one, one.a, 'car')).toBe(true);
    expect(graph.canTraverse(one, one.b, 'car')).toBe(false);
    expect(graph.canTraverse(one, one.b, 'walk')).toBe(!!(one.flags & EdgeFlag.Ped));
  });

  it('calcule un itinéraire voiture Vieux-Port → Saint-Charles plausible', () => {
    const [ax, az] = local(5.3752, 43.2955);
    const sc = world.landmarks.find((l) => l.key === 'saint_charles')!;
    const r = graph.route(ax, az, sc.x, sc.z, 'car');
    expect(r).not.toBeNull();
    const crow = Math.hypot(sc.x - ax, sc.z - az);
    expect(r!.length).toBeGreaterThan(crow);
    expect(r!.length).toBeLessThan(crow * 2.6);
    // l'itinéraire ne prend aucun sens interdit
    let node = -1;
    for (const st of r!.steps.slice(1, -1)) {
      const e = graph.edges[st.edge];
      const from = st.forward ? e.a : e.b;
      if (node >= 0) expect(from).toBe(node);
      expect(graph.canTraverse(e, from, 'car')).toBe(true);
      node = st.forward ? e.b : e.a;
    }
  });

  it('itinéraire piéton plus court que voiture dans le Panier', () => {
    const [ax, az] = local(5.3685, 43.299);
    const [bx, bz] = local(5.3705, 43.2965);
    const w = graph.route(ax, az, bx, bz, 'walk');
    expect(w).not.toBeNull();
    expect(w!.length).toBeLessThan(900);
  });

  it('trouve le nom de rue sous le joueur', () => {
    const e = graph.edges.find((ed) => graph.edgeName(ed) === 'La Canebière')!;
    const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
    graph.sample(e, e.length / 2, p);
    expect(graph.streetAt(p.x + p.dz * 2, p.z - p.dx * 2)).toBe('La Canebière');
    // la Canebière part du Vieux-Port vers l'est (≈ 1 km)
    const all = graph.edges.filter((ed) => graph.edgeName(ed) === 'La Canebière');
    const xs = all.flatMap((ed) => [ed.pts[0], ed.pts[ed.pts.length - 3]]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(700);
  });
});

describe('chunks', () => {
  const chunk = readJ(path.join(D, 'chunks/0_-1.json')) as ChunkData;
  it('génère des géométries cohérentes', () => {
    const g = buildChunk(chunk);
    expect(g.terrain.position.length).toBe(101 * 101 * 3);
    expect(g.walls.index.length % 3).toBe(0);
    for (const a of [g.walls, g.roofs, g.roads, g.sidewalks]) {
      const n = a.position.length / 3;
      for (const i of a.index) expect(i).toBeLessThan(n);
      for (const v of a.position) expect(Number.isFinite(v)).toBe(true);
    }
    // les toits regardent vers le haut
    const r = g.roofs;
    for (let t = 0; t < r.index.length; t += 3) {
      const [a, b, c] = [r.index[t], r.index[t + 1], r.index[t + 2]];
      const ux = r.position[b * 3] - r.position[a * 3], uz = r.position[b * 3 + 2] - r.position[a * 3 + 2];
      const vx = r.position[c * 3] - r.position[a * 3], vz = r.position[c * 3 + 2] - r.position[a * 3 + 2];
      expect(uz * vx - ux * vz).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('les routes reposent sur le terrain (pas de flottement ni d’enfouissement)', () => {
    // les ponts (altitude IGN du tablier) sont exclus de cette vérification
    const g = buildChunk({ ...chunk, r: (chunk.r ?? []).filter((r) => !r.br), jn: [] });
    const hm = g.heights;
    const p = g.roads.position;
    let maxGap = 0;
    for (let k = 0; k < p.length; k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2];
      const lx = x - chunk.i * 200, lz = z - chunk.j * 200;
      if (lx < 0 || lz < 0 || lx > 200 || lz > 200) continue;
      const h = gridHeight(hm, 101, 101, 2, lx, lz);
      maxGap = Math.max(maxGap, Math.abs(y - h));
    }
    expect(maxGap).toBeLessThan(0.45);
  });

  it('décale un anneau vers l’intérieur', () => {
    // carré 10 m, anneau à l'extérieur (-dz, dx) : sens négatif
    const sq = [0, 0, 0, 10, 10, 10, 10, 0];
    const inner = offsetRing(sq, 1);
    expect(Math.min(...inner)).toBeCloseTo(1, 3);
    expect(Math.max(...inner)).toBeCloseTo(9, 3);
  });
});

describe('transports RTM (GTFS)', () => {
  it('contient M1, M2, T1, T2, T3 et le ferry-boat', () => {
    const shorts = Object.values(transit.routes).map((r) => r.short);
    for (const s of ['M1', 'M2', 'T1', 'T2', 'T3', 'FERRY']) expect(shorts).toContain(s);
  });

  it('la station Vieux-Port du métro est au bord du Vieux-Port', () => {
    const m1 = Object.values(transit.routes).find((r) => r.short === 'M1')!;
    const pat = transit.patterns.find((p) => p.route === m1.id)!;
    const vp = pat.stops.map((s) => transit.stops[s]).find((s) => /Vieux.?Port/i.test(s.name))!;
    expect(vp).toBeTruthy();
    expect(Math.hypot(vp.x, vp.z)).toBeLessThan(450);
  });

  it('les horaires sont croissants et les temps de parcours positifs', () => {
    for (const p of transit.patterns) {
      for (let k = 1; k < p.offsets.length; k++) expect(p.offsets[k]).toBeGreaterThanOrEqual(p.offsets[k - 1]);
      for (const deps of Object.values(p.deps)) for (let k = 1; k < deps.length; k++) expect(deps[k]).toBeGreaterThanOrEqual(deps[k - 1]);
    }
  });

  it('le ferry-boat traverse le Vieux-Port en quelques minutes', () => {
    const f = Object.values(transit.routes).find((r) => r.short === 'FERRY')!;
    const pat = transit.patterns.find((p) => p.route === f.id)!;
    const dur = pat.offsets[pat.offsets.length - 1];
    expect(dur).toBeGreaterThan(60);
    expect(dur).toBeLessThan(900);
  });
});

describe('phase 2 : centre-ville élargi', () => {
  const lm = (k: string) => world.landmarks.find((l) => l.key === k)!;
  it('couvre Euroméditerranée, Longchamp et le Vélodrome', () => {
    const b = world.bounds;
    expect((b.maxX - b.minX) * (b.maxZ - b.minZ) / 1e6).toBeGreaterThan(25);
    expect(world.stats.buildings).toBeGreaterThan(60000);
    for (const k of ['cma_cgm', 'marseillaise', 'longchamp', 'velodrome', 'terrasses_port']) expect(lm(k).matched).toBe(true);
  });

  it('la tour CMA CGM mesure ≈ 144 m (hauteur IGN) à sa position réelle', () => {
    const t = lm('cma_cgm');
    expect(t.height!).toBeGreaterThan(130);
    const [x, z] = local(5.36576, 43.31507);
    expect(Math.hypot(t.x - x, t.z - z)).toBeLessThan(3);
  });

  it('le Vélodrome est un anneau (cour intérieure conservée)', () => {
    const v = lm('velodrome');
    expect(v.len!).toBeGreaterThan(200);
    let found = false;
    for (const f of fs.readdirSync(path.join(D, 'chunks')).filter((x) => x.endsWith('.gz'))) {
      const c = readJ(path.join(D, 'chunks', f)) as ChunkData;
      for (const bb of c.b ?? []) if (bb.s === 'velodrome' && bb.hl?.length) found = true;
      if (found) break;
    }
    expect(found).toBe(true);
  });

  it('itinéraire Vieux-Port → Vélodrome ≈ 3 à 6 km par la route', () => {
    const v = lm('velodrome');
    const [ax, az] = local(5.3752, 43.2955);
    const r = graph.route(ax, az, v.cx ?? v.x, v.cz ?? v.z, 'car');
    expect(r).not.toBeNull();
    expect(r!.length).toBeGreaterThan(3000);
    expect(r!.length).toBeLessThan(6500);
  });

  it('Castellane est desservie par M1 et M2', () => {
    const lines = new Set<string>();
    for (const p of transit.patterns) {
      const r = transit.routes[p.route];
      if (r.type !== 'metro') continue;
      if (p.stops.some((s) => transit.stops[s].name === 'Castellane')) lines.add(r.short);
    }
    expect(lines.has('M1')).toBe(true);
    expect(lines.has('M2')).toBe(true);
  });
});

describe('phase 3 : commune entière', () => {
  const lm = (k: string) => world.landmarks.find((l) => l.key === k);
  const big = world.zone === 'marseille';
  it.runIf(big)('couvre les 16 arrondissements', () => {
    const names = new Set(world.arrondissements.map((a) => a.insee));
    for (let k = 1; k <= 16; k++) expect(names.has(`132${String(k).padStart(2, '0')}`)).toBe(true);
    expect(world.stats.buildings).toBeGreaterThan(150000);
  });

  it.runIf(big)('les îles (Château d\'If, Frioul) sont des données réelles', () => {
    const [x, z] = local(5.3253, 43.2798);
    const i = Math.floor(x / 200), j = Math.floor(z / 200);
    expect(world.chunks.some(([a, b]) => a === i && b === j)).toBe(true);
    expect(lm('chateau_if')?.matched).toBe(true);
  });

  it.runIf(big)('itinéraire L\'Estaque → Les Goudes (≈ 20 km par la route)', () => {
    const [ax, az] = local(5.3170, 43.3610);
    const [bx, bz] = local(5.3450, 43.2160);
    const r = graph.route(ax, az, bx, bz, 'car');
    expect(r).not.toBeNull();
    expect(r!.length).toBeGreaterThan(17000);
    expect(r!.length).toBeLessThan(32000);
  });

  it.runIf(big)('aucun bâtiment des communes voisines (Allauch, Aubagne…) au-delà de la marge', () => {
    // Aubagne centre : 5.570 E 43.292 N (hors emprise) ; Allauch centre : 5.4826 E 43.3366 N
    const [x, z] = local(5.4826, 43.3366);
    const i = Math.floor(x / 200), j = Math.floor(z / 200);
    expect(world.chunks.some(([a, b]) => a === i && b === j)).toBe(false);
  });
});

describe('format compressé du relief', () => {
  it('le décodage reproduit exactement le relief (prédiction 2D + échappements)', () => {
    // relief synthétique avec une falaise (résidus > 127 → échappements)
    const n = 101;
    const a = new Int16Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) a[r * n + c] = Math.round(300 * Math.sin(r / 9) + 40 * c + (c > 60 ? 900 : 0));
    const res = new Int8Array(n * n);
    const hx: number[][] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const k = r * n + c;
      const p = r > 0 && c > 0 ? a[k - 1] + a[k - n] - a[k - n - 1] : c > 0 ? a[k - 1] : r > 0 ? a[k - n] : 0;
      const e = a[k] - p;
      if (Math.abs(e) > 127) hx.push([k, a[k]]); else res[k] = e;
    }
    const hp = Buffer.from(res.buffer).toString('base64');
    const out = decodeHeights(hp, hx, n);
    expect(Array.from(out)).toEqual(Array.from(a));
    expect(hx.length).toBeGreaterThan(0);
  });
});
