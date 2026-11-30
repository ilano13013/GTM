// Joueur à pied : contrôleur cinématique Rapier (capsule), locomotion relative à la caméra,
// sprint avec endurance, saut, accroupi, nage, escalade d'obstacles bas, combat à mains nues et arme fictive.
import * as THREE from 'three';
import { RAPIER, Groups, groups, type Physics } from '../physics/Physics';
import type { Input } from '../core/Input';
import { Character } from './Character';
import { Ragdoll } from './Ragdoll';
import type { CharacterModel } from '../assets/Assets';
import type { Vehicle } from './Vehicle';
import type { Ride } from './Ride';
import type { Mount } from './Mount';

export interface PlayerStats { health: number; maxHealth: number; armor: number; stamina: number; hunger: number }

const RADIUS = 0.32;
const HALF = 0.58;

export class Player {
  char!: Character;
  body!: RAPIER.RigidBody;
  collider!: RAPIER.Collider;
  kcc!: RAPIER.KinematicCharacterController;
  velocity = new THREE.Vector3();
  heading = 0;
  grounded = true;
  swimming = false;
  crouching = false;
  /** à couvert contre un mur ou un véhicule : normale (vers l'extérieur) et hauteur de l'abri */
  cover: { normal: THREE.Vector3; low: boolean } | null = null;
  sprinting = false;
  stats: PlayerStats = { health: 100, maxHealth: 100, armor: 0, stamina: 100, hunger: 0 };
  vehicle: Vehicle | null = null;
  /** deux-roues ou bateau piloté */
  ride: Ride | null = null;
  /** monture courante (voiture, deux-roues ou bateau) */
  get mount(): Mount | null { return this.vehicle ?? this.ride; }
  outfit: CharacterModel = 'm_casual';
  /** couleur du vêtement principal (null : couleur d'origine) */
  tint: number | null = null;
  /** forme physique 0–100 (salle de sport) : endurance et coups */
  fitness = 0;
  setTint(c: number | null): void { this.tint = c; this.char.setTint(c); }
  blocking = false;
  dodging = 0;
  attackCooldown = 0;
  combo = 0;
  weapon: 'poings' | 'pistolet' = 'poings';
  ammo = { clip: 0, reserve: 0 };
  aiming = false;
  dead = false;
  private airTime = 0;
  private jumpQueued = false;
  climbing = 0;
  private climbFrom = new THREE.Vector3();
  private climbTo = new THREE.Vector3();
  onAttack: ((kind: 'punch' | 'shot', origin: THREE.Vector3, dir: THREE.Vector3) => void) | null = null;
  lastFootstep = 0;
  onFootstep: ((surface: 'stone' | 'sand' | 'water') => void) | null = null;
  seaAt: (x: number, z: number) => boolean = () => false;
  frozen = false;
  private pendingHit: { t: number; origin: THREE.Vector3; dir: THREE.Vector3 } | null = null;

  constructor(private phys: Physics) {}

