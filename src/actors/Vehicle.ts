// Véhicule conduisible : physique Rapier (contrôleur à rayons, suspensions), modèle Kenney CC0 mis à l'échelle,
// phares, feux stop, clignotants, dégâts (déformation locale de la carrosserie, fumée), carburant / énergie.
import * as THREE from 'three';
import { RAPIER, Groups, groups, type Physics } from '../physics/Physics';
import { Assets, type CarModel } from '../assets/Assets';

export interface VehicleSpec {
  label: string;
  brand: string;
  scale: number;
  mass: number;
  engine: number; // N par roue motrice
  maxSpeed: number; // m/s
  brake: number;
  steer: number; // rad
  grip: number;
  suspension: number;
  price: number;
  seats: number;
  category: 'citadine' | 'berline' | 'sport' | 'suv' | 'luxe' | 'utilitaire' | 'camion' | 'taxi' | 'secours' | 'police';
  wheel: string;
}

// Marques et modèles entièrement fictifs.
export const SPECS: Record<CarModel, VehicleSpec> = {
  sedan: { label: 'Phocéa Brio', brand: 'Phocéa', scale: 1.78, mass: 1250, engine: 3105, maxSpeed: 46, brake: 38, steer: 0.55, grip: 2.2, suspension: 30, price: 14500, seats: 4, category: 'berline', wheel: 'wheelDefault' },
  sedanSports: { label: 'Phocéa Brio GTi', brand: 'Phocéa', scale: 1.78, mass: 1180, engine: 4860, maxSpeed: 58, brake: 45, steer: 0.55, grip: 2.6, suspension: 38, price: 27900, seats: 4, category: 'sport', wheel: 'wheelRacing' },
  hatchbackSports: { label: 'Calanca Mistral R', brand: 'Calanca', scale: 1.72, mass: 1050, engine: 4455, maxSpeed: 55, brake: 44, steer: 0.6, grip: 2.7, suspension: 40, price: 23500, seats: 4, category: 'citadine', wheel: 'wheelRacing' },
  suv: { label: 'Garrigue Trek', brand: 'Garrigue', scale: 1.82, mass: 1750, engine: 3915, maxSpeed: 45, brake: 40, steer: 0.5, grip: 2.3, suspension: 26, price: 32000, seats: 5, category: 'suv', wheel: 'wheelDark' },
  suvLuxury: { label: 'Calanca Prestige', brand: 'Calanca', scale: 1.85, mass: 1900, engine: 5130, maxSpeed: 53, brake: 46, steer: 0.5, grip: 2.5, suspension: 30, price: 68000, seats: 5, category: 'luxe', wheel: 'wheelDark' },
  taxi: { label: 'Phocéa Brio Taxi', brand: 'Phocéa', scale: 1.78, mass: 1280, engine: 3240, maxSpeed: 46, brake: 38, steer: 0.55, grip: 2.2, suspension: 30, price: 16000, seats: 4, category: 'taxi', wheel: 'wheelDefault' },
  van: { label: 'Massilia Cargo', brand: 'Massilia', scale: 1.85, mass: 1900, engine: 3375, maxSpeed: 40, brake: 36, steer: 0.5, grip: 2.0, suspension: 24, price: 21000, seats: 3, category: 'utilitaire', wheel: 'wheelDefault' },
  delivery: { label: 'Massilia Livraison', brand: 'Massilia', scale: 1.85, mass: 2100, engine: 3375, maxSpeed: 38, brake: 34, steer: 0.48, grip: 2.0, suspension: 24, price: 24000, seats: 2, category: 'utilitaire', wheel: 'wheelTruck' },
  truck: { label: 'Estaque Porteur', brand: 'Estaque', scale: 1.95, mass: 5200, engine: 8100, maxSpeed: 32, brake: 60, steer: 0.45, grip: 2.0, suspension: 22, price: 54000, seats: 2, category: 'camion', wheel: 'wheelTruck' },
  police: { label: 'Patrouille urbaine', brand: 'Phocéa', scale: 1.78, mass: 1350, engine: 4590, maxSpeed: 56, brake: 46, steer: 0.55, grip: 2.6, suspension: 36, price: 0, seats: 4, category: 'police', wheel: 'wheelDefault' },
  ambulance: { label: 'Secours médical', brand: 'Massilia', scale: 1.85, mass: 2600, engine: 4320, maxSpeed: 44, brake: 40, steer: 0.48, grip: 2.1, suspension: 24, price: 0, seats: 2, category: 'secours', wheel: 'wheelTruck' },
  firetruck: { label: 'Fourgon incendie', brand: 'Estaque', scale: 1.9, mass: 7000, engine: 10125, maxSpeed: 34, brake: 60, steer: 0.42, grip: 2.0, suspension: 22, price: 0, seats: 2, category: 'secours', wheel: 'wheelTruck' },
  race: { label: 'Calanca Corsa', brand: 'Calanca', scale: 1.7, mass: 950, engine: 7020, maxSpeed: 75, brake: 55, steer: 0.5, grip: 3.2, suspension: 55, price: 145000, seats: 2, category: 'sport', wheel: 'wheelRacing' },
};

