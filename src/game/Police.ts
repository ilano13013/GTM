// Système de recherche arcade à cinq niveaux (entièrement fictif et ludique) : témoins, signalement,
// patrouilles qui rejoignent le joueur par le graphe routier, agents à pied, interpellation, retour au calme.
// Aucun protocole réel n'est reproduit ; les unités et leurs véhicules sont des créations du jeu.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { Groups, groups } from '../physics/Physics';
import { Character } from '../actors/Character';
import { EdgeFlag } from '../world/types';
import type { AICar, Traffic } from './Traffic';
import type { Pedestrians } from './Pedestrians';
import type { Game, GameSystem } from './Game';

interface Unit {
  car: AICar;
  route: number[]; // x, z
  routeIdx: number;
  repath: number;
  officers: Officer[];
  deployed: boolean;
  speed: number;
}
interface Officer { char: Character; pos: THREE.Vector3; heading: number; cd: number }

export const WANTED_LABEL = ['Circulation libre', 'Intervention locale', 'Poursuite', 'Renforts', 'Intervention renforcée', 'Poursuite majeure'];

export class Police implements GameSystem {
  level = 0;
  heat = 0; // 0..100 dans le niveau courant
  units: Unit[] = [];
  lastSeen = new THREE.Vector3();
  searchRadius = 0;
  unseenTime = 0;
  arrestProgress = 0;
  seen = false;
  private spawnCd = 0;
  heli: THREE.Group | null = null;
  private heliLight: THREE.SpotLight | null = null;
  onBusted: (() => void) | null = null;
  enabled = true;
  reputation = 0; // renommée (influence les missions)

  constructor(private game: Game, private traffic: Traffic, private peds: Pedestrians) {
    bus.on('crime', (c) => this.report(c.kind, c.x, c.z, c.severity));
  }

  private report(kind: string, x: number, z: number, severity: number): void {
    if (!this.enabled) return;
    // un crime n'est signalé que s'il a des témoins (passants proches) ou si la police le voit
    const witnessed = this.peds.peds.some((p) => p.mood !== 'dead' && Math.hypot(p.pos.x - x, p.pos.z - z) < 30 + severity * 10) || this.seen;
    if (!witnessed && kind !== 'copAssault') return;
    const add = { assault: 30, carjack: 55, theft: 35, shooting: 70, hitPed: 40, copAssault: 100, kill: 100 }[kind] ?? 25;
    this.heat += add * (this.level === 0 ? 1 : 0.6);
    const minLevel = kind === 'shooting' || kind === 'copAssault' ? 2 : 1;
    if (this.level < minLevel) this.setLevel(minLevel);
    while (this.heat >= 100 && this.level < 5) { this.heat -= 100; this.setLevel(this.level + 1); }
    this.lastSeen.set(x, 0, z);
    this.reputation += severity;
  }

  setLevel(l: number): void {
    const prev = this.level;
    this.level = Math.max(0, Math.min(5, l));
    if (this.level !== prev) {
      bus.emit('wanted', { level: this.level });
      if (this.level > prev) bus.emit('notify', { text: `Niveau de recherche ${this.level} : ${WANTED_LABEL[this.level]}`, kind: 'police' });
      if (this.level === 0) { bus.emit('notify', { text: 'Retour au calme. La police a perdu votre trace.', kind: 'info' }); this.clearUnits(); }
    }
    this.unseenTime = 0;
  }

  private wantedUnits(): number { return [0, 1, 2, 4, 6, 8][this.level]; }

  update(dt: number): void {
    if (!this.enabled) return;
    const g = this.game;
    const player = g.player;
    const ppos = g.focus;
    // visibilité : une unité à moins de 60 m avec ligne de vue
    this.seen = false;
    for (const u of this.units) {
      const d = u.car.pos.distanceTo(ppos);
      if (d < 70) {
        const dir = ppos.clone().sub(u.car.pos);
        const len = dir.length();
        dir.normalize();
        const hit = g.phys.ray(u.car.pos.x, u.car.pos.y + 1.4, u.car.pos.z, dir.x, dir.y + 0.02, dir.z, len);
        if (!hit) { this.seen = true; break; }
      }
      for (const o of u.officers) if (o.pos.distanceTo(ppos) < 40) this.seen = true;
    }
    if (this.heli && this.level >= 4) this.seen = this.seen || this.heli.position.distanceTo(ppos) < 120;
    if (this.level === 0) { this.heat = Math.max(0, this.heat - dt * 5); this.updateHeli(dt, false); return; }
    if (this.seen) { this.lastSeen.copy(ppos); this.unseenTime = 0; } else this.unseenTime += dt;
    this.searchRadius = 120 + this.level * 60;
    // fuite : hors de la zone de recherche et hors de vue assez longtemps
    const outOfZone = ppos.distanceTo(this.lastSeen) > this.searchRadius;
    const needed = 8 + this.level * 5;
    if (!this.seen && (outOfZone ? this.unseenTime > needed * 0.4 : this.unseenTime > needed * 2.2)) {
      this.setLevel(this.level - 1);
      this.heat = 50;
      if (this.level > 0) this.lastSeen.copy(ppos);
    }
    // renforts
    this.spawnCd -= dt;
    if (this.units.length < this.wantedUnits() && this.spawnCd <= 0) { this.spawnUnit(); this.spawnCd = 4; }
    for (const u of [...this.units]) this.updateUnit(u, dt);
    // interpellation : un agent au contact, joueur à pied et lent
    let close = false;
    for (const u of this.units) for (const o of u.officers) if (o.pos.distanceTo(player.position) < 1.8) close = true;
    if (close && !player.mount && Math.hypot(player.velocity.x, player.velocity.z) < 2.5 && this.level <= 3) {
      this.arrestProgress += dt;
      if (this.arrestProgress > 2.2) { this.arrestProgress = 0; this.onBusted?.(); }
    } else this.arrestProgress = Math.max(0, this.arrestProgress - dt);
    this.updateHeli(dt, this.level >= 4);
  }

