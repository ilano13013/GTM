// Deux-roues (scooter, moto, vélo) et bateaux (pointu marseillais, semi-rigide) : modèles originaux
// construits par code et physique arcade (suivi du relief, collisions par rayons, inclinaison en virage).
import * as THREE from 'three';
import type { Physics } from '../physics/Physics';
import type { Mount } from './Mount';

export type RideKind = 'scooter' | 'moto' | 'velo' | 'pointu' | 'semirigide';

export interface RideSpec {
  label: string; maxSpeed: number; reverse: number; accel: number; brake: number; turn: number;
  seat: number; length: number; width: number; price: number; boat: boolean; motor: boolean;
}

// Marques et modèles fictifs.
export const RIDE_SPECS: Record<RideKind, RideSpec> = {
  scooter: { label: 'Mistral 125 (scooter)', maxSpeed: 25, reverse: 0, accel: 5.5, brake: 9, turn: 2.0, seat: 0.78, length: 1.8, width: 0.7, price: 2900, boat: false, motor: true },
  moto: { label: 'Calanca Corsa 700 (moto)', maxSpeed: 52, reverse: 0, accel: 9, brake: 11, turn: 1.7, seat: 0.82, length: 2.1, width: 0.8, price: 8900, boat: false, motor: true },
  velo: { label: 'Vélo de ville Phocée', maxSpeed: 9.5, reverse: 0, accel: 2.2, brake: 6, turn: 2.2, seat: 0.95, length: 1.75, width: 0.6, price: 450, boat: false, motor: false },
  pointu: { label: 'Pointu marseillais', maxSpeed: 7, reverse: 1.5, accel: 1.2, brake: 1.5, turn: 0.7, seat: 0.55, length: 6, width: 2.2, price: 12000, boat: true, motor: true },
  semirigide: { label: 'Semi-rigide Frioul 6.5', maxSpeed: 19, reverse: 2.5, accel: 3.2, brake: 2.5, turn: 0.95, seat: 0.9, length: 6.5, width: 2.5, price: 26000, boat: true, motor: true },
};

const PAINT = [0xc0392b, 0x2471a3, 0xf1c40f, 0x1e8449, 0x222222, 0xecf0f1, 0x8e44ad];

function wheel(r: number, w: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r * 0.78, r * 0.22, 10, 22), mat);
  m.rotation.y = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.25, w, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.8, roughness: 0.3 }));
  m.add(hub);
  return m;
}

let rideIds = 0;

export class Ride implements Mount {
  id = ++rideIds;
  kind: RideKind;
  spec: RideSpec;
  root = new THREE.Group();
  private body = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  halfExtents: THREE.Vector3;
  seatOffset: THREE.Vector3;
  pos = new THREE.Vector3();
  private _heading = 0;
  private _speed = 0;
  private lean = 0;
  private pitch = 0;
  driver: 'player' | null = null;
  health = 1000;
  fuel = 1;
  rpm = 900;
  throttle = 0;
  skid = 0;
  horn = false;
  gear = 1;
  paint: number;
  ownedId: string | null = null;
  lights = false;
  private headlight: THREE.SpotLight | null = null;
  /** dernier choc (m/s) */
  crash = 0;
  private time = 0;

