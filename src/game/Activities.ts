// Activités secondaires : pétanque (terrains sur de vraies places) et pêche depuis les quais et rochers.
// (La musculation est dans Shops.ts, le chauffeur de bus dans Missions.ts.)
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { Character } from '../actors/Character';
import { lonLatToLocal } from '../world/Landmarks';
import { EdgeFlag } from '../world/types';
import type { Game } from './Game';
import type { PlayerSystem, Interactable } from './PlayerSystem';

/** Terrains de pétanque (places réelles où l'on joue ; terrains eux-mêmes simplifiés). */
const TERRAINS: [string, number, number][] = [
  ['Place Jean-Jaurès (la Plaine)', 5.38800, 43.29330],
  ['Parc Borély', 5.37820, 43.25990],
  ['Place de l\'Estaque', 5.32300, 43.36260],
  ['Place des Moulins (Panier)', 5.36865, 43.29910],
];

const FISH: [string, number, number][] = [
  // nom, prix de revente, probabilité relative
  ['girelle', 4, 30], ['rouget', 9, 22], ['daurade royale', 16, 14], ['loup (bar)', 24, 8], ['poulpe', 14, 10], ['sar', 8, 16], ['vieille botte', 0, 6],
];

interface Boule { mesh: THREE.Mesh; vel: THREE.Vector2; player: boolean; moving: boolean }

