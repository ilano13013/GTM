// Piétons : marchent sur les trottoirs du graphe IGN, traversent aux carrefours, s'assoient en terrasse,
// discutent, réagissent à la météo, aux crimes, aux véhicules et au joueur. Dialogues originaux en français.
import * as THREE from 'three';
import { Character } from '../actors/Character';
import { Ragdoll } from '../actors/Ragdoll';
import type { CharacterModel } from '../assets/Assets';
import { EdgeFlag } from '../world/types';
import type { Edge } from '../world/RoadGraph';
import { bus } from '../core/EventBus';
import type { Game, GameSystem } from './Game';

type Mood = 'walk' | 'idle' | 'talk' | 'sit' | 'flee' | 'down' | 'fight' | 'dead';

export interface Ped {
  char: Character;
  model: CharacterModel;
  edge: Edge;
  s: number;
  dir: 1 | -1;
  side: 1 | -1;
  speed: number;
  mood: Mood;
  timer: number;
  pos: THREE.Vector3;
  heading: number;
  health: number;
  fleeFrom: THREE.Vector3;
  talkLine: number;
  aggressive: boolean;
  attackCd: number;
  cop?: boolean;
  hitTimer?: number;
  /** destination de la routine (métro, commerce) */
  dest?: { x: number; z: number; label: string } | null;
  /** ouvrier au travail (animation en boucle) */
  work?: boolean;
  /** habitant persistant (emploi du temps) */
  resident?: import('./Residents').Resident;
  /** arrivé à destination (entré dans un bâtiment) */
  arrived?: boolean;
  /** décalage latéral propre au piéton */
  lane?: number;
  /** adversaire de mission : mis K.O. au lieu d'être tué */
  nonLethal?: boolean;
  /** personnage de mission : jamais retiré automatiquement */
  keep?: boolean;
}

const MODELS: CharacterModel[] = ['m_casual', 'm_casual2', 'm_beach', 'm_suit', 'm_worker', 'm_punk', 'f_casual', 'f_formal', 'f_suit', 'f_worker', 'f_punk'];

export const LINES = {
  greet: [
    'Bonjour ! Belle journée, hein ?', 'Oh, ça va ou quoi ?', 'Tranquille, tranquille…', 'Vé, le soleil cogne aujourd\'hui !',
    'Tu sais où est la Canebière ? Ah, c\'est juste là, je suis fada.', 'Je vais au marché de Noailles, il paraît qu\'il y a des oursins.',
    'Ce soir y a match au Vélodrome, ça va être le feu !', 'On se fait une pétanque tout à l\'heure ?',
    'Le 49 est encore en retard, peuchère.', 'Ma cousine tient une boulangerie au Panier, la meilleure de Marseille !',
    'Tu as vu la mer ce matin ? Une huile !', 'Pas de stress, on est à Marseille.', 'Je descends au Vieux-Port boire un café.',
  ],
  rain: ['Quel temps de chien !', 'Il pleut des cordes, je rentre.', 'À Marseille il pleut jamais, qu\'ils disaient…'],
  mistral: ['Ce mistral, il va emporter mon chapeau !', 'Ça souffle fort aujourd\'hui, attention aux bateaux.'],
  bumped: ['Oh, regarde où tu marches !', 'Hé, doucement collègue !', 'Tu te crois où, toi ?', 'Oh fan de chichourle !'],
  scared: ['Au secours !', 'Il est fou celui-là !', 'Appelez la police !', 'Oh ma mère !'],
  carNear: ['Oh, tu roules comme un cagole !', 'Fais attention avec ta voiture !'],
  heat: ['Quel cagnard… je cherche de l\'ombre.', 'Il fait au moins 38 degrés !'],
};
export function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }

const tmp = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };

export class Pedestrians implements GameSystem {
  peds: Ped[] = [];
  private pedEdges: Edge[];
  private creating = 0;
  private pool: Character[] = [];
  density = 1;
  enabled = true;
  /** témoins des crimes récents (pour la police) */
  witnesses = 0;
  /** lieux animés (marché, stade) : apparitions favorisées à proximité */
  hotspots: { x: number; z: number; r: number; w: number }[] = [];
  /** fournie par les routines : destination d'un piéton qui apparaît */
  destinationFor: ((p: Ped) => { x: number; z: number; label: string } | null) | null = null;
  /** habitants persistants : blessure / décès, répliques personnalisées */
  onHit: ((p: Ped, killed: boolean) => void) | null = null;
  talkHook: ((p: Ped) => string | null) | null = null;
  /** foule lointaine : reçoit les piétons qui s'éloignent */
  toCrowd: ((p: Ped) => void) | null = null;
  /** largeur libre [gauche, droite] d'une voie piétonne (fournie par la foule) */
  freeWidth: ((e: Edge) => [number, number]) | null = null;

