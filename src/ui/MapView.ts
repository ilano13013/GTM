// Minicarte (rotative, centrée sur le joueur) et carte plein écran (déplacement, zoom, noms de rues,
// quartiers, transports, points d'intérêt, destination GPS au clic). Fond rendu depuis les données IGN.
import * as THREE from 'three';
import type { Game } from '../game/Game';
import type { Navigation } from '../game/Navigation';
import type { Police } from '../game/Police';
import type { Transit } from '../game/Transit';
import { EdgeFlag } from '../world/types';

export interface Blip { x: number; z: number; color: string; icon?: string; label?: string; size?: number; pulse?: boolean }

export class MapView {
  mini: HTMLCanvasElement;
  big: HTMLCanvasElement;
  bigWrap: HTMLDivElement;
  private mctx: CanvasRenderingContext2D;
  private bctx: CanvasRenderingContext2D;
  blips: Blip[] = [];
  bigOpen = false;
  private view = { x: 0, z: 0, scale: 0.35 };
  private drag: { x: number; y: number; vx: number; vz: number } | null = null;
  private named: { name: string; x: number; z: number; ang: number; len: number }[] = [];
  onWaypoint: ((x: number, z: number) => void) | null = null;
  showTransit = true;

  constructor(private game: Game, private nav: Navigation, private police: Police, private transit: Transit, root: HTMLElement) {
    this.mini = document.createElement('canvas');
    this.mini.className = 'minimap';
    this.mini.width = this.mini.height = 440;
    root.appendChild(this.mini);
    this.mctx = this.mini.getContext('2d')!;
    this.bigWrap = document.createElement('div');
    this.bigWrap.className = 'bigmap hidden';
    this.bigWrap.innerHTML = `<div class="bm-head"><b>Carte de Marseille</b><span>Clic : définir une destination GPS · molette : zoom · glisser : déplacer · M / Échap : fermer</span></div>
      <div class="bm-legend"><i style="background:#f2b632"></i>Vous <i style="background:#e04a3a"></i>Mission <i style="background:#2f7de1"></i>Métro <i style="background:#f28c00"></i>Tram <i style="background:#55c271"></i>Borne <i style="background:#c95bff"></i>Destination</div>
      <div class="bm-attrib">${game.world.meta.attribution} · Réseau : GTFS RTM</div>`;
    this.big = document.createElement('canvas');
    this.bigWrap.prepend(this.big);
    root.appendChild(this.bigWrap);
    this.bctx = this.big.getContext('2d')!;
    // noms de rues : un libellé par tronçon nommé assez long
    const g = game.world.graph;
    const seen = new Map<string, number>();
    for (const e of g.edges) {
      if (e.name < 0 || e.length < 45 || e.flags & EdgeFlag.Tunnel) continue;
      const n = g.names[e.name];
      const mid = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
      g.sample(e, e.length / 2, mid);
      const key = n;
      const cnt = seen.get(key) ?? 0;
      if (cnt > 3) continue;
      seen.set(key, cnt + 1);
      let ang = Math.atan2(mid.dz, mid.dx);
      if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      this.named.push({ name: n, x: mid.x, z: mid.z, ang, len: e.length });
    }
    this.named.sort((a, b) => b.len - a.len);
    this.big.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
    this.big.addEventListener('mousedown', (e) => { this.drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vz: this.view.z }; });
    window.addEventListener('mousemove', (e) => {
      if (!this.drag) return;
      this.view.x = this.drag.vx - (e.clientX - this.drag.x) / this.view.scale;
      this.view.z = this.drag.vz - (e.clientY - this.drag.y) / this.view.scale;
    });
    window.addEventListener('mouseup', (e) => {
      if (this.drag && Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) < 4 && this.bigOpen) {
        const r = this.big.getBoundingClientRect();
        const wx = this.view.x + (e.clientX - r.left - this.big.width / 2) / this.view.scale;
        const wz = this.view.z + (e.clientY - r.top - this.big.height / 2) / this.view.scale;
        this.onWaypoint?.(wx, wz);
      }
      this.drag = null;
    });
  }

  private zoomAt(px: number, py: number, f: number): void {
    const wx = this.view.x + (px - this.big.width / 2) / this.view.scale;
    const wz = this.view.z + (py - this.big.height / 2) / this.view.scale;
    this.view.scale = Math.max(0.03, Math.min(6, this.view.scale * f));
    this.view.x = wx - (px - this.big.width / 2) / this.view.scale;
    this.view.z = wz - (py - this.big.height / 2) / this.view.scale;
  }

  toggleBig(open?: boolean): void {
    this.bigOpen = open ?? !this.bigOpen;
    this.bigWrap.classList.toggle('hidden', !this.bigOpen);
    if (this.bigOpen) {
      const f = this.game.focus;
      this.view.x = f.x; this.view.z = f.z;
      this.big.width = window.innerWidth; this.big.height = window.innerHeight;
      this.game.input.releaseLock();
    }
  }

  /** Repère de dessin de la carte : mètres depuis l'angle nord-ouest de la zone. */
  private worldToMap(x: number, z: number): [number, number] {
    const m = this.game.world.mapMeta;
    return [x - m.minX, z - m.minZ];
  }

  /**
   * Dessine le fond de carte (repère courant en mètres, origine décalée de (ox, oz)) autour d'un point.
   * Tuiles détaillées au zoom rapproché, vue d'ensemble au zoom éloigné.
   */
  private drawBase(c: CanvasRenderingContext2D, ox: number, oz: number, cx: number, cz: number, radius: number, pxPerM: number): void {
    const m = this.game.world.mapMeta;
    if (pxPerM < 0.12) {
      const img = this.game.world.mapImage;
      c.drawImage(img, -ox, -oz, img.width / m.overviewPxPerM, img.height / m.overviewPxPerM);
      return;
    }
    const TM = m.tilePx / m.tilePxPerM;
    const t0x = Math.floor((cx - radius) / TM), t1x = Math.floor((cx + radius) / TM);
    const t0z = Math.floor((cz - radius) / TM), t1z = Math.floor((cz + radius) / TM);
    for (let tx = t0x; tx <= t1x; tx++) for (let tz = t0z; tz <= t1z; tz++) {
      const img = this.game.world.mapTile(tx, tz);
      if (img) c.drawImage(img, tx * TM - ox, tz * TM - oz, TM + 0.5, TM + 0.5);
      else {
        // tuile en cours de chargement : vue d'ensemble en attendant
        const ov = this.game.world.mapImage;
        const k = 1 / m.overviewPxPerM;
        c.drawImage(ov, tx * TM * m.overviewPxPerM, tz * TM * m.overviewPxPerM, TM * m.overviewPxPerM, TM * m.overviewPxPerM, tx * TM - ox, tz * TM - oz, TM, TM);
        void k;
      }
    }
  }

  draw(): void {
    this.drawMini();
    if (this.bigOpen) this.drawBig();
  }

  private drawMini(): void {
    const c = this.mctx;
    const W = this.mini.width;
    const g = this.game;
    const f = g.focus;
    const yaw = g.rig.yaw;
    const speed = g.player.vehicle?.speed ?? 0;
    const scale = 1.25 - Math.min(0.6, speed / 40); // px d'écran par mètre : zoom arrière en voiture
    c.save();
    c.clearRect(0, 0, W, W);
    c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#1c4560'; c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2);
    c.rotate(yaw);
    c.scale(scale, scale);
    const [mx, mz] = this.worldToMap(f.x, f.z);
    this.drawBase(c, mx, mz, mx, mz, (W / 2) / scale * 1.42, scale);
    // itinéraire GPS
    const toLocal = (x: number, z: number): [number, number] => { const [a, b] = this.worldToMap(x, z); return [a - mx, b - mz]; };
    if (this.nav.route) {
      c.strokeStyle = '#c95bff'; c.lineWidth = 7 / scale; c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      const p = this.nav.route.points;
      for (let k = 0; k < p.length; k += 2) { const [a, b] = toLocal(p[k], p[k + 1]); k ? c.lineTo(a, b) : c.moveTo(a, b); }
      c.stroke();
    }
    // zone de recherche
    if (this.police.level > 0) {
      const [a, b] = toLocal(this.police.lastSeen.x, this.police.lastSeen.z);
      c.fillStyle = `rgba(80,140,255,${0.12 + 0.08 * Math.sin(g.time * 6)})`;
      c.beginPath(); c.arc(a, b, this.police.searchRadius, 0, Math.PI * 2); c.fill();
      for (const u of this.police.units) {
        const [ux, uz] = toLocal(u.car.pos.x, u.car.pos.z);
        c.fillStyle = Math.floor(g.time * 4) % 2 ? '#e04a3a' : '#2f6de1';
        c.beginPath(); c.arc(ux, uz, 9 / scale, 0, Math.PI * 2); c.fill();
      }
    }
    // transports
    for (const r of this.transit.running.values()) {
      const [a, b] = toLocal(r.pos.x, r.pos.z);
      c.fillStyle = r.pat.route.color;
      c.fillRect(a - 6 / scale, b - 6 / scale, 12 / scale, 12 / scale);
    }
    // repères
    for (const bl of this.blips) {
      let [a, b] = toLocal(bl.x, bl.z);
      const R = (W / 2 - 16) / scale;
      const d = Math.hypot(a, b);
      if (d > R) { a *= R / d; b *= R / d; } // sur le bord
      c.save(); c.translate(a, b); c.rotate(-(yaw)); c.scale(1 / scale, 1 / scale);
      const s = (bl.size ?? 10) * (bl.pulse ? 1 + 0.2 * Math.sin(g.time * 6) : 1);
      c.fillStyle = bl.color; c.strokeStyle = '#000'; c.lineWidth = 3;
      c.beginPath(); c.arc(0, 0, s, 0, Math.PI * 2); c.fill(); c.stroke();
      if (bl.icon) { c.fillStyle = '#fff'; c.font = `bold ${s * 1.2}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(bl.icon, 0, 1); }
      c.restore();
    }
    c.restore();
    // joueur
    c.save();
    c.translate(W / 2, W / 2);
    const ph = g.player.vehicle ? g.player.vehicle.heading : g.player.heading;
    c.rotate(-(ph - (yaw)) + Math.PI);
    c.fillStyle = '#f2b632'; c.strokeStyle = '#000'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, -18); c.lineTo(12, 14); c.lineTo(0, 7); c.lineTo(-12, 14); c.closePath(); c.fill(); c.stroke();
    c.restore();
    // nord
    c.save();
    c.translate(W / 2, W / 2);
    c.rotate(yaw);
    c.translate(0, -(W / 2 - 22));
    c.rotate(-(yaw));
    c.fillStyle = '#fff'; c.font = 'bold 26px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('N', 0, 0);
    c.restore();
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 8;
    c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.stroke();
  }

  private drawBig(): void {
    const c = this.bctx;
    const W = this.big.width, H = this.big.height;
    const g = this.game;
    const s = this.view.scale;
    c.fillStyle = '#1c4560'; c.fillRect(0, 0, W, H);
    const [mx, mz] = this.worldToMap(this.view.x, this.view.z);
    c.save();
    c.translate(W / 2, H / 2);
    c.scale(s, s);
    c.imageSmoothingEnabled = s < 2;
    this.drawBase(c, mx, mz, mx, mz, Math.hypot(W, H) / 2 / s, s);
    c.restore();
    const P = (x: number, z: number): [number, number] => [W / 2 + (x - this.view.x) * s, H / 2 + (z - this.view.z) * s];
    // itinéraire
    if (this.nav.route) {
      c.strokeStyle = '#c95bff'; c.lineWidth = 5; c.lineJoin = 'round';
      c.beginPath();
      const p = this.nav.route.points;
      for (let k = 0; k < p.length; k += 2) { const [a, b] = P(p[k], p[k + 1]); k ? c.lineTo(a, b) : c.moveTo(a, b); }
      c.stroke();
    }
    // noms de rues (selon le zoom)
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (s > 0.55) {
      c.font = `${Math.min(15, 9 + s * 3)}px "Segoe UI", Arial`;
      const placed: [number, number][] = [];
      const lim = s > 1.5 ? 900 : s > 0.9 ? 400 : 160;
      let n = 0;
      for (const r of this.named) {
        if (n > lim) break;
        const [a, b] = P(r.x, r.z);
        if (a < -50 || b < -20 || a > W + 50 || b > H + 20) continue;
        if (placed.some(([x, y]) => Math.abs(x - a) < 110 && Math.abs(y - b) < 18)) continue;
        if (r.len * s < c.measureText(r.name).width * 0.7) continue;
        placed.push([a, b]); n++;
        c.save(); c.translate(a, b); c.rotate(r.ang);
        c.lineWidth = 3; c.strokeStyle = 'rgba(20,24,30,0.85)'; c.strokeText(r.name, 0, 0);
        c.fillStyle = '#f3efe6'; c.fillText(r.name, 0, 0);
        c.restore();
      }
    }
    // quartiers
    c.font = `bold ${s > 0.8 ? 16 : 13}px "Segoe UI", Arial`;
    for (const d of g.world.meta.districts) {
      const [a, b] = P(d.x, d.z);
      if (a < 0 || b < 0 || a > W || b > H) continue;
      c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.strokeText(d.name.toUpperCase(), a, b);
      c.fillStyle = 'rgba(242,182,50,0.95)'; c.fillText(d.name.toUpperCase(), a, b);
    }
    // monuments
    c.font = 'bold 13px "Segoe UI", Arial';
    for (const l of g.world.meta.landmarks) {
      const [a, b] = P(l.x, l.z);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(a, b, 5, 0, Math.PI * 2); c.fill();
      c.lineWidth = 3; c.strokeStyle = '#000'; c.strokeText(l.name, a, b - 14); c.fillStyle = '#fff'; c.fillText(l.name, a, b - 14);
    }
    // transports et bornes
    if (this.showTransit) {
      for (const st of this.transit.metroStations) {
        const [a, b] = P(st.x, st.z);
        c.fillStyle = '#2f7de1'; c.fillRect(a - 8, b - 8, 16, 16);
        c.fillStyle = '#fff'; c.font = 'bold 12px Arial'; c.fillText('M', a, b + 1);
        if (s > 0.5) { c.font = '12px Arial'; c.lineWidth = 3; c.strokeText(st.name, a, b + 18); c.fillText(st.name, a, b + 18); }
      }
      for (const sv of g.world.meta.services) {
        if (sv.k !== 'charge' || s < 0.7) continue;
        const [a, b] = P(sv.x, sv.z);
        c.fillStyle = '#55c271'; c.beginPath(); c.arc(a, b, 4, 0, Math.PI * 2); c.fill();
      }
      for (const r of this.transit.running.values()) {
        const [a, b] = P(r.pos.x, r.pos.z);
        c.fillStyle = r.pat.route.color; c.fillRect(a - 5, b - 5, 10, 10);
      }
    }
    for (const bl of this.blips) {
      const [a, b] = P(bl.x, bl.z);
      c.fillStyle = bl.color; c.strokeStyle = '#000'; c.lineWidth = 2;
      c.beginPath(); c.arc(a, b, (bl.size ?? 10) * 0.8, 0, Math.PI * 2); c.fill(); c.stroke();
      if (bl.label) { c.font = 'bold 13px Arial'; c.lineWidth = 3; c.strokeText(bl.label, a, b - 16); c.fillStyle = '#fff'; c.fillText(bl.label, a, b - 16); }
    }
    if (this.nav.target) {
      const [a, b] = P(this.nav.target.x, this.nav.target.z);
      c.fillStyle = '#c95bff'; c.beginPath(); c.moveTo(a, b); c.arc(a, b - 18, 9, Math.PI * 0.8, Math.PI * 2.2); c.closePath(); c.fill();
    }
    // joueur
    const f = g.focus;
    const [px, pz] = P(f.x, f.z);
    c.save(); c.translate(px, pz);
    c.rotate(-(g.player.vehicle ? g.player.vehicle.heading : g.player.heading) + Math.PI);
    c.fillStyle = '#f2b632'; c.strokeStyle = '#000'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 10); c.lineTo(0, 5); c.lineTo(-8, 10); c.closePath(); c.fill(); c.stroke();
    c.restore();
  }

  centerOn(v: THREE.Vector3): void { this.view.x = v.x; this.view.z = v.z; }
}