export const PAINTS = [0xb3261e, 0x1f4e8c, 0xe8e6e1, 0x222326, 0x7d8a8f, 0x2e5e3a, 0xd9a13b, 0x6b2a5e, 0x9cb8c9, 0xc4b59a];

let vehicleIds = 0;

export class Vehicle {
  id = ++vehicleIds;
  model: CarModel;
  spec: VehicleSpec;
  root = new THREE.Group();
  body!: RAPIER.RigidBody;
  collider!: RAPIER.Collider;
  controller!: RAPIER.DynamicRayCastVehicleController;
  private wheels: THREE.Object3D[] = [];
  private wheelBase: THREE.Vector3[] = [];
  halfExtents = new THREE.Vector3();
  steer = 0;
  throttle = 0;
  brakeIn = 0;
  handbrake = false;
  health = 1000;
  fuel = 1; // 0..1 (batterie ou réservoir)
  driver: 'player' | 'npc' | null = null;
  lights = false;
  indicator: -1 | 0 | 1 = 0;
  private hazard = false;
  horn = false;
  paint: number;
  private bodyMeshes: THREE.Mesh[] = [];
  private brakeMats: THREE.MeshStandardMaterial[] = [];
  private headMats: THREE.MeshStandardMaterial[] = [];
  private sirenMats: THREE.MeshStandardMaterial[] = [];
  private indL: THREE.Mesh; private indR: THREE.Mesh;
  headlight: THREE.SpotLight | null = null;
  siren = false;
  private smoke: THREE.Points;
  private smokeT = 0;
  wrecked = false;
  ownedId: string | null = null;
  lastImpact = 0;
  rpm = 0;
  gear = 1;
  skid = 0;
  seatOffset = new THREE.Vector3(-0.38, 0.55, 0.15);
  private time = 0;
  inWater = false;
  private prevVel = new THREE.Vector3();
  /** dernier choc (m/s de variation de vitesse) */
  lastShock = 0;

  constructor(model: CarModel, paint?: number) {
    this.model = model;
    this.spec = SPECS[model];
    this.paint = paint ?? PAINTS[Math.floor(Math.random() * PAINTS.length)];
    const ind = new THREE.SphereGeometry(0.06, 6, 4);
    const indMat = new THREE.MeshBasicMaterial({ color: 0xffa020 });
    this.indL = new THREE.Mesh(ind, indMat); this.indR = new THREE.Mesh(ind, indMat);
    this.indL.visible = this.indR.visible = false;
    const sp = new THREE.BufferGeometry();
    sp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
    this.smoke = new THREE.Points(sp, new THREE.PointsMaterial({ color: 0x444444, size: 0.9, transparent: true, opacity: 0.45, depthWrite: false }));
    this.smoke.visible = false;
    this.smoke.frustumCulled = false;
  }

  static async preload(): Promise<void> {
    const keys = new Set<string>();
    for (const [m, s] of Object.entries(SPECS)) { keys.add(`cars/${m}`); keys.add(`cars/${s.wheel}`); }
    await Assets.loadAll([...keys]);
  }