  constructor(kind: RideKind, paint?: number) {
    this.kind = kind;
    this.spec = RIDE_SPECS[kind];
    this.paint = paint ?? PAINT[Math.floor(Math.random() * PAINT.length)];
    this.halfExtents = new THREE.Vector3(this.spec.width / 2, 0.7, this.spec.length / 2);
    this.seatOffset = new THREE.Vector3(0, this.spec.seat - 0.45, -0.1);
    this.build();
    this.root.add(this.body);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  private build(): void {
    const paint = new THREE.MeshStandardMaterial({ color: this.paint, roughness: 0.3, metalness: 0.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, metalness: 0.9, roughness: 0.25 });
    const b = this.body;
    const add = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); b.add(m); return m; };
    switch (this.kind) {
      case 'scooter': {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 1.1), paint), 0, 0.5, -0.1);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.6), dark), 0, 0.75, -0.25);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 0.18), paint), 0, 0.75, 0.55).rotation.x = -0.25;
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7).rotateZ(Math.PI / 2), metal), 0, 1.15, 0.6);
        const w1 = wheel(0.26, 0.12, dark), w2 = wheel(0.26, 0.12, dark);
        add(w1, 0, 0.26, 0.68); add(w2, 0, 0.26, -0.62);
        this.wheels.push(w1, w2);
        break;
      }
      case 'moto': {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 1.0), paint), 0, 0.72, 0.15);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.55), dark), 0, 0.85, -0.35);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.5), metal), 0, 0.45, 0.05);
        add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 12).rotateX(Math.PI / 2), paint), 0, 0.95, 0.75);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.75).rotateZ(Math.PI / 2), metal), 0, 1.05, 0.55);
        const w1 = wheel(0.33, 0.16, dark), w2 = wheel(0.34, 0.2, dark);
        add(w1, 0, 0.33, 0.85); add(w2, 0, 0.34, -0.75);
        this.wheels.push(w1, w2);
        break;
      }
      case 'velo': {
        const tube = (len: number, x: number, y: number, z: number, rx: number) => { const m = add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 8), paint), x, y, z); m.rotation.x = rx; return m; };
        tube(0.75, 0, 0.62, 0.05, Math.PI / 2 - 0.2);
        tube(0.6, 0, 0.6, -0.28, 0.35);
        tube(0.65, 0, 0.62, 0.38, -0.35);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.25), dark), 0, 0.92, -0.38);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55).rotateZ(Math.PI / 2), metal), 0, 0.98, 0.5);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.25), new THREE.MeshStandardMaterial({ color: 0x4a3626 })), 0, 0.82, 0.62);
        const w1 = wheel(0.34, 0.04, dark), w2 = wheel(0.34, 0.04, dark);
        add(w1, 0, 0.34, 0.6); add(w2, 0, 0.34, -0.55);
        this.wheels.push(w1, w2);
        break;
      }
      case 'pointu': {
        // coque effilée aux deux bouts (pointu traditionnel), bordée blanche et liston coloré
        const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5 }));
        hull.scale.set(1.1, 0.75, 3); hull.position.y = 0.55; b.add(hull);
        const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 40), paint);
        band.scale.set(1.1, 3, 1); band.rotation.x = Math.PI / 2; band.position.y = 0.5; b.add(band);
        add(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 4.6), new THREE.MeshStandardMaterial({ color: 0x9c7a52, roughness: 0.8 })), 0, 0.5, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 1.2), new THREE.MeshStandardMaterial({ color: 0x9c7a52 })), 0, 0.85, 0.6);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4), new THREE.MeshStandardMaterial({ color: 0x6b4f33 })), 0, 1.2, 2.7).rotation.x = 0.6; // capian
        break;
      }
      case 'semirigide': {
        const tubeMat = new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.6 });
        for (const x of [-1, 1]) add(new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 5.2, 6, 12).rotateX(Math.PI / 2), tubeMat), x * 0.95, 0.45, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 5.6), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4 })), 0, 0.3, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.6), paint), 0, 0.95, 0.2);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.5), dark), 0, 0.6, -3.0);
        break;
      }
    }
    if (!this.spec.boat) {
      const lamp = add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xfff3d6, emissiveIntensity: 0.3 })), 0, 0.95, this.spec.length / 2 - 0.15);
      lamp.name = 'lamp';
    }
  }

  get heading(): number { return this._heading; }
  get speed(): number { return Math.abs(this._speed); }
  get forwardSpeed(): number { return this._speed; }
  forward(out: THREE.Vector3): THREE.Vector3 { return out.set(Math.sin(this._heading), 0, Math.cos(this._heading)); }

  place(p: THREE.Vector3, heading: number): void {
    this.pos.copy(p);
    this._heading = heading;
    this._speed = 0;
    this.root.position.copy(p);
    this.root.rotation.set(0, heading, 0);
  }

  /** Pilotage : renvoie la vitesse du choc si collision violente (pour éjecter le pilote). */
  drive(dt: number, throttle: number, brake: number, steer: number, handbrake: boolean, phys: Physics,
    ground: (x: number, z: number) => number, isSea: (x: number, z: number) => boolean,
    obstacles: { x: number; z: number; r: number }[]): number {
    const s = this.spec;
    this.throttle = throttle;
    this.time += dt;
    const dead = this.health <= 0 || (s.motor && this.fuel <= 0);
    let a = 0;
    if (throttle > 0.05 && !dead) a = s.accel * throttle * (1 - (this._speed / s.maxSpeed) ** 2);
    if (brake > 0.05) a = this._speed > 0.3 ? -s.brake * brake : -s.accel * 0.6 * brake;
    if (handbrake) a -= Math.sign(this._speed) * s.brake * 1.3;
    if (throttle < 0.05 && brake < 0.05) a -= Math.sign(this._speed) * Math.min(Math.abs(this._speed) / dt, s.boat ? 0.6 : 1.4);
    this._speed = Math.max(-s.reverse, Math.min(s.maxSpeed, this._speed + a * dt));
    if (!s.reverse && this._speed < 0) this._speed = 0;
    const sp = Math.abs(this._speed);
    const turnFactor = s.boat ? Math.min(1, sp / 2.5) : Math.min(1, sp / 3) * (1 - Math.min(0.55, sp / 70));
    this._heading += steer * s.turn * turnFactor * dt * Math.sign(this._speed || 1);
    this.lean += ((s.boat ? -steer * 0.08 * turnFactor : steer * 0.5 * Math.min(1, sp / 12)) - this.lean) * Math.min(1, dt * 5);
    const fx = Math.sin(this._heading), fz = Math.cos(this._heading);
    const step = this._speed * dt;
    let shock = 0;
    // collision avec murs (rayon à hauteur de guidon) et obstacles mobiles
    const hit = Math.abs(step) > 1e-4 && phys.isReady ? phys.ray(this.pos.x, this.pos.y + 0.7, this.pos.z, fx * Math.sign(step), 0, fz * Math.sign(step), Math.abs(step) + s.length / 2) : null;
    let nx = this.pos.x + fx * step, nz = this.pos.z + fz * step;
    for (const o of obstacles) if (Math.hypot(o.x - nx, o.z - nz) < o.r + s.width) { shock = Math.max(shock, sp); }
    if (hit) shock = Math.max(shock, sp);
    if (s.boat && !isSea(nx + fx * s.length / 2, nz + fz * s.length / 2)) { shock = Math.max(shock, sp * 0.5); }
    if (shock > 0) {
      nx = this.pos.x; nz = this.pos.z;
      this._speed = -this._speed * 0.15;
      if (shock > 4) this.health = Math.max(0, this.health - (shock - 4) * 40);
    }
    let ny: number;
    if (s.boat) {
      ny = 0.2 + Math.sin(this.time * 1.3 + nx * 0.2) * 0.08;
      this.pitch = Math.sin(this.time * 1.1 + nz * 0.15) * 0.04 + Math.min(0.12, sp * 0.008);
    } else {
      const gy = ground(nx, nz);
      // marche trop haute (mur de quai, escalier raide) : on bloque
      if (gy - this.pos.y > 0.55 && sp > 0.1) { nx = this.pos.x; nz = this.pos.z; ny = this.pos.y; this._speed = 0; shock = Math.max(shock, sp); }
      else ny = gy;
      const ga = ground(nx + fx, nz + fz), gb = ground(nx - fx, nz - fz);
      this.pitch = -Math.atan2(ga - gb, 2);
      if (isSea(nx, nz) && ny < -0.5) { this.health = 0; }
    }
    this.pos.set(nx, ny, nz);
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.pitch, this._heading, this.lean, 'YXZ');
    for (const w of this.wheels) w.rotation.x += (this._speed * dt) / 0.3;
    if (s.motor) {
      this.fuel = Math.max(0, this.fuel - sp * dt * 0.0000035);
      this.rpm += (1100 + (sp / s.maxSpeed) * 6000 * (0.6 + 0.4 * throttle) - this.rpm) * Math.min(1, dt * 5);
    } else this.rpm = 0;
    this.gear = Math.min(5, 1 + Math.floor((sp / s.maxSpeed) * 5));
    this.skid = handbrake && sp > 4 ? 0.6 : 0;
    this.crash = shock;
    return shock;
  }

  setLights(on: boolean): void {
    this.lights = on;
    const lamp = this.body.getObjectByName('lamp') as THREE.Mesh | undefined;
    if (lamp) (lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 3 : 0.3;
    if (on && !this.headlight && !this.spec.boat) {
      const l = new THREE.SpotLight(0xfff1d6, 30, 45, 0.5, 0.5, 1.4);
      l.position.set(0, 1, this.spec.length / 2);
      l.target.position.set(0, 0, 20);
      this.root.add(l, l.target);
      this.headlight = l;
    }
    if (this.headlight) this.headlight.visible = on;
  }

  dispose(): void { this.root.removeFromParent(); }
}
