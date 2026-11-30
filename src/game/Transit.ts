// Transports en commun RTM d'après le GTFS officiel : bus, trams et ferry-boat circulent selon les horaires réels
// du jour de référence ; métro M1/M2 utilisable depuis les entrées de station (trajet en rame, annonces).
// Les véhicules sont des modèles originaux génériques (pas de livrée officielle reproduite).
import * as THREE from 'three';
import { bus } from '../core/EventBus';
import type { TransitPattern, TransitRoute, TransitStop } from '../world/types';
import type { Game, GameSystem } from './Game';
import type { PlayerSystem } from './PlayerSystem';

export interface PatternRT {
  p: TransitPattern;
  route: TransitRoute;
  shape: Float32Array; // x, z
  cum: Float32Array;
  stopS: number[];
  length: number;
}

interface Running {
  key: string;
  pat: PatternRT;
  dep: number;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  heading: number;
  atStop: number; // index de l'arrêt où le véhicule est à quai, sinon -1
  nextStop: number;
}

export const FARE = 1.7;

function canvasLabel(text: string, sub: string, bg: string, fg: string, w = 256, h = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h);
  g.fillStyle = bg; g.fillRect(4, 6, 60, h - 12);
  g.fillStyle = fg; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 34, h / 2);
  g.fillStyle = '#ffb000'; g.font = 'bold 20px Arial'; g.textAlign = 'left';
  g.fillText(sub.slice(0, 16), 74, h / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeBus(route: TransitRoute, headsign: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.9, 12), new THREE.MeshStandardMaterial({ color: 0xeceff1, roughness: 0.35, metalness: 0.3 }));
  body.position.y = 1.75;
  const glass = new THREE.MeshStandardMaterial({ color: 0x14202a, roughness: 0.08, metalness: 0.7 });
  const win = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 11.2), glass); win.position.set(0, 2.25, 0.1);
  const front = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 0.05), glass); front.position.set(0, 2.0, 6.01);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.35, 11.9), new THREE.MeshStandardMaterial({ color: route.color }));
  stripe.position.set(0, 1.2, 0);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.42), new THREE.MeshBasicMaterial({ map: canvasLabel(route.short, headsign, route.color, route.text) }));
  sign.position.set(0, 3.0, 6.03);
  const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.3, 16).rotateZ(Math.PI / 2);
  const wm = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  for (const z of [-3.8, 3.6]) for (const x of [-1.15, 1.15]) { const w = new THREE.Mesh(wheelGeo, wm); w.position.set(x, 0.5, z); g.add(w); }
  g.add(body, win, front, stripe, sign);
  addBusDetails(g, route);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

const busMats: Record<string, THREE.Material> = {};
function bm(key: string, make: () => THREE.Material): THREE.Material { return (busMats[key] ??= make()); }

