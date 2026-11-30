// Logique du joueur : à pied / en véhicule, entrée et sortie, vol de véhicule (mécanique arcade fictive),
// combat contre les PNJ, dégâts, mort et réapparition, recharge aux bornes IGN, invites d'interaction.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { Groups, groups } from '../physics/Physics';
import { Vehicle } from '../actors/Vehicle';
import type { Ride } from '../actors/Ride';
import type { Game, GameSystem } from './Game';
import type { Traffic } from './Traffic';
import type { Pedestrians } from './Pedestrians';

export interface Interactable {
  id: string;
  pos: THREE.Vector3;
  radius: number;
  label: string;
  /** visible et actif ? */
  active?: () => boolean;
  action: () => void;
}

export class PlayerSystem implements GameSystem {
  prompt = '';
  interactables: Interactable[] = [];
  private enterTimer = 0;
  private pendingVehicle: Vehicle | null = null;
  ownedVehicles: Vehicle[] = [];
  /** deux-roues et bateaux présents dans le monde (garés, au mouillage, achetés) */
  rides: Ride[] = [];
  ownedRides: Ride[] = [];
  respawnPoint = new THREE.Vector3();
  respawnHeading = 0;
  private deathTimer = 0;
  onDeath: ((reason: 'wasted' | 'busted') => void) | null = null;
  lastVehicle: Vehicle | null = null;
  riding = false; // passager d'un transport en commun

  constructor(private game: Game, private traffic: Traffic, private peds: Pedestrians) {
    const p = game.player;
    p.onAttack = (kind, origin, dir) => this.attack(kind, origin, dir);
    // collisions du véhicule du joueur : dégâts et voitures IA accidentées
    game.onFrame.push(() => this.drainContacts());
  }

  private drainContacts(): void {
    const g = this.game;
    const pv = g.player.vehicle;
    // dégâts des véhicules : chocs mesurés sur la vitesse du châssis
    for (const v of g.vehicles) {
      const dmg = v.checkImpact();
      if (dmg > 0 && v === pv) { g.rig.shake = Math.min(0.4, dmg / 200); g.player.hurt(dmg * 0.03); }
    }
    // voitures de la circulation percutées par le joueur
    g.phys.eventQueue.drainContactForceEvents((ev) => {
      if (!pv?.collider) return;
      const h = pv.collider.handle;
      if (ev.collider1() !== h && ev.collider2() !== h) return;
      const other = g.phys.world.getCollider(ev.collider1() === h ? ev.collider2() : ev.collider1());
      const body = other?.parent();
      if (!body || !body.isKinematic()) return;
      const car = this.traffic.findByBody(body.handle);
      if (!car) return;
      if (pv.lastShock > 2 || ev.totalForceMagnitude() > pv.spec.mass * 30) {
        if (car.state === 'drive') this.traffic.wreck(car);
        if (car.police) bus.emit('crime', { kind: 'copAssault', x: car.pos.x, z: car.pos.z, severity: 2 });
      }
    });
  }