export class Activities {
  /** canne à pêche possédée (achetée à la supérette) */
  hasRod = false;
  fishCaught = 0;
  private fishing: { t: number; bite: number; window: number } | null = null;
  private fishIt: Interactable;
  private terrains: { name: string; c: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  private game_: { terrain: number; boules: Boule[]; jack: THREE.Mesh; turn: number; npc: Character | null; charge: number | null; phase: 'aim' | 'roll' | 'npc' | 'end'; timer: number } | null = null;
  private gauge: HTMLDivElement | null = null;

  constructor(private game: Game, private ps: PlayerSystem) {
    const g = game;
    TERRAINS.forEach(([name, lon, lat], i) => {
      const [x, z] = lonLatToLocal(lon, lat);
      const n = g.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped), 80);
      const cx = n ? n.px : x, cz = n ? n.pz : z;
      const t = { x: 0, y: 0, z: 0, dx: 1, dz: 0 };
      if (n) g.world.graph.sample(n.edge, n.s, t);
      const c = new THREE.Vector3(cx, g.world.heights.height(cx, cz), cz);
      const dir = new THREE.Vector3(t.dx, 0, t.dz).normalize();
      this.terrains.push({ name, c, dir });
      // terrain : rectangle de gravier 4 × 13 m
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(4, 13), new THREE.MeshStandardMaterial({ color: 0xc9b48c, roughness: 1 }));
      ground.rotation.x = -Math.PI / 2;
      ground.rotation.z = Math.atan2(dir.x, dir.z);
      ground.position.copy(c).add(new THREE.Vector3(0, 0.2, 0));
      ground.receiveShadow = true;
      g.scene.add(ground);
      ps.interactables.push({ id: `petanque_${i}`, pos: c.clone().addScaledVector(dir, -5.5), radius: 2.5, label: `jouer à la pétanque — ${name} (mise 20 €)`, active: () => !this.game_ && !g.player.mount, action: () => void this.startPetanque(i) });
    });
    this.fishIt = { id: 'fish', pos: new THREE.Vector3(0, -1e5, 0), radius: 2, label: 'pêcher', active: () => this.hasRod && !this.fishing && !g.player.mount, action: () => this.startFishing() };
    ps.interactables.push(this.fishIt);
  }

  // ---------------------------------------------------------------------------------------------- pêche
  private canFishHere(): boolean {
    const g = this.game, p = g.player;
    if (g.indoor || p.swimming) return false;
    const pos = p.position;
    if (pos.y < 0.3 || pos.y > 6) return false;
    for (let a = 0; a < 8; a++) {
      const x = pos.x + Math.sin(a * Math.PI / 4) * 3, z = pos.z + Math.cos(a * Math.PI / 4) * 3;
      if (g.world.isSea(x, z)) return true;
    }
    return false;
  }

  private startFishing(): void {
    const g = this.game;
    this.fishing = { t: 0, bite: 4 + Math.random() * 10 * (g.env.weather === 'mistral' ? 1.6 : 1), window: 1.3 };
    g.player.char.setPose('sit');
    g.player.frozen = true;
    bus.emit('notify', { text: 'Vous lancez votre ligne… Attendez que ça morde, puis appuyez sur E.', kind: 'info', ms: 3000 });
  }

  private stopFishing(): void {
    const g = this.game;
    this.fishing = null;
    g.player.frozen = false;
    g.player.char.setPose('none');
  }

  private updateFishing(dt: number): void {
    const g = this.game, f = this.fishing!;
    f.t += dt;
    const pressed = g.input.wasPressed('interact');
    if (g.input.wasPressed('cancel') || g.input.wasPressed('jump')) { this.stopFishing(); return; }
    if (f.t < f.bite) {
      if (pressed) bus.emit('notify', { text: 'Trop tôt, ça ne mord pas encore…', kind: 'info', ms: 900 });
      return;
    }
    if (f.t - dt < f.bite) bus.emit('notify', { text: 'Ça mord ! Appuyez sur E !', kind: 'warn', ms: 1200 });
    if (pressed) {
      const total = FISH.reduce((s, x) => s + x[2], 0);
      let r = Math.random() * total, fish = FISH[0];
      for (const x of FISH) { r -= x[2]; if (r <= 0) { fish = x; break; } }
      this.fishCaught++;
      if (fish[1] > 0) g.economy.earn(fish[1], `Vente de poisson : ${fish[0]}`);
      bus.emit('notify', { text: fish[1] > 0 ? `Vous avez pêché : ${fish[0]} ! Vendu ${fish[1]} € au marché du quai.` : 'Une vieille botte… Peuchère !', kind: fish[1] > 0 ? 'money' : 'info' });
      this.stopFishing();
    } else if (f.t > f.bite + f.window) {
      bus.emit('notify', { text: 'Le poisson s\'est décroché…', kind: 'info' });
      this.stopFishing();
    }
  }

  // ---------------------------------------------------------------------------------------------- pétanque
  private async startPetanque(i: number): Promise<void> {
    const g = this.game;
    if (!g.economy.pay(20, 'Mise : partie de pétanque')) { bus.emit('notify', { text: 'Il faut 20 € pour la mise.', kind: 'warn' }); return; }
    const t = this.terrains[i];
    const jack = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2c230 }));
    jack.position.copy(t.c).addScaledVector(t.dir, 2 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.23, 0));
    g.scene.add(jack);
    const start = t.c.clone().addScaledVector(t.dir, -5.5);
    g.player.teleport(start, Math.atan2(t.dir.x, t.dir.z));
    g.rig.yaw = Math.atan2(t.dir.x, t.dir.z) + Math.PI;
    let npc: Character | null = null;
    try {
      npc = await Character.create('m_casual2');
      npc.root.position.copy(start).add(new THREE.Vector3(t.dir.z * 1.5, 0, -t.dir.x * 1.5));
      npc.root.rotation.y = Math.atan2(t.dir.x, t.dir.z);
      g.scene.add(npc.root);
    } catch { /* adversaire invisible */ }
    this.game_ = { terrain: i, boules: [], jack, turn: 0, npc, charge: null, phase: 'aim', timer: 0 };
    bus.emit('subtitle', { speaker: 'Dédé', text: 'Allez minot, trois boules chacun. Tu tires ou tu pointes ? Maintiens E pour doser, relâche pour lancer !', ms: 4500 });
  }

  private throwBoule(power: number, player: boolean, aimErr: number): void {
    const s = this.game_!, t = this.terrains[s.terrain];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10), new THREE.MeshStandardMaterial({ color: player ? 0x9aa3ab : 0x5b4a3a, metalness: 0.9, roughness: 0.3 }));
    const from = t.c.clone().addScaledVector(t.dir, -5.2);
    mesh.position.copy(from).add(new THREE.Vector3(0, 0.24, 0));
    mesh.castShadow = true;
    this.game.scene.add(mesh);
    const ang = Math.atan2(t.dir.x, t.dir.z) + aimErr;
    // vitesse initiale de roulement (frottement constant ≈ 1,6 m/s² sur gravier)
    const v = Math.sqrt(2 * 1.6 * Math.max(0.5, power * 11));
    s.boules.push({ mesh, vel: new THREE.Vector2(Math.sin(ang) * v, Math.cos(ang) * v), player, moving: true });
    if (player) this.game.player.char.play('Interact');
    else s.npc?.play('Interact');
  }

  private updatePetanque(dt: number): void {
    const g = this.game, s = this.game_!;
    // roulement et chocs entre boules / cochonnet
    let moving = false;
    for (const b of s.boules) {
      if (!b.moving) continue;
      const sp = b.vel.length();
      if (sp < 0.05) { b.moving = false; continue; }
      moving = true;
      b.vel.multiplyScalar(Math.max(0, sp - 1.6 * dt) / sp);
      b.mesh.position.x += b.vel.x * dt; b.mesh.position.z += b.vel.y * dt;
      b.mesh.rotation.x += sp * dt / 0.038;
      for (const o of s.boules) {
        if (o === b) continue;
        const dx = o.mesh.position.x - b.mesh.position.x, dz = o.mesh.position.z - b.mesh.position.z, d = Math.hypot(dx, dz);
        if (d < 0.076 && d > 1e-4) { const nx = dx / d, nz = dz / d, imp = b.vel.x * nx + b.vel.y * nz; if (imp > 0) { o.vel.x += nx * imp * 0.9; o.vel.y += nz * imp * 0.9; b.vel.x -= nx * imp; b.vel.y -= nz * imp; o.moving = true; } }
      }
      const jx = s.jack.position.x - b.mesh.position.x, jz = s.jack.position.z - b.mesh.position.z, jd = Math.hypot(jx, jz);
      if (jd < 0.068 && jd > 1e-4) { const imp = (b.vel.x * jx + b.vel.y * jz) / jd; if (imp > 0) { s.jack.position.x += (jx / jd) * imp * 0.25; s.jack.position.z += (jz / jd) * imp * 0.25; b.vel.multiplyScalar(0.6); } }
    }
    const playerThrown = s.boules.filter((b) => b.player).length, npcThrown = s.boules.length - playerThrown;
    if (s.phase === 'aim') {
      if (g.input.isDown('interact')) { s.charge = Math.min(1, (s.charge ?? 0) + dt * 0.7); this.drawGauge(s.charge); }
      else if (s.charge !== null) { this.throwBoule(s.charge, true, (Math.random() - 0.5) * 0.06); s.charge = null; this.drawGauge(null); s.phase = 'roll'; }
    } else if (s.phase === 'roll' && !moving) {
      s.phase = npcThrown < 3 ? 'npc' : playerThrown < 3 ? 'aim' : 'end';
      s.timer = 1.5;
      if (s.phase === 'aim') bus.emit('notify', { text: `À vous ! Boule ${playerThrown + 1}/3`, kind: 'info', ms: 1200 });
    } else if (s.phase === 'npc') {
      s.timer -= dt;
      if (s.timer <= 0) {
        const t = this.terrains[s.terrain];
        const dist = s.jack.position.clone().sub(t.c.clone().addScaledVector(t.dir, -5.2)).setY(0).length();
        const power = (dist * (0.95 + Math.random() * 0.12)) / 11;
        this.throwBoule(power, false, (Math.random() - 0.5) * 0.08);
        s.phase = 'roll';
        // ensuite au joueur s'il lui reste des boules
        if (playerThrown >= 3) s.phase = 'roll';
      }
    } else if (s.phase === 'end') {
      s.timer -= dt;
      if (s.timer <= 0) this.finishPetanque();
    }
    if (g.input.wasPressed('cancel')) this.finishPetanque(true);
  }

  private finishPetanque(abandon = false): void {
    const g = this.game, s = this.game_!;
    this.game_ = null;
    const d = (b: Boule) => b.mesh.position.distanceTo(s.jack.position);
    const sorted = [...s.boules].sort((a, b) => d(a) - d(b));
    let pts = 0;
    const winner = sorted[0]?.player ?? false;
    for (const b of sorted) { if (b.player !== winner) break; pts++; }
    if (!abandon) {
      if (winner) { g.economy.earn(40, 'Pétanque : partie gagnée'); bus.emit('subtitle', { speaker: 'Dédé', text: `Oh fan ! ${pts} point${pts > 1 ? 's' : ''} pour toi… Tu as de la chance, aujourd'hui.`, ms: 3500 }); }
      else bus.emit('subtitle', { speaker: 'Dédé', text: `Ha ! ${pts} point${pts > 1 ? 's' : ''} pour moi. Reviens quand tu veux, minot !`, ms: 3500 });
      bus.emit('notify', { text: winner ? `Victoire (${pts} pt) : +40 €` : `Défaite (${pts} pt pour Dédé)`, kind: winner ? 'money' : 'info' });
    }
    for (const b of s.boules) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); }
    s.jack.removeFromParent();
    s.npc?.dispose();
    this.drawGauge(null);
    this.lastResult = { winner, pts };
    if (winner && !abandon) this.petanqueWins++;
  }
  lastResult: { winner: boolean; pts: number } | null = null;
  petanqueWins = 0;

  private drawGauge(v: number | null): void {
    if (v === null) { if (this.gauge) this.gauge.style.display = 'none'; return; }
    if (!this.gauge) {
      this.gauge = document.createElement('div');
      this.gauge.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);width:260px;height:16px;border-radius:8px;background:#333;border:2px solid #fff;z-index:20;overflow:hidden';
      this.gauge.appendChild(document.createElement('i'));
      (this.gauge.firstChild as HTMLElement).style.cssText = 'display:block;height:100%;background:linear-gradient(90deg,#2e9d4a,#f2c230,#d9452b)';
      document.body.appendChild(this.gauge);
    }
    this.gauge.style.display = 'block';
    (this.gauge.firstChild as HTMLElement).style.width = `${v * 100}%`;
  }

  get places(): { name: string; x: number; z: number }[] { return this.terrains.map((t) => ({ name: t.name, x: t.c.x, z: t.c.z })); }

  get busy(): boolean { return !!this.game_ || !!this.fishing; }

  update(dt: number): void {
    if (this.fishing) this.updateFishing(dt);
    if (this.game_) { this.game_.npc?.update(dt, 0); this.updatePetanque(dt); }
    // l'action « pêcher » suit le joueur quand il est au bord de l'eau
    if (this.hasRod && !this.fishing && this.canFishHere()) this.fishIt.pos.copy(this.game.player.position);
    else this.fishIt.pos.set(0, -1e5, 0);
  }
}