/** Détails extérieurs : face arrière (lunette, feux, grille moteur, plaque, publicité fictive), portes, rétroviseurs, pare-chocs. */
function addBusDetails(g: THREE.Group, route: TransitRoute): void {
  const glass = bm('glass', () => new THREE.MeshStandardMaterial({ color: 0x14202a, roughness: 0.08, metalness: 0.7 }));
  const dark = bm('dark', () => new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.7 }));
  const red = bm('red', () => new THREE.MeshStandardMaterial({ color: 0x9b1010, emissive: 0xff2020, emissiveIntensity: 0.6, roughness: 0.3 }));
  const amber = bm('amber', () => new THREE.MeshStandardMaterial({ color: 0xb36b00, emissive: 0xffa020, emissiveIntensity: 0.3 }));
  const white = bm('white', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0.5 }));
  const metal = bm('metal', () => new THREE.MeshStandardMaterial({ color: 0x8c949b, metalness: 0.8, roughness: 0.35 }));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  // arrière
  add(new THREE.BoxGeometry(2.2, 0.75, 0.05), glass, 0, 2.6, -6.02);
  add(new THREE.BoxGeometry(1.9, 0.75, 0.06), bm('grille', () => new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6, metalness: 0.4 })), 0, 1.0, -6.02);
  for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(1.8, 0.03, 0.08), metal, 0, 0.72 + i * 0.11, -6.04);
  for (const x of [-1.12, 1.12]) {
    add(new THREE.BoxGeometry(0.22, 0.5, 0.06), red, x, 1.25, -6.03);
    add(new THREE.BoxGeometry(0.22, 0.14, 0.06), amber, x, 0.9, -6.03);
    add(new THREE.BoxGeometry(0.18, 0.12, 0.06), white, x * 0.9, 0.72, -6.03);
    // rétroviseurs avant
    add(new THREE.BoxGeometry(0.08, 0.35, 0.22), dark, x * 1.2, 2.5, 5.7);
  }
  add(new THREE.BoxGeometry(2.6, 0.32, 0.18), dark, 0, 0.42, -6.05); // pare-chocs arrière
  add(new THREE.BoxGeometry(2.6, 0.32, 0.18), dark, 0, 0.42, 6.05); // pare-chocs avant
  for (const x of [-0.8, 0.8]) add(new THREE.BoxGeometry(0.32, 0.14, 0.05), white, x, 0.75, 6.04); // phares
  // plaque (texte fictif) et girouette arrière (numéro de ligne)
  const plate = document.createElement('canvas'); plate.width = 128; plate.height = 32;
  const pc = plate.getContext('2d')!; pc.fillStyle = '#f4f4f4'; pc.fillRect(0, 0, 128, 32); pc.fillStyle = '#1a3f9c'; pc.fillRect(0, 0, 12, 32); pc.fillRect(116, 0, 12, 32);
  pc.fillStyle = '#111'; pc.font = 'bold 20px Arial'; pc.textAlign = 'center'; pc.fillText('GT-013-MS', 64, 23);
  const pt = new THREE.CanvasTexture(plate); pt.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(0.52, 0.12), new THREE.MeshBasicMaterial({ map: pt }), 0, 0.62, -6.07).rotation.y = Math.PI;
  const num = document.createElement('canvas'); num.width = 64; num.height = 32;
  const nc = num.getContext('2d')!; nc.fillStyle = '#111'; nc.fillRect(0, 0, 64, 32); nc.fillStyle = '#ffb000'; nc.font = 'bold 24px Arial'; nc.textAlign = 'center'; nc.fillText(route.short, 32, 25);
  const nt = new THREE.CanvasTexture(num); nt.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: nt }), 0, 3.05, -6.04).rotation.y = Math.PI;
  // publicité fictive sur la face arrière (sous la lunette)
  const ad = document.createElement('canvas'); ad.width = 256; ad.height = 64;
  const ac = ad.getContext('2d')!; const gr = ac.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#1b6fa8'); gr.addColorStop(1, '#43b2c9');
  ac.fillStyle = gr; ac.fillRect(0, 0, 256, 64); ac.fillStyle = '#fff'; ac.font = 'bold 22px Arial'; ac.textAlign = 'center'; ac.fillText('Calanque FM 104.3', 128, 30); ac.font = '15px Arial'; ac.fillText('la radio du soleil (fictive)', 128, 52);
  const at = new THREE.CanvasTexture(ad); at.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(2.1, 0.5), new THREE.MeshStandardMaterial({ map: at, roughness: 0.6 }), 0, 1.75, -6.035).rotation.y = Math.PI;
  // portes côté droit (x > 0), doubles vitrées
  for (const z of [4.6, 0.2]) {
    add(new THREE.BoxGeometry(0.04, 2.3, 1.25), glass, 1.285, 1.45, z);
    add(new THREE.BoxGeometry(0.05, 2.3, 0.04), metal, 1.29, 1.45, z);
  }
  // bandeau de couleur de ligne à l'arrière
  add(new THREE.BoxGeometry(2.58, 0.35, 0.03), bm('line' + route.color, () => new THREE.MeshStandardMaterial({ color: route.color })), 0, 1.2, -6.0);
}

