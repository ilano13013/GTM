// Deux-roues (scooter, moto, vélo) et bateaux (pointu marseillais, semi-rigide) : modèles originaux construits par code.
// Deux-roues pilotés : corps rigide Rapier + contrôleur à rayons sur 2 roues (suspensions, adhérence), roulis stabilisé
// vers l'inclinaison voulue en virage. Garés : simple décor. Bateaux : physique arcade (flottaison, houle).
import * as THREE from 'three';
import { RAPIER, Groups, groups, type Physics } from '../physics/Physics';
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
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, metalness: 1, roughness: 0.12 });
    const frame = new THREE.MeshStandardMaterial({ color: 0xb5261e, metalness: 0.5, roughness: 0.35 });
    const engineMat = new THREE.MeshStandardMaterial({ color: 0x3a3d40, metalness: 0.7, roughness: 0.4 });
    const mirror = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, metalness: 1, roughness: 0.05 });
    const red = new THREE.MeshStandardMaterial({ color: 0x8a0d0d, emissive: 0xff2020, emissiveIntensity: 0.5 });
    const b = this.body;
    const add = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); b.add(m); return m; };
    const tube = (a: THREE.Vector3, c: THREE.Vector3, r: number, mat: THREE.Material) => {
      const d = c.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat);
      m.position.copy(a).add(c).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      b.add(m);
      return m;
    };
    switch (this.kind) {
      case 'scooter': {
        // scooter à carrosserie enveloppante : tablier, plancher, coque arrière galbée, selle, guidon carèné
        const shell = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.55, 8, 16).rotateX(Math.PI / 2), paint), 0, 0.52, -0.38);
        shell.scale.set(1, 0.95, 1);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.62), dark), 0, 0.3, 0.12); // plancher
        const shield = add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.85, 16, 1, true, -Math.PI / 2, Math.PI), paint), 0, 0.7, 0.45);
        shield.rotation.x = -0.28; (shield.material as THREE.Material).side = THREE.DoubleSide;
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.45, 6, 12).rotateX(Math.PI / 2), dark), 0, 0.8, -0.3).scale.set(1, 0.55, 1); // selle
        add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.3), paint), 0, 0.82, -0.78); // top-case
        tube(new THREE.Vector3(0, 0.3, 0.62), new THREE.Vector3(0, 1.08, 0.55), 0.035, metal); // colonne
        tube(new THREE.Vector3(-0.32, 1.12, 0.52), new THREE.Vector3(0.32, 1.12, 0.52), 0.018, metal); // guidon
        for (const x of [-0.3, 0.3]) {
          add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12).rotateZ(Math.PI / 2), dark), x, 1.12, 0.52);
          tube(new THREE.Vector3(x * 0.8, 1.12, 0.52), new THREE.Vector3(x * 1.05, 1.32, 0.48), 0.008, metal);
          add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), mirror), x * 1.05, 1.34, 0.48);
        }
        add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.2), paint), 0, 1.1, 0.6); // tête de fourche
        add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.03), red), 0, 0.62, -0.97); // feu arrière
        tube(new THREE.Vector3(0.14, 0.25, -0.35), new THREE.Vector3(0.15, 0.32, -0.85), 0.04, metal); // échappement
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), paint), 0, 0.42, 0.68).rotation.y = Math.PI / 2; // garde-boue
        this.addWheels(0.24, 0.11, 0.68, -0.62, dark, metal, false);
        break;
      }
      case 'moto': {
        // roadster : cadre treillis, réservoir galbé, moteur bicylindre, fourche télescopique, double échappement
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.32, 8, 14).rotateX(Math.PI / 2 - 0.15), paint), 0, 0.93, 0.2).scale.set(1.15, 0.85, 1); // réservoir
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.4, 6, 12).rotateX(Math.PI / 2 + 0.1), dark), 0, 0.88, -0.35).scale.set(1, 0.5, 1); // selle
        add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.5), paint), 0, 0.9, -0.72).rotation.x = 0.25; // coque arrière
        add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.38), engineMat), 0, 0.5, 0.08); // carter
        for (const x of [-0.12, 0.12]) {
          const cyl = add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 12), engineMat), x, 0.72, 0.28);
          cyl.rotation.x = 0.45;
          for (let k = 0; k < 4; k++) add(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.01, 4, 14), metal), x, 0.66 + k * 0.05, 0.25 + k * 0.025).rotation.x = Math.PI / 2 + 0.45;
          tube(new THREE.Vector3(x, 0.36, 0.38), new THREE.Vector3(x * 2.2, 0.32, -0.3), 0.03, chrome); // collecteurs
          tube(new THREE.Vector3(x * 2.2, 0.32, -0.3), new THREE.Vector3(x * 2.4, 0.55, -0.85), 0.05, chrome); // silencieux
        }
        // cadre treillis
        for (const x of [-0.13, 0.13]) {
          tube(new THREE.Vector3(x * 0.5, 1.0, 0.62), new THREE.Vector3(x, 0.45, -0.1), 0.018, frame);
          tube(new THREE.Vector3(x * 0.5, 1.0, 0.62), new THREE.Vector3(x, 0.82, -0.25), 0.018, frame);
          tube(new THREE.Vector3(x, 0.45, -0.1), new THREE.Vector3(x, 0.82, -0.25), 0.015, frame);
          tube(new THREE.Vector3(x, 0.45, -0.1), new THREE.Vector3(x * 0.9, 0.36, -0.78), 0.022, frame); // bras oscillant
          tube(new THREE.Vector3(x * 0.9, 0.36, -0.78), new THREE.Vector3(x, 0.82, -0.35), 0.02, metal); // amortisseur
          tube(new THREE.Vector3(x * 0.75, 1.02, 0.6), new THREE.Vector3(x * 0.75, 0.36, 0.9), 0.025, chrome); // fourche
        }
        tube(new THREE.Vector3(-0.38, 1.12, 0.52), new THREE.Vector3(0.38, 1.12, 0.52), 0.016, metal);
        for (const x of [-0.36, 0.36]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12).rotateZ(Math.PI / 2), dark), x, 1.12, 0.52);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 16).rotateX(Math.PI / 2), chrome), 0, 0.98, 0.74); // phare rond
        add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.03), red), 0, 0.92, -0.98);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 14, 1, false, 0, Math.PI * 0.6).rotateZ(Math.PI / 2), paint), 0, 0.36, 0.9).rotation.y = Math.PI / 2;
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14).rotateZ(Math.PI / 2), chrome), 0.1, 0.36, 0.9); // disque de frein
        this.addWheels(0.32, 0.15, 0.9, -0.82, dark, chrome, true);
        break;
      }
      case 'velo': {
        // vélo de ville : cadre col de cygne, roues à rayons, pédalier, garde-boue, panier
        const H = new THREE.Vector3(0, 0.92, 0.42), S = new THREE.Vector3(0, 0.85, -0.2), B = new THREE.Vector3(0, 0.32, 0.0), R = new THREE.Vector3(0, 0.34, -0.55), F = new THREE.Vector3(0, 0.34, 0.6);
        tube(H, B, 0.022, paint); tube(S, B, 0.02, paint); tube(B, R, 0.014, paint); tube(S, R, 0.012, paint);
        tube(H, F, 0.016, metal); tube(H, H.clone().add(new THREE.Vector3(0, 0.12, -0.04)), 0.015, metal);
        tube(new THREE.Vector3(-0.28, 1.06, 0.36), new THREE.Vector3(0.28, 1.06, 0.36), 0.012, metal);
        tube(S, S.clone().add(new THREE.Vector3(0, 0.1, -0.02)), 0.012, metal);
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.14, 4, 8).rotateX(Math.PI / 2), dark), 0, 0.98, -0.24).scale.set(1.2, 0.5, 1);
        add(new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 4, 16), metal), 0.03, 0.32, 0).rotation.y = Math.PI / 2; // plateau
        const crank = new THREE.Group(); crank.position.copy(B); b.add(crank); this.crank = crank;
        for (const sgn of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.16, 0.02), metal); arm.position.set(sgn * 0.07, sgn * 0.08, 0); crank.add(arm);
          const ped = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.05), dark); ped.position.set(sgn * 0.11, sgn * 0.16, 0); crank.add(ped);
        }
        add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.24), new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9, wireframe: false })), 0, 0.88, 0.62); // panier en osier
        for (const z of [0.6, -0.55]) add(new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.012, 4, 20, Math.PI * 0.7), paint), 0, 0.34, z).rotation.set(0, Math.PI / 2, Math.PI * 0.15);
        this.addWheels(0.34, 0.035, 0.6, -0.55, dark, metal, true);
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

  private crank: THREE.Group | null = null;
  private fork: THREE.Group | null = null;

  /** Roues à jante et rayons ; la roue avant est montée sur un pivot de direction. */
  private addWheels(r: number, w: number, zf: number, zr: number, tyre: THREE.Material, rim: THREE.Material, spokes: boolean): void {
    const make = () => {
      const g = new THREE.Group();
      const t = new THREE.Mesh(new THREE.TorusGeometry(r - w * 0.45, w * 0.5, 10, 28), tyre); t.rotation.y = Math.PI / 2; g.add(t);
      const j = new THREE.Mesh(new THREE.TorusGeometry(r - w * 0.95, w * 0.18, 6, 28), rim); j.rotation.y = Math.PI / 2; g.add(j);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.14, r * 0.14, w * 1.3, 10).rotateZ(Math.PI / 2), rim));
      const n = spokes ? 16 : 5;
      for (let k = 0; k < n; k++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(spokes ? 0.004 : w * 0.5, r * 0.9, spokes ? 0.004 : r * 0.18), rim);
        sp.position.y = 0; sp.rotation.x = (k / n) * Math.PI * 2; sp.translateY(r * 0.42); g.add(sp);
      }
      return g;
    };
    const front = make(), rear = make();
    const fork = new THREE.Group();
    fork.position.set(0, r, zf);
    fork.add(front);
    this.body.add(fork);
    rear.position.set(0, r, zr);
    this.body.add(rear);
    this.fork = fork;
    this.wheels.push(front, rear);
    this.wheelRadius = r;
    this.wheelZ = [zf, zr];
  }
  wheelRadius = 0.3;
  wheelZ: [number, number] = [0.6, -0.6];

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

  // ------------------------------------------------------------------ physique des deux-roues (Rapier)
  private rb: RAPIER.RigidBody | null = null;
  private ctrl: RAPIER.DynamicRayCastVehicleController | null = null;
  private physRef: Physics | null = null;
  private prevVel = new THREE.Vector3();
  private steerAngle = 0;
  get physical(): boolean { return !!this.rb; }
  get mass(): number { return { scooter: 185, moto: 285, velo: 90, pointu: 900, semirigide: 1200 }[this.kind]; }

  /** Crée le corps physique (à la prise en main). */
  enablePhysics(phys: Physics): void {
    if (this.rb || this.spec.boat || !phys.isReady) return;
    const w = phys.world, s = this.spec, r = this.wheelRadius, m = this.mass;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this._heading);
    this.rb = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(this.pos.x, this.pos.y + 0.08, this.pos.z).setRotation(q)
      .setLinearDamping(0.05).setAngularDamping(1.2).setCcdEnabled(true));
    const hx = s.width * 0.3, hy = 0.28, hz = s.length * 0.42;
    w.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(0, r + hy, 0)
      .setMassProperties(m, { x: 0, y: r * 0.9 - (r + hy), z: 0 }, { x: m * (hy * hy + hz * hz) / 3, y: m * (hx * hx + hz * hz) / 3, z: m * (hx * hx + hy * hy) / 3 }, { x: 0, y: 0, z: 0, w: 1 })
      .setFriction(0.5).setRestitution(0.05)
      .setCollisionGroups(groups(Groups.VEHICLE, Groups.STATIC | Groups.VEHICLE)), this.rb);
    const c = w.createVehicleController(this.rb);
    c.indexUpAxis = 1;
    c.setIndexForwardAxis = 2;
    const rest = 0.18;
    for (const z of this.wheelZ) c.addWheel({ x: 0, y: r + rest * 0.6, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, r);
    for (let i = 0; i < 2; i++) {
      c.setWheelSuspensionStiffness(i, this.kind === 'velo' ? 40 : 30);
      c.setWheelSuspensionCompression(i, 4.0);
      c.setWheelSuspensionRelaxation(i, 5.0);
      c.setWheelMaxSuspensionTravel(i, 0.16);
      c.setWheelMaxSuspensionForce(i, m * 60);
      c.setWheelFrictionSlip(i, 2.4);
      c.setWheelSideFrictionStiffness(i, 1.2);
    }
    this.ctrl = c;
    this.physRef = phys;
    this.prevVel.set(0, 0, 0);
  }

  /** Supprime le corps physique (le deux-roues est garé droit là où il s'est arrêté). */
  disablePhysics(): void {
    if (!this.rb || !this.physRef) return;
    const w = this.physRef.world;
    w.removeVehicleController(this.ctrl!);
    w.removeRigidBody(this.rb);
    this.rb = null; this.ctrl = null;
    this._speed = 0;
    this.lean = 0;
    this.place(this.pos.clone(), this._heading);
  }

  private drivePhysics(dt: number, throttle: number, brake: number, steer: number, handbrake: boolean, isSea: (x: number, z: number) => boolean): number {
    const s = this.spec, rb = this.rb!, c = this.ctrl!, m = this.mass;
    // état issu du pas physique précédent
    const t = rb.translation(), qr = rb.rotation();
    const q = new THREE.Quaternion(qr.x, qr.y, qr.z, qr.w);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const lv = rb.linvel();
    const vel = new THREE.Vector3(lv.x, lv.y, lv.z);
    this.pos.set(t.x, t.y, t.z);
    this._heading = Math.atan2(fwd.x, fwd.z);
    this._speed = vel.dot(fwd);
    const sp = Math.abs(this._speed);
    this.root.position.copy(this.pos);
    this.root.quaternion.copy(q);
    this.throttle = throttle;
    this.time += dt;
    // choc : variation brutale de vitesse
    const dv = vel.distanceTo(this.prevVel);
    this.prevVel.copy(vel);
    const shock = dv > 5 ? dv * 1.4 : 0;
    if (shock > 6) this.health = Math.max(0, this.health - (shock - 6) * 40);
    const dead = this.health <= 0 || (s.motor && this.fuel <= 0);
    // direction : braquage réduit avec la vitesse
    const maxSteer = 0.55 * (1 - Math.min(0.75, sp / 30));
    this.steerAngle += (steer * maxSteer - this.steerAngle) * Math.min(1, dt * 7);
    c.setWheelSteering(0, this.steerAngle);
    c.setWheelSteering(1, 0);
    let engine = 0, brk = 0;
    if (throttle > 0.05 && !dead) engine = s.accel * m * throttle * Math.max(0, 1 - (sp / s.maxSpeed) ** 2);
    if (brake > 0.05) brk = s.brake * m * brake / 55;
    if (handbrake) brk = Math.max(brk, s.brake * m / 40);
    if (throttle < 0.05 && brake < 0.05) brk = sp < 1 ? m / 25 : m / 300;
    c.setWheelEngineForce(0, 0);
    c.setWheelEngineForce(1, engine);
    c.setWheelBrake(0, brk * 0.6);
    c.setWheelBrake(1, brk * 0.4);
    c.updateVehicle(dt, undefined, groups(Groups.VEHICLE, Groups.STATIC | Groups.VEHICLE));
    // stabilisation du roulis vers l'inclinaison de virage (contre-braquage implicite), amortie
    const wantLean = -this.steerAngle * Math.min(1, sp / 6) * 1.1;
    const roll = Math.asin(Math.max(-1, Math.min(1, right.y)));
    const av = rb.angvel();
    const w = new THREE.Vector3(av.x, av.y, av.z);
    const wf = w.dot(fwd);
    const target = (wantLean - roll) * 9;
    w.addScaledVector(fwd, target - wf);
    // tangage limité (pas de soleil sur la roue arrière)
    const pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
    const terrainPitch = 0.35;
    if (Math.abs(pitch) > terrainPitch) w.addScaledVector(right, (pitch > 0 ? 1 : -1) * 2 * (Math.abs(pitch) - terrainPitch));
    rb.setAngvel({ x: w.x, y: w.y, z: w.z }, true);
    this.lean = roll;
    if (this.fork) this.fork.rotation.y = this.steerAngle;
    for (const wh of this.wheels) wh.rotation.x += (this._speed * dt) / this.wheelRadius;
    if (this.crank) this.crank.rotation.x += (this._speed * dt) / 0.9;
    if (isSea(t.x, t.z) && t.y < -0.5) this.health = 0;
    if (s.motor) {
      this.fuel = Math.max(0, this.fuel - sp * dt * 0.0000035);
      this.rpm += (1100 + (sp / s.maxSpeed) * 6000 * (0.6 + 0.4 * throttle) - this.rpm) * Math.min(1, dt * 5);
    } else this.rpm = 0;
    this.gear = Math.min(5, 1 + Math.floor((sp / s.maxSpeed) * 5));
    let side = 0;
    for (let i = 0; i < 2; i++) side += Math.abs(c.wheelSideImpulse(i) ?? 0);
    this.skid = Math.min(1, side / (m * 0.5) + (handbrake && sp > 4 ? 0.5 : 0));
    this.crash = shock;
    return shock;
  }

  /** Pilotage : renvoie la vitesse du choc si collision violente (pour éjecter le pilote). */
  drive(dt: number, throttle: number, brake: number, steer: number, handbrake: boolean, phys: Physics,
    ground: (x: number, z: number) => number, isSea: (x: number, z: number) => boolean,
    obstacles: { x: number; z: number; r: number }[]): number {
    if (this.rb) return this.drivePhysics(dt, throttle, brake, steer, handbrake, isSea);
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

  dispose(): void { this.disablePhysics(); this.root.removeFromParent(); }
}