  /** Facteur d'affluence : heure, météo (partagé avec la foule lointaine). */
  densityFactor(): number {
    const h = this.game.clock.hours;
    const weekend = this.game.clock.dayOfWeek === 0 || this.game.clock.dayOfWeek === 6;
    let f = h < 5 ? 0.18 : h < 7 ? 0.35 : h < 9 ? 0.85 : h < 12 ? 0.9 : h < 14 ? 1 : h < 19 ? 1 : h < 22 ? 0.85 : 0.45;
    if (weekend && h > 10 && h < 24) f *= 1.15;
    const w = this.game.env.weather;
    if (w === 'pluie' || w === 'orage') f *= 0.45;
    if (w === 'canicule' && h > 12 && h < 17) f *= 0.65;
    if (w === 'mistral') f *= 0.85;
    return f;
  }

  /** Place disponible pour un piéton animé de plus (conversion depuis la foule). */
  canAdopt(): boolean {
    if (this.creating >= 3) return false;
    if (this.peds.reduce((n, p) => n + (p.mood === 'sit' || p.work ? 0 : 1), 0) < this.targetCount() + 6) return true;
    // quota atteint : le piéton ordinaire le plus éloigné retourne dans la foule pour laisser la place à un plus proche
    const cam = this.game.camera.position;
    let far: Ped | null = null, fd = 45;
    for (const p of this.peds) {
      if (p.mood !== 'walk' || p.keep || p.resident || p.dest) continue;
      const d = p.pos.distanceTo(cam);
      if (d > fd) { fd = d; far = p; }
    }
    if (!far || !this.toCrowd) return false;
    this.toCrowd(far);
    this.remove(far);
    return true;
  }

  /** Piéton animé créé exactement là où marchait un agent de la foule. */
  async spawnWalker(model: CharacterModel, edge: Edge, s: number, dir: 1 | -1, side: 1 | -1): Promise<void> {
    this.creating++;
    try {
      const char = await Character.create(model, model.includes('suit') || model.includes('formal')); // même modèle que l'agent de foule
      char.ikEnabled = false;
      char.groundAt = null;
      const ped: Ped = {
        char, model, edge, s, dir, side, speed: 1.15 + Math.random() * 0.45, mood: 'walk', timer: 8 + Math.random() * 20, pos: new THREE.Vector3(), heading: 0,
        health: 60, fleeFrom: new THREE.Vector3(), talkLine: 0, aggressive: Math.random() < 0.12, attackCd: 0,
      };
      this.game.scene.add(char.root);
      this.place(ped);
      ped.heading = Math.atan2(tmp.dx * dir, tmp.dz * dir);
      this.peds.push(ped);
    } finally { this.creating--; }
  }

  constructor(private game: Game) {
    this.pedEdges = game.world.graph.edges.filter((e) => e.flags & EdgeFlag.Ped && !(e.flags & EdgeFlag.Tunnel) && e.length > 8);
    bus.on('crime', (c) => this.onCrime(c.x, c.z, c.severity));
  }

  private targetCount(): number {
    const f = this.densityFactor();
    const busy = this.hotspots.some((h) => Math.hypot(h.x - this.game.focus.x, h.z - this.game.focus.z) < 300) ? 1.4 : 1;
    return Math.round(this.game.settings.preset.peds * f * this.density * busy);
  }

  private offset(e: Edge, side: number): number {
    // sur les rues avec trottoirs, on marche sur le trottoir ; sinon au milieu (ruelles, escaliers, sentiers)
    if (e.flags & EdgeFlag.Car && e.width >= 4.5) return side * (e.width / 2 + 1.1);
    if (e.flags & EdgeFlag.Car) return side * Math.max(0.6, e.width / 2 - 0.6);
    return side * 0.3;
  }

