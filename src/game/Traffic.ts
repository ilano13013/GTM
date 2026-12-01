// Circulation : véhicules IA sur le graphe routier IGN (sens uniques, vitesses, voies), feux tricolores,
// distances de sécurité, réaction au joueur. Apparition et disparition hors du champ de vision.
import * as THREE from 'three';
import { RAPIER, Groups, groups } from '../physics/Physics';
import { EdgeFlag } from '../world/types';
import type { Edge } from '../world/RoadGraph';
import { Vehicle, PAINTS } from '../actors/Vehicle';
import type { CarModel } from '../assets/Assets';
import type { Game, GameSystem } from './Game';

export interface AICar {
  id: number;
  v: Vehicle;
  edge: Edge;
  s: number;
  dir: 1 | -1;
  speed: number;
  maxSpeed: number;
  next: { edge: Edge; dir: 1 | -1 } | null;
  body: RAPIER.RigidBody | null;
  state: 'drive' | 'wreck' | 'flee' | 'parked';
  stuck: number;
  honk: number;
  pos: THREE.Vector3;
  heading: number;
  lateral: number;
  wreckTimer: number;
  police?: boolean;
  /** véhicule en fuite (mission) : grille les feux, double par la voie opposée */
  flee?: boolean;
  /** véhicule de mission : jamais retiré automatiquement, demi-tour en impasse */
  mission?: boolean;
  overtake?: number;
}

const MODELS: [CarModel, number][] = [['sedan', 30], ['hatchbackSports', 12], ['suv', 14], ['van', 9], ['taxi', 8], ['delivery', 6], ['sedanSports', 5], ['suvLuxury', 4], ['truck', 3]];
function pickModel(): CarModel {
  const tot = MODELS.reduce((a, b) => a + b[1], 0);
  let r = Math.random() * tot;
  for (const [m, w] of MODELS) { r -= w; if (r <= 0) return m; }
  return 'sedan';
}

let ids = 0;
const tmp = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };

export class Traffic implements GameSystem {
  cars: AICar[] = [];
  private pool = new Map<CarModel, Vehicle[]>();
  private frustum = new THREE.Frustum();
  private carEdges: Edge[];
  density = 1;
  enabled = true;

  constructor(private game: Game) {
    this.carEdges = game.world.graph.edges.filter((e) => e.flags & EdgeFlag.Car && !(e.flags & EdgeFlag.Tunnel) && e.length > 12);
  }

  /** Feu vert pour un arc arrivant au nœud n ? Deux phases selon l'axe d'approche, 22 s + 3 s d'orange. */
  isGreen(node: number, edge: Edge, dir: 1 | -1, t: number): boolean {
    const g = this.game.world.graph;
    if (!g.signals.has(node)) return true;
    const n = edge.pts.length / 3;
    const k = dir > 0 ? n - 2 : 1;
    const k2 = dir > 0 ? n - 1 : 0;
    const dx = edge.pts[k2 * 3] - edge.pts[k * 3], dz = edge.pts[k2 * 3 + 2] - edge.pts[k * 3 + 2];
    const axis = Math.abs(Math.atan2(dz, dx)) % Math.PI;
    const group = axis > Math.PI / 4 && axis < (3 * Math.PI) / 4 ? 1 : 0;
    const cycle = 50, offset = (node * 7.3) % cycle;
    const ph = (t + offset) % cycle;
    const greenFor = ph < 22 ? 0 : ph >= 25 && ph < 47 ? 1 : -1; // -1 : orange / rouge intégral
    return greenFor === group;
  }

  private acquireVisual(model: CarModel, police = false): Vehicle {
    const list = this.pool.get(model);
    const v = list?.pop() ?? (() => { const nv = new Vehicle(model, police ? undefined : PAINTS[Math.floor(Math.random() * PAINTS.length)]); nv.buildVisual(); return nv; })();
    this.game.scene.add(v.root);
    v.root.visible = true;
    return v;
  }

  private releaseVisual(v: Vehicle): void {
    v.root.removeFromParent();
    v.siren = false;
    v.setHazard(false);
    let list = this.pool.get(v.model);
    if (!list) { list = []; this.pool.set(v.model, list); }
    if (list.length < 6) list.push(v);
  }

  spawnAt(edge: Edge, s: number, dir: 1 | -1, model?: CarModel, police = false): AICar {
    const v = this.acquireVisual(model ?? pickModel(), police);
    const car: AICar = {
      id: ++ids, v, edge, s, dir, speed: 6, maxSpeed: this.edgeSpeed(edge), next: null, body: null, state: 'drive', stuck: 0, honk: 0,
      pos: new THREE.Vector3(), heading: 0, lateral: 0, wreckTimer: 0, police,
    };
    car.lateral = this.laneOffset(edge);
    this.place(car);
    this.cars.push(car);
    return car;
  }