  async init(model: CharacterModel, pos: THREE.Vector3): Promise<void> {
    this.outfit = model;
    this.char = await Character.create(model);
    this.body = this.phys.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + HALF + RADIUS + 0.05, pos.z));
    this.collider = this.phys.world.createCollider(
      RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(groups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE | Groups.NPC)),
      this.body,
    );
    this.kcc = this.phys.world.createCharacterController(0.03);
    this.kcc.enableAutostep(0.45, 0.2, false);
    this.kcc.enableSnapToGround(0.4);
    this.kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.kcc.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc.setCharacterMass(80);
    this.syncVisual();
  }

  async changeOutfit(model: CharacterModel, scene: THREE.Object3D): Promise<void> {
    const old = this.char;
    this.char = await Character.create(model);
    this.char.groundAt = old.groundAt;
    this.outfit = model;
    old.dispose();
    if (this.tint !== null) this.char.setTint(this.tint);
    scene.add(this.char.root);
    this.syncVisual();
  }

  get position(): THREE.Vector3 {
    if (this.vehicle) return this.vehicle.root.position.clone();
    if (this.ride) return this.ride.root.position.clone();
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y - HALF - RADIUS, t.z);
  }

  teleport(p: THREE.Vector3, heading?: number): void {
    this.body.setNextKinematicTranslation({ x: p.x, y: p.y + HALF + RADIUS + 0.05, z: p.z });
    this.body.setTranslation({ x: p.x, y: p.y + HALF + RADIUS + 0.05, z: p.z }, true);
    this.velocity.set(0, 0, 0);
    if (heading !== undefined) this.heading = heading;
    this.syncVisual();
  }

  setEnabled(v: boolean): void {
    this.collider.setEnabled(v);
    this.char.root.visible = v;
  }

  syncVisual(): void {
    const p = this.position;
    this.char.root.position.copy(p);
    this.char.root.rotation.y = this.heading;
  }

  update(dt: number, input: Input, camYaw: number, groundY: (x: number, z: number) => number): void {
    if (this.dead) { this.char.update(dt, 0); return; }
    const p = this.position;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.pendingHit) { this.pendingHit.t -= dt; if (this.pendingHit.t <= 0) { const h = this.pendingHit; this.pendingHit = null; this.onAttack?.('punch', h.origin, h.dir); } }
    // nage : dans la mer, sous le niveau 0,2 m
    const ground = groundY(p.x, p.z);
    this.swimming = this.seaAt(p.x, p.z) && ground < -0.6 && p.y < 0.4;

    // escalade en cours (interpolation sur l'obstacle)
    if (this.climbing > 0) {
      this.climbing = Math.max(0, this.climbing - dt * 1.6);
      const t = 1 - this.climbing;
      const q = new THREE.Vector3().lerpVectors(this.climbFrom, this.climbTo, t);
      q.y = this.climbFrom.y + (this.climbTo.y - this.climbFrom.y) * Math.min(1, t * 1.6);
      this.body.setNextKinematicTranslation({ x: q.x, y: q.y + HALF + RADIUS + 0.05, z: q.z });
      this.char.update(dt, 0);
      this.syncVisualFrom(q);
      return;
    }

    // déplacement souhaité, relatif à la caméra
    let mx = this.frozen ? 0 : input.moveX, my = this.frozen ? 0 : input.moveY;
    const mag = Math.min(1, Math.hypot(mx, my));
    if (mag > 1e-3) { mx /= Math.hypot(mx, my); my /= Math.hypot(mx, my) || 1; }
    const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
    const rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
    let dirX = fwdX * my + rightX * mx, dirZ = fwdZ * my + rightZ * mx;
    let dl = Math.hypot(dirX, dirZ);

    this.aiming = this.weapon === 'pistolet' && input.isDown('aim') && !this.swimming;
    // à couvert : accroupi sauf pour viser au-dessus d'un abri bas ; on longe l'abri
    this.crouching = !this.swimming && (input.isDown('crouch') || (!!this.cover && !(this.aiming && this.cover.low)));
    if (this.cover) {
      const n = this.cover.normal;
      const along = dirX * -n.z + dirZ * n.x;
      const out = dirX * n.x + dirZ * n.z;
      if (out > 0.85 && mag > 0.5 && !this.aiming) this.cover = null;
      else { mx = 0; my = 0; dirX = -n.z * along; dirZ = n.x * along; dl = Math.hypot(dirX, dirZ); }
    }
    this.blocking = this.weapon === 'poings' && input.isDown('aim') && !this.swimming && this.grounded;
    const wantSprint = input.isDown('sprint') && mag > 0.2 && !this.crouching && !this.aiming;
    this.sprinting = wantSprint && this.stats.stamina > 2;
    let speed = this.swimming ? (this.sprinting ? 2.2 : 1.3) : this.crouching ? 1.5 : this.aiming || this.blocking ? 1.8 : this.sprinting ? 6.6 : (input.usingGamepad ? 3.6 * mag : mag > 0 ? (input.isDown('sprint') ? 6.6 : 3.4) : 0);
    if (!input.usingGamepad && mag > 0 && !this.sprinting && !this.crouching && !this.swimming && !this.aiming && !this.blocking) speed = 3.4;
    if (this.dodging > 0) speed = 0;
    // endurance
    if (this.sprinting || (this.swimming && mag > 0)) this.stats.stamina = Math.max(0, this.stats.stamina - dt * (this.swimming ? 6 : 11) * (1 - this.fitness / 200));
    else this.stats.stamina = Math.min(100, this.stats.stamina + dt * 14);

    const targetVX = dl > 1e-3 ? (dirX / dl) * speed * Math.min(1, mag) : 0;
    const targetVZ = dl > 1e-3 ? (dirZ / dl) * speed * Math.min(1, mag) : 0;
    const accel = this.grounded || this.swimming ? 12 : 2.5;
    this.velocity.x += (targetVX - this.velocity.x) * Math.min(1, dt * accel);
    this.velocity.z += (targetVZ - this.velocity.z) * Math.min(1, dt * accel);

    // orientation : vers le déplacement, ou vers la caméra en visée
    if (this.aiming || this.blocking) this.heading = camYaw + Math.PI;
    else if (this.cover && dl < 0.1) this.heading += ((Math.atan2(this.cover.normal.x, this.cover.normal.z) - this.heading + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 8);
    else if (dl > 1e-3 && mag > 0.1) {
      const want = Math.atan2(dirX, dirZ);
      let d = want - this.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.heading += d * Math.min(1, dt * 11);
    }

    // esquive (roulade)
    if (input.wasPressed('dodge') && this.grounded && this.dodging <= 0 && this.stats.stamina > 15 && !this.swimming) {
      this.dodging = this.char.play('Roll', { speed: 1.25 }) * 0.9;
      this.stats.stamina -= 15;
      const f = mag > 0.1 && dl > 1e-3 ? new THREE.Vector3(dirX / dl, 0, dirZ / dl) : new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      this.heading = Math.atan2(f.x, f.z);
      this.velocity.set(f.x * 6.5, this.velocity.y, f.z * 6.5);
    }
    if (this.dodging > 0) {
      this.dodging -= dt;
      this.velocity.x *= 1 - dt * 1.2; this.velocity.z *= 1 - dt * 1.2;
    }

    // saut / escalade
    if (input.wasPressed('jump') && !this.frozen) this.jumpQueued = true;
    if (this.jumpQueued) {
      this.jumpQueued = false;
      if (this.swimming) {
        if (this.tryClimb(p, dirX, dirZ, dl, 1.9)) return;
      } else if (this.grounded && !this.crouching) {
        if (!this.tryClimb(p, dirX, dirZ, dl, 1.6)) {
          this.velocity.y = 5.2;
          this.grounded = false;
          this.char.play('Jump_Start', { fade: 0.08 });
        } else return;
      }
    }

    // gravité / flottaison
    if (this.swimming) {
      const surface = 0.2 - 1.25;
      this.velocity.y += ((surface - p.y) * 3 - this.velocity.y) * Math.min(1, dt * 4);
    } else {
      this.velocity.y -= 18 * dt;
      if (this.grounded && this.velocity.y < 0) this.velocity.y = -2;
    }

    const desired = { x: this.velocity.x * dt, y: this.velocity.y * dt, z: this.velocity.z * dt };
    this.kcc.computeColliderMovement(this.collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE));
    const mv = this.kcc.computedMovement();
    const t = this.body.translation();
    let nx = t.x + mv.x, ny = t.y + mv.y, nz = t.z + mv.z;
    // filet de sécurité : jamais sous le relief (chunk sans collision encore chargée)
    const gy = groundY(nx, nz);
    if (!this.swimming && ny - HALF - RADIUS < gy - 0.05) { ny = gy + HALF + RADIUS; this.velocity.y = 0; }
    this.body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    const wasGrounded = this.grounded;
    this.grounded = this.kcc.computedGrounded() || ny - HALF - RADIUS <= gy + 0.05;
    if (!this.grounded) this.airTime += dt; else {
      if (!wasGrounded && this.airTime > 0.35) {
        this.char.play('Jump_Land', { fade: 0.06, speed: 1.4 });
        // chute : dégâts au-delà de ~5 m
        const fallSpeed = -this.velocity.y;
        if (fallSpeed > 11) this.hurt((fallSpeed - 11) * 9);
      }
      this.airTime = 0;
    }
    if (!this.grounded && this.airTime > 0.25 && !this.char.busy && !this.swimming) this.char.play('Jump_Loop', { fade: 0.2, hold: true });
    if (this.grounded && this.char.pose === 'none' && this.airTime === 0 && this.isPlaying('Jump_Loop')) this.char.stopOneShot();

    // combat
    if (input.wasPressed('attack') && !this.swimming && this.dodging <= 0) this.attack();
    if (input.wasPressed('reload') && this.weapon === 'pistolet') this.reload();
    if (input.wasPressed('weaponNext') && this.ammo.clip + this.ammo.reserve > 0) this.weapon = this.weapon === 'poings' ? 'pistolet' : 'poings';
    this.char.setPose(this.aiming ? 'aim' : this.char.pose === 'aim' ? 'none' : this.char.pose);

    const horiz = Math.hypot(this.velocity.x, this.velocity.z);
    this.char.update(dt, this.grounded || this.swimming ? horiz : 0, { grounded: this.grounded, swimming: this.swimming, crouch: this.crouching });
    this.syncVisualFrom(new THREE.Vector3(nx, ny - HALF - RADIUS, nz));
    // bruits de pas
    if ((this.grounded || this.swimming) && horiz > 0.8) {
      this.lastFootstep += dt * horiz;
      if (this.lastFootstep > 1.6) { this.lastFootstep = 0; this.onFootstep?.(this.swimming ? 'water' : 'stone'); }
    }
  }

  private isPlaying(name: string): boolean {
    const a = this.char.actions.get(name);
    return !!a && a.isRunning() && a.getEffectiveWeight() > 0.01;
  }

  private syncVisualFrom(p: THREE.Vector3): void {
    this.char.root.position.copy(p);
    if (this.swimming) this.char.root.position.y = Math.max(p.y, 0.2 - 1.35);
    this.char.root.rotation.y = this.heading;
  }

  /** Escalade : si un obstacle bas est devant le joueur, on monte dessus. */
  private tryClimb(p: THREE.Vector3, dx: number, dz: number, dl: number, maxH: number): boolean {
    const fx = dl > 1e-3 ? dx / dl : Math.sin(this.heading), fz = dl > 1e-3 ? dz / dl : Math.cos(this.heading);
    // un mur devant à hauteur de taille ?
    const wall = this.phys.ray(p.x, p.y + 0.6, p.z, fx, 0, fz, 0.9);
    if (!wall) return false;
    // sommet de l'obstacle : rayon descendant au-delà du mur
    const ox = p.x + fx * (wall.toi + 0.45), oz = p.z + fz * (wall.toi + 0.45);
    const top = this.phys.ray(ox, p.y + maxH + 0.3, oz, 0, -1, 0, maxH + 0.3);
    if (!top) return false;
    const topY = p.y + maxH + 0.3 - top.toi;
    const h = topY - p.y;
    if (h < 0.4 || h > maxH) return false;
    // place libre au-dessus ?
    if (this.phys.ray(ox, topY + 0.1, oz, 0, 1, 0, 1.7)) return false;
    this.climbFrom.copy(p);
    this.climbTo.set(ox, topY + 0.02, oz);
    this.climbing = 1;
    this.heading = Math.atan2(fx, fz);
    this.velocity.set(0, 0, 0);
    this.char.play(h > 1.1 ? 'Jump_Start' : 'Jump_Land', { speed: 0.9 });
    return true;
  }

  private attack(): void {
    if (this.attackCooldown > 0) return;
    const origin = this.position.add(new THREE.Vector3(0, 1.4, 0));
    const dir = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    if (this.weapon === 'pistolet') {
      if (!this.aiming) return;
      if (this.ammo.clip <= 0) { this.reload(); return; }
      this.ammo.clip--;
      this.attackCooldown = 0.28;
      this.char.play('Pistol_Shoot', { fade: 0.04 });
      this.onAttack?.('shot', origin, dir);
      return;
    }
    if (this.stats.stamina < 5) return;
    this.combo = (this.combo + 1) % 2;
    this.char.play(this.combo ? 'Punch_Jab' : 'Punch_Cross', { speed: 1.3, fade: 0.06 });
    this.attackCooldown = 0.42;
    this.stats.stamina -= 4;
    this.pendingHit = { t: 0.18, origin, dir };
  }

  reload(): void {
    if (this.ammo.reserve <= 0 || this.ammo.clip >= 12) return;
    const n = Math.min(12 - this.ammo.clip, this.ammo.reserve);
    this.ammo.clip += n; this.ammo.reserve -= n;
    this.char.play('Pistol_Reload');
    this.attackCooldown = 1.2;
  }

  hurt(amount: number, from?: THREE.Vector3): void {
    if (this.dead) return;
    if (this.blocking) amount *= 0.25;
    if (this.dodging > 0) amount *= 0.2;
    const absorbed = Math.min(this.stats.armor, amount * 0.6);
    this.stats.armor -= absorbed;
    this.stats.health -= amount - absorbed;
    if (from && !this.mount) {
      const d = this.position.sub(from).setY(0).normalize();
      this.velocity.addScaledVector(d, 2.5);
    }
    if (this.stats.health <= 0) {
      this.stats.health = 0;
      this.dead = true;
      // ragdoll physique à pied ; animation de chute si impossible (véhicule, physique indisponible)
      const imp = this.velocity.clone().setY(Math.max(0, this.velocity.y));
      if (from) imp.add(this.position.sub(from).setY(0).normalize().multiplyScalar(2 + amount * 0.05));
      if (this.mount || !Ragdoll.create(this.char, this.phys, imp)) this.char.setPose('dead');
    } else if (amount > 4 && !this.mount) this.char.play(Math.random() < 0.5 ? 'Hit_Chest' : 'Hit_Head', { speed: 1.4 });
  }

  revive(p: THREE.Vector3): void {
    this.dead = false;
    this.char.ragdoll?.release();
    this.stats.health = this.stats.maxHealth;
    this.char.setPose('none');
    this.char.stopOneShot();
    this.teleport(p);
  }
}