  update(dt: number): void {
    const g = this.game;
    const p = g.player;
    const input = g.input;
    if (this.riding) return;
    // mort / interpellation
    if (p.dead) {
      this.deathTimer += dt;
      p.char.update(dt, 0); // animation de chute ou ragdoll
      if (this.deathTimer > 4) { this.deathTimer = 0; this.onDeath?.('wasted'); }
      return;
    }
    const v = p.vehicle;
    if (v) {
      // conduite
      const steer = -input.moveX;
      v.drive(dt, input.throttle, input.brake, steer, input.isDown('handbrake'));
      if (input.wasPressed('lights')) v.lights = !v.lights;
      if (input.wasPressed('indicatorLeft')) v.indicator = v.indicator === 1 ? 0 : 1;
      if (input.wasPressed('indicatorRight')) v.indicator = v.indicator === -1 ? 0 : -1;
      v.horn = input.isDown('horn');
      // clignotant coupé automatiquement après le virage
      if (v.indicator !== 0 && Math.abs(v.steer) < 0.02 && v.speed > 8) v.indicator = 0;
      p.char.root.position.copy(v.seatOffset).applyMatrix4(v.root.matrixWorld);
      p.char.root.quaternion.copy(v.root.quaternion);
      p.char.update(dt, 0);
      // le corps physique du joueur reste en place (collider désactivé) : la position de référence est celle du véhicule
      const seat = v.root.position;
      // véhicule dans l'eau
      v.inWater = v.root.position.y < -0.3 && g.world.isSea(seat.x, seat.z);
      if (v.inWater && v.speed < 1.5) { bus.emit('notify', { text: 'Le véhicule coule ! Sortez vite (F).', kind: 'warn', ms: 2500 }); }
      if (input.wasPressed('enterVehicle') && v.speed < 6) this.exitVehicle();
      this.prompt = '';
      // recharge
      const ch = this.nearestService('charge', seat, 8);
      if (ch && v.fuel < 0.98 && v.speed < 1) {
        this.prompt = 'E : recharger le véhicule (borne IGN)';
        if (input.wasPressed('interact')) this.refuel(v);
      }
      if (v.fuel <= 0 && Math.random() < 0.005) bus.emit('notify', { text: 'Batterie vide : trouvez une borne de recharge (carte).', kind: 'warn' });
      return;
    }
    // deux-roues / bateau
    if (p.ride) { this.updateRide(dt); return; }
    // à pied
    if (this.enterTimer > 0) {
      this.enterTimer -= dt;
      if (this.enterTimer <= 0 && this.pendingVehicle) this.finishEnter(this.pendingVehicle);
    } else {
      if (input.wasPressed('cover')) this.toggleCover();
      if (p.cover && !this.coverStillValid()) p.cover = null;
      p.update(dt, input, g.rig.yaw, g.groundY);
    }
    p.stats.hunger = Math.min(100, p.stats.hunger + dt * 0.012);
    if (p.stats.hunger > 90 && p.stats.health > 30) p.stats.health -= dt * 0.15;
    if (p.stats.health < p.stats.maxHealth && p.stats.hunger < 60) p.stats.health = Math.min(p.stats.maxHealth, p.stats.health + dt * 0.25);
    this.updatePrompts();
  }