  private edgeSpeed(e: Edge): number {
    const kmh = Math.max(20, Math.min(e.flags & EdgeFlag.Roundabout ? 30 : 50, e.speed || 30));
    return (kmh / 3.6) * (0.85 + Math.random() * 0.25);
  }

  private laneOffset(e: Edge): number {
    if (e.flags & EdgeFlag.OneWay) return e.width >= 7 ? e.width / 4 : 0;
    return Math.max(1.3, e.width / 4);
  }

  private place(car: AICar): void {
    const g = this.game.world.graph;
    g.sample(car.edge, car.s, tmp);
    const dx = tmp.dx * car.dir, dz = tmp.dz * car.dir;
    const rx = -dz, rz = dx;
    const x = tmp.x + rx * car.lateral, z = tmp.z + rz * car.lateral;
    const y = car.edge.flags & EdgeFlag.Bridge ? tmp.y : this.game.world.heights.height(x, z);
    car.pos.set(x, y + 0.02, z);
    const h = Math.atan2(dx, dz);
    let d = h - car.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    car.heading += d * 0.35;
    if (Math.abs(d) > 1.5) car.heading = h;
    car.v.root.position.copy(car.pos);
    // inclinaison selon la pente
    const ahead = this.game.world.heights.height(x + dx * 1.5, z + dz * 1.5);
    const behind = this.game.world.heights.height(x - dx * 1.5, z - dz * 1.5);
    const pitch = Math.atan2(ahead - behind, 3);
    car.v.root.rotation.set(-pitch, car.heading, 0, 'YXZ');
  }

  private chooseNext(car: AICar): { edge: Edge; dir: 1 | -1 } | null {
    const g = this.game.world.graph;
    const node = car.dir > 0 ? car.edge.b : car.edge.a;
    const opts: { edge: Edge; dir: 1 | -1; w: number }[] = [];
    for (const id of g.incident[node]) {
      const e = g.edges[id];
      if (e === car.edge) continue;
      if (!(e.flags & EdgeFlag.Car) || e.flags & EdgeFlag.Tunnel) continue;
      if (!g.canTraverse(e, node, 'car')) continue;
      opts.push({ edge: e, dir: e.a === node ? 1 : -1, w: Math.max(1, e.width) ** 1.5 });
    }
    if (!opts.length) {
      // impasse : demi-tour si le tronçon est à double sens
      if (!(car.edge.flags & EdgeFlag.OneWay)) return { edge: car.edge, dir: (car.dir * -1) as 1 | -1 };
      return null;
    }
    const tot = opts.reduce((a, b) => a + b.w, 0);
    let r = Math.random() * tot;
    for (const o of opts) { r -= o.w; if (r <= 0) return o; }
    return opts[0];
  }

  /** Nombre cible selon l'heure (heures de pointe), la météo et la qualité. */
  private targetCount(): number {
    const h = this.game.clock.hours;
    let f = 0.35;
    if (h >= 6 && h < 7.5) f = 0.6;
    else if (h >= 7.5 && h < 9.5) f = 1.0;
    else if (h >= 9.5 && h < 16.5) f = 0.75;
    else if (h >= 16.5 && h < 19.5) f = 1.0;
    else if (h >= 19.5 && h < 23) f = 0.55;
    if (this.game.env.weather === 'pluie' || this.game.env.weather === 'orage') f *= 1.1;
    return Math.round(this.game.settings.preset.traffic * f * this.density);
  }

