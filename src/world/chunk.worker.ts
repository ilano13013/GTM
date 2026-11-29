// Web Worker : télécharge et construit la géométrie d'un chunk hors du fil principal (pas d'à-coups).
import { buildChunk, type ChunkGeometry, type GeoArrays } from './ChunkBuilder';
import type { ChunkData } from './types';

function transferables(g: ChunkGeometry): Transferable[] {
  const out: Transferable[] = [g.heights.buffer, g.trees.buffer, g.lamps.buffer,
    g.collider.position.buffer, g.collider.index.buffer, g.bridgeCollider.position.buffer, g.bridgeCollider.index.buffer];
  const add = (a: GeoArrays) => {
    out.push(a.position.buffer, a.normal.buffer, a.index.buffer);
    if (a.uv) out.push(a.uv.buffer);
    if (a.color) out.push(a.color.buffer);
    for (const v of Object.values(a.attrs ?? {})) out.push(v.array.buffer);
  };
  [g.terrain, g.walls, g.roofs, g.roads, g.sidewalks, g.rails, g.quays].forEach(add);
  return out;
}

self.onmessage = async (e: MessageEvent<{ id: number; url: string }>) => {
  const { id, url } = e.data;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    const data = (await r.json()) as ChunkData;
    const g = buildChunk(data);
    (self as unknown as Worker).postMessage({ id, ok: true, geo: g }, transferables(g));
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: String(err) });
  }
};
