// Construction des géométries d'un chunk (exécutée dans un Web Worker, sans dépendance au DOM).
// Entrée : ChunkData (IGN). Sortie : tableaux typés transférables, prêts pour BufferGeometry et Rapier.
import { ShapeUtils, Vector2 } from 'three';
import { decodeHeights, decodeInt16, gridHeight } from './Heightfield';
import type { ChunkData } from './types';

export interface GeoArrays {
  position: Float32Array;
  normal: Float32Array;
  uv?: Float32Array;
  color?: Float32Array;
  attrs?: Record<string, { array: Float32Array; size: number }>;
  index: Uint32Array;
}

export interface ChunkGeometry {
  key: string;
  i: number;
  j: number;
  heights: Int16Array;
  terrain: GeoArrays;
  walls: GeoArrays;
  roofs: GeoArrays;
  roads: GeoArrays;
  sidewalks: GeoArrays;
  rails: GeoArrays;
  quays: GeoArrays;
  collider: { position: Float32Array; index: Uint32Array };
  bridgeCollider: { position: Float32Array; index: Uint32Array };
  trees: Float32Array; // [x, y, z, échelle, rotation, espèce]*
  lamps: Float32Array; // [x, y, z, rotation]*
  windowsLit: number;
  stats: { buildings: number; tris: number };
}

export const STYLE_ID: Record<string, number> = {
  old: 0, haussmann: 1, modern: 2, stone: 3, fort: 4, industrial: 5, annex: 6, mucem: 7, striped: 8,
  notre_dame_garde: 8, major: 8, fort_saint_jean: 4, fort_saint_nicolas: 4, abbaye_saint_victor: 4, pharo: 3,
  saint_charles: 3, hotel_de_ville: 3, palais_bourse: 3, saint_ferreol: 3, vieille_charite: 3, opera: 3,
  prefecture: 3, reformes: 3, villa_mediterranee: 2, docks: 5,
  glass: 9, terrasses_port: 2, silo: 5, longchamp: 3, sacre_coeur: 3, joliette_docks_sud: 1, velodrome: 10,
  chateau_if: 4, hopital_caroline: 3, cite_radieuse: 2, chateau_borely: 3, monument_orient: 3, maregraphe: 3, buzine: 3, eglise_estaque: 3,
};

// Teintes d'enduits marseillais (ocres, crèmes, roses, sienne) ; pierre calcaire ; béton.
const PALETTE: Record<number, [number, number, number][]> = {
  0: [[0.86, 0.66, 0.4], [0.9, 0.82, 0.66], [0.88, 0.66, 0.55], [0.78, 0.48, 0.3], [0.92, 0.78, 0.46], [0.8, 0.76, 0.7], [0.93, 0.88, 0.8], [0.82, 0.56, 0.4], [0.74, 0.58, 0.44], [0.95, 0.85, 0.62]],
  1: [[0.9, 0.84, 0.72], [0.86, 0.77, 0.62], [0.93, 0.89, 0.8], [0.84, 0.75, 0.6], [0.88, 0.8, 0.7]],
  2: [[0.78, 0.8, 0.82], [0.9, 0.9, 0.88], [0.7, 0.72, 0.74], [0.86, 0.84, 0.8]],
  3: [[0.9, 0.85, 0.74], [0.86, 0.8, 0.68]],
  4: [[0.8, 0.72, 0.58], [0.74, 0.66, 0.52]],
  5: [[0.72, 0.66, 0.6], [0.66, 0.62, 0.58], [0.78, 0.74, 0.68]],
  6: [[0.82, 0.78, 0.7], [0.75, 0.72, 0.68]],
  7: [[0.36, 0.37, 0.38]],
  8: [[0.93, 0.9, 0.84]],
  9: [[0.55, 0.66, 0.78], [0.62, 0.7, 0.76], [0.5, 0.58, 0.66]],
  10: [[0.95, 0.95, 0.94]],
};

class Buf {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  extra: Record<string, { size: number; data: number[] }> = {};
  get count(): number { return this.pos.length / 3; }
  attr(name: string, size: number, ...v: number[]): void {
    let a = this.extra[name];
    if (!a) a = this.extra[name] = { size, data: [] };
    a.data.push(...v);
  }
  out(withUv = true, withColor = false): GeoArrays {
    const attrs: Record<string, { array: Float32Array; size: number }> = {};
    for (const [k, v] of Object.entries(this.extra)) attrs[k] = { array: new Float32Array(v.data), size: v.size };
    return {
      position: new Float32Array(this.pos), normal: new Float32Array(this.nor),
      uv: withUv ? new Float32Array(this.uv) : undefined,
      color: withColor ? new Float32Array(this.col) : undefined,
      attrs, index: new Uint32Array(this.idx),
    };
  }
}