  update(dt: number): void {
    if (!this.enabled) return;
    const game = this.game;
    const focus = game.focus;
    const cam = game.camera;
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const visible = (p: THREE.Vector3) => this.frustum.containsPoint(p) && p.distanceTo(cam.position) < 220;
    // apparitions
    const target = this.targetCount();
    let tries = 0;
    while (this.cars.filter((c) => !c.police).length < target && tries++ < 6) {
      // tirage local (la ville entière compte des dizaines de milliers d'arcs)
      const n = game.world.graph.randomEdgeNear(focus.x, focus.z, 90, 300, (ed) => !!(ed.flags & EdgeFlag.Car) && !(ed.flags & EdgeFlag.Tunnel) && ed.length > 10, 3);
      if (!n) continue;
      const e = n.edge, s = n.s;
      game.world.graph.sample(e, s, tmp);
      const d = Math.hypot(tmp.x - focus.x, tmp.z - focus.z);
      if (d < 90 || d > 300) continue;
      const p = new THREE.Vector3(tmp.x, tmp.y, tmp.z);
      if (visible(p)) continue;
      if (this.cars.some((c) => c.pos.distanceToSquared(p) < 100)) continue;
      const dir: 1 | -1 = e.flags & EdgeFlag.OneWay ? 1 : Math.random() < 0.5 ? 1 : -1;
      this.spawnAt(e, s, dir);
    }
    // grille spatiale pour la distance de sécurité
    const grid = new Map<string, AICar[]>();
    const key = (x: number, z: number) => `${Math.floor(x / 25)},${Math.floor(z / 25)}`;
    for (const c of this.cars) { const k = key(c.pos.x, c.pos.z); (grid.get(k) ?? grid.set(k, []).get(k)!).push(c); }
    const player = game.player;
    const pv = player.mount;
    const t = game.time;
    for (const car of [...this.cars]) {
      const dist = car.pos.distanceTo(focus);
      if (dist > (car.flee ? 600 : 340) && !visible(car.pos) && !car.police && !car.mission) { this.despawn(car); continue; }
      if (car.state === 'wreck' || car.state === 'parked') {
        car.wreckTimer += dt;
        if (car.state === 'wreck' && car.wreckTimer > 60 && !visible(car.pos)) this.despawn(car);
        this.syncBody(car, dist);
        continue;
      }
      if (car.police) continue; // piloté par le système de police
      // vitesse cible
      let want = car.maxSpeed * (game.env.weather === 'pluie' || game.env.weather === 'orage' ? 0.8 : 1);
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
      // véhicule devant
      let gap = Infinity;
      const ck = Math.floor(car.pos.x / 25), cz = Math.floor(car.pos.z / 25);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const o of grid.get(`${ck + i},${cz + j}`) ?? []) {
          if (o === car) continue;
          const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z;
          const ahead = dx * fx + dz * fz;
          const lat = Math.abs(dx * fz - dz * fx);
          if (ahead > 0 && ahead < gap && lat < 2.2) gap = ahead;
        }
      }
      const obstacles: THREE.Vector3[] = [];
      if (pv) obstacles.push(pv.root.position); else obstacles.push(player.position);
      for (const v of game.vehicles) if (v !== pv) obstacles.push(v.root.position);
      for (const o of obstacles) {
        const dx = o.x - car.pos.x, dz = o.z - car.pos.z;
        const ahead = dx * fx + dz * fz;
        const lat = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && ahead < gap && lat < 2.0) gap = ahead;
      }
      const he = car.v.halfExtents.z;
      if (car.flee) {
        car.overtake = Math.max(0, (car.overtake ?? 0) - dt);
        if (gap < he * 2 + 12 && !car.overtake) { car.overtake = 3; car.lateral = -Math.abs(car.lateral || 2); }
        if (!car.overtake) car.lateral = this.laneOffset(car.edge);
        if (car.overtake) gap = Infinity;
      }
      if (gap < Infinity) {
        const safe = he * 2 + 3 + car.speed * 0.9;
        if (gap < safe) want = Math.min(want, Math.max(0, (gap - he * 2 - 1.5) * 0.9));
        if (gap < he * 2 + 2 && car.speed < 0.5) { car.stuck += dt; car.honk = car.stuck > 4 && car.stuck < 4.6 ? 1 : 0; }
        else car.stuck = 0;
      } else car.stuck = 0;
      // carrefour : ralentir, feu
      const remain = car.dir > 0 ? car.edge.length - car.s : car.s;
      const node = car.dir > 0 ? car.edge.b : car.edge.a;
      if (remain < 28) {
        if (!car.next) car.next = this.chooseNext(car);
        if (car.next && car.next.edge !== car.edge) {
          const turn = this.turnAngle(car);
          if (turn > 0.5) want = Math.min(want, (car.flee ? 10 : 7) + (remain / 28) * 6);
        }
        if (!car.flee && !this.isGreen(node, car.edge, car.dir, t)) want = Math.min(want, Math.max(0, (remain - 7) * 0.8));
      }
      // bloqué trop longtemps : on contourne (léger déport) ou on disparaît hors champ
      if (car.stuck > 20 && !visible(car.pos) && !car.flee && !car.mission) { this.despawn(car); continue; }
      car.speed += Math.max(-8 * dt, Math.min(2.8 * dt, want - car.speed));
      if (car.speed < 0) car.speed = 0;
      car.s += car.speed * dt * car.dir;
      // passage à l'arc suivant
      if ((car.dir > 0 && car.s >= car.edge.length) || (car.dir < 0 && car.s <= 0)) {
        const over = car.dir > 0 ? car.s - car.edge.length : -car.s;
        const nx = car.next ?? this.chooseNext(car);
        if (!nx && car.mission) { car.dir = (car.dir * -1) as 1 | -1; car.s = car.dir > 0 ? 0 : car.edge.length; car.next = null; this.place(car); this.syncBody(car, dist); continue; }
        if (!nx) { this.despawn(car); continue; }
        car.edge = nx.edge; car.dir = nx.dir; car.next = null;
        car.s = car.dir > 0 ? over : car.edge.length - over;
        if (!car.flee) car.maxSpeed = this.edgeSpeed(car.edge);
        car.lateral = this.laneOffset(car.edge);
      }
      this.place(car);
      this.syncBody(car, dist);
      car.v.lights = game.env.night > 0.4 || game.env.weather === 'pluie' || game.env.weather === 'brouillard';
      car.v.sync(dt, game.env.night);
      car.v.brakeIn = want < car.speed - 0.5 ? 1 : 0;
      // roues qui tournent
      car.v.root.traverse((o) => { if (/^wheel/i.test(o.name)) o.rotation.x -= (car.speed * dt) / 0.5; });
    }
  }

  private turnAngle(car: AICar): number {
    if (!car.next) return 0;
    const g = this.game.world.graph;
    const n = car.edge.pts.length / 3;
    const a = car.dir > 0 ? [car.edge.pts[(n - 2) * 3], car.edge.pts[(n - 2) * 3 + 2], car.edge.pts[(n - 1) * 3], car.edge.pts[(n - 1) * 3 + 2]] : [car.edge.pts[3], car.edge.pts[5], car.edge.pts[0], car.edge.pts[2]];
    const e = car.next.edge;
    const m = e.pts.length / 3;
    const b = car.next.dir > 0 ? [e.pts[0], e.pts[2], e.pts[3], e.pts[5]] : [e.pts[(m - 1) * 3], e.pts[(m - 1) * 3 + 2], e.pts[(m - 2) * 3], e.pts[(m - 2) * 3 + 2]];
    void g;
    const h1 = Math.atan2(a[3] - a[1], a[2] - a[0]), h2 = Math.atan2(b[3] - b[1], b[2] - b[0]);
    let d = Math.abs(h2 - h1);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }

  /** Corps cinématique près du joueur : les collisions avec sa voiture sont physiques. */
  private syncBody(car: AICar, dist: number): void {
    const phys = this.game.phys;
    if (dist < 90 && !car.body) {
      const he = car.v.halfExtents;
      car.body = phys.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(car.pos.x, car.pos.y, car.pos.z));
      phys.world.createCollider(RAPIER.ColliderDesc.cuboid(he.x * 0.9, he.y * 0.8, he.z * 0.95).setTranslation(0, he.y * 0.9, 0)
        .setCollisionGroups(groups(Groups.VEHICLE, Groups.VEHICLE | Groups.PLAYER | Groups.NPC)), car.body);
      (car.body as unknown as { userData: unknown }).userData = { aiCar: car.id };
    } else if (dist > 110 && car.body) {
      phys.world.removeRigidBody(car.body);
      car.body = null;
    }
    if (car.body) {
      car.body.setNextKinematicTranslation({ x: car.pos.x, y: car.pos.y, z: car.pos.z });
      const q = car.v.root.quaternion;
      car.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
  }

  despawn(car: AICar): void {
    if (car.body) { this.game.phys.world.removeRigidBody(car.body); car.body = null; }
    this.releaseVisual(car.v);
    this.cars = this.cars.filter((c) => c !== car);
  }

  /** Voiture IA la plus proche d'un point (pour le vol de véhicule). */
  nearest(p: THREE.Vector3, max: number): AICar | null {
    let best: AICar | null = null, bd = max;
    for (const c of this.cars) {
      if (c.police) continue;
      const d = c.pos.distanceTo(p);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** Retire une voiture IA du trafic et renvoie un véhicule jouable à sa place (même modèle, même couleur). */
  takeOver(car: AICar): Vehicle {
    const pos = car.pos.clone(), heading = car.heading;
    const model = car.v.model, paint = car.v.paint;
    this.despawn(car);
    const v = new Vehicle(model, paint);
    v.buildVisual();
    this.game.addVehicle(v);
    v.spawnPhysics(this.game.phys, pos, heading);
    v.body.setLinvel({ x: Math.sin(heading) * car.speed * 0.5, y: 0, z: Math.cos(heading) * car.speed * 0.5 }, true);
    return v;
  }

  /** Une voiture IA percutée s'arrête, feux de détresse. */
  wreck(car: AICar): void {
    car.state = 'wreck';
    car.speed = 0;
    car.wreckTimer = 0;
    car.v.setHazard(true);
  }

  findByBody(handle: number): AICar | undefined {
    return this.cars.find((c) => c.body?.handle === handle);
  }

  clear(): void { for (const c of [...this.cars]) this.despawn(c); }
}