function makeTram(route: TransitRoute, headsign: string): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.3, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x101a22, roughness: 0.06, metalness: 0.75 });
  const accent = new THREE.MeshStandardMaterial({ color: route.color, roughness: 0.5 });
  const sections = 5;
  const len = 6.4;
  for (let k = 0; k < sections; k++) {
    const z = (k - (sections - 1) / 2) * (len + 0.25);
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.9, len), white); b.position.set(0, 1.85, z);
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.3, len - 0.6), glass); w.position.set(0, 2.15, z);
    const st = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.25, len), accent); st.position.set(0, 0.9, z);
    g.add(b, w, st);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  nose.rotation.x = Math.PI / 2; nose.scale.set(0.95, 1.4, 1.1);
  nose.position.set(0, 2.0, ((sections - 1) / 2) * (len + 0.25) + len / 2);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.4), new THREE.MeshBasicMaterial({ map: canvasLabel(route.short, headsign, route.color, route.text) }));
  sign.position.set(0, 3.05, ((sections - 1) / 2) * (len + 0.25) + len / 2 + 0.02);
  const pant = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 1.4), new THREE.MeshStandardMaterial({ color: 0x333333 }));
  pant.position.set(0, 3.8, 0);
  g.add(nose, sign, pant);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

function makeFerry(big = false): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 11), new THREE.MeshStandardMaterial({ color: 0x0f6d8a, roughness: 0.5 }));
  hull.position.y = 0.4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.15, 10.5), new THREE.MeshStandardMaterial({ color: 0xb8a580 }));
  deck.position.y = 1.15;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.4 }));
  cabin.position.y = 2.3;
  const win = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.9, 5.6), new THREE.MeshStandardMaterial({ color: 0x14232c, roughness: 0.1, metalness: 0.6 }));
  win.position.y = 2.6;
  g.add(hull, deck, cabin, win);
  if (big) g.scale.set(1.7, 1.5, 2.4); // navette du Frioul : plus grande que le ferry-boat du Vieux-Port
  return g;
}

export class Transit implements GameSystem {
  patterns: PatternRT[] = [];
  running = new Map<string, Running>();
  stopsGroup = new THREE.Group();
  riding: Running | null = null;
  private requestStop = false;
  metroStations: { name: string; x: number; z: number; ids: string[]; lines: string[] }[] = [];
  prompt = '';
  onMetro: ((station: { name: string; x: number; z: number; ids: string[]; lines: string[] }) => void) | null = null;
  enabled = true;
  private vehiclesIndex: TransitRoute[] = [];

  constructor(private game: Game, private ps: PlayerSystem) {
    const t = game.world.transit;
    for (const p of t.patterns) {
      const route = t.routes[p.route];
      const n = p.shape.length / 2;
      if (n < 2) continue;
      const shape = new Float32Array(p.shape);
      const cum = new Float32Array(n);
      for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(shape[k * 2] - shape[k * 2 - 2], shape[k * 2 + 1] - shape[k * 2 - 1]);
      // abscisse de chaque arrêt sur le tracé (projection monotone)
      const stopS: number[] = [];
      let from = 0;
      for (const sid of p.stops) {
        const st = t.stops[sid];
        let bestS = cum[from], bd = Infinity, bestK = from;
        // recherche vers l'avant le long du tracé (arrêts dans l'ordre) ; on s'arrête une fois bien dépassé
        for (let k = from; k < n - 1; k++) {
          const ax = shape[k * 2], az = shape[k * 2 + 1], bx = shape[k * 2 + 2], bz = shape[k * 2 + 3];
          const dx = bx - ax, dz = bz - az;
          const l2 = dx * dx + dz * dz || 1e-9;
          const tt = Math.max(0, Math.min(1, ((st.x - ax) * dx + (st.z - az) * dz) / l2));
          const d = Math.hypot(st.x - (ax + dx * tt), st.z - (az + dz * tt));
          if (d < bd) { bd = d; bestK = k; bestS = cum[k] + Math.sqrt(l2) * tt; }
          if (bd < 15 && cum[k] - bestS > 400) break;
        }
        stopS.push(bestS);
        from = bestK;
      }
      this.patterns.push({ p, route, shape, cum, stopS, length: cum[n - 1] });
    }
    this.buildStops();
    game.scene.add(this.stopsGroup);
    this.vehiclesIndex = Object.values(t.routes);
  }