function hash(a: number, b: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pointInPoly(p: number[], x: number, z: number): boolean {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function signedArea(p: number[]): number {
  let s = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return s / 2;
}

function segmentsCross(p: number[]): boolean {
  const n = p.length / 2;
  const seg = (i: number) => [p[i * 2], p[i * 2 + 1], p[((i + 1) % n) * 2], p[((i + 1) % n) * 2 + 1]];
  const orient = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  for (let i = 0; i < n; i++) {
    const [a1, a2, b1, b2] = seg(i);
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [c1, c2, d1, d2] = seg(j);
      const o1 = orient(a1, a2, b1, b2, c1, c2), o2 = orient(a1, a2, b1, b2, d1, d2);
      const o3 = orient(c1, c2, d1, d2, a1, a2), o4 = orient(c1, c2, d1, d2, b1, b2);
      if (o1 * o2 < 0 && o3 * o4 < 0) return true;
    }
  }
  return false;
}

/** Décalage d'un polygone (d > 0 : vers l'intérieur) avec onglets bornés. Anneau « extérieur à gauche » attendu. */
export function offsetRing(p: number[], d: number): number[] {
  const n = p.length / 2;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const pi = (i - 1 + n) % n, ni = (i + 1) % n;
    const x = p[i * 2], z = p[i * 2 + 1];
    let ax = x - p[pi * 2], az = z - p[pi * 2 + 1];
    let bx = p[ni * 2] - x, bz = p[ni * 2 + 1] - z;
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    // normale intérieure = (dz, -dx) pour un anneau dont l'extérieur est (-dz, dx)
    const n1x = az, n1z = -ax, n2x = bz, n2z = -bx;
    let mx = n1x + n2x, mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) { mx = n1x; mz = n1z; } else { mx /= ml; mz /= ml; }
    const cos = mx * n1x + mz * n1z;
    const k = Math.min(3, 1 / Math.max(0.33, cos));
    out.push(x + mx * d * k, z + mz * d * k);
  }
  return out;
}

function triangulate(ring: number[], holes: number[][] = []): number[] {
  const contour: Vector2[] = [];
  for (let i = 0; i < ring.length; i += 2) contour.push(new Vector2(ring[i], ring[i + 1]));
  const hv = holes.map((h) => { const a: Vector2[] = []; for (let i = 0; i < h.length; i += 2) a.push(new Vector2(h[i], h[i + 1])); return a; });
  const tris = ShapeUtils.triangulateShape(contour, hv);
  const out: number[] = [];
  for (const t of tris) out.push(t[0], t[1], t[2]);
  return out;
}

