// Échantillonnage du relief IGN RGE ALTI : grilles de 2 m par chunk chargé, grille de 8 m partout ailleurs.
// L'interpolation suit exactement la triangulation du maillage rendu (pas de « flottement » visuel).

export interface CoarseGrid { x0: number; z0: number; step: number; w: number; h: number; data: Int16Array }

export function decodeInt16(b64: string): Int16Array {
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(buf);
}

/** Décodage du relief compressé (résidus 8 bits d'une prédiction 2D + échappements exacts). */
export function decodeHeights(hp: string, hx: number[][], n: number): Int16Array {
  const bin = atob(hp);
  const out = new Int16Array(n * n);
  const esc = new Map<number, number>();
  for (const [k, v] of hx) esc.set(k, v);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const k = r * n + c;
    const e = esc.get(k);
    if (e !== undefined) { out[k] = e; continue; }
    let res = bin.charCodeAt(k);
    if (res > 127) res -= 256;
    const pred = r > 0 && c > 0 ? out[k - 1] + out[k - n] - out[k - n - 1] : c > 0 ? out[k - 1] : r > 0 ? out[k - n] : 0;
    out[k] = pred + res;
  }
  return out;
}

/** Altitude dans une grille régulière (valeurs en décimètres), triangulation (0,0)-(1,0)-(0,1) / (1,0)-(1,1)-(0,1). */
export function gridHeight(data: Int16Array, w: number, h: number, step: number, lx: number, lz: number): number {
  let fx = lx / step, fz = lz / step;
  fx = Math.max(0, Math.min(w - 1.0001, fx));
  fz = Math.max(0, Math.min(h - 1.0001, fz));
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const h00 = data[iz * w + ix], h10 = data[iz * w + ix + 1], h01 = data[(iz + 1) * w + ix], h11 = data[(iz + 1) * w + ix + 1];
  let v: number;
  if (tx + tz <= 1) v = h00 + (h10 - h00) * tx + (h01 - h00) * tz;
  else v = h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  return v / 10;
}

export class Heightfield {
  private chunks = new Map<string, Int16Array>();
  constructor(private coarse: CoarseGrid, private chunkSize: number, private n: number) {}

  setChunk(i: number, j: number, data: Int16Array): void { this.chunks.set(`${i}_${j}`, data); }
  removeChunk(i: number, j: number): void { this.chunks.delete(`${i}_${j}`); }
  hasChunk(i: number, j: number): boolean { return this.chunks.has(`${i}_${j}`); }
  getChunk(i: number, j: number): Int16Array | undefined { return this.chunks.get(`${i}_${j}`); }

  /** Altitude du sol (m) ; sous la mer, le fond creusé (< -4 m). */
  height(x: number, z: number): number {
    const i = Math.floor(x / this.chunkSize), j = Math.floor(z / this.chunkSize);
    const d = this.chunks.get(`${i}_${j}`);
    if (d) return gridHeight(d, this.n, this.n, this.chunkSize / (this.n - 1), x - i * this.chunkSize, z - j * this.chunkSize);
    const c = this.coarse;
    return gridHeight(c.data, c.w, c.h, c.step, x - c.x0, z - c.z0);
  }

  /** Normale approchée du sol. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }): void {
    const e = 1.0;
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz);
    out.x = -hx / l; out.y = (2 * e) / l; out.z = -hz / l;
  }
}