  /** Cherche un abri (mur, voiture) autour du joueur et s'y plaque ; second appui : quitte l'abri. */
  toggleCover(): boolean {
    const g = this.game, p = g.player;
    if (p.cover) { p.cover = null; return false; }
    if (p.swimming || p.mount || !g.phys.isReady) return false;
    const pos = p.position;
    const filter = groups(0xffff, Groups.STATIC | Groups.VEHICLE);
    let best: { d: number; dir: THREE.Vector3 } | null = null;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const dx = Math.sin(a), dz = Math.cos(a);
      const hit = g.phys.ray(pos.x, pos.y + 0.5, pos.z, dx, 0, dz, 1.8, filter);
      if (hit && (!best || hit.toi < best.d)) best = { d: hit.toi, dir: new THREE.Vector3(dx, 0, dz) };
    }
    if (!best) { bus.emit('notify', { text: 'Aucun abri à proximité (mur, voiture…).', kind: 'info', ms: 1200 }); return false; }
    const high = g.phys.ray(pos.x, pos.y + 1.5, pos.z, best.dir.x, 0, best.dir.z, best.d + 0.4, filter);
    const target = pos.clone().addScaledVector(best.dir, best.d - 0.42);
    p.teleport(target);
    p.cover = { normal: best.dir.clone().negate(), low: !high };
    p.heading = Math.atan2(-best.dir.x, -best.dir.z);
    return true;
  }

  private coverStillValid(): boolean {
    const g = this.game, p = g.player, c = p.cover!;
    const pos = p.position;
    return !!g.phys.ray(pos.x, pos.y + 0.5, pos.z, -c.normal.x, 0, -c.normal.z, 1.1, groups(0xffff, Groups.STATIC | Groups.VEHICLE));
  }

  private updatePrompts(): void {
    const g = this.game;
    const p = g.player;
    const pos = p.position;
    const input = g.input;
    this.prompt = '';
    // interactions de mission / commerces
    for (const it of this.interactables) {
      if (it.active && !it.active()) continue;
      if (it.pos.distanceTo(pos) < it.radius) {
        this.prompt = `E : ${it.label}`;
        if (input.wasPressed('interact')) it.action();
        return;
      }
    }
    // deux-roues et bateaux
    let br: Ride | null = null, brd = 3.2;
    for (const r of this.rides) {
      if (r.driver) continue;
      const d = r.root.position.distanceTo(pos);
      const lim = r.spec.boat ? 5 : 2.6;
      if (d < Math.min(brd, lim) || (r.spec.boat && d < lim && d < brd + 2)) { brd = d; br = r; }
    }
    if (br) {
      const mine = this.ownedRides.includes(br) || br.kind === 'velo';
      this.prompt = `F : ${mine ? 'prendre' : 'voler'} ${br.spec.label}`;
      if (input.wasPressed('enterVehicle')) this.mountRide(br, !mine);
      return;
    }
    // véhicules du joueur ou garés
    let best: Vehicle | null = null, bd = 3.6;
    for (const v of g.vehicles) {
      if (!v.hasPhysics || v.driver) continue;
      const d = v.root.position.distanceTo(pos);
      if (d < bd) { bd = d; best = v; }
    }
    if (best) {
      const mine = this.ownedVehicles.includes(best) || best === this.lastVehicle;
      this.prompt = mine ? `F : monter dans ${best.spec.label}` : `F : voler ${best.spec.label}`;
      if (input.wasPressed('enterVehicle')) this.enterVehicle(best, !mine);
      return;
    }
    // voiture de la circulation (arrêtée ou lente) : éjection du conducteur
    const car = this.traffic.nearest(pos, 4);
    if (car && car.speed < 4 && car.state !== 'parked') {
      this.prompt = `F : prendre ${car.v.spec.label} (vol)`;
      if (input.wasPressed('enterVehicle')) {
        const v = this.traffic.takeOver(car);
        void this.peds.spawnFleeing(v.root.position.clone().add(new THREE.Vector3(2, 0, 0)), pos);
        bus.emit('crime', { kind: 'carjack', x: pos.x, z: pos.z, severity: 2 });
        this.enterVehicle(v, false, true);
      }
      return;
    }
    // passants
    const ped = this.peds.nearest(pos, 2.2, (x) => x.mood === 'walk' || x.mood === 'idle' || x.mood === 'talk');
    if (ped) {
      this.prompt = 'E : parler';
      if (input.wasPressed('interact')) this.peds.talk(ped);
    }
    const ch = this.nearestService('charge', pos, 4);
    if (!this.prompt && ch) this.prompt = 'Borne de recharge (en véhicule : E)';
  }

  nearestService(kind: 'charge' | 'parking' | 'metro', pos: THREE.Vector3, max: number) {
    let best = null, bd = max;
    for (const s of this.game.world.meta.services) {
      if (s.k !== kind) continue;
      const d = Math.hypot(s.x - pos.x, s.z - pos.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  private refuel(v: Vehicle): void {
    const need = (1 - v.fuel) * 40; // 40 kWh
    const cost = Math.max(1, Math.round(need * 0.45 * 100) / 100);
    if (!this.game.economy.pay(cost, 'Recharge électrique')) { bus.emit('notify', { text: 'Fonds insuffisants pour la recharge.', kind: 'warn' }); return; }
    v.fuel = 1;
    bus.emit('notify', { text: `Recharge complète : ${cost.toFixed(2)} €`, kind: 'money' });
  }

  /** Montée immédiate (scripts, tests). */
  enterVehicleNow(v: Vehicle): void { this.enterVehicle(v, false, true); if (this.pendingVehicle) { this.finishEnter(this.pendingVehicle); this.enterTimer = 0; } }

  enterVehicle(v: Vehicle, steal: boolean, instant = false): void {
    const p = this.game.player;
    p.velocity.set(0, 0, 0);
    if (steal) {
      // crochetage arcade : quelques secondes accroupi à la portière
      p.char.play('Interact', { speed: 0.8 });
      this.enterTimer = 1.6;
      this.pendingVehicle = v;
      const near = this.peds.peds.filter((x) => x.pos.distanceTo(v.root.position) < 30).length;
      if (near > 0) bus.emit('crime', { kind: 'theft', x: v.root.position.x, z: v.root.position.z, severity: 1 });
      return;
    }
    this.enterTimer = instant ? 0.01 : 0.45;
    this.pendingVehicle = v;
    p.char.play('Interact', { speed: 1.6 });
  }

  private finishEnter(v: Vehicle): void {
    const g = this.game;
    const p = g.player;
    this.pendingVehicle = null;
    p.vehicle = v;
    v.driver = 'player';
    v.attachHeadlight();
    p.collider.setEnabled(false);
    p.char.stopOneShot();
    p.char.setPose('drive');
    g.rig.vehicleMode = 'chase';
    g.rig.yaw = v.heading + Math.PI;
    this.lastVehicle = v;
    bus.emit('enterVehicle', { id: v.id });
  }

  mountRide(r: Ride, steal: boolean): void {
    const g = this.game;
    const p = g.player;
    if (steal && this.peds.peds.some((x) => x.pos.distanceTo(r.root.position) < 30)) bus.emit('crime', { kind: 'theft', x: r.root.position.x, z: r.root.position.z, severity: 1 });
    p.ride = r;
    r.driver = 'player';
    r.enablePhysics(g.phys);
    p.velocity.set(0, 0, 0);
    p.collider.setEnabled(false);
    p.char.stopOneShot();
    p.char.setPose(r.spec.boat ? 'sit' : 'drive');
    g.rig.vehicleMode = 'chase';
    g.rig.yaw = r.heading + Math.PI;
    if (!this.ownedRides.includes(r) && r.kind !== 'velo' && !steal) this.ownedRides.push(r);
  }

  private updateRide(dt: number): void {
    const g = this.game;
    const p = g.player;
    const r = p.ride!;
    const input = g.input;
    const obstacles: { x: number; z: number; r: number }[] = [];
    for (const c of this.traffic.cars) if (c.pos.distanceTo(r.pos) < 12) obstacles.push({ x: c.pos.x, z: c.pos.z, r: c.v.halfExtents.x });
    for (const v of g.vehicles) if (v.root.position.distanceTo(r.pos) < 12) obstacles.push({ x: v.root.position.x, z: v.root.position.z, r: v.halfExtents.x });
    const shock = r.drive(dt, input.throttle, input.brake, -input.moveX, input.isDown('handbrake'), g.phys, g.groundY, (x, z) => g.world.isSea(x, z), obstacles);
    if (input.wasPressed('lights')) r.setLights(!r.lights);
    r.horn = input.isDown('horn');
    if (g.env.night > 0.5 && !r.lights) r.setLights(true);
    // siège : le personnage suit la monture
    p.char.root.position.copy(r.seatOffset).applyMatrix4(r.root.matrixWorld);
    p.char.root.quaternion.copy(r.root.quaternion);
    p.char.update(dt, 0);
    // choc violent sur un deux-roues : le pilote est éjecté
    if (!r.spec.boat && shock > 9) {
      p.hurt((shock - 9) * 6);
      g.rig.shake = 0.4;
      this.dismount(true);
      return;
    }
    if (r.health <= 0 && r.spec.boat) bus.emit('notify', { text: 'Le bateau prend l\'eau !', kind: 'warn', ms: 2000 });
    this.prompt = r.spec.boat ? 'F : quitter le bateau (au quai ou à la nage)' : 'F : descendre';
    if (input.wasPressed('enterVehicle') && r.speed < 4) this.dismount(false);
  }

  dismount(thrown: boolean): void {
    const g = this.game;
    const p = g.player;
    const r = p.ride;
    if (!r) return;
    p.ride = null;
    r.driver = null;
    r.horn = false;
    r.disablePhysics();
    // à côté de la monture ; pour un bateau, sur le quai le plus proche s'il est tout près, sinon à l'eau
    const side = new THREE.Vector3(Math.cos(r.heading), 0, -Math.sin(r.heading)).multiplyScalar(r.spec.width / 2 + 0.8);
    let out = r.root.position.clone().add(side);
    if (r.spec.boat) {
      for (let d = 2; d <= 8; d += 1.5) for (const sgn of [1, -1]) {
        const c = r.root.position.clone().addScaledVector(side.clone().normalize(), d * sgn);
        if (!g.world.isSea(c.x, c.z)) { out = c; d = 99; break; }
      }
    }
    out.y = g.world.isSea(out.x, out.z) ? 0.2 - 1.2 : g.groundY(out.x, out.z);
    p.collider.setEnabled(true);
    p.char.setPose('none');
    p.char.root.quaternion.identity();
    p.teleport(out, r.heading);
    if (thrown) { p.velocity.set(Math.sin(r.heading) * 4, 3, Math.cos(r.heading) * 4); p.char.play('Roll'); }
    g.rig.yaw = r.heading + Math.PI;
  }

  exitVehicle(): void {
    const g = this.game;
    const p = g.player;
    const v = p.vehicle;
    if (!v) return;
    p.vehicle = null;
    v.driver = null;
    v.horn = false;
    v.detachHeadlight();
    // sortie côté conducteur (à gauche), sinon de l'autre côté
    const left = new THREE.Vector3(v.halfExtents.x + 0.7, 0, 0.2).applyQuaternion(v.root.quaternion).add(v.root.position);
    const right = new THREE.Vector3(-(v.halfExtents.x + 0.7), 0, 0.2).applyQuaternion(v.root.quaternion).add(v.root.position);
    let out = left;
    if (g.phys.ray(v.root.position.x, v.root.position.y + 1, v.root.position.z, left.x - v.root.position.x, 0, left.z - v.root.position.z, 1.0)) out = right;
    out.y = Math.max(g.groundY(out.x, out.z), out.y);
    p.collider.setEnabled(true);
    p.char.setPose('none');
    p.char.root.quaternion.identity();
    p.teleport(out, v.heading);
    g.rig.yaw = v.heading + Math.PI;
    bus.emit('exitVehicle', { id: v.id });
  }

  private attack(kind: 'punch' | 'shot', origin: THREE.Vector3, dir: THREE.Vector3): void {
    const g = this.game;
    const p = g.player;
    if (kind === 'punch') {
      const at = origin.clone().addScaledVector(dir, 0.9);
      const ped = this.peds.nearest(at, 1.3, (x) => x.mood !== 'dead');
      if (ped) {
        this.peds.hit(ped, 18 * (1 + p.fitness / 100), p.position);
        bus.emit('crime', { kind: 'assault', x: ped.pos.x, z: ped.pos.z, severity: 1 });
        if (ped.cop) bus.emit('crime', { kind: 'copAssault', x: ped.pos.x, z: ped.pos.z, severity: 3 });
      }
      return;
    }
    // tir : rayon depuis la caméra (visée au centre de l'écran)
    const ray = g.rig.aimRay();
    const wall = g.phys.ray(ray.origin.x, ray.origin.y, ray.origin.z, ray.dir.x, ray.dir.y, ray.dir.z, 120);
    const maxD = wall ? wall.toi : 120;
    let hitPed = null, hd = maxD;
    for (const ped of this.peds.peds) {
      if (ped.mood === 'dead') continue;
      const c = ped.pos.clone().add(new THREE.Vector3(0, 1.1, 0));
      const t = c.clone().sub(ray.origin).dot(ray.dir);
      if (t < 0 || t > hd) continue;
      const closest = ray.origin.clone().addScaledVector(ray.dir, t);
      if (closest.distanceTo(c) < 0.55) { hd = t; hitPed = ped; }
    }
    bus.emit('crime', { kind: 'shooting', x: origin.x, z: origin.z, severity: 3 });
    if (hitPed) {
      this.peds.hit(hitPed, 45, origin);
      if (hitPed.cop) bus.emit('crime', { kind: 'copAssault', x: hitPed.pos.x, z: hitPed.pos.z, severity: 4 });
    }
    // véhicules touchés
    for (const v of g.vehicles) {
      if (v === p.vehicle) continue;
      const c = v.root.position;
      const t = c.clone().sub(ray.origin).dot(ray.dir);
      if (t < 0 || t > maxD) continue;
      if (ray.origin.clone().addScaledVector(ray.dir, t).distanceTo(c) < v.halfExtents.x + 0.3) v.damage(60, ray.origin.clone().addScaledVector(ray.dir, t));
    }
  }

  /** Réapparition après « K.O. » ou interpellation (hôpital / lieu sûr fictif). */
  respawn(): void {
    const g = this.game;
    const p = g.player;
    if (p.vehicle) this.exitVehicle();
    if (p.ride) this.dismount(false);
    p.revive(this.respawnPoint.clone());
    p.heading = this.respawnHeading;
    g.rig.yaw = this.respawnHeading + Math.PI;
  }
}