  private async create(edge: Edge, s: number, mood: Mood = 'walk'): Promise<void> {
    this.creating++;
    try {
      const model = pick(MODELS);
      const char = this.pool.pop() ?? (await Character.create(model, Math.random() < 0.2));
      char.ikEnabled = false;
      char.groundAt = null;
      const ped: Ped = {
        char, model, edge, s, dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1,
        speed: 1.15 + Math.random() * 0.45, mood, timer: 5 + Math.random() * 20, pos: new THREE.Vector3(), heading: 0,
        health: 60, fleeFrom: new THREE.Vector3(), talkLine: 0, aggressive: Math.random() < 0.12, attackCd: 0,
      };
      if (mood === 'talk') char.setPose('talk');
      this.game.scene.add(char.root);
      this.place(ped);
      if (mood === 'walk') ped.dest = this.destinationFor?.(ped) ?? null;
      this.peds.push(ped);
    } finally { this.creating--; }
  }

  private place(p: Ped): void {
    const g = this.game.world.graph;
    g.sample(p.edge, p.s, tmp);
    const dx = tmp.dx * p.dir, dz = tmp.dz * p.dir;
    p.lane ??= (Math.random() - 0.5) * 1.2; // chacun sa trajectoire sur le trottoir
    const wide = p.edge.flags & EdgeFlag.Car && p.edge.width >= 4.5;
    let off = this.offset(p.edge, p.side * p.dir) + (wide ? p.side * p.dir * p.lane * 0.6 : 0);
    if (!(p.edge.flags & EdgeFlag.Car)) {
      // voie piétonne : réparti sur la largeur libre (quais, places)
      const fw = this.freeWidth?.(p.edge) ?? [0.5, 0.5];
      const u = p.lane / 0.6;
      off = (u >= 0 ? u * fw[0] : u * fw[1]) * p.dir;
    }
    const x = tmp.x - dz * off, z = tmp.z + dx * off;
    const sidewalk = p.edge.flags & EdgeFlag.Car && p.edge.width >= 4.5 ? 0.16 : 0;
    p.pos.set(x, this.game.world.heights.height(x, z) + sidewalk, z);
    const h = Math.atan2(dx, dz);
    let d = h - p.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    p.heading += d * 0.2;
    p.char.root.position.copy(p.pos);
    p.char.root.rotation.y = p.heading;
  }