  /** Construit le visuel (sans physique) : utilisé aussi pour le trafic. */
  buildVisual(): void {
    const g = Assets.gltf(`cars/${this.model}`)!;
    const src = g.scene.clone(true);
    const pivot = new THREE.Group();
    pivot.rotation.y = Math.PI; // modèles orientés vers -Z : avant du véhicule = +Z local
    pivot.add(src);
    pivot.scale.setScalar(this.spec.scale);
    this.root.add(pivot);
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
      const newMats = mats.map((mat) => {
        const c = mat.clone();
        const n = mat.name || '';
        if (/paint/i.test(n) && !['police', 'ambulance', 'firetruck', 'taxi'].includes(this.model)) c.color.setHex(this.paint);
        if (/paint/i.test(n)) { c.roughness = 0.22; c.metalness = 0.55; }
        if (/window/i.test(n)) { c.color.setHex(0x1b2a33); c.roughness = 0.05; c.metalness = 0.8; }
        if (/lightBack/i.test(n)) { c.emissive = new THREE.Color(0xff1a10); c.emissiveIntensity = 0.3; this.brakeMats.push(c); }
        if (/lightFront/i.test(n)) { c.emissive = new THREE.Color(0xfff4d6); c.emissiveIntensity = 0.2; this.headMats.push(c); }
        if (/lightBlue|lightRed/i.test(n)) { c.emissive = new THREE.Color(/Blue/.test(n) ? 0x2050ff : 0xff2020); c.emissiveIntensity = 0; this.sirenMats.push(c); }
        return c;
      });
      m.material = Array.isArray(m.material) ? newMats : newMats[0];
      if (/^wheel/i.test(m.parent?.name ?? '') || /^wheel/i.test(m.name)) return;
      if (/body/i.test(m.name) || /body/i.test(m.parent?.name ?? '')) {
        m.geometry = m.geometry.clone();
        this.bodyMeshes.push(m);
      }
    });
    // roues : nœuds wheel_* du modèle
    const wheelNodes: THREE.Object3D[] = [];
    src.traverse((o) => { if (/^wheel/i.test(o.name) && !wheelNodes.some((w) => w === o.parent)) wheelNodes.push(o); });
    this.root.updateMatrixWorld(true);
    for (const w of wheelNodes) {
      const p = w.getWorldPosition(new THREE.Vector3());
      this.root.worldToLocal(p);
      this.wheels.push(w);
      this.wheelBase.push(p);
    }
    // dimensions
    const box = new THREE.Box3().setFromObject(pivot);
    box.getSize(this.halfExtents).multiplyScalar(0.5);
    this.seatOffset.set(-this.halfExtents.x * 0.38, 0.45, this.halfExtents.z * 0.05);
    this.indL.position.set(this.halfExtents.x * 0.85, 0.75, this.halfExtents.z * 0.98);
    this.indR.position.set(-this.halfExtents.x * 0.85, 0.75, this.halfExtents.z * 0.98);
    this.root.add(this.indL, this.indR);
  }

  /** Crée le corps physique dynamique à la position donnée. */
  spawnPhysics(phys: Physics, pos: THREE.Vector3, heading: number): void {
    if (!this.wheels.length && !this.bodyMeshes.length) this.buildVisual();
    const he = this.halfExtents;
    const wheelR = this.wheelBase.length ? Math.max(0.28, this.wheelBase[0].y) : 0.4;
    const rb = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + 0.6, pos.z)
      .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading))
      .setLinearDamping(0.08).setAngularDamping(0.6)
      .setCcdEnabled(true);
    this.body = phys.world.createRigidBody(rb);
    // caisse : cube surélevé (le bas de caisse laisse la place à la suspension)
    const bodyH = Math.max(0.35, he.y - wheelR * 0.6);
    const col = RAPIER.ColliderDesc.cuboid(he.x * 0.92, bodyH, he.z * 0.96)
      .setTranslation(0, wheelR + bodyH * 0.9, 0)
      .setMassProperties(this.spec.mass, { x: 0, y: wheelR * 0.55 - (wheelR + bodyH * 0.9), z: 0 },
        { x: this.spec.mass * (he.y * he.y + he.z * he.z) / 3, y: this.spec.mass * (he.x * he.x + he.z * he.z) / 3, z: this.spec.mass * (he.x * he.x + he.y * he.y) / 3 },
        { x: 0, y: 0, z: 0, w: 1 })
      .setFriction(0.4).setRestitution(0.1)
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(this.spec.mass * 9)
      .setCollisionGroups(groups(Groups.VEHICLE, Groups.STATIC | Groups.VEHICLE | Groups.PLAYER | Groups.NPC));
    this.collider = phys.world.createCollider(col, this.body);
    this.controller = phys.world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;
    const rest = 0.25;
    for (const wb of this.wheelBase) {
      this.controller.addWheel({ x: wb.x, y: wb.y + rest * 0.6, z: wb.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, wheelR);
    }
    for (let i = 0; i < this.controller.numWheels(); i++) {
      this.controller.setWheelSuspensionStiffness(i, this.spec.suspension);
      this.controller.setWheelSuspensionCompression(i, 4.2);
      this.controller.setWheelSuspensionRelaxation(i, 5.0);
      this.controller.setWheelMaxSuspensionTravel(i, 0.3);
      this.controller.setWheelMaxSuspensionForce(i, this.spec.mass * 40);
      this.controller.setWheelFrictionSlip(i, this.spec.grip);
      this.controller.setWheelSideFrictionStiffness(i, 1.0);
    }
  }

  removePhysics(phys: Physics): void {
    if (!this.body) return;
    phys.world.removeVehicleController(this.controller);
    phys.world.removeRigidBody(this.body);
    (this as { body?: RAPIER.RigidBody }).body = undefined;
  }

  get hasPhysics(): boolean { return !!this.body; }

  get speed(): number {
    if (!this.body) return 0;
    const v = this.body.linvel();
    return Math.hypot(v.x, v.y, v.z);
  }

  /** Vitesse signée le long de l'axe avant. */
  get forwardSpeed(): number {
    if (!this.body) return 0;
    const v = this.body.linvel();
    const f = this.forward(new THREE.Vector3());
    return v.x * f.x + v.y * f.y + v.z * f.z;
  }

  forward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, 1).applyQuaternion(this.root.quaternion);
  }

  get heading(): number {
    const f = this.forward(new THREE.Vector3());
    return Math.atan2(f.x, f.z);
  }

  isFrontWheel(i: number): boolean { return this.wheelBase[i].z > 0; }

  /** Entrées de conduite (-1..1) et mise à jour de la physique du véhicule. */
  drive(dt: number, throttle: number, brake: number, steerIn: number, handbrake: boolean): void {
    if (!this.body) return;
    const fs = this.forwardSpeed;
    const sp = Math.abs(fs);
    const dead = this.health <= 0 || this.fuel <= 0 || this.inWater;
    // direction : moins de braquage à haute vitesse
    const maxSteer = this.spec.steer * (1 - Math.min(0.6, sp / 60));
    this.steer += (steerIn * maxSteer - this.steer) * Math.min(1, dt * 6);
    let engine = 0, brakeF = 0;
    if (throttle > 0.05) {
      if (fs < -1) brakeF = this.spec.brake * throttle;
      else engine = this.spec.engine * throttle * (sp > this.spec.maxSpeed ? 0 : 1 - (sp / this.spec.maxSpeed) ** 2 * 0.6);
    }
    if (brake > 0.05) {
      if (fs > 1) brakeF = this.spec.brake * brake;
      else engine = -this.spec.engine * 0.55 * brake * (fs < -12 ? 0 : 1);
    }
    if (dead) engine = 0;
    if (throttle < 0.05 && brake < 0.05) brakeF = sp < 1.5 ? 8 : 1.5; // frein moteur / maintien à l'arrêt
    this.throttle = throttle; this.brakeIn = brake; this.handbrake = handbrake;
    const n = this.controller.numWheels();
    for (let i = 0; i < n; i++) {
      const front = this.isFrontWheel(i);
      this.controller.setWheelSteering(i, front ? this.steer : 0);
      // traction avant pour les citadines/berlines, propulsion pour sport/luxe/camions (sentiment de conduite)
      const rwd = ['sport', 'luxe', 'camion', 'police'].includes(this.spec.category);
      const driven = rwd ? !front : front;
      this.controller.setWheelEngineForce(i, driven ? engine : 0);
      let b = brakeF;
      if (handbrake && !front) b = this.spec.brake * 1.5;
      this.controller.setWheelBrake(i, b * 0.55);
      this.controller.setWheelFrictionSlip(i, handbrake && !front ? this.spec.grip * 0.35 : this.spec.grip);
    }
    this.controller.updateVehicle(dt, undefined, groups(Groups.VEHICLE, Groups.STATIC | Groups.VEHICLE));
    // consommation
    this.fuel = Math.max(0, this.fuel - sp * dt * (this.spec.mass / 1300) * 0.0000045 - (engine > 0 ? 0.0000035 : 0));
    // régime moteur simulé (boîte automatique 5 rapports)
    const ratios = [0, 7, 13, 21, 31, 44];
    this.gear = 1;
    while (this.gear < 5 && sp > ratios[this.gear]) this.gear++;
    const lo = ratios[this.gear - 1], hi = ratios[this.gear] || 60;
    const target = 900 + ((sp - lo) / (hi - lo)) * 5200 * (0.6 + 0.4 * Math.max(throttle, 0.2));
    this.rpm += (Math.min(6800, Math.max(850, dead ? 0 : target)) - this.rpm) * Math.min(1, dt * 5);
    // dérapage (pour le son et les traces)
    let side = 0;
    for (let i = 0; i < n; i++) side += Math.abs(this.controller.wheelSideImpulse(i) ?? 0);
    this.skid = Math.min(1, (handbrake && sp > 6 ? 0.8 : 0) + side / (this.spec.mass * 0.6));
  }

  /** Détection des chocs : variation brutale de la vitesse du châssis entre deux pas. */
  checkImpact(): number {
    if (!this.body) return 0;
    const v = this.body.linvel();
    const cur = new THREE.Vector3(v.x, v.y, v.z);
    const dv = cur.distanceTo(this.prevVel);
    this.prevVel.copy(cur);
    this.lastShock = dv;
    if (dv > 3.5) {
      const dmg = Math.pow(dv - 3.5, 1.4) * 22;
      const dir = cur.clone().sub(this.prevVel).normalize();
      this.damage(dmg, this.root.position.clone().addScaledVector(dir.lengthSq() ? dir.negate() : this.forward(new THREE.Vector3()), this.halfExtents.z * 0.8).setY(this.root.position.y + this.halfExtents.y));
      return dmg;
    }
    return 0;
  }

  /** Synchronise le visuel avec la physique. */
  sync(dt: number, night: number): void {
    this.time += dt;
    if (this.body) {
      const t = this.body.translation();
      const r = this.body.rotation();
      this.root.position.set(t.x, t.y, t.z);
      this.root.quaternion.set(r.x, r.y, r.z, r.w);
      const n = this.controller.numWheels();
      for (let i = 0; i < n && i < this.wheels.length; i++) {
        const w = this.wheels[i];
        const susp = this.controller.wheelSuspensionLength(i) ?? 0.25;
        const conn = this.controller.wheelChassisConnectionPointCs(i);
        if (conn) {
          const local = new THREE.Vector3(conn.x, conn.y - susp, conn.z);
          // le nœud de roue est sous le pivot (échelle, rotation π) : on reconvertit
          const parent = w.parent!;
          this.root.updateMatrixWorld(true);
          const world = this.root.localToWorld(local);
          parent.worldToLocal(world);
          w.position.copy(world);
        }
        const rot = this.controller.wheelRotation(i) ?? 0;
        const steer = this.controller.wheelSteering(i) ?? 0;
        w.rotation.set(-rot, steer, 0, 'YXZ');
      }
    }
    // feux
    const braking = this.brakeIn > 0.05 && this.forwardSpeed > 0.5;
    for (const m of this.brakeMats) m.emissiveIntensity = braking ? 3 : this.lights || night > 0.5 ? 0.9 : 0.15;
    for (const m of this.headMats) m.emissiveIntensity = this.lights || night > 0.5 ? 2.5 : 0.15;
    const blink = Math.floor(this.time * 2.6) % 2 === 0;
    this.indL.visible = (this.indicator === 1 || this.hazard) && blink;
    this.indR.visible = (this.indicator === -1 || this.hazard) && blink;
    if (this.siren) {
      const ph = Math.floor(this.time * 6) % 2;
      this.sirenMats.forEach((m, k) => { m.emissiveIntensity = (k % 2) === ph ? 6 : 0.2; });
    } else for (const m of this.sirenMats) m.emissiveIntensity = 0;
    if (this.headlight) this.headlight.intensity = this.lights || night > 0.5 ? 60 : 0;
    // fumée si moteur endommagé
    const dmg = 1 - this.health / 1000;
    this.smoke.visible = dmg > 0.55;
    if (this.smoke.visible) {
      this.smokeT += dt;
      const p = this.smoke.geometry.attributes.position as THREE.BufferAttribute;
      const front = new THREE.Vector3(0, this.halfExtents.y * 1.4, this.halfExtents.z * 0.8).applyMatrix4(this.root.matrixWorld);
      for (let i = 0; i < p.count; i++) {
        const life = ((this.smokeT * 0.8 + i / p.count) % 1);
        p.setXYZ(i, front.x + Math.sin(i * 12.9) * life * 0.8, front.y + life * 3.5, front.z + Math.cos(i * 7.3) * life * 0.8);
      }
      p.needsUpdate = true;
      (this.smoke.material as THREE.PointsMaterial).color.setHex(dmg > 0.85 ? 0x111111 : 0x666666);
      if (!this.smoke.parent && this.root.parent) this.root.parent.add(this.smoke);
    }
  }

  setHazard(v: boolean): void { this.hazard = v; }

  /** Dégâts : réduit la santé et enfonce localement la carrosserie autour du point d'impact. */
  damage(amount: number, worldPoint?: THREE.Vector3): void {
    if (amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.lastImpact = this.time;
    if (!worldPoint) return;
    const strength = Math.min(0.25, amount / 900);
    for (const m of this.bodyMeshes) {
      const local = m.worldToLocal(worldPoint.clone());
      const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      const scaleInv = 1 / Math.max(0.001, m.getWorldScale(new THREE.Vector3()).x);
      const radius = 0.9 * scaleInv;
      const v = new THREE.Vector3();
      const center = new THREE.Vector3();
      m.geometry.boundingBox ?? m.geometry.computeBoundingBox();
      m.geometry.boundingBox!.getCenter(center);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const d = v.distanceTo(local);
        if (d > radius) continue;
        const f = (1 - d / radius) * strength * scaleInv;
        const dir = center.clone().sub(v).normalize();
        v.addScaledVector(dir, f);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  }

  repair(): void {
    this.health = 1000;
    this.wrecked = false;
    for (const m of this.bodyMeshes) {
      const g = Assets.gltf(`cars/${this.model}`);
      if (!g) continue;
      let orig: THREE.BufferGeometry | null = null;
      g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name === m.name) orig = (o as THREE.Mesh).geometry; });
      if (orig) { m.geometry.dispose(); m.geometry = (orig as THREE.BufferGeometry).clone(); }
    }
  }

  attachHeadlight(): void {
    if (this.headlight) return;
    const l = new THREE.SpotLight(0xfff1d6, 0, 70, 0.55, 0.45, 1.4);
    l.position.set(0, 0.8, this.halfExtents.z * 0.95);
    l.target.position.set(0, 0, this.halfExtents.z + 25);
    this.root.add(l, l.target);
    this.headlight = l;
  }

  detachHeadlight(): void {
    if (!this.headlight) return;
    this.root.remove(this.headlight, this.headlight.target);
    this.headlight.dispose();
    this.headlight = null;
  }

  dispose(phys: Physics): void {
    this.removePhysics(phys);
    this.detachHeadlight();
    this.root.removeFromParent();
    this.smoke.removeFromParent();
    for (const m of this.bodyMeshes) m.geometry.dispose();
  }
}
