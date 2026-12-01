// Graphe routier et piéton issu de l'IGN BD TOPO (tronçons de route) :
// sens uniques, vitesses, noms de rues, index spatial et calcul d'itinéraires A*.
import { EdgeFlag, type GraphData } from './types';

export interface Edge {
  id: number;
  a: number;
  b: number;
  flags: number;
  width: number;
  lanes: number;
  speed: number; // km/h
  name: number;
  length: number;
  /** points [x, y, z]* en mètres (y = altitude) */
  pts: Float32Array;
  /** abscisse curviligne cumulée par point */
  cum: Float32Array;
}

export type RouteMode = 'car' | 'walk';

export interface RouteStep { edge: number; forward: boolean }
export interface Route { steps: RouteStep[]; length: number; points: number[] /* x,z */ }

const CELL = 40;

export class RoadGraph {
  nodes: Float32Array; // x, y, z par nœud
  nodeCount: number;
  edges: Edge[] = [];
  names: string[];
  signals: Set<number>;
  /** arcs incidents à chaque nœud */
  incident: number[][];
  private grid = new Map<number, number[]>();

  constructor(data: GraphData) {
    this.nodeCount = data.nodes.length;
    this.nodes = new Float32Array(this.nodeCount * 3);
    data.nodes.forEach((n, i) => { this.nodes[i * 3] = n[0]; this.nodes[i * 3 + 1] = n[2]; this.nodes[i * 3 + 2] = n[1]; });
    this.names = data.names;
    this.signals = new Set(data.signals);
    this.incident = Array.from({ length: this.nodeCount }, () => []);
    data.edges.forEach((e, id) => {
      const raw = e[8];
      const n = raw.length / 3;
      const pts = new Float32Array(n * 3);
      const cum = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        pts[k * 3] = raw[k * 3] / 10;
        pts[k * 3 + 1] = raw[k * 3 + 2] / 100;
        pts[k * 3 + 2] = raw[k * 3 + 1] / 10;
        if (k > 0) cum[k] = cum[k - 1] + Math.hypot(pts[k * 3] - pts[k * 3 - 3], pts[k * 3 + 2] - pts[k * 3 - 1]);
      }
      const edge: Edge = { id, a: e[0], b: e[1], flags: e[2], width: e[3], lanes: e[4], speed: e[5], name: e[6], length: cum[n - 1], pts, cum };
      this.edges.push(edge);
      this.incident[edge.a].push(id);
      if (edge.b !== edge.a) this.incident[edge.b].push(id);
      for (let k = 0; k < n - 1; k++) this.indexSegment(id, pts[k * 3], pts[k * 3 + 2], pts[k * 3 + 3], pts[k * 3 + 5]);
    });
  }

  private indexSegment(id: number, x0: number, z0: number, x1: number, z1: number): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(len / (CELL / 2)));
    const seen = new Set<number>();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const key = this.cellKey(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      if (seen.has(key)) continue;
      seen.add(key);
      let list = this.grid.get(key);
      if (!list) { list = []; this.grid.set(key, list); }
      if (list[list.length - 1] !== id) list.push(id);
    }
  }

  private cellKey(x: number, z: number): number {
    return (Math.floor(x / CELL) + 10000) * 100000 + (Math.floor(z / CELL) + 10000);
  }

  nodePos(n: number): [number, number, number] { return [this.nodes[n * 3], this.nodes[n * 3 + 1], this.nodes[n * 3 + 2]]; }

  edgeName(e: Edge | number): string {
    const edge = typeof e === 'number' ? this.edges[e] : e;
    return edge.name >= 0 ? this.names[edge.name] : '';
  }

  /** Arcs candidats autour d'un point (cellule + voisines). */
  edgesNear(x: number, z: number, radius = CELL): number[] {
    const out = new Set<number>();
    const r = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const list = this.grid.get((cx + i + 10000) * 100000 + (cz + j + 10000));
      if (list) for (const id of list) out.add(id);
    }
    return [...out];
  }

  /** Projection d'un point sur un arc : distance, abscisse, point projeté. */
  project(edge: Edge, x: number, z: number): { dist: number; s: number; px: number; pz: number; seg: number } {
    let best = { dist: Infinity, s: 0, px: 0, pz: 0, seg: 0 };
    const p = edge.pts;
    const n = p.length / 3;
    for (let k = 0; k < n - 1; k++) {
      const ax = p[k * 3], az = p[k * 3 + 2], bx = p[k * 3 + 3], bz = p[k * 3 + 5];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const px = ax + dx * t, pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best.dist) best = { dist: d, s: edge.cum[k] + Math.sqrt(l2) * t, px, pz, seg: k };
    }
    return best;
  }

  nearestEdge(x: number, z: number, filter?: (e: Edge) => boolean, radius = 80): { edge: Edge; dist: number; s: number; px: number; pz: number } | null {
    let best: { edge: Edge; dist: number; s: number; px: number; pz: number } | null = null;
    for (const id of this.edgesNear(x, z, radius)) {
      const e = this.edges[id];
      if (filter && !filter(e)) continue;
      const pr = this.project(e, x, z);
      if (!best || pr.dist < best.dist) best = { edge: e, dist: pr.dist, s: pr.s, px: pr.px, pz: pr.pz };
    }
    return best;
  }

  /** Arc tiré au hasard dans une couronne [rMin, rMax] autour d'un point (apparitions locales, quelle que soit
   *  la taille de la ville). Les arcs longs et larges sont favorisés naturellement par le tirage spatial. */
  randomEdgeNear(x: number, z: number, rMin: number, rMax: number, filter?: (e: Edge) => boolean, tries = 6): { edge: Edge; s: number; px: number; pz: number } | null {
    for (let k = 0; k < tries; k++) {
      const a = Math.random() * Math.PI * 2, r = rMin + Math.random() * (rMax - rMin);
      const n = this.nearestEdge(x + Math.cos(a) * r, z + Math.sin(a) * r, filter, 40);
      if (!n) continue;
      const d = Math.hypot(n.px - x, n.pz - z);
      if (d >= rMin * 0.85 && d <= rMax * 1.1) return { edge: n.edge, s: n.s, px: n.px, pz: n.pz };
    }
    return null;
  }

  /** Nom de la rue la plus proche (affichage HUD). */
  streetAt(x: number, z: number): string {
    const n = this.nearestEdge(x, z, (e) => e.name >= 0 && !(e.flags & EdgeFlag.Tunnel), 60);
    return n && n.dist < 30 ? this.names[n.edge.name] : '';
  }

  /** Point (x, y, z) et direction à l'abscisse s le long de l'arc. */
  sample(edge: Edge, s: number, out: { x: number; y: number; z: number; dx: number; dz: number }): void {
    const p = edge.pts, c = edge.cum;
    const n = c.length;
    s = Math.max(0, Math.min(edge.length, s));
    let k = 0;
    // recherche dichotomique du segment
    let lo = 0, hi = n - 1;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (c[mid] <= s) lo = mid; else hi = mid; }
    k = lo;
    const segLen = c[k + 1] - c[k] || 1e-6;
    const t = (s - c[k]) / segLen;
    const ax = p[k * 3], ay = p[k * 3 + 1], az = p[k * 3 + 2];
    const bx = p[k * 3 + 3], by = p[k * 3 + 4], bz = p[k * 3 + 5];
    out.x = ax + (bx - ax) * t; out.y = ay + (by - ay) * t; out.z = az + (bz - az) * t;
    out.dx = (bx - ax) / segLen; out.dz = (bz - az) / segLen;
  }

  canTraverse(e: Edge, fromNode: number, mode: RouteMode): boolean {
    if (e.flags & EdgeFlag.Tunnel) return mode === 'car' && !!(e.flags & EdgeFlag.Car) && (fromNode === e.a || !(e.flags & EdgeFlag.OneWay));
    if (mode === 'walk') return !!(e.flags & EdgeFlag.Ped);
    if (!(e.flags & EdgeFlag.Car)) return false;
    if (e.flags & EdgeFlag.OneWay) return fromNode === e.a;
    return true;
  }

  /** A* entre deux positions. Les extrémités sont rattachées à l'arc praticable le plus proche. */
  route(fromX: number, fromZ: number, toX: number, toZ: number, mode: RouteMode): Route | null {
    const filt = (e: Edge) => (mode === 'car' ? !!(e.flags & EdgeFlag.Car) && !(e.flags & EdgeFlag.Tunnel) : !!(e.flags & EdgeFlag.Ped));
    const start = this.nearestEdge(fromX, fromZ, filt, 200);
    const goal = this.nearestEdge(toX, toZ, filt, 400);
    if (!start || !goal) return null;
    const goalNodes = new Map<number, number>(); // nœud -> coût restant jusqu'au point d'arrivée
    const ge = goal.edge;
    if (this.canTraverse(ge, ge.a, mode)) goalNodes.set(ge.a, goal.s);
    if (this.canTraverse(ge, ge.b, mode)) goalNodes.set(ge.b, ge.length - goal.s);
    if (start.edge.id === goal.edge.id) {
      const fwd = goal.s >= start.s;
      if (mode === 'walk' || !(ge.flags & EdgeFlag.OneWay) || fwd) {
        return { steps: [{ edge: ge.id, forward: fwd }], length: Math.abs(goal.s - start.s), points: [start.px, start.pz, goal.px, goal.pz] };
      }
    }
    const gx = goal.px, gz = goal.pz;
    const speedCost = (e: Edge) => (mode === 'car' ? 1 / Math.max(15, Math.min(70, e.speed || 30)) * 30 : 1);
    const g = new Map<number, number>();
    const prev = new Map<number, { node: number; edge: number; forward: boolean }>();
    const open = new MinHeap();
    const se = start.edge;
    // départ : on peut partir vers b (avant) ou vers a (arrière) selon le sens
    if (mode === 'walk' || !(se.flags & EdgeFlag.OneWay) || true) {
      if (this.canTraverse(se, se.a, mode)) { const c = (se.length - start.s) * speedCost(se); g.set(se.b, c); prev.set(se.b, { node: -1, edge: se.id, forward: true }); open.push(se.b, c + this.h(se.b, gx, gz)); }
      if (this.canTraverse(se, se.b, mode)) { const c = start.s * speedCost(se); if (c < (g.get(se.a) ?? Infinity)) { g.set(se.a, c); prev.set(se.a, { node: -1, edge: se.id, forward: false }); open.push(se.a, c + this.h(se.a, gx, gz)); } }
    }
    let best = -1, bestCost = Infinity;
    const closed = new Set<number>();
    let iter = 0;
    while (open.size && iter++ < 200000) {
      const n = open.pop()!;
      if (closed.has(n)) continue;
      closed.add(n);
      const gn = g.get(n)!;
      if (gn >= bestCost) break;
      const rem = goalNodes.get(n);
      if (rem !== undefined && gn + rem * speedCost(ge) < bestCost) { bestCost = gn + rem * speedCost(ge); best = n; }
      for (const id of this.incident[n]) {
        const e = this.edges[id];
        if (!this.canTraverse(e, n, mode)) continue;
        if (mode === 'car' && e.flags & EdgeFlag.Tunnel) continue;
        const other = e.a === n ? e.b : e.a;
        const c = gn + e.length * speedCost(e);
        if (c < (g.get(other) ?? Infinity)) {
          g.set(other, c);
          prev.set(other, { node: n, edge: id, forward: e.a === n });
          open.push(other, c + this.h(other, gx, gz));
        }
      }
    }
    if (best < 0) return null;
    const steps: RouteStep[] = [];
    let cur = best;
    while (cur >= 0) {
      const p = prev.get(cur);
      if (!p) break;
      steps.unshift({ edge: p.edge, forward: p.forward });
      cur = p.node;
    }
    // dernier tronçon jusqu'au point d'arrivée
    steps.push({ edge: ge.id, forward: best === ge.a });
    const points: number[] = [start.px, start.pz];
    let length = 0;
    steps.forEach((st, i) => {
      const e = this.edges[st.edge];
      const n = e.pts.length / 3;
      let s0 = st.forward ? 0 : e.length, s1 = st.forward ? e.length : 0;
      if (i === 0) s0 = start.s;
      if (i === steps.length - 1) s1 = goal.s;
      length += Math.abs(s1 - s0);
      const lo = Math.min(s0, s1), hi = Math.max(s0, s1);
      const idx: number[] = [];
      for (let k = 0; k < n; k++) if (e.cum[k] > lo && e.cum[k] < hi) idx.push(k);
      if (!st.forward) idx.reverse();
      for (const k of idx) points.push(e.pts[k * 3], e.pts[k * 3 + 2]);
    });
    points.push(goal.px, goal.pz);
    return { steps, length, points };
  }

  private h(n: number, gx: number, gz: number): number {
    return Math.hypot(this.nodes[n * 3] - gx, this.nodes[n * 3 + 2] - gz) * 0.98;
  }
}

class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size(): number { return this.k.length; }
  push(key: number, val: number): void {
    this.k.push(key); this.v.push(val);
    let i = this.k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.v[p] <= this.v[i]) break;
      this.swap(i, p); i = p;
    }
  }
  pop(): number | undefined {
    if (!this.k.length) return undefined;
    const top = this.k[0];
    const lk = this.k.pop()!, lv = this.v.pop()!;
    if (this.k.length) {
      this.k[0] = lk; this.v[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.k.length && this.v[l] < this.v[m]) m = l;
        if (r < this.k.length && this.v[r] < this.v[m]) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    [this.k[a], this.k[b]] = [this.k[b], this.k[a]];
    [this.v[a], this.v[b]] = [this.v[b], this.v[a]];
  }
}