  private nextEdge(p: Ped): void {
    const g = this.game.world.graph;
    const node = p.dir > 0 ? p.edge.b : p.edge.a;
    const opts = g.incident[node].map((id) => g.edges[id]).filter((e) => e !== p.edge && e.flags & EdgeFlag.Ped && !(e.flags & EdgeFlag.Tunnel));
    if (!opts.length) { p.dir = (p.dir * -1) as 1 | -1; return; }
    let e = pick(opts);
    if (p.dest && Math.random() < 0.8) {
      // routine : on prend la rue qui rapproche le plus de la destination
      let bd = Infinity;
      for (const o of opts) {
        const [x, , z] = g.nodePos(o.a === node ? o.b : o.a);
        const d = Math.hypot(x - p.dest.x, z - p.dest.z);
        if (d < bd) { bd = d; e = o; }
      }
    }
    p.edge = e;
    p.dir = e.a === node ? 1 : -1;
    p.s = p.dir > 0 ? 0 : e.length;
    // traverser parfois (changer de trottoir) aux carrefours
    if (Math.random() < 0.3) p.side = (p.side * -1) as 1 | -1;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    const game = this.game;
    const focus = game.focus;
    const cam = game.camera.position;
    // apparition progressive (une création à la fois : pas d'à-coups)
    const walkers = this.peds.reduce((n, p) => n + (p.mood === 'sit' || p.work ? 0 : 1), 0);
    // avec la foule lointaine, les piétons animés naissent de la foule qui s'approche : apparitions propres réservées aux lieux animés
    if (walkers + this.creating < this.targetCount() && this.creating < 2 && !this.toCrowd) {
      for (let k = 0; k < 8; k++) {
        // tirage local autour du joueur (la ville entière compte des dizaines de milliers d'arcs)
        const pedOk = (ed: Edge) => !!(ed.flags & EdgeFlag.Ped) && !(ed.flags & EdgeFlag.Tunnel) && ed.length > 6;
        let pick = game.world.graph.randomEdgeNear(focus.x, focus.z, 30, 140, pedOk, 2);
        const hs = this.hotspots.find((h) => Math.random() < h.w && Math.hypot(h.x - focus.x, h.z - focus.z) < 260);
        if (hs) {
          const n = game.world.graph.nearestEdge(hs.x + (Math.random() - 0.5) * hs.r * 2, hs.z + (Math.random() - 0.5) * hs.r * 2, pedOk, 80);
          if (n) pick = { edge: n.edge, s: n.s, px: n.px, pz: n.pz };
        }
        if (!pick) continue;
        const e = pick.edge;
        const s = pick.s;
        game.world.graph.sample(e, s, tmp);
        const d = Math.hypot(tmp.x - focus.x, tmp.z - focus.z);
        if (d < 30 || d > 150) continue;
        const r = Math.random();
        void this.create(e, s, r < 0.12 ? 'talk' : r < 0.2 ? 'idle' : 'walk');
        break;
      }
    }
    const player = game.player;
    const pv = player.mount;
    const ppos = player.position;
    for (const p of [...this.peds]) {
      const dist = p.pos.distanceTo(focus);
      if (dist > 190 && p.mood !== 'flee' && !p.keep) { this.remove(p); continue; }
      // piéton ordinaire qui s'éloigne : rendu à la foule lointaine (pas de disparition visible)
      if (this.toCrowd && p.mood === 'walk' && !p.keep && !p.resident && !p.dest && p.pos.distanceTo(game.camera.position) > 58) { this.toCrowd(p); this.remove(p); continue; }
      // niveau de détail de l'animation
      const cd = p.pos.distanceTo(cam);
      p.char.lodSkip = cd > 80 ? 3 : cd > 40 ? 1 : 0;
      p.char.root.visible = cd < 170;
      p.attackCd = Math.max(0, p.attackCd - dt);
      if (p.hitTimer !== undefined && p.hitTimer > 0) { p.hitTimer -= dt; if (p.hitTimer <= 0 && p.mood === 'fight' && p.pos.distanceTo(player.position) < 1.8) player.hurt(7, p.pos); }
      // véhicule du joueur : esquive ou collision
      if (pv && p.mood !== 'dead') {
        const vp = pv.root.position;
        const d = Math.hypot(vp.x - p.pos.x, vp.z - p.pos.z);
        const sp = pv.speed;
        if (d < Math.max(1.6, pv.halfExtents.z * 0.9) && sp > 3 && p.mood !== 'down') {
          const killed = sp > 13;
          this.hit(p, killed ? 100 : sp * 5, vp);
          bus.emit('pedHit', { x: p.pos.x, z: p.pos.z, killed });
          bus.emit('crime', { kind: 'hitPed', x: p.pos.x, z: p.pos.z, severity: killed ? 2 : 1 });
          game.rig.shake = 0.15;
        } else if (d < 9 && sp > 6 && p.mood === 'walk') {
          // saut de côté
          const fx = Math.sin(pv.heading), fz = Math.cos(pv.heading);
          const ahead = (p.pos.x - vp.x) * fx + (p.pos.z - vp.z) * fz;
          if (ahead > 0) { p.side = (p.side * -1) as 1 | -1; if (Math.random() < 0.02) this.say(p, pick(LINES.carNear)); }
        }
      }
      switch (p.mood) {
        case 'walk': {
          p.timer -= dt;
          const rain = game.env.rainAmount > 0.3;
          const sp = p.speed * (rain ? 1.5 : 1);
          p.s += sp * dt * p.dir;
          if (p.s < 0 || p.s > p.edge.length) this.nextEdge(p);
          this.place(p);
          // arrivé à destination : il entre dans la station ou le commerce
          if (p.dest && Math.hypot(p.pos.x - p.dest.x, p.pos.z - p.dest.z) < 7 && p.pos.distanceTo(game.camera.position) > 12) { p.arrived = true; this.remove(p); continue; }
          p.char.update(dt, sp);
          if (p.timer < 0 && !rain) {
            const r = Math.random();
            if (r < 0.25) { p.mood = 'idle'; p.timer = 3 + Math.random() * 6; }
            else p.timer = 8 + Math.random() * 20;
          }
          break;
        }
        case 'idle':
        case 'talk':
          p.timer -= dt;
          p.char.update(dt, 0);
          if (p.work && p.attackCd <= 0) p.attackCd = p.char.play('Fixing_Kneeling') || 3;
          if (p.timer < 0 && p.mood === 'idle') { p.mood = 'walk'; p.timer = 10 + Math.random() * 20; }
          break;
        case 'flee': {
          p.timer -= dt;
          const away = p.pos.clone().sub(p.fleeFrom).setY(0);
          if (away.lengthSq() < 0.01) away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
          away.normalize();
          p.heading = Math.atan2(away.x, away.z);
          const nx = p.pos.x + away.x * 5.2 * dt, nz = p.pos.z + away.z * 5.2 * dt;
          // ne traverse pas les murs : on vérifie au rayon
          const hit = game.phys.isReady ? game.phys.ray(p.pos.x, p.pos.y + 0.8, p.pos.z, away.x, 0, away.z, 1.2) : null;
          if (!hit) p.pos.set(nx, game.world.heights.height(nx, nz), nz);
          else p.fleeFrom.add(new THREE.Vector3(away.z, 0, -away.x).multiplyScalar(3));
          p.char.root.position.copy(p.pos);
          p.char.root.rotation.y = p.heading;
          p.char.update(dt, 5.2);
          if (p.timer < 0) {
            // retour au trottoir le plus proche
            const n = game.world.graph.nearestEdge(p.pos.x, p.pos.z, (e) => !!(e.flags & EdgeFlag.Ped), 60);
            if (n) { p.edge = n.edge; p.s = n.s; p.mood = 'walk'; p.timer = 10; } else this.remove(p);
          }
          break;
        }
        case 'fight': {
          const to = ppos.clone().sub(p.pos).setY(0);
          const d = to.length();
          p.heading = Math.atan2(to.x, to.z);
          p.char.root.rotation.y = p.heading;
          if (pv || d > 25 || player.dead) { p.mood = 'walk'; p.timer = 10; break; }
          if (d > 1.3) {
            to.normalize();
            p.pos.x += to.x * 3.6 * dt; p.pos.z += to.z * 3.6 * dt;
            p.pos.y = game.world.heights.height(p.pos.x, p.pos.z);
            p.char.root.position.copy(p.pos);
            p.char.update(dt, 3.6);
          } else {
            p.char.update(dt, 0);
            if (p.attackCd <= 0) {
              p.attackCd = 1.1 + Math.random() * 0.6;
              p.char.play(Math.random() < 0.5 ? 'Punch_Jab' : 'Punch_Cross', { speed: 1.2 });
              p.hitTimer = 0.26;
            }
          }
          break;
        }
        case 'down':
          p.timer -= dt;
          p.char.update(dt, 0);
          if (p.timer < 0) { p.char.setPose('none'); p.mood = 'flee'; p.timer = 8; p.fleeFrom.copy(ppos); }
          break;
        case 'dead':
          p.timer -= dt;
          p.char.update(dt, 0);
          if (p.timer < 0 && dist > 60) this.remove(p);
          break;
        case 'sit':
          p.char.update(dt, 0);
          break;
      }
    }
  }

