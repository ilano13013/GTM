// Métro M1/M2 : choix de la destination sur la ligne réelle (GTFS), attente du prochain départ, trajet en rame
// (intérieur souterrain approximatif, sans reproduction d'installations techniques réelles), annonces vocales.
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { FARE, type Transit, type PatternRT } from './Transit';
import type { Game } from './Game';
import type { PlayerSystem } from './PlayerSystem';
import type { AudioSystem } from '../audio/AudioSystem';

type Station = { name: string; x: number; z: number; ids: string[]; lines: string[] };

export class MetroRide {
  panel: HTMLDivElement;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
  private tunnelLights: THREE.Mesh[] = [];
  active = false;
  private t = 0;
  private hops: { name: string; dur: number }[] = [];
  private hop = 0;
  private hopT = 0;
  private dest: Station | null = null;
  private display: THREE.CanvasTexture;
  private displayCtx: CanvasRenderingContext2D;
  private line: PatternRT | null = null;

  constructor(private game: Game, private transit: Transit, private ps: PlayerSystem, private audio: AudioSystem, parent: HTMLElement) {
    this.panel = document.createElement('div');
    this.panel.className = 'metro-panel hidden';
    parent.appendChild(this.panel);
    transit.onMetro = (st) => this.openPanel(st);
    // rame : intérieur générique
    const s = this.scene;
    s.background = new THREE.Color(0x050608);
    s.add(new THREE.AmbientLight(0xffffff, 0.35));
    const lamp = new THREE.PointLight(0xe8f4ff, 25, 30, 1.2); lamp.position.set(0, 2.2, 0); s.add(lamp);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.4, 18), new THREE.MeshStandardMaterial({ color: 0xd9dde0, side: THREE.BackSide, roughness: 0.5 }));
    body.position.y = 1.2; s.add(body);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 18), new THREE.MeshStandardMaterial({ color: 0x40464c }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.01; s.add(floor);
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1f6fb2, roughness: 0.8 });
    for (let z = -7; z <= 7; z += 2.2) for (const x of [-1.05, 1.05]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.9), seatMat); seat.position.set(x, 0.45, z); s.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.9), seatMat); back.position.set(x * 1.18, 0.75, z); s.add(back);
    }
    for (const x of [-0.6, 0.6]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 18), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.2 }));
      bar.rotation.x = Math.PI / 2; bar.position.set(x, 2.0, 0); s.add(bar);
    }
    // fenêtres sur le tunnel
    const winMat = new THREE.MeshBasicMaterial({ color: 0x0a0c10 });
    for (let z = -7; z <= 7; z += 3.5) for (const x of [-1.34, 1.34]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.7), winMat); w.position.set(x, 1.4, z); w.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(w);
    }
    // lumières de tunnel qui défilent derrière les vitres
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
    for (let k = 0; k < 16; k++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.6), lightMat);
      m.position.set(k % 2 ? -1.6 : 1.6, 1.6, -9 + (k / 16) * 18);
      s.add(m);
      this.tunnelLights.push(m);
    }
    // écran « prochaine station »
    const c = document.createElement('canvas'); c.width = 512; c.height = 64;
    this.displayCtx = c.getContext('2d')!;
    this.display = new THREE.CanvasTexture(c);
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.2), new THREE.MeshBasicMaterial({ map: this.display }));
    disp.position.set(0, 2.15, -8.9); s.add(disp);
    this.cam.position.set(0.4, 1.55, 3);
    this.cam.lookAt(0, 1.5, -8);
  }

  private openPanel(st: Station): void {
    const g = this.game;
    const opts = this.transit.metroOptions(st);
    g.input.releaseLock();
    g.input.enabled = false;
    const fmt = (t: number) => { const m = Math.max(0, Math.round((t - g.clock.seconds) / 60)); return m === 0 ? 'à quai' : `dans ${m} min`; };
    const rows = opts.map((o, i) => {
      const stops = o.pat.p.stops.slice(o.fromIdx + 1).map((sid) => this.transit.stop(sid));
      const btns = stops.map((s, k) => `<button data-o="${i}" data-k="${k}" ${s.inZone ? '' : 'disabled title="Hors de la zone jouable (phase 1)"'}>${s.name}</button>`).join('');
      return `<div class="mp-line"><h3><b style="background:${o.pat.route.color}">${o.pat.route.short}</b> direction ${o.pat.p.headsign} · prochain départ ${fmt(o.nextDep)}</h3><div class="mp-stops">${btns}</div></div>`;
    }).join('');
    this.panel.innerHTML = `<div class="mp-box"><h2>Station ${st.name}</h2><p>Horaires réels RTM (GTFS, jour : ${g.clock.dayType}). Titre : ${FARE.toFixed(2).replace('.', ',')} € (prix fictif). Les stations grisées sont hors de la zone jouable actuelle.</p>${rows || '<p>Plus de métro à cette heure. Revenez au premier départ.</p>'}<button class="mp-close">Ressortir</button></div>`;
    this.panel.classList.remove('hidden');
    this.panel.querySelector('.mp-close')!.addEventListener('click', () => this.closePanel());
    this.panel.querySelectorAll<HTMLButtonElement>('button[data-o]').forEach((b) => b.addEventListener('click', () => {
      const o = opts[Number(b.dataset.o)];
      const k = Number(b.dataset.k);
      this.start(o.pat, o.fromIdx, o.fromIdx + 1 + k, o.nextDep);
    }));
  }

  private closePanel(): void {
    this.panel.classList.add('hidden');
    this.game.input.enabled = true;
  }

  private start(pat: PatternRT, from: number, to: number, dep: number): void {
    const g = this.game;
    if (!g.economy.pay(FARE, `Titre de transport ${pat.route.short}`)) { bus.emit('notify', { text: 'Fonds insuffisants.', kind: 'warn' }); return; }
    this.closePanel();
    this.line = pat;
    const tr = g.world.transit;
    // attente jusqu'au départ : le temps de jeu avance vite (quai)
    const wait = Math.max(0, dep - g.clock.seconds);
    // attente sur le quai : le temps de jeu avance jusqu'au départ réel (durée réelle bornée)
    this.platformWait = Math.max(4, Math.min(18, (wait / 60) / g.clock.scale));
    this.platformGameSec = wait;
    this.hops = [];
    for (let k = from + 1; k <= to; k++) {
      const gameSec = pat.p.offsets[k] - pat.p.offsets[k - 1];
      this.hops.push({ name: tr.stops[pat.p.stops[k]].name, dur: Math.max(5, (gameSec / 60) / g.clock.scale) });
    }
    const last = tr.stops[pat.p.stops[to]];
    this.dest = this.transit.metroStations.find((m) => m.name === last.name) ?? { name: last.name, x: last.x, z: last.z, ids: [], lines: [] };
    this.hop = 0; this.hopT = 0; this.t = 0;
    this.active = true;
    this.ps.riding = true;
    g.player.setEnabled(false);
    this.phase = 'platform';
    this.platformT = 0;
    this.buildPlatform(pat.route.color, this.game.world.transit.stops[pat.p.stops[from]].name, pat.p.headsign);
    g.overrideRender = (dt) => this.render(dt);
    bus.emit('subtitle', { speaker: 'Annonce', text: `Quai direction ${pat.p.headsign}. Prochaine rame dans ${Math.max(1, Math.round(wait / 60))} min.`, ms: 4000 });
  }

  private announce(first = false): void {
    const h = this.hops[this.hop];
    if (!h) return;
    const txt = first ? `Ligne ${this.line?.route.short}, direction ${this.line?.p.headsign}. Prochaine station : ${h.name}.` : `Prochaine station : ${h.name}.`;
    bus.emit('subtitle', { speaker: 'Annonce', text: txt, ms: 3500 });
    this.audio.speak(txt);
    const c = this.displayCtx;
    c.fillStyle = '#000'; c.fillRect(0, 0, 512, 64);
    c.fillStyle = '#ffb000'; c.font = 'bold 34px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(`▶ ${h.name}`, 256, 34);
    this.display.needsUpdate = true;
  }

  private phase: 'platform' | 'ride' = 'ride';
  private platformWait = 5;
  private platformGameSec = 0;
  private platformT = 0;
  private platScene: THREE.Scene | null = null;
  private platCam = new THREE.PerspectiveCamera(65, 1, 0.05, 300);
  private platTrain: THREE.Group | null = null;
  private platBoard: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } | null = null;

  /** Quai générique (approximation : les quais réels ne sont pas documentés dans les données publiques). */
  private buildPlatform(color: string, name: string, headsign: string): void {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x07090b);
    s.add(new THREE.AmbientLight(0xffffff, 0.45));
    for (let z = -40; z <= 40; z += 16) { const l = new THREE.PointLight(0xfff1d8, 18, 26, 1.3); l.position.set(-1, 4.2, z); s.add(l); }
    const tile = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.9 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 100), new THREE.MeshStandardMaterial({ color: 0x8c8a86, roughness: 0.8 }));
    floor.position.set(-3, -0.5, 0); s.add(floor);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 100), new THREE.MeshStandardMaterial({ color: 0xf2c200 }));
    edge.position.set(-0.3, 0.01, 0); s.add(edge);
    const pit = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 100), dark); pit.position.set(2.5, -1.3, 0); s.add(pit);
    for (const x of [1.8, 3.2]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 100), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 0.9, roughness: 0.3 })); r.position.set(x, -1.15, 0); s.add(r); }
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 100, 32, 1, true, -Math.PI / 2, Math.PI), tile);
    vault.rotation.x = Math.PI / 2; vault.rotation.y = Math.PI; vault.position.set(0, -1, 0);
    (vault.material as THREE.MeshStandardMaterial).side = THREE.BackSide; s.add(vault);
    // panneau du nom de station (graphisme générique)
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const x = c.getContext('2d')!;
    x.fillStyle = '#10161c'; x.fillRect(0, 0, 512, 96); x.fillStyle = color; x.fillRect(0, 0, 18, 96);
    x.fillStyle = '#fff'; x.font = 'bold 44px Arial'; x.textBaseline = 'middle'; x.fillText(name, 36, 50);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const z of [-24, 0, 24]) { const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.75), new THREE.MeshBasicMaterial({ map: tex })); sign.position.set(6.2, 2.6, z); sign.rotation.y = -Math.PI / 2; s.add(sign); }
    // afficheur des prochains passages
    const bc = document.createElement('canvas'); bc.width = 512; bc.height = 128;
    const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: btex }));
    board.position.set(-2.5, 3.2, -6); board.rotation.y = Math.PI * 0.15; s.add(board);
    this.platBoard = { ctx: bc.getContext('2d')!, tex: btex };
    void headsign;
    // rame (générique)
    const train = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3, 60), new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.35, metalness: 0.4 }));
    body.position.y = 0.5; train.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.35, 60), new THREE.MeshStandardMaterial({ color })); band.position.y = -0.4; train.add(band);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.74, 1, 58), new THREE.MeshStandardMaterial({ color: 0x0d1418, roughness: 0.05, metalness: 0.6, emissive: 0x334455, emissiveIntensity: 0.6 }));
    win.position.y = 1.0; train.add(win);
    train.position.set(2.5, 0, -140);
    s.add(train);
    this.platTrain = train;
    this.platScene = s;
    this.platCam.position.set(-3.5, 1.65, 9);
    this.platCam.lookAt(0.5, 1.4, -20);
  }

  private renderPlatform(dt: number): void {
    const g = this.game;
    this.platformT += dt;
    // le temps de jeu avance pendant l'attente jusqu'à l'heure de départ réelle
    g.clock.minutes += (this.platformGameSec / 60) * (dt / this.platformWait);
    if (g.clock.minutes >= 1440) { g.clock.minutes -= 1440; g.clock.day++; }
    const remain = Math.max(0, this.platformWait - this.platformT);
    const b = this.platBoard!;
    b.ctx.fillStyle = '#000'; b.ctx.fillRect(0, 0, 512, 128);
    b.ctx.fillStyle = '#ffb000'; b.ctx.font = 'bold 34px Arial';
    b.ctx.fillText(`${this.line?.route.short} → ${this.line?.p.headsign}`.slice(0, 26), 16, 48);
    const mins = Math.ceil(((remain / this.platformWait) * this.platformGameSec) / 60);
    b.ctx.fillText(remain > 0.5 ? `${mins} min` : 'À quai', 16, 102);
    b.tex.needsUpdate = true;
    // arrivée de la rame : freinage sur les 4 dernières secondes
    const tr = this.platTrain!;
    const arrive = Math.max(0, Math.min(1, 1 - (remain - 0) / 4));
    tr.position.z = -140 + (1 - Math.pow(1 - arrive, 2.2)) * 140;
    this.platCam.aspect = window.innerWidth / window.innerHeight;
    this.platCam.updateProjectionMatrix();
    g.renderer.render(this.platScene!, this.platCam);
    if (this.platformT > this.platformWait + 2.5) {
      this.phase = 'ride';
      this.announce(true);
      this.platScene = null;
    }
  }

  private render(dt: number): void {
    const g = this.game;
    if (this.phase === 'platform') { this.renderPlatform(dt); return; }
    this.t += dt;
    this.hopT += dt;
    const h = this.hops[this.hop];
    const progress = this.hopT / h.dur;
    const speed = Math.sin(Math.min(1, progress) * Math.PI) * 22; // accélération / freinage
    for (const m of this.tunnelLights) {
      m.position.z += speed * dt;
      if (m.position.z > 9) m.position.z -= 18;
    }
    this.cam.position.x = 0.4 + Math.sin(this.t * 7) * 0.01 * (speed / 22);
    this.cam.aspect = window.innerWidth / window.innerHeight;
    this.cam.updateProjectionMatrix();
    g.clock.update(dt);
    if (this.hopT >= h.dur) {
      this.hop++; this.hopT = 0;
      if (this.hop >= this.hops.length) { this.finish(); return; }
      this.announce();
    }
    g.renderer.render(this.scene, this.cam);
  }

  private finish(): void {
    const g = this.game;
    this.active = false;
    this.ps.riding = false;
    g.overrideRender = null;
    const d = this.dest!;
    const p = new THREE.Vector3(d.x + 3, 0, d.z);
    p.y = g.world.heights.height(p.x, p.z);
    g.player.setEnabled(true);
    g.player.teleport(p, 0);
    bus.emit('notify', { text: `Vous sortez à la station ${d.name}.`, kind: 'info' });
  }
}