  private spawnUnit(): void {
    const g = this.game;
    const ppos = g.focus;
    const graph = g.world.graph;
    // départ à 160–260 m, sur une route praticable hors champ
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = 160 + Math.random() * 100;
      const n = graph.nearestEdge(ppos.x + Math.cos(a) * r, ppos.z + Math.sin(a) * r, (e) => !!(e.flags & EdgeFlag.Car) && !(e.flags & EdgeFlag.Tunnel), 80);
      if (!n) continue;
      const car = this.traffic.spawnAt(n.edge, n.s, 1, 'police', true);
      car.v.siren = true;
      car.v.lights = true;
      this.units.push({ car, route: [], routeIdx: 0, repath: 0, officers: [], deployed: false, speed: 0 });
      return;
    }
  }

  private updateUnit(u: Unit, dt: number): void {
    const g = this.game;
    const target = g.focus;
    const car = u.car;
    if (!this.traffic.cars.includes(car)) { this.units = this.units.filter((x) => x !== u); return; }
    const d = car.pos.distanceTo(target);
    u.repath -= dt;
    if (u.repath <= 0 && d > 35) {
      const r = g.world.graph.route(car.pos.x, car.pos.z, target.x, target.z, 'car');
      u.route = r ? r.points : [];
      u.routeIdx = 0;
      u.repath = 3;
    }
    let tx: number, tz: number;
    if (d > 35 && u.route.length >= 4) {
      while (u.routeIdx < u.route.length / 2 - 1 && Math.hypot(u.route[u.routeIdx * 2] - car.pos.x, u.route[u.routeIdx * 2 + 1] - car.pos.z) < 6) u.routeIdx++;
      tx = u.route[u.routeIdx * 2]; tz = u.route[u.routeIdx * 2 + 1];
    } else { tx = target.x; tz = target.z; }
    const want = Math.atan2(tx - car.pos.x, tz - car.pos.z);
    let dh = want - car.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    car.heading += Math.max(-2 * dt, Math.min(2 * dt, dh));
    const onFoot = !g.player.mount;
    let wantSpeed = (8 + this.level * 3) * (Math.abs(dh) > 0.8 ? 0.45 : 1);
    if (onFoot && d < 22) wantSpeed = Math.max(0, (d - 9) * 0.8);
    if (!onFoot && d < 10) wantSpeed = g.player.mount!.speed + 2; // collage / percussion
    u.speed += Math.max(-10 * dt, Math.min(5 * dt, wantSpeed - u.speed));
    const nx = car.pos.x + Math.sin(car.heading) * u.speed * dt, nz = car.pos.z + Math.cos(car.heading) * u.speed * dt;
    // évite de traverser les bâtiments
    const blocked = g.phys.ray(car.pos.x, car.pos.y + 0.8, car.pos.z, Math.sin(car.heading), 0, Math.cos(car.heading), 3);
    if (!blocked) { car.pos.x = nx; car.pos.z = nz; } else { car.heading += dt * 2; u.speed *= 0.5; }
    car.pos.y = g.world.heights.height(car.pos.x, car.pos.z) + 0.02;
    car.v.root.position.copy(car.pos);
    car.v.root.rotation.set(0, car.heading, 0);
    car.speed = u.speed;
    car.v.sync(dt, g.env.night);
    if (car.body) {
      car.body.setNextKinematicTranslation({ x: car.pos.x, y: car.pos.y, z: car.pos.z });
      const q = car.v.root.quaternion;
      car.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    // agents à pied quand le joueur est à pied et proche
    if (onFoot && d < 24 && !u.deployed && u.speed < 1) {
      u.deployed = true;
      void this.deploy(u);
    }
    if (!onFoot && u.deployed) this.recall(u);
    for (const o of u.officers) this.updateOfficer(o, dt);
  }

  private async deploy(u: Unit): Promise<void> {
    for (let k = 0; k < 2; k++) {
      const c = await Character.create(k ? 'f_suit' : 'm_suit');
      // tenue d'agent fictive : bleu nuit
      c.model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
          m.material = mats.map((mt) => { const n = mt.clone(); if (!/skin|eye|hair|brow/i.test(mt.name)) n.color.multiply(new THREE.Color(0.35, 0.42, 0.7)); return n; });
        }
      });
      c.groundAt = (x, z) => this.game.world.heights.height(x, z);
      const side = new THREE.Vector3(k ? 1.8 : -1.8, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), u.car.heading).add(u.car.pos);
      this.game.scene.add(c.root);
      u.officers.push({ char: c, pos: side, heading: u.car.heading, cd: 1 });
    }
  }

  private recall(u: Unit): void {
    for (const o of u.officers) o.char.dispose();
    u.officers = [];
    u.deployed = false;
  }

  private updateOfficer(o: Officer, dt: number): void {
    const g = this.game;
    const pp = g.player.position;
    const to = pp.clone().sub(o.pos).setY(0);
    const d = to.length();
    o.heading = Math.atan2(to.x, to.z);
    let speed = 0;
    if (d > 1.4) {
      speed = d > 6 ? 5.4 : 2.5;
      to.normalize();
      const hit = g.phys.ray(o.pos.x, o.pos.y + 0.8, o.pos.z, to.x, 0, to.z, 1);
      if (!hit) { o.pos.x += to.x * speed * dt; o.pos.z += to.z * speed * dt; }
    }
    o.pos.y = g.world.heights.height(o.pos.x, o.pos.z);
    o.char.root.position.copy(o.pos);
    o.char.root.rotation.y = o.heading;
    // niveau 3+ : les agents ripostent (dégâts arcade si ligne de vue)
    o.cd -= dt;
    if (this.level >= 3 && d < 25 && o.cd <= 0) {
      o.cd = 1.4 + Math.random();
      o.char.setPose('aim');
      o.char.play('Pistol_Shoot');
      // ligne de tir vers le buste du joueur (plus bas s'il est accroupi à couvert)
      const pp = g.player.position;
      const chest = pp.y + (g.player.crouching ? 0.7 : 1.3);
      const aim = new THREE.Vector3(pp.x - o.pos.x, chest - (o.pos.y + 1.4), pp.z - o.pos.z);
      const len = aim.length();
      aim.normalize();
      const blocked = g.phys.ray(o.pos.x, o.pos.y + 1.4, o.pos.z, aim.x, aim.y, aim.z, len - 0.4, groups(0xffff, Groups.STATIC | Groups.VEHICLE));
      const chance = g.player.cover ? 0.15 : 0.45;
      if (!blocked && Math.random() < chance) g.player.hurt(6 + this.level * 2, o.pos);
    } else if (this.level < 3) o.char.setPose('none');
    o.char.update(dt, speed, { grounded: true });
  }

  private updateHeli(dt: number, active: boolean): void {
    const g = this.game;
    if (active && !this.heli) {
      const h = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.4, metalness: 0.5 }));
      body.scale.set(1, 0.9, 1.7);
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 5, 8), body.material);
      tail.rotation.x = Math.PI / 2; tail.position.z = -4;
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.08, 0.35), new THREE.MeshStandardMaterial({ color: 0x111111 }));
      rotor.position.y = 1.6; rotor.name = 'rotor';
      h.add(body, tail, rotor);
      const light = new THREE.SpotLight(0xe8f0ff, 0, 160, 0.22, 0.4, 1);
      light.position.set(0, -1, 1);
      h.add(light, light.target);
      this.heliLight = light;
      h.position.copy(g.focus).add(new THREE.Vector3(150, 70, 0));
      g.scene.add(h);
      this.heli = h;
    }
    if (!this.heli) return;
    if (!active) {
      this.heli.position.y += dt * 8;
      if (this.heli.position.y > 200) { g.scene.remove(this.heli); this.heli = null; this.heliLight = null; }
      return;
    }
    const t = g.time * 0.25;
    const target = this.lastSeen.clone().add(new THREE.Vector3(Math.cos(t) * 40, 0, Math.sin(t) * 40));
    target.y = Math.max(g.groundY(target.x, target.z), 0) + 65;
    this.heli.position.lerp(target, Math.min(1, dt * 0.4));
    this.heli.lookAt(g.focus.x, this.heli.position.y, g.focus.z);
    const rotor = this.heli.getObjectByName('rotor');
    if (rotor) rotor.rotation.y += dt * 40;
    if (this.heliLight) {
      this.heliLight.intensity = 3000 * (0.3 + g.env.night);
      this.heliLight.target.position.copy(this.heli.worldToLocal(g.focus.clone()));
    }
  }

  clearUnits(): void {
    for (const u of this.units) { this.recall(u); this.traffic.despawn(u.car); }
    this.units = [];
    this.arrestProgress = 0;
  }

  reset(): void { this.clearUnits(); this.level = 0; this.heat = 0; bus.emit('wanted', { level: 0 }); }
}