  say(p: Ped, text: string): void {
    if (p.pos.distanceTo(this.game.focus) < 30) bus.emit('subtitle', { speaker: p.resident ? p.resident.name : 'Passant', text, ms: Math.max(2800, text.length * 55) });
  }

  /** Coup porté à un piéton (poing, véhicule, tir). */
  hit(p: Ped, dmg: number, from: THREE.Vector3): void {
    if (p.mood === 'dead') return;
    p.health -= dmg;
    this.onHit?.(p, p.health <= 0 && !p.nonLethal);
    if (p.health <= 0 && p.nonLethal) {
      p.mood = 'down';
      p.timer = 1e9;
      p.char.play('Death01', { speed: 1.2, hold: true });
      return;
    }
    if (p.health <= 0) {
      p.mood = 'dead';
      p.timer = 25;
      // ragdoll : impulsion dans la direction du coup (plus forte si véhicule)
      const away = p.pos.clone().sub(from).setY(0);
      if (away.lengthSq() < 1e-4) away.set(Math.sin(p.heading), 0, Math.cos(p.heading));
      away.normalize().multiplyScalar(Math.min(9, 1.5 + dmg * 0.06));
      away.y = Math.min(4, dmg * 0.03);
      if (!Ragdoll.create(p.char, this.game.phys, away)) p.char.setPose('dead');
      return;
    }
    if (p.aggressive && dmg < 30 && !this.game.player.mount) {
      p.mood = 'fight';
      this.say(p, pick(LINES.bumped));
      p.char.play('Hit_Chest', { speed: 1.4 });
    } else {
      p.mood = 'down';
      p.timer = dmg > 20 ? 3.5 : 1.2;
      p.char.play(dmg > 20 ? 'Death01' : 'Hit_Head', { speed: 1.3, hold: dmg > 20 });
      p.fleeFrom.copy(from);
      if (Math.random() < 0.5) this.say(p, pick(LINES.scared));
    }
  }

