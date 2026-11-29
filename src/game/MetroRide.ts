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
    g.clock.minutes += wait / 60;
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
    g.overrideRender = (dt) => this.render(dt);
    this.announce(true);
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

  private render(dt: number): void {
    const g = this.game;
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
