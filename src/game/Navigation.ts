// GPS : itinéraire sur le graphe routier réel (voiture : sens uniques respectés ; piéton : escaliers et ruelles),
// recalcul automatique en cas d'écart, prochaine rue à emprunter.
import * as THREE from 'three';
import type { Route, RouteMode } from '../world/RoadGraph';
import type { Game, GameSystem } from './Game';

export class Navigation implements GameSystem {
  target: THREE.Vector3 | null = null;
  targetLabel = '';
  route: Route | null = null;
  mode: RouteMode = 'car';
  private recalc = 0;
  remaining = 0;
  nextStreet = '';
  arrived = false;

  constructor(private game: Game) {}

  setTarget(x: number, z: number, label: string): void {
    this.target = new THREE.Vector3(x, 0, z);
    this.targetLabel = label;
    this.arrived = false;
    this.compute();
  }

  /** voiture, scooter, moto : réseau routier ; vélo et piéton : réseau piéton */
  private wantMode(): RouteMode {
    const p = this.game.player;
    if (p.vehicle) return 'car';
    if (p.ride && (p.ride.kind === 'scooter' || p.ride.kind === 'moto')) return 'car';
    return 'walk';
  }

  clear(): void { this.target = null; this.route = null; this.targetLabel = ''; }

  compute(): void {
    if (!this.target) return;
    const f = this.game.focus;
    this.mode = this.wantMode();
    this.route = this.game.world.graph.route(f.x, f.z, this.target.x, this.target.z, this.mode);
    this.recalc = 4;
  }

  /** Distance du joueur à la polyligne de l'itinéraire. */
  private offRoute(): number {
    if (!this.route) return Infinity;
    const p = this.route.points;
    const f = this.game.focus;
    let best = Infinity;
    for (let k = 0; k < p.length / 2 - 1; k++) {
      const ax = p[k * 2], az = p[k * 2 + 1], bx = p[k * 2 + 2], bz = p[k * 2 + 3];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.z - az) * dz) / l2));
      best = Math.min(best, Math.hypot(f.x - ax - dx * t, f.z - az - dz * t));
    }
    return best;
  }

  update(dt: number): void {
    if (!this.target) return;
    const f = this.game.focus;
    const d = Math.hypot(f.x - this.target.x, f.z - this.target.z);
    if (d < 15) { this.arrived = true; this.remaining = 0; return; }
    this.recalc -= dt;
    const wantMode: RouteMode = this.wantMode();
    if (wantMode !== this.mode || (this.recalc <= 0 && this.offRoute() > 25)) this.compute();
    if (this.recalc <= 0) this.recalc = 4;
    // distance restante et prochaine rue
    if (this.route) {
      const p = this.route.points;
      let idx = 0, bd = Infinity;
      for (let k = 0; k < p.length / 2; k++) {
        const dd = Math.hypot(p[k * 2] - f.x, p[k * 2 + 1] - f.z);
        if (dd < bd) { bd = dd; idx = k; }
      }
      let rem = bd;
      for (let k = idx; k < p.length / 2 - 1; k++) rem += Math.hypot(p[k * 2 + 2] - p[k * 2], p[k * 2 + 3] - p[k * 2 + 1]);
      this.remaining = rem;
      const g = this.game.world.graph;
      const here = g.streetAt(f.x, f.z);
      this.nextStreet = '';
      for (const st of this.route.steps) {
        const n = g.edgeName(st.edge);
        if (n && n !== here) {
          const e = g.edges[st.edge];
          const mid = e.pts.length / 6 | 0;
          if (Math.hypot(e.pts[mid * 3] - f.x, e.pts[mid * 3 + 2] - f.z) < 30) continue;
          this.nextStreet = n; break;
        }
      }
    }
  }
}