  private onCrime(x: number, z: number, severity: number): void {
    const c = new THREE.Vector3(x, 0, z);
    let w = 0;
    for (const p of this.peds) {
      if (p.mood === 'dead' || p.mood === 'fight') continue;
      const d = Math.hypot(p.pos.x - x, p.pos.z - z);
      if (d < 25 + severity * 15) {
        w++;
        if (p.mood !== 'down') { p.mood = 'flee'; p.timer = 8 + Math.random() * 6; p.fleeFrom.copy(c); p.char.setPose('none'); }
      }
    }
    this.witnesses = w;
  }

  /** Piéton le plus proche (interaction, coups). */
  nearest(pos: THREE.Vector3, max: number, filter?: (p: Ped) => boolean): Ped | null {
    let best: Ped | null = null, bd = max;
    for (const p of this.peds) {
      if (filter && !filter(p)) continue;
      const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) + Math.max(0, Math.abs(p.pos.y - pos.y) - 2);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** Conversation avec un passant (touche E). */
  talk(p: Ped): void {
    const w = this.game.env.weather;
    const pool = w === 'pluie' || w === 'orage' ? LINES.rain : w === 'mistral' ? LINES.mistral : w === 'canicule' ? LINES.heat : LINES.greet;
    p.mood = 'talk';
    p.timer = 4;
    p.char.setPose('talk');
    const to = this.game.player.position.sub(p.pos);
    p.heading = Math.atan2(to.x, to.z);
    p.char.root.rotation.y = p.heading;
    const custom = this.talkHook?.(p);
    this.say(p, custom ?? pick(pool));
    p.timer = custom ? 7 : 4;
    setTimeout(() => { if (p.mood === 'talk') { p.char.setPose('none'); p.mood = 'walk'; } }, custom ? 7000 : 4000);
  }

  /** Fait apparaître un piéton qui fuit (conducteur éjecté lors d'un vol). */
  async spawnFleeing(pos: THREE.Vector3, from: THREE.Vector3): Promise<void> {
    const n = this.game.world.graph.nearestEdge(pos.x, pos.z, (e) => !!(e.flags & EdgeFlag.Ped), 80);
    if (!n) return;
    await this.create(n.edge, n.s, 'flee');
    const p = this.peds[this.peds.length - 1];
    p.pos.copy(pos);
    p.mood = 'flee'; p.timer = 10; p.fleeFrom.copy(from);
    this.say(p, pick(LINES.scared));
  }

  /** Crée un piéton d'un modèle donné à une position (habitants persistants). */
  async spawnAs(model: CharacterModel, pos: THREE.Vector3, mood: Mood): Promise<Ped | null> {
    try {
      const char = await Character.create(model, model.includes('suit') || model.includes('formal'));
      const p = this.adopt(char, model, pos, 0, mood);
      if (mood === 'walk') { p.timer = 10 + Math.random() * 20; p.speed = 1.15 + Math.random() * 0.45; p.dir = Math.random() < 0.5 ? 1 : -1; }
      return p;
    } catch { return null; }
  }

  /** Intègre un personnage créé ailleurs (routines : terrasses, plages, chantiers). */
  adopt(char: Character, model: CharacterModel, pos: THREE.Vector3, heading: number, mood: Mood): Ped {
    char.ikEnabled = false;
    char.groundAt = null;
    const n = this.game.world.graph.nearestEdge(pos.x, pos.z, (e) => !!(e.flags & EdgeFlag.Ped), 200);
    const ped: Ped = {
      char, model, edge: n ? n.edge : this.pedEdges[0], s: n ? n.s : 0, dir: 1, side: 1, speed: 1.2, mood, timer: 1e9, pos: pos.clone(), heading,
      health: 60, fleeFrom: new THREE.Vector3(), talkLine: 0, aggressive: false, attackCd: 0,
    };
    char.root.position.copy(pos);
    char.root.rotation.y = heading;
    this.game.scene.add(char.root);
    this.peds.push(ped);
    return ped;
  }

  remove(p: Ped): void {
    p.resident = undefined;
    p.char.ragdoll?.release();
    p.work = false;
    p.dest = null;
    p.char.root.removeFromParent();
    p.char.setPose('none');
    p.char.stopOneShot();
    if (this.pool.length < 10) this.pool.push(p.char); else p.char.dispose();
    this.peds = this.peds.filter((x) => x !== p);
  }

  clear(): void { for (const p of [...this.peds]) this.remove(p); }
}
