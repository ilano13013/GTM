// Football à 3 contre 3 sur des terrains placés à de vrais endroits plats (plage du Prado, esplanade du J4,
// parc Borély). Ballon physique Rapier, buts avec poteaux, coéquipiers et adversaires pilotés par une IA simple
// (porteur, soutien, gardien), score et chronomètre. Le joueur attaque vers le but « est » (+a).
import * as THREE from 'three';
import { RAPIER, Groups, groups } from '../physics/Physics';
import { bus } from '../core/EventBus';
import { Character } from '../actors/Character';
import type { CharacterModel } from '../assets/Assets';
import { lonLatToLocal } from '../world/Landmarks';
import type { Game } from './Game';
import type { PlayerSystem } from './PlayerSystem';

const SITES: [string, number, number][] = [
  ['Plage du Prado (beach soccer)', 5.37230, 43.26040],
  ['Esplanade du J4', 5.36170, 43.29610],
  ['Parc Borély (pelouse)', 5.37700, 43.25930],
];
const L = 40, W = 24, GOAL = 2.6, GOAL_H = 2.1, BALL_R = 0.11;

interface Bot { char: Character; team: 0 | 1; role: 'gk' | 'att' | 'sup'; a: number; b: number; heading: number; kickCd: number; home: [number, number] }

export class Football {
  private pitches: { name: string; c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; y: number; group: THREE.Group | null }[] = [];
  private colliders: RAPIER.Collider[] = [];
  match: { pitch: number; bots: Bot[]; ball: RAPIER.RigidBody; ballMesh: THREE.Mesh; score: [number, number]; time: number; pause: number; lastTouch: 0 | 1 } | null = null;
  private board: HTMLDivElement | null = null;
  private prevTint: number | null = null;
  lastResult: { score: [number, number] } | null = null;
  wins = 0;

  constructor(private game: Game, private ps: PlayerSystem) {
    const g = game;
    SITES.forEach(([name, lon, lat], i) => {
      const [x, z] = lonLatToLocal(lon, lat);
      const spot = this.findFlat(x, z);
      if (!spot) return;
      this.pitches.push({ name, ...spot, group: null });
      const idx = this.pitches.length - 1;
      const side = spot.c.clone().addScaledVector(spot.v, W / 2 + 2);
      ps.interactables.push({ id: `foot_${i}`, pos: side, radius: 3, label: `jouer au football 3 contre 3 — ${name}`, active: () => !this.match && !g.player.mount, action: () => void this.start(idx) });
      this.buildPitch(idx);
    });
  }

  /** Cherche près d'un point un rectangle L×W sur la terre ferme, au relief presque plat (orientation libre). */
  private findFlat(x: number, z: number): { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; y: number } | null {
    const w = this.game.world;
    let best: { score: number; c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; y: number } | null = null;
    for (let r = 0; r <= 120; r += 15) for (let k = 0; k < (r ? 12 : 1); k++) for (let a = 0; a < 6; a++) {
      const cx = x + Math.cos(k / 12 * Math.PI * 2) * r, cz = z + Math.sin(k / 12 * Math.PI * 2) * r;
      const ang = a / 6 * Math.PI;
      const u = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), v = new THREE.Vector3(-u.z, 0, u.x);
      let lo = Infinity, hi = -Infinity, ok = true;
      for (let i = -2; i <= 2 && ok; i++) for (let j = -2; j <= 2; j++) {
        const px = cx + u.x * (i * L / 4) + v.x * (j * W / 4), pz = cz + u.z * (i * L / 4) + v.z * (j * W / 4);
        if (w.isSea(px, pz)) { ok = false; break; }
        const h = w.heights.height(px, pz);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (!ok || hi - lo > 1.2) continue;
      const score = hi - lo + r * 0.004;
      if (!best || score < best.score) best = { score, c: new THREE.Vector3(cx, hi, cz), u, v, y: hi + 0.32 };
    }
    return best;
  }

  private P(i: number, a: number, b: number, h = 0): THREE.Vector3 {
    const p = this.pitches[i];
    return p.c.clone().addScaledVector(p.u, a).addScaledVector(p.v, b).setY(p.y + h);
  }

