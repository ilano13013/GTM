// Logique du joueur : à pied / en véhicule, entrée et sortie, vol de véhicule (mécanique arcade fictive),
// combat contre les PNJ, dégâts, mort et réapparition, recharge aux bornes IGN, invites d'interaction.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { Vehicle } from '../actors/Vehicle';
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
    // à pied
    if (this.enterTimer > 0) {
      this.enterTimer -= dt;
      if (this.enterTimer <= 0 && this.pendingVehicle) this.finishEnter(this.pendingVehicle);
    } else {
      p.update(dt, input, g.rig.yaw, g.groundY);
    }
    p.stats.hunger = Math.min(100, p.stats.hunger + dt * 0.012);
    if (p.stats.hunger > 90 && p.stats.health > 30) p.stats.health -= dt * 0.15;
    if (p.stats.health < p.stats.maxHealth && p.stats.hunger < 60) p.stats.health = Math.min(p.stats.maxHealth, p.stats.health + dt * 0.25);
    this.updatePrompts();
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
        this.peds.hit(ped, 18, p.position);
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
    p.revive(this.respawnPoint.clone());
    p.heading = this.respawnHeading;
    g.rig.yaw = this.respawnHeading + Math.PI;
  }
}
