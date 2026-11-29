// Physique Rapier : collisions statiques par chunk (relief, murs, ponts) chargées seulement près du joueur.
import RAPIER from '@dimforge/rapier3d-compat';
import type { LoadedChunk } from '../world/ChunkManager';

export type R = typeof RAPIER;
export { RAPIER };

export const Groups = {
  STATIC: 0x0001,
  PLAYER: 0x0002,
  VEHICLE: 0x0004,
  NPC: 0x0008,
};

/** Masque de collision Rapier : 16 bits d'appartenance, 16 bits de filtre. */
export function groups(member: number, filter: number): number { return (member << 16) | filter; }

export class Physics {
  world!: RAPIER.World;
  private chunkBodies = new Map<string, RAPIER.Collider[]>();
  private ready = false;
  eventQueue!: RAPIER.EventQueue;

  async init(): Promise<void> {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.eventQueue = new RAPIER.EventQueue(true);
    this.ready = true;
  }

  get isReady(): boolean { return this.ready; }

  addChunk(c: LoadedChunk): void {
    if (this.chunkBodies.has(c.key)) return;
    const list: RAPIER.Collider[] = [];
    const add = (pos: Float32Array, idx: Uint32Array, friction: number) => {
      if (idx.length < 3) return;
      const desc = RAPIER.ColliderDesc.trimesh(pos, idx)
        .setFriction(friction)
        .setCollisionGroups(groups(Groups.STATIC, 0xffff));
      list.push(this.world.createCollider(desc));
    };
    add(c.geo.terrain.position, c.geo.terrain.index, 0.9);
    add(c.geo.collider.position, c.geo.collider.index, 0.4);
    add(c.geo.bridgeCollider.position, c.geo.bridgeCollider.index, 0.9);
    this.chunkBodies.set(c.key, list);
    c.physics = true;
  }

  removeChunk(c: LoadedChunk): void {
    const list = this.chunkBodies.get(c.key);
    if (!list) return;
    for (const col of list) this.world.removeCollider(col, false);
    this.chunkBodies.delete(c.key);
    c.physics = false;
  }

  hasChunk(key: string): boolean { return this.chunkBodies.has(key); }

  step(dt: number): void {
    this.world.timestep = Math.min(1 / 30, Math.max(1 / 240, dt));
    this.world.step(this.eventQueue);
  }

  /** Lancer de rayon (distance de l'impact ou null). */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, filter = groups(0xffff, Groups.STATIC), exclude?: RAPIER.RigidBody): { toi: number; collider: RAPIER.Collider } | null {
    const ray = new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz });
    const hit = this.world.castRay(ray, max, true, undefined, filter, undefined, exclude);
    return hit ? { toi: hit.timeOfImpact, collider: hit.collider } : null;
  }
}