  private buildPitch(i: number): void {
    const g = this.game, p = this.pitches[i];
    const grp = new THREE.Group();
    const sand = p.name.includes('Plage');
    const c = document.createElement('canvas'); c.width = 512; c.height = 320;
    const x = c.getContext('2d')!;
    x.fillStyle = sand ? '#d9c08e' : '#3f8a3a'; x.fillRect(0, 0, 512, 320);
    if (!sand) for (let k = 0; k < 10; k++) { x.fillStyle = k % 2 ? '#3a8236' : '#449340'; x.fillRect(k * 51.2, 0, 51.2, 320); }
    x.strokeStyle = sand ? '#2a6fb0' : '#ffffff'; x.lineWidth = 4;
    x.strokeRect(6, 6, 500, 308); x.beginPath(); x.moveTo(256, 6); x.lineTo(256, 314); x.stroke();
    x.beginPath(); x.arc(256, 160, 40, 0, Math.PI * 2); x.stroke();
    x.strokeRect(6, 100, 50, 120); x.strokeRect(456, 100, 50, 120);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const ground = new THREE.Mesh(new THREE.BoxGeometry(L + 2, 0.3, W + 2), [0, 1, 2, 3, 4, 5].map((f) => new THREE.MeshStandardMaterial(f === 2 ? { map: tex, roughness: 1 } : { color: sand ? 0xcdb383 : 0x6b6b6b, roughness: 1 })));
    ground.position.copy(p.c).setY(p.y - 0.15);
    ground.rotation.y = -Math.atan2(p.u.z, p.u.x);
    ground.receiveShadow = true;
    grp.add(ground);
    const post = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4 });
    const net = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, wireframe: true });
    for (const s of [-1, 1]) {
      const goalGrp = new THREE.Group();
      goalGrp.position.copy(this.P(i, s * L / 2, 0));
      goalGrp.rotation.y = ground.rotation.y;
      for (const b of [-GOAL, GOAL]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, GOAL_H), post); m.position.set(0, GOAL_H / 2, b); goalGrp.add(m); }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, GOAL * 2).rotateX(Math.PI / 2), post); bar.position.set(0, GOAL_H, 0); goalGrp.add(bar);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(GOAL * 2, GOAL_H, 10, 6), net); back.rotation.y = Math.PI / 2; back.position.set(s * 1.2, GOAL_H / 2, 0); goalGrp.add(back);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(1.2, GOAL * 2, 4, 10), net); top.rotation.x = Math.PI / 2; top.position.set(s * 0.6, GOAL_H, 0); goalGrp.add(top);
      grp.add(goalGrp);
    }
    grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    g.scene.add(grp);
    p.group = grp;
  }

  private addColliders(i: number): void {
    const g = this.game, p = this.pitches[i];
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(p.u.z, p.u.x));
    const mk = (pos: THREE.Vector3, hx: number, hy: number, hz: number, restit = 0.3) => {
      this.colliders.push(g.phys.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(pos.x, pos.y, pos.z).setRotation(rot).setRestitution(restit).setFriction(0.8)
        .setCollisionGroups(groups(Groups.STATIC, 0xffff))));
    };
    mk(p.c.clone().setY(p.y - 0.15), L / 2 + 1, 0.15, W / 2 + 1, 0.4);
    for (const s of [-1, 1]) {
      for (const b of [-GOAL, GOAL]) mk(this.P(i, s * L / 2, b, GOAL_H / 2), 0.06, GOAL_H / 2, 0.06, 0.6);
      mk(this.P(i, s * L / 2, 0, GOAL_H), 0.06, 0.06, GOAL, 0.6);
      mk(this.P(i, s * (L / 2 + 1.25), 0, GOAL_H / 2), 0.05, GOAL_H / 2, GOAL, 0.05); // filet du fond
    }
  }

  private toPitch(i: number, x: number, z: number): [number, number] {
    const p = this.pitches[i];
    const dx = x - p.c.x, dz = z - p.c.z;
    return [dx * p.u.x + dz * p.u.z, dx * p.v.x + dz * p.v.z];
  }

  async start(i: number): Promise<void> {
    const g = this.game;
    if (this.match || !this.pitches[i]) return;
    this.addColliders(i);
    const ballMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(BALL_R, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, flatShading: true }));
    ballMesh.castShadow = true;
    const spots = new THREE.MeshStandardMaterial({ color: 0x111111, flatShading: true });
    for (let k = 0; k < 6; k++) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.035, 5), spots); const n = new THREE.Vector3().randomDirection(); d.position.copy(n).multiplyScalar(BALL_R + 0.001); d.lookAt(n.multiplyScalar(2)); ballMesh.add(d); }
    g.scene.add(ballMesh);
    const c = this.P(i, 0, 0, 0.5);
    const ball = g.phys.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y, c.z).setLinearDamping(0.35).setAngularDamping(0.8).setCcdEnabled(true));
    g.phys.world.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setMass(0.43).setRestitution(0.65).setFriction(0.6)
      .setCollisionGroups(groups(Groups.NPC, Groups.STATIC | Groups.PLAYER | Groups.VEHICLE)), ball);
    const models: CharacterModel[][] = [['m_casual2', 'f_casual'], ['m_punk', 'm_worker', 'f_punk']];
    const bots: Bot[] = [];
    const mk = async (team: 0 | 1, role: Bot['role'], home: [number, number], model: CharacterModel) => {
      try {
        const ch = await Character.create(model);
        ch.ikEnabled = false;
        if (team === 1) ch.setTint(0xb3261e); else ch.setTint(0x2c9ad6);
        g.scene.add(ch.root);
        bots.push({ char: ch, team, role, a: home[0], b: home[1], heading: 0, kickCd: 0, home });
      } catch { /* sans modèle */ }
    };
    await mk(0, 'gk', [-L / 2 + 1.5, 0], models[0][0]);
    await mk(0, 'sup', [-6, 6], models[0][1]);
    await mk(1, 'gk', [L / 2 - 1.5, 0], models[1][0]);
    await mk(1, 'att', [6, -4], models[1][1]);
    await mk(1, 'sup', [8, 6], models[1][2]);
    this.prevTint = g.player.tint;
    g.player.setTint(0x2c9ad6);
    g.player.teleport(this.P(i, -3, -3), Math.atan2(this.pitches[i].u.x, this.pitches[i].u.z));
    g.rig.yaw = Math.atan2(this.pitches[i].u.x, this.pitches[i].u.z) + Math.PI;
    this.match = { pitch: i, bots, ball, ballMesh, score: [0, 0], time: 180, pause: 2, lastTouch: 0 };
    bus.emit('subtitle', { speaker: 'Arbitre', text: 'Match en 3 minutes ! Bleus contre rouges. Clic gauche : tirer · E : passe · courez dans le ballon pour dribbler.', ms: 5000 });
  }

  private kick(dir: THREE.Vector3, power: number, lift: number, team: 0 | 1): void {
    const m = this.match!;
    const v = m.ball.linvel();
    m.ball.setLinvel({ x: v.x * 0.2 + dir.x * power, y: Math.max(v.y, 0) + lift, z: v.z * 0.2 + dir.z * power }, true);
    m.lastTouch = team;
  }

  private resetKickoff(conceding: 0 | 1): void {
    const m = this.match!;
    const c = this.P(m.pitch, 0, 0, 0.4);
    m.ball.setTranslation({ x: c.x, y: c.y, z: c.z }, true);
    m.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    m.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const b of m.bots) { b.a = b.home[0]; b.b = b.home[1]; }
    m.pause = 2;
    void conceding;
  }

  update(dt: number): void {
    const m = this.match;
    if (!m) { this.drawBoard(); return; }
    const g = this.game, pi = m.pitch, pt = this.pitches[pi];
    const bt = m.ball.translation();
    m.ballMesh.position.set(bt.x, bt.y, bt.z);
    const br = m.ball.rotation(); m.ballMesh.quaternion.set(br.x, br.y, br.z, br.w);
    const [ba, bb] = this.toPitch(pi, bt.x, bt.z);
    const ballY = bt.y - pt.y;
    m.time -= dt;
    // but ?
    if (Math.abs(ba) > L / 2 + 0.15 && Math.abs(bb) < GOAL && ballY < GOAL_H) {
      const scorer: 0 | 1 = ba > 0 ? 0 : 1;
      m.score[scorer]++;
      bus.emit('notify', { text: scorer === 0 ? `BUUUT ! Les bleus mènent ${m.score[0]}–${m.score[1]}` : `But des rouges… ${m.score[0]}–${m.score[1]}`, kind: scorer === 0 ? 'money' : 'warn', ms: 2500 });
      this.resetKickoff(scorer === 0 ? 1 : 0);
    } else if (Math.abs(ba) > L / 2 + 0.6 || Math.abs(bb) > W / 2 + 0.6 || ballY < -2) {
      // sortie : remise en jeu sur la ligne
      const p = this.P(pi, Math.max(-L / 2 + 1, Math.min(L / 2 - 1, ba)), Math.max(-W / 2 + 0.5, Math.min(W / 2 - 0.5, bb)), 0.4);
      m.ball.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
      m.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    if (m.pause > 0) m.pause -= dt;
    // joueur humain : dribble, tir, passe
    const pp = g.player.position;
    const [pa, pb] = this.toPitch(pi, pp.x, pp.z);
    const toBall = new THREE.Vector3(bt.x - pp.x, 0, bt.z - pp.z);
    const dBall = toBall.length();
    if (m.pause <= 0 && dBall < 1.3 && ballY < 0.8) {
      const aim = new THREE.Vector3(-Math.sin(g.rig.yaw), 0, -Math.cos(g.rig.yaw));
      if (g.input.wasPressed('attack')) { this.kick(aim, 15, 2.5, 0); g.player.char.play('Punch_Jab', { speed: 1.4 }); }
      else if (g.input.wasPressed('interact')) {
        const mate = m.bots.filter((b) => b.team === 0 && b.role !== 'gk').sort((x, y) => Math.abs(x.a - pa) - Math.abs(y.a - pa))[0];
        if (mate) { const t = this.P(pi, mate.a + 1.5, mate.b); const d = t.sub(new THREE.Vector3(bt.x, 0, bt.z)).setY(0); const len = d.length(); this.kick(d.normalize(), Math.min(14, 3 + len * 0.75), 0.4, 0); }
      } else if (g.player.velocity.lengthSq() > 1 && dBall < 0.75) {
        // conduite de balle : petites touches dans le sens de la course
        const v = g.player.velocity.clone().setY(0);
        this.kick(v.normalize(), Math.min(8, g.player.velocity.length() * 1.25), 0, 0);
      }
    }
    // IA
    for (const b of m.bots) this.updateBot(b, dt, ba, bb, ballY, pa, pb);
    if (m.time <= 0) this.finish();
    this.drawBoard();
  }

  private updateBot(b: Bot, dt: number, ba: number, bb: number, ballY: number, pa: number, pb: number): void {
    const m = this.match!, pi = m.pitch;
    b.kickCd = Math.max(0, b.kickCd - dt);
    const dir = b.team === 0 ? 1 : -1; // sens d'attaque
    const mates = m.bots.filter((x) => x.team === b.team && x.role !== 'gk');
    const dist = (x: { a: number; b: number }) => Math.hypot(x.a - ba, x.b - bb);
    // le plus proche de son équipe (le joueur humain compte pour les bleus) presse le porteur
    const humanClose = b.team === 0 && Math.hypot(pa - ba, pb - bb) < Math.min(...mates.map(dist));
    const chaser = !humanClose && mates.length && mates.reduce((x, y) => (dist(x) < dist(y) ? x : y)) === b;
    let ta: number, tb: number, speed = 4.2;
    if (m.pause > 0) { ta = b.home[0]; tb = b.home[1]; }
    else if (b.role === 'gk') {
      ta = b.home[0]; tb = Math.max(-GOAL + 0.3, Math.min(GOAL - 0.3, bb * 0.6));
      if (Math.abs(ba - b.home[0]) < 6) { ta = ba - dir * 0.3; tb = bb; speed = 5.2; } // sortie
    } else if (chaser) {
      // se placer derrière le ballon, dans l'axe du but adverse
      const goalA = dir * L / 2;
      const ga = goalA - ba, gb = -bb, gl = Math.hypot(ga, gb) || 1;
      ta = ba - (ga / gl) * 0.5; tb = bb - (gb / gl) * 0.5;
      speed = 5.4;
    } else {
      ta = Math.max(-L / 2 + 3, Math.min(L / 2 - 3, b.home[0] * 0.5 + ba * 0.6 + dir * 4));
      tb = b.home[1] * 0.8 + bb * 0.3;
    }
    const da = ta - b.a, db = tb - b.b, d = Math.hypot(da, db);
    const step = Math.min(d, speed * dt);
    if (d > 0.05) { b.a += (da / d) * step; b.b += (db / d) * step; }
    // frappe / passe / dégagement
    if (m.pause <= 0 && b.kickCd <= 0 && dist(b) < 0.9 && ballY < 0.7) {
      b.kickCd = 0.8;
      const goal = this.P(pi, dir * (L / 2 + 0.5), (Math.random() - 0.5) * GOAL * 1.6);
      const bt = m.ball.translation();
      const toGoal = goal.clone().sub(new THREE.Vector3(bt.x, goal.y, bt.z)).setY(0);
      const far = Math.abs(dir * L / 2 - ba) > 16;
      if (b.role === 'gk' || !far) this.kick(toGoal.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.25), b.role === 'gk' ? 16 : 13, b.role === 'gk' ? 5 : 1.8, b.team);
      else this.kick(toGoal.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.4), 6.5, 0.2, b.team); // conduite vers l'avant
      b.char.play('Punch_Jab', { speed: 1.4 });
    }
    const pos = this.P(pi, b.a, b.b);
    if (d > 0.05) {
      const w = new THREE.Vector3((da / d), 0, (db / d));
      const p = this.pitches[pi];
      const world = p.u.clone().multiplyScalar(w.x).addScaledVector(p.v, w.z);
      b.heading = Math.atan2(world.x, world.z);
    }
    b.char.root.position.copy(pos);
    b.char.root.rotation.y = b.heading;
    b.char.update(dt, d > 0.05 ? speed : 0);
  }

  finish(abandon = false): void {
    const g = this.game, m = this.match;
    if (!m) return;
    this.match = null;
    const [a, b] = m.score;
    if (!abandon) {
      if (a > b) { this.wins++; g.economy.earn(60, 'Football : victoire'); bus.emit('notify', { text: `Victoire ${a}–${b} ! +60 €`, kind: 'money', ms: 4000 }); }
      else if (a === b) { g.economy.earn(20, 'Football : match nul'); bus.emit('notify', { text: `Match nul ${a}–${b}. +20 €`, kind: 'money', ms: 4000 }); }
      else bus.emit('notify', { text: `Défaite ${a}–${b}. La revanche quand tu veux !`, kind: 'info', ms: 4000 });
    }
    for (const bt of m.bots) bt.char.dispose();
    g.phys.world.removeRigidBody(m.ball);
    m.ballMesh.removeFromParent();
    for (const c of this.colliders) g.phys.world.removeCollider(c, false);
    this.colliders = [];
    g.player.setTint(this.prevTint);
    this.lastResult = { score: [a, b] };
  }

  private drawBoard(): void {
    const m = this.match;
    if (!m) { if (this.board) this.board.style.display = 'none'; return; }
    if (!this.board) {
      this.board = document.createElement('div');
      this.board.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);background:rgba(10,14,20,.8);color:#fff;font:600 18px system-ui;padding:6px 16px;border-radius:8px;z-index:20';
      document.body.appendChild(this.board);
    }
    this.board.style.display = 'block';
    const t = Math.max(0, m.time);
    this.board.innerHTML = `<span style="color:#5fb7ff">BLEUS ${m.score[0]}</span> — <span style="color:#ff7b6e">${m.score[1]} ROUGES</span> · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  }

  /** Terrains disponibles (GPS, tests). */
  get sites(): { name: string; x: number; z: number }[] { return this.pitches.map((p) => ({ name: p.name, x: p.c.x, z: p.c.z })); }
}