  private buildStops(): void {
    const t = this.game.world.transit;
    const g = this.game;
    const byType = new Map<string, Set<string>>();
    for (const p of t.patterns) {
      const type = t.routes[p.route].type;
      for (const s of p.stops) { if (!byType.has(s)) byType.set(s, new Set()); byType.get(s)!.add(type + ':' + t.routes[p.route].short); }
    }
    // abribus (bus, tram) : géométrie fusionnée instanciée
    const shelterGeo = new THREE.BoxGeometry(3.2, 0.1, 1.4).translate(0, 2.4, 0);
    const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(0, 1.2, 0);
    const glassGeo = new THREE.BoxGeometry(3.0, 1.9, 0.04).translate(0, 1.25, -0.65);
    const sheltersRoof = new THREE.InstancedMesh(shelterGeo, new THREE.MeshStandardMaterial({ color: 0x3b4650, metalness: 0.6, roughness: 0.4 }), 400);
    const sheltersGlass = new THREE.InstancedMesh(glassGeo, new THREE.MeshStandardMaterial({ color: 0x9fb4c0, transparent: true, opacity: 0.35, roughness: 0.05 }), 400);
    const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x3b4650, metalness: 0.6 }), 400);
    let n = 0;
    const m = new THREE.Matrix4();
    const metro = new Map<string, { name: string; x: number; z: number; ids: string[]; lines: string[] }>();
    for (const [sid, types] of byType) {
      const s = t.stops[sid];
      if (!s.inZone) continue;
      const isMetro = [...types].some((x) => x.startsWith('metro'));
      if (isMetro) {
        const key = s.name;
        const e = metro.get(key) ?? { name: s.name, x: s.x, z: s.z, ids: [], lines: [] };
        e.ids.push(sid);
        for (const ty of types) if (ty.startsWith('metro')) { const l = ty.split(':')[1]; if (!e.lines.includes(l)) e.lines.push(l); }
        metro.set(key, e);
        continue;
      }
      if (n >= 400) continue;
      // orientation : vers la route la plus proche
      const near = g.world.graph.nearestEdge(s.x, s.z, undefined, 30);
      const ang = near ? Math.atan2(near.px - s.x, near.pz - s.z) : 0;
      const y = g.world.heights.height(s.x, s.z) + 0.15;
      m.compose(new THREE.Vector3(s.x, y, s.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang + Math.PI), new THREE.Vector3(1, 1, 1));
      sheltersRoof.setMatrixAt(n, m); sheltersGlass.setMatrixAt(n, m);
      posts.setMatrixAt(n, m.clone().multiply(new THREE.Matrix4().makeTranslation(1.5, 0, 0.6)));
      n++;
    }
    sheltersRoof.count = sheltersGlass.count = posts.count = n;
    for (const im of [sheltersRoof, sheltersGlass, posts]) { im.frustumCulled = false; im.castShadow = true; this.stopsGroup.add(im); }
    // entrées de métro : totem « M » générique
    const totemMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 });
    for (const st of metro.values()) {
      // moyenne des quais
      const pts = st.ids.map((i) => t.stops[i]);
      st.x = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      st.z = pts.reduce((a, p) => a + p.z, 0) / pts.length;
      const y = g.world.heights.height(st.x, st.z);
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const cx = c.getContext('2d')!;
      cx.fillStyle = '#d7263d'; cx.beginPath(); cx.arc(64, 64, 60, 0, Math.PI * 2); cx.fill();
      cx.fillStyle = '#fff'; cx.font = 'bold 86px Arial'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('M', 64, 70);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.4, 8), totemMat); pole.position.set(st.x, y + 1.7, st.z);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
      disc.position.set(st.x, y + 3.6, st.z);
      disc.name = 'metro_sign';
      const stairs = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 5), new THREE.MeshStandardMaterial({ color: 0x222222 }));
      stairs.position.set(st.x + 2, y + 0.05, st.z);
      this.stopsGroup.add(pole, disc, stairs);
      this.metroStations.push(st);
    }
  }

  /** Position et état d'une course au temps t (secondes depuis minuit). */
  private stateAt(pr: PatternRT, dep: number, t: number): { s: number; atStop: number; next: number } | null {
    const off = pr.p.offsets;
    const el = t - dep;
    if (el < 0 || el > off[off.length - 1] + 25) return null;
    for (let k = 0; k < off.length - 1; k++) {
      if (el >= off[k] && el < off[k + 1]) {
        const seg = off[k + 1] - off[k];
        const dwell = Math.min(20, seg * 0.3);
        const tt = el - off[k];
        if (tt < dwell) return { s: pr.stopS[k], atStop: k, next: k + 1 };
        const f = (tt - dwell) / Math.max(1, seg - dwell);
        const e = f < 0.15 ? f * f / 0.3 : f > 0.85 ? 1 - (1 - f) * (1 - f) / 0.3 : (f - 0.075) / 0.85; // accélération / freinage
        return { s: pr.stopS[k] + (pr.stopS[k + 1] - pr.stopS[k]) * Math.max(0, Math.min(1, e)), atStop: -1, next: k + 1 };
      }
    }
    return { s: pr.stopS[off.length - 1], atStop: off.length - 1, next: off.length };
  }

  private shapePoint(pr: PatternRT, s: number, out: THREE.Vector3): number {
    const c = pr.cum, sh = pr.shape;
    let lo = 0, hi = c.length - 1;
    s = Math.max(0, Math.min(pr.length, s));
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const seg = c[lo + 1] - c[lo] || 1e-6;
    const t = (s - c[lo]) / seg;
    const ax = sh[lo * 2], az = sh[lo * 2 + 1], bx = sh[lo * 2 + 2], bz = sh[lo * 2 + 3];
    out.set(ax + (bx - ax) * t, 0, az + (bz - az) * t);
    return Math.atan2(bx - ax, bz - az);
  }

  update(dt: number): void {
    if (!this.enabled) return;
    const g = this.game;
    const T = g.clock.seconds;
    const day = g.clock.dayType;
    const focus = g.focus;
    const seen = new Set<string>();
    let count = 0;
    for (const pr of this.patterns) {
      if (pr.route.type === 'metro') continue;
      const deps = pr.p.deps[day] ?? [];
      const dur = pr.p.offsets[pr.p.offsets.length - 1];
      for (const dep of deps) {
        if (dep > T || dep + dur + 25 < T) continue;
        const st = this.stateAt(pr, dep, T);
        if (!st) continue;
        const pos = new THREE.Vector3();
        const heading = this.shapePoint(pr, st.s, pos);
        const key = `${pr.p.route}|${pr.p.dir}|${dep}|${pr.p.stops[0]}`;
        const near = Math.hypot(pos.x - focus.x, pos.z - focus.z) < 650 && g.world.inBounds(pos.x, pos.z, -50);
        if (!near && this.riding?.key !== key) continue;
        if (count++ > 40 && this.riding?.key !== key) continue;
        seen.add(key);
        let r = this.running.get(key);
        if (!r) {
          const head = pr.p.headsign || g.world.transit.stops[pr.p.stops[pr.p.stops.length - 1]].name;
          const mesh = pr.route.type === 'tram' ? makeTram(pr.route, head) : pr.route.type === 'ferry' ? makeFerry(pr.route.id.startsWith('FRI-')) : makeBus(pr.route, head);
          g.scene.add(mesh);
          r = { key, pat: pr, dep, mesh, pos: pos.clone(), heading, atStop: st.atStop, nextStop: st.next };
          this.running.set(key, r);
        }
        r.pos.lerp(pos, Math.min(1, dt * 6));
        let dh = heading - r.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        r.heading += dh * Math.min(1, dt * 4);
        r.atStop = st.atStop;
        r.nextStop = st.next;
        const y = pr.route.type === 'ferry' ? 0.2 : g.world.heights.height(r.pos.x, r.pos.z) + 0.05;
        r.mesh.position.set(r.pos.x, y, r.pos.z);
        r.mesh.rotation.y = r.heading;
      }
    }
    for (const [k, r] of this.running) if (!seen.has(k)) { g.scene.remove(r.mesh); this.running.delete(k); if (this.riding === r) this.alight(r.pat.p.stops.length - 1); }
    this.updatePrompt();
    if (this.riding) this.updateRide();
    // panneaux métro lumineux la nuit
    const night = g.env.night;
    this.stopsGroup.children.forEach((o) => { if (o.name === 'metro_sign') ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + night * 1.5; });
  }

  private updatePrompt(): void {
    const g = this.game;
    this.prompt = '';
    if (this.riding || g.player.mount || g.player.dead) return;
    const pp = g.player.position;
    for (const r of this.running.values()) {
      if (r.atStop < 0 || r.atStop >= r.pat.p.stops.length - 1) continue;
      if (r.pos.distanceTo(new THREE.Vector3(pp.x, 0, pp.z).setY(0)) > 9 + (r.pat.route.type === 'tram' ? 12 : 4)) continue;
      const kind = r.pat.route.type === 'tram' ? 'le tram' : r.pat.route.type === 'ferry' ? 'le ferry-boat' : 'le bus';
      this.prompt = `E : prendre ${kind} ${r.pat.route.short} → ${r.pat.p.headsign} (${FARE.toFixed(2).replace('.', ',')} €)`;
      if (g.input.wasPressed('interact')) this.board(r);
      return;
    }
    for (const st of this.metroStations) {
      if (Math.hypot(st.x - pp.x, st.z - pp.z) < 7) {
        this.prompt = `E : entrer dans la station ${st.name} (${st.lines.filter((l) => /^M\d$/.test(l)).join(', ') || 'métro'})`;
        if (g.input.wasPressed('interact')) this.onMetro?.(st);
        return;
      }
    }
  }

  private board(r: Running): void {
    const g = this.game;
    if (!g.economy.pay(FARE, `Titre de transport ${r.pat.route.short}`)) { bus.emit('notify', { text: 'Pas assez d\'argent pour le titre de transport.', kind: 'warn' }); return; }
    this.riding = r;
    this.ps.riding = true;
    g.player.setEnabled(false);
    this.requestStop = false;
    bus.emit('notify', { text: `Ligne ${r.pat.route.short} → ${r.pat.p.headsign}. E : demander l'arrêt.`, kind: 'info', ms: 4000 });
  }

  private lastAnnounced = -1;
  private updateRide(): void {
    const g = this.game;
    const r = this.riding!;
    g.rig.cinematic = {
      pos: r.mesh.position.clone().add(new THREE.Vector3(-Math.sin(r.heading) * 22, 9, -Math.cos(r.heading) * 22)),
      target: r.mesh.position.clone().add(new THREE.Vector3(0, 2, 0)),
    };
    g.player.body.setNextKinematicTranslation({ x: r.pos.x, y: r.mesh.position.y + 1, z: r.pos.z });
    if (g.input.wasPressed('interact')) {
      this.requestStop = true;
      bus.emit('notify', { text: 'Arrêt demandé.', kind: 'info', ms: 1500 });
    }
    const next = r.nextStop;
    if (next !== this.lastAnnounced && next < r.pat.p.stops.length) {
      this.lastAnnounced = next;
      const name = g.world.transit.stops[r.pat.p.stops[next]]?.name;
      if (name) bus.emit('subtitle', { speaker: 'Annonce', text: `Prochain arrêt : ${name}`, ms: 3000 });
    }
    if (this.requestStop && r.atStop >= 0 && r.atStop > 0) this.alight(r.atStop);
  }

  private alight(stopIdx: number): void {
    const g = this.game;
    const r = this.riding;
    if (!r) return;
    this.riding = null;
    this.ps.riding = false;
    g.rig.cinematic = null;
    const side = new THREE.Vector3(Math.cos(r.heading) * 2.6, 0, -Math.sin(r.heading) * 2.6);
    const p = r.pos.clone().add(side);
    p.y = g.world.heights.height(p.x, p.z);
    g.player.setEnabled(true);
    g.player.teleport(p, r.heading);
    const name = g.world.transit.stops[r.pat.p.stops[stopIdx]]?.name ?? '';
    bus.emit('notify', { text: `Descente à ${name}`, kind: 'info' });
  }

  /** Prochains départs (pour l'application Horaires du téléphone) depuis les arrêts proches. */
  departuresNear(x: number, z: number, radius = 250, max = 12): { line: string; color: string; type: string; stop: string; headsign: string; t: number }[] {
    const g = this.game;
    const T = g.clock.seconds;
    const day = g.clock.dayType;
    const tr = g.world.transit;
    const out: { line: string; color: string; type: string; stop: string; headsign: string; t: number }[] = [];
    for (const pr of this.patterns) {
      pr.p.stops.forEach((sid, k) => {
        if (k === pr.p.stops.length - 1) return;
        const s = tr.stops[sid];
        if (Math.hypot(s.x - x, s.z - z) > radius) return;
        for (const dep of pr.p.deps[day] ?? []) {
          const at = dep + pr.p.offsets[k];
          if (at >= T && at < T + 3600) out.push({ line: pr.route.short, color: pr.route.color, type: pr.route.type, stop: s.name, headsign: pr.p.headsign, t: at });
        }
      });
    }
    out.sort((a, b) => a.t - b.t);
    const seen = new Set<string>();
    return out.filter((d) => { const k = d.line + d.headsign + d.stop + Math.floor(d.t / 60); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
  }

  /** Itinéraire métro : motifs desservant les deux stations, prochain départ. */
  metroOptions(from: { ids: string[] }): { pat: PatternRT; fromIdx: number; nextDep: number }[] {
    const g = this.game;
    const T = g.clock.seconds;
    const day = g.clock.dayType;
    const out: { pat: PatternRT; fromIdx: number; nextDep: number }[] = [];
    for (const pr of this.patterns) {
      if (pr.route.type !== 'metro' || !/^M\d$/.test(pr.route.short)) continue;
      const idx = pr.p.stops.findIndex((s) => from.ids.includes(s));
      if (idx < 0 || idx === pr.p.stops.length - 1) continue;
      const next = (pr.p.deps[day] ?? []).map((d) => d + pr.p.offsets[idx]).find((t) => t >= T);
      if (next === undefined) continue;
      if (out.some((o) => o.pat.route.short === pr.route.short && o.pat.p.dir === pr.p.dir && o.nextDep <= next)) continue;
      const i = out.findIndex((o) => o.pat.route.short === pr.route.short && o.pat.p.dir === pr.p.dir);
      if (i >= 0) out.splice(i, 1);
      out.push({ pat: pr, fromIdx: idx, nextDep: next });
    }
    return out;
  }

  get vehicleCount(): number { return this.running.size; }
  get routes(): TransitRoute[] { return this.vehiclesIndex; }
  stop(id: string): TransitStop { return this.game.world.transit.stops[id]; }
}