export function buildChunk(c: ChunkData): ChunkGeometry {
  const N = c.hmN;
  const S = c.size;
  const step = S / (N - 1);
  const x0 = c.i * S, z0 = c.j * S;
  const heights = c.hp ? decodeHeights(c.hp, c.hx ?? [], N) : decodeInt16(c.hm!);
  const H = (x: number, z: number) => gridHeight(heights, N, N, step, x - x0, z - z0);

  // ------------------------------------------------------------ terrain
  const areas = (c.a ?? []).map((a) => ({ k: a.k, p: a.p.map((v) => v / 10) }));
  const terrain = new Buf();
  for (let r = 0; r < N; r++) {
    for (let q = 0; q < N; q++) {
      const x = x0 + q * step, z = z0 + r * step;
      const y = heights[r * N + q] / 10;
      terrain.pos.push(x, y, z);
      const hl = heights[r * N + Math.max(0, q - 1)] / 10, hr = heights[r * N + Math.min(N - 1, q + 1)] / 10;
      const hu = heights[Math.max(0, r - 1) * N + q] / 10, hd = heights[Math.min(N - 1, r + 1) * N + q] / 10;
      const nx = hl - hr, nz = hu - hd, ny = 2 * step;
      const l = Math.hypot(nx, ny, nz);
      terrain.nor.push(nx / l, ny / l, nz / l);
      let cover = 0;
      if (y < -3) cover = 4;
      else for (const a of areas) {
        if (a.k === 'basin') continue;
        if (pointInPoly(a.p, x, z)) { cover = a.k === 'sport' ? 2 : a.k === 'scrub' ? 3 : a.k === 'sand' ? 5 : 1; break; }
      }
      terrain.attr('aCover', 1, cover);
    }
  }
  for (let r = 0; r < N - 1; r++) for (let q2 = 0; q2 < N - 1; q2++) {
    const a = r * N + q2, b = a + 1, d = a + N, e = d + 1;
    // même découpage que gridHeight : (a, b, d) puis (b, e, d)
    terrain.idx.push(a, d, b, b, d, e);
  }

  // ------------------------------------------------------------ bâtiments
  const walls = new Buf();
  const roofs = new Buf();
  const colP: number[] = [];
  const colI: number[] = [];
  let windowsLit = 0;
  for (const b of c.b ?? []) {
    let ring = b.p.map((v) => v / 10);
    if (ring.length < 6) continue;
    if (signedArea(ring) > 0) {
      const r2: number[] = [];
      for (let k = ring.length / 2 - 1; k >= 0; k--) r2.push(ring[k * 2], ring[k * 2 + 1]);
      ring = r2;
    }
    const n = ring.length / 2;
    const style = STYLE_ID[b.s] ?? 0;
    const seed = hash(b.p[0], b.p[1]);
    const pal = PALETTE[style] ?? PALETTE[0];
    const col = pal[Math.floor(seed * pal.length) % pal.length];
    const tint = 0.92 + hash(b.p[2] ?? 1, b.p[3] ?? 2) * 0.12;
    const cr = col[0] * tint, cg = col[1] * tint, cb = col[2] * tint;
    const yb = b.y - 1.5, yt = b.y + b.h;
    const shop = b.u === 'Com' || style === 1 ? 1 : 0;
    // cours intérieures : orientation inverse (la face extérieure du mur regarde la cour)
    const holes = (b.hl ?? []).map((h) => {
      let r = h.map((v) => v / 10);
      if (signedArea(r) < 0) { const r2: number[] = []; for (let k = r.length / 2 - 1; k >= 0; k--) r2.push(r[k * 2], r[k * 2 + 1]); r = r2; }
      return r;
    }).filter((r) => r.length >= 6);
    // murs
    for (const wr of [ring, ...holes]) {
    const wn = wr.length / 2;
    for (let k = 0; k < wn; k++) {
      const k2 = (k + 1) % wn;
      const ax = wr[k * 2], az = wr[k * 2 + 1], bx = wr[k2 * 2], bz = wr[k2 * 2 + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = -dz / len, nz = dx / len;
      const base = walls.count;
      walls.pos.push(ax, yb, az, bx, yb, bz, bx, yt, bz, ax, yt, az);
      for (let v = 0; v < 4; v++) { walls.nor.push(nx, 0, nz); walls.col.push(cr, cg, cb); walls.attr('aMeta', 4, style, seed + k * 0.618, len, shop); }
      walls.uv.push(0, yb - b.y, len, yb - b.y, len, b.h, 0, b.h);
      walls.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      const cb2 = colP.length / 3;
      colP.push(ax, yb, az, bx, yb, bz, bx, yt, bz, ax, yt, az);
      colI.push(cb2, cb2 + 1, cb2 + 2, cb2, cb2 + 2, cb2 + 3);
      if (style <= 1 && b.h > 6) windowsLit += Math.floor(len / 3) * Math.floor(b.h / 3);
    }
    }
    // toit
    const area = -signedArea(ring);
    const pitched = !holes.length && (style === 0 || style === 1) && area > 20 && area < 3000 && n <= 48 && b.h >= 5;
    let roofDone = false;
    const roofCol = style === 0 || style === 1 ? [0.78, 0.45, 0.33] : style === 2 ? [0.55, 0.56, 0.57] : style === 7 ? [0.3, 0.3, 0.3] : [0.68, 0.64, 0.58];
    const rt = 0.92 + seed * 0.16;
    const pushRoofV = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, kind: number) => {
      roofs.pos.push(x, y, z); roofs.nor.push(nx, ny, nz); roofs.uv.push(u, v);
      roofs.col.push(roofCol[0] * rt, roofCol[1] * rt, roofCol[2] * rt); roofs.attr('aKind', 1, kind);
    };
    if (pitched) {
      const d = Math.max(0.9, Math.min(3.2, Math.sqrt(area) * 0.16));
      const inner = offsetRing(ring, d);
      const outer = offsetRing(ring, -0.35);
      const innerArea = -signedArea(inner);
      if (innerArea > area * 0.05 && !segmentsCross(inner) && !segmentsCross(outer)) {
        const rise = d * 0.5;
        const ye = yt - 0.12, yr = yt + rise;
        for (let k = 0; k < n; k++) {
          const k2 = (k + 1) % n;
          const ox0 = outer[k * 2], oz0 = outer[k * 2 + 1], ox1 = outer[k2 * 2], oz1 = outer[k2 * 2 + 1];
          const ix0 = inner[k * 2], iz0 = inner[k * 2 + 1], ix1 = inner[k2 * 2], iz1 = inner[k2 * 2 + 1];
          // normale du pan
          const ux = ox1 - ox0, uz = oz1 - oz0;
          const vx = ix0 - ox0, vy = yr - ye, vz = iz0 - oz0;
          // produit vectoriel u × v avec u = (ux, 0, uz)
          let nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
          const el = Math.hypot(ux, uz);
          const slope = Math.hypot(Math.hypot(vx, vz), vy);
          const base = roofs.count;
          pushRoofV(ox0, ye, oz0, nx, ny, nz, 0, 0, 1);
          pushRoofV(ox1, ye, oz1, nx, ny, nz, el, 0, 1);
          pushRoofV(ix1, yr, iz1, nx, ny, nz, el, slope, 1);
          pushRoofV(ix0, yr, iz0, nx, ny, nz, 0, slope, 1);
          roofs.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        }
        const tri = triangulate(inner);
        const base = roofs.count;
        for (let k = 0; k < inner.length / 2; k++) pushRoofV(inner[k * 2], yr, inner[k * 2 + 1], 0, 1, 0, inner[k * 2], inner[k * 2 + 1], 1);
        for (let t = 0; t < tri.length; t += 3) roofs.idx.push(base + tri[t], base + tri[t + 2], base + tri[t + 1]);
        roofDone = true;
      }
    }
    if (!roofDone) {
      const tri = triangulate(ring, holes);
      const base = roofs.count;
      const kind = style === 0 && b.h < 12 ? 1 : 0;
      const all = [ring, ...holes].flat();
      for (let k = 0; k < all.length / 2; k++) pushRoofV(all[k * 2], yt, all[k * 2 + 1], 0, 1, 0, all[k * 2], all[k * 2 + 1], kind);
      for (let t = 0; t < tri.length; t += 3) roofs.idx.push(base + tri[t], base + tri[t + 2], base + tri[t + 1]);
    }
  }
  // l'ordre des sommets du triangulateur dépend du sens de l'anneau : on force les normales du toit vers le haut
  fixUpFacing(roofs);

  // ------------------------------------------------------------ routes, trottoirs
  const roads = new Buf();
  const side = new Buf();
  const bridgeP: number[] = [];
  const bridgeI: number[] = [];
  const lamps: number[] = [];
  const KIND = { rd: 0, st: 1, fp: 2 } as const;
  for (const r of c.r ?? []) {
    const raw = r.pts;
    const pts: number[] = [];
    for (let k = 0; k < raw.length; k += 3) pts.push(raw[k] / 10, raw[k + 2] / 100, raw[k + 1] / 10);
    // densification (pas ≤ 2,5 m) pour suivre le relief
    const dense: number[] = [];
    const sAlong: number[] = [];
    let s = 0;
    for (let k = 0; k < pts.length / 3 - 1; k++) {
      const ax = pts[k * 3], ay = pts[k * 3 + 1], az = pts[k * 3 + 2];
      const bx = pts[k * 3 + 3], by = pts[k * 3 + 4], bz = pts[k * 3 + 5];
      const len = Math.hypot(bx - ax, bz - az);
      const m = Math.max(1, Math.ceil(len / 2.5));
      for (let q2 = 0; q2 < m; q2++) {
        const t = q2 / m;
        dense.push(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
        sAlong.push(s + len * t);
      }
      s += len;
    }
    dense.push(pts[pts.length - 3], pts[pts.length - 2], pts[pts.length - 1]);
    sAlong.push(s);
    const m = dense.length / 3;
    if (m < 2) continue;
    const w = r.w;
    const hw = w / 2;
    const kind = KIND[r.k] ?? 0;
    const jA = r.da >= 3 ? r.wa / 2 + 0.3 : -999, jB = r.db >= 3 ? r.wb / 2 + 0.3 : -999;
    const base = roads.count;
    const sideL: number[][] = [], sideR: number[][] = [];
    for (let k = 0; k < m; k++) {
      const x = dense[k * 3], z = dense[k * 3 + 2];
      const kp = Math.max(0, k - 1), kn = Math.min(m - 1, k + 1);
      let tx = dense[kn * 3] - dense[kp * 3], tz = dense[kn * 3 + 2] - dense[kp * 3 + 2];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const px = -tz, pz = tx; // gauche
      const lx = x + px * hw, lz = z + pz * hw, rx = x - px * hw, rz = z - pz * hw;
      let yl: number, yr: number;
      if (r.br) { yl = yr = dense[k * 3 + 1] + 0.05; } else { yl = H(lx, lz) + 0.06; yr = H(rx, rz) + 0.06; }
      const dA = r.o + sAlong[k], dB = r.L - dA;
      roads.pos.push(lx, yl, lz, rx, yr, rz);
      roads.nor.push(0, 1, 0, 0, 1, 0);
      roads.uv.push(0, dA, 1, dA);
      for (let v = 0; v < 2; v++) roads.attr('aRoad', 4, kind, r.tw, jA < 0 ? 999 : dA - jA, jB < 0 ? 999 : dB - jB);
      roads.attr('aWidth', 1, w); roads.attr('aWidth', 1, w);
      if (k > 0) {
        const a = base + (k - 1) * 2;
        roads.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      if (r.br) {
        const bb = bridgeP.length / 3;
        bridgeP.push(lx, yl, lz, rx, yr, rz);
        if (k > 0) bridgeI.push(bb - 2, bb - 1, bb, bb - 1, bb + 1, bb);
      }
      if (r.sw > 0 && !r.br) {
        const trimA = r.da >= 3 ? r.wa / 2 + r.sw : 0, trimB = r.db >= 3 ? r.wb / 2 + r.sw : 0;
        const ok = dA > trimA && dB > trimB;
        const mk = (sgn: number, yRoad: number) => {
          const ix = x + px * hw * sgn, iz = z + pz * hw * sgn;
          const ox = x + px * (hw + r.sw) * sgn, oz = z + pz * (hw + r.sw) * sgn;
          const yo = Math.max(H(ox, oz), yRoad - 0.06) + 0.16;
          return [ix, yRoad, iz, ox, yo, oz, dA];
        };
        sideL.push(ok ? mk(1, yl) : []);
        sideR.push(ok ? mk(-1, yr) : []);
      }
      // lampadaires (un tous les 26 m, en quinconce) sur les voies urbaines larges
      if (r.k === 'rd' && r.sw > 0 && w >= 5 && !r.br && k > 0) {
        const s0 = r.o + sAlong[k - 1], s1 = dA;
        const period = 26;
        if (Math.floor(s1 / period) !== Math.floor(s0 / period) && dA > 8 && dB > 8) {
          const sgn = Math.floor(s1 / period) % 2 === 0 ? 1 : -1;
          const off = hw + r.sw * 0.75;
          const lxp = x + px * off * sgn, lzp = z + pz * off * sgn;
          lamps.push(lxp, H(lxp, lzp) + 0.15, lzp, Math.atan2(-px * sgn, -pz * sgn));
        }
      }
    }
    // trottoirs : dessus + bordure
    for (const [strip, sgn] of [[sideL, 1], [sideR, -1]] as [number[][], number][]) {
      for (let k = 1; k < strip.length; k++) {
        const a = strip[k - 1], b = strip[k];
        if (!a.length || !b.length) continue;
        const sb = side.count;
        const ia = [a[0], a[4], a[2]], oa = [a[3], a[4], a[5]], ib = [b[0], b[4], b[2]], ob = [b[3], b[4], b[5]];
        // dessus
        side.pos.push(...ia, ...oa, ...ob, ...ib);
        for (let v = 0; v < 4; v++) side.nor.push(0, 1, 0);
        side.uv.push(ia[0], ia[2], oa[0], oa[2], ob[0], ob[2], ib[0], ib[2]);
        if (sgn > 0) side.idx.push(sb, sb + 2, sb + 1, sb, sb + 3, sb + 2); else side.idx.push(sb, sb + 1, sb + 2, sb, sb + 2, sb + 3);
        // bordure verticale
        const cb = side.count;
        const nx = (a[0] - a[3]), nz = (a[2] - a[5]);
        const nl = Math.hypot(nx, nz) || 1;
        side.pos.push(a[0], a[1] - 0.05, a[2], b[0], b[1] - 0.05, b[2], b[0], b[4], b[2], a[0], a[4], a[2]);
        for (let v = 0; v < 4; v++) side.nor.push(nx / nl, 0, nz / nl);
        side.uv.push(a[6], 0, b[6], 0, b[6], 0.2, a[6], 0.2);
        if (sgn > 0) side.idx.push(cb, cb + 1, cb + 2, cb, cb + 2, cb + 3); else side.idx.push(cb, cb + 2, cb + 1, cb, cb + 3, cb + 2);
      }
    }
  }
  fixUpFacing(roads);
  fixUpFacing(side, true);
  // carrefours : disques d'enrobé
  for (const jn of c.jn ?? []) {
    const x = jn[0] / 10, z = jn[1] / 10, rad = jn[3] / 2 + 0.6;
    const center = roads.count;
    roads.pos.push(x, H(x, z) + 0.065, z); roads.nor.push(0, 1, 0); roads.uv.push(0.5, 0);
    roads.attr('aRoad', 4, 0, 0, 999, 999); roads.attr('aWidth', 1, 0);
    const seg = 20;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
      roads.pos.push(px, H(px, pz) + 0.065, pz); roads.nor.push(0, 1, 0); roads.uv.push(0.5, 0);
      roads.attr('aRoad', 4, 0, 0, 999, 999); roads.attr('aWidth', 1, 0);
      if (k > 0) roads.idx.push(center, center + k + 1, center + k);
    }
  }
  fixUpFacing(roads);

  // ------------------------------------------------------------ rails
  const rails = new Buf();
  for (const rl of c.rail ?? []) {
    const raw = rl.pts;
    const pts: number[] = [];
    for (let k = 0; k < raw.length; k += 3) pts.push(raw[k] / 10, raw[k + 2] / 100, raw[k + 1] / 10);
    const m = pts.length / 3;
    for (const off of [-0.7175, 0.7175]) {
      for (let k = 0; k < m - 1; k++) {
        const ax = pts[k * 3], az = pts[k * 3 + 2], bx = pts[k * 3 + 3], bz = pts[k * 3 + 5];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const sub = Math.max(1, Math.ceil(len / 2.5));
        const px = -(bz - az) / len, pz = (bx - ax) / len;
        for (let q2 = 0; q2 < sub; q2++) {
          const t0 = q2 / sub, t1 = (q2 + 1) / sub;
          const x0r = ax + (bx - ax) * t0 + px * off, z0r = az + (bz - az) * t0 + pz * off;
          const x1r = ax + (bx - ax) * t1 + px * off, z1r = az + (bz - az) * t1 + pz * off;
          const y0r = H(x0r, z0r) + 0.1, y1r = H(x1r, z1r) + 0.1;
          const hwR = 0.04;
          const base = rails.count;
          rails.pos.push(x0r - px * hwR, y0r, z0r - pz * hwR, x0r + px * hwR, y0r, z0r + pz * hwR, x1r + px * hwR, y1r, z1r + pz * hwR, x1r - px * hwR, y1r, z1r - pz * hwR);
          for (let v = 0; v < 4; v++) rails.nor.push(0, 1, 0);
          rails.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
          rails.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }
  fixUpFacing(rails);

  // ------------------------------------------------------------ quais : mur vertical en pierre et margelle
  const quays = new Buf();
  for (const line of c.coast ?? []) {
    const pts: number[] = [];
    for (let k = 0; k < line.length; k += 2) pts.push(line[k] / 10, line[k + 1] / 10);
    const dense: number[] = [];
    for (let k = 0; k < pts.length / 2 - 1; k++) {
      const ax = pts[k * 2], az = pts[k * 2 + 1], bx = pts[k * 2 + 2], bz = pts[k * 2 + 3];
      const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let q2 = 0; q2 < m; q2++) dense.push(ax + ((bx - ax) * q2) / m, az + ((bz - az) * q2) / m);
    }
    dense.push(pts[pts.length - 2], pts[pts.length - 1]);
    const m = dense.length / 2;
    let prev: number[] | null = null;
    let u = 0;
    for (let k = 0; k < m; k++) {
      const x = dense[k * 2], z = dense[k * 2 + 1];
      const kp = Math.max(0, k - 1), kn = Math.min(m - 1, k + 1);
      let tx = dense[kn * 2] - dense[kp * 2], tz = dense[kn * 2 + 1] - dense[kp * 2 + 1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      let nx = -tz, nz = tx;
      if (H(x + nx * 3, z + nz * 3) < H(x - nx * 3, z - nz * 3)) { nx = -nx; nz = -nz; }
      const hl = H(x + nx * 2.6, z + nz * 2.6);
      if (k > 0) u += Math.hypot(x - dense[k * 2 - 2], z - dense[k * 2 - 1]);
      if (hl < 0.7) { prev = null; continue; }
      const cur = [x, z, hl + 0.07, nx, nz, u];
      if (prev) {
        const [ax, az, ah, anx, anz, au] = prev;
        const top = Math.min(ah, cur[2]);
        // mur (face côté mer)
        const b = quays.count;
        quays.pos.push(ax, -3.5, az, x, -3.5, z, x, cur[2], z, ax, ah, az);
        for (let v = 0; v < 4; v++) quays.nor.push(-(anx + nx) / 2, 0, -(anz + nz) / 2);
        quays.uv.push(au * 0.5, -3.5 * 0.5, u * 0.5, -3.5 * 0.5, u * 0.5, cur[2] * 0.5, au * 0.5, ah * 0.5);
        quays.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        // margelle
        const c2 = quays.count;
        const w = 2.5;
        quays.pos.push(ax, ah, az, x, cur[2], z, x + nx * w, cur[2], z + nz * w, ax + anx * w, ah, az + anz * w);
        for (let v = 0; v < 4; v++) quays.nor.push(0, 1, 0);
        quays.uv.push(au * 0.5, 0, u * 0.5, 0, u * 0.5, w * 0.5, au * 0.5, w * 0.5);
        quays.idx.push(c2, c2 + 1, c2 + 2, c2, c2 + 2, c2 + 3);
        void top;
      }
      prev = cur;
    }
  }
  fixUpFacing(quays, true);

  // ------------------------------------------------------------ arbres
  const t = c.t ?? [];
  const trees: number[] = [];
  for (let k = 0; k < t.length; k += 5) {
    const x = t[k] / 10, z = t[k + 1] / 10;
    trees.push(x, H(x, z) - 0.05, z, t[k + 4] / 100, hash(t[k], t[k + 1]) * Math.PI * 2, t[k + 3]);
  }

  const wallsOut = walls.out(true, true);
  const roofsOut = roofs.out(true, true);
  return {
    key: `${c.i}_${c.j}`, i: c.i, j: c.j, heights,
    terrain: terrain.out(false), walls: wallsOut, roofs: roofsOut,
    roads: roads.out(true), sidewalks: side.out(true), rails: rails.out(true), quays: quays.out(true),
    collider: { position: new Float32Array(colP), index: new Uint32Array(colI) },
    bridgeCollider: { position: new Float32Array(bridgeP), index: new Uint32Array(bridgeI) },
    trees: new Float32Array(trees), lamps: new Float32Array(lamps), windowsLit,
    stats: { buildings: (c.b ?? []).length, tris: (wallsOut.index.length + roofsOut.index.length) / 3 },
  };
}
/** Réordonne chaque triangle pour que sa face avant pointe vers le haut (ou vers la normale stockée). */
function fixUpFacing(b: Buf, useNormal = false): void {
  const p = b.pos, idx = b.idx;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], c2 = idx[t + 1], d = idx[t + 2];
    const ux = p[c2 * 3] - p[a * 3], uy = p[c2 * 3 + 1] - p[a * 3 + 1], uz = p[c2 * 3 + 2] - p[a * 3 + 2];
    const vx = p[d * 3] - p[a * 3], vy = p[d * 3 + 1] - p[a * 3 + 1], vz = p[d * 3 + 2] - p[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let dot: number;
    if (useNormal) dot = nx * b.nor[a * 3] + ny * b.nor[a * 3 + 1] + nz * b.nor[a * 3 + 2];
    else dot = ny;
    if (dot < 0) { idx[t + 1] = d; idx[t + 2] = c2; }
  }
}
