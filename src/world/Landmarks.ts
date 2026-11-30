// Monuments : éléments ajoutés au-dessus des emprises IGN (qui ne donnent qu'un contour et une hauteur).
// Ce sont des approximations volumétriques originales, positionnées aux coordonnées réelles ; leur niveau
// de fidélité est indiqué dans docs/RAPPORT_FIDELITE.md.
import * as THREE from 'three';
import type { WorldMaterials } from './Materials';
import type { WorldData } from './WorldData';

const R = 6378137, E2 = 0.00669438;
/** Conversion WGS84 -> repère local (approximation tangente, < 0,5 m d'erreur à 10 km). */
export function lonLatToLocal(lon: number, lat: number, lat0 = 43.2951, lon0 = 5.374): [number, number] {
  const l0 = (lat0 * Math.PI) / 180;
  const s = Math.sin(l0);
  const x = (((lon - lon0) * Math.PI) / 180) * (R * Math.cos(l0)) / Math.sqrt(1 - E2 * s * s);
  const n = (((lat - lat0) * Math.PI) / 180) * (R * (1 - E2)) / Math.pow(1 - E2 * s * s, 1.5);
  return [x, -n];
}

export class Landmarks {
  group = new THREE.Group();
  gold = new THREE.MeshStandardMaterial({ color: 0xffcf5a, metalness: 1, roughness: 0.18, emissive: 0x8a5a10, emissiveIntensity: 0.15 });
  private stone: THREE.MeshStandardMaterial;
  private striped: THREE.MeshStandardMaterial;

  constructor(private scene: THREE.Scene, private world: WorldData, private mats: WorldMaterials) {
    this.stone = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.8, map: mats.textures.stone });
    this.stone.map = mats.textures.stone.clone();
    this.stone.map.repeat.set(2, 6);
    this.stone.map.needsUpdate = true;
    // pierre bicolore (calcaire de Cassis et pierre verte de Florence) en bandes
    const c = document.createElement('canvas');
    c.width = 8; c.height = 64;
    const g = c.getContext('2d')!;
    for (let y = 0; y < 64; y += 16) { g.fillStyle = '#efe9dc'; g.fillRect(0, y, 8, 9); g.fillStyle = '#6f7a63'; g.fillRect(0, y + 9, 8, 7); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1, 6);
    this.striped = new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 });
  }

  private lm(key: string) { return this.world.meta.landmarks.find((l) => l.key === key); }

  build(): void {
    const H = (x: number, z: number) => this.world.heights.height(x, z);
    // ---------------------------------------------------------------- Notre-Dame de la Garde
    const ndg = this.lm('notre_dame_garde');
    if (ndg) {
      const base = ndg.y;
      const tower = new THREE.Group();
      const stripedBox = (w: number, h: number, d: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.striped);
      // nef romano-byzantine
      const nave = stripedBox(14, 16, 44); nave.position.set(0, 8, 22);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(6.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), this.striped);
      dome.position.set(0, 20, 24);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 4, 24), this.striped); drum.position.set(0, 18, 24);
      // clocher carré (≈ 41 m) et piédestal de la statue
      const belfry = stripedBox(10, 33, 10); belfry.position.set(0, 16.5, 0);
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 8, 16), this.striped); lantern.position.set(0, 37, 0);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 4, 16), this.stone); ped.position.set(0, 43, 0);
      // la Bonne Mère : statue dorée (≈ 11 m), silhouette stylisée originale
      const statue = new THREE.Group();
      const robe = new THREE.Mesh(new THREE.ConeGeometry(1.9, 8.5, 20), this.gold); robe.position.y = 4.25;
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 2, 16), this.gold); torso.position.y = 8.6;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), this.gold); head.position.y = 10.1;
      const child = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), this.gold); child.position.set(0.9, 8.6, 0.6);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.1, 6, 20), this.gold); halo.position.y = 10.4; halo.rotation.x = Math.PI / 2;
      statue.add(robe, torso, head, child, halo);
      statue.position.y = 45;
      tower.add(nave, dome, drum, belfry, lantern, ped, statue);
      tower.position.set(ndg.x, base, ndg.z);
      tower.rotation.y = -Math.PI / 2 + 0.15;
      tower.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.group.add(tower);
      // éclairage nocturne de la Bonne Mère
      const spot = new THREE.PointLight(0xffe2a0, 0, 60, 1.5);
      spot.position.set(ndg.x, base + 50, ndg.z + 8);
      spot.name = 'ndg_light';
      this.group.add(spot);
    }
    // ---------------------------------------------------------------- Cathédrale de la Major : dômes
    const major = this.lm('major');
    if (major) {
      const g = new THREE.Group();
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 12, 28), this.striped); drum.position.y = 32;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(9.2, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), this.striped); dome.position.y = 38;
      const lan = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2, 7, 12), this.stone); lan.position.y = 49;
      const small = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.striped); small.position.set(0, 30, -30);
      const towers = [-9, 9].map((x) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 22, 12), this.striped); t.position.set(x, 18, 42); return t; });
      const caps = [-9, 9].map((x) => { const t = new THREE.Mesh(new THREE.SphereGeometry(2.8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.striped); t.position.set(x, 29, 42); return t; });
      g.add(drum, dome, lan, small, ...towers, ...caps);
      g.position.set(major.x, major.y, major.z);
      g.rotation.y = 0.62;
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.group.add(g);
    }
    // ---------------------------------------------------------------- Ombrière du Vieux-Port (quai de la Fraternité)
    const gr = this.world.graph;
    const edge = gr.edges.find((e) => gr.edgeName(e) === 'Quai de la Fraternité');
    if (edge) {
      const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
      gr.sample(edge, edge.length / 2, p);
      const mirror = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, metalness: 1, roughness: 0.04 });
      const g = new THREE.Group();
      const roof = new THREE.Mesh(new THREE.BoxGeometry(46, 0.35, 22), mirror);
      roof.position.y = 6;
      g.add(roof);
      for (const x of [-18, -6, 6, 18]) for (const z of [-7, 7]) {
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), mirror);
        pil.position.set(x, 3, z);
        g.add(pil);
      }
      g.position.set(p.x - p.dz * 14, H(p.x, p.z), p.z + p.dx * 14);
      g.rotation.y = Math.atan2(p.dx, p.dz) + Math.PI / 2;
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.name = 'ombriere';
      this.group.add(g);
    }
    // ---------------------------------------------------------------- Stade Vélodrome : pelouse et projecteurs
    const vel = this.lm('velodrome');
    if (vel && vel.cx !== undefined) {
      const cx = vel.cx, cz = vel.cz!;
      const y = H(cx, cz);
      const g = new THREE.Group();
      const c = document.createElement('canvas'); c.width = 64; c.height = 128;
      const x2 = c.getContext('2d')!;
      for (let k = 0; k < 16; k++) { x2.fillStyle = k % 2 ? '#3f8a3a' : '#4a9a42'; x2.fillRect(0, k * 8, 64, 8); }
      x2.strokeStyle = '#fff'; x2.lineWidth = 1; x2.strokeRect(2, 2, 60, 124); x2.beginPath(); x2.moveTo(2, 64); x2.lineTo(62, 64); x2.stroke();
      x2.beginPath(); x2.arc(32, 64, 9, 0, Math.PI * 2); x2.stroke();
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const pitch = new THREE.Mesh(new THREE.PlaneGeometry(72, 112).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
      pitch.position.set(0, 0.15, 0);
      pitch.receiveShadow = true;
      g.add(pitch);
      // gradins inclinés (anneau conique) entre la pelouse et la façade
      const stands = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.62, 1, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a5d9c, roughness: 0.8, side: THREE.DoubleSide }));
      stands.scale.set(vel.wid! * 0.48, 40, vel.len! * 0.48);
      stands.position.y = 20;
      g.add(stands);
      // projecteurs
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const m = new THREE.Mesh(new THREE.BoxGeometry(8, 1.5, 1), new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0 }));
        m.position.set(Math.cos(a) * vel.wid! * 0.42, 60, Math.sin(a) * vel.len! * 0.42);
        m.lookAt(0, 0, 0);
        m.name = 'stadium_light';
        g.add(m);
      }
      const sl = new THREE.PointLight(0xf4f8ff, 0, 180, 1.2); sl.position.set(0, 55, 0); sl.name = 'stadium_point';
      g.add(sl);
      g.position.set(cx, y, cz);
      g.rotation.y = vel.ang!;
      this.group.add(g);
    }
    // ---------------------------------------------------------------- phares (IGN : construction ponctuelle « Phare »)
    for (const poi of this.world.meta.pois.filter((q) => q.nature === 'Phare')) {
      const y = Math.max(0.5, H(poi.x, poi.z));
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 14, 12), new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6 }));
      tower.position.set(poi.x, y + 7, poi.z);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2, 10), new THREE.MeshStandardMaterial({ color: 0x2e7d32, emissive: 0x33ff55, emissiveIntensity: 0 }));
      top.position.set(poi.x, y + 15, poi.z);
      top.name = 'lighthouse_lamp';
      tower.castShadow = true;
      this.group.add(tower, top);
    }
    // ---------------------------------------------------------------- îles au large (silhouettes approximatives hors zone de données)
    const [ifx, ifz] = lonLatToLocal(5.3253, 43.2798);
    if (this.world.chunkExists(Math.floor(ifx / 200), Math.floor(ifz / 200))) { this.scene.add(this.group); return; }
    const rock = new THREE.MeshStandardMaterial({ color: 0xcfc6b2, roughness: 0.95, map: this.mats.textures.rock });
    const island = (lon: number, lat: number, sx: number, sz: number, h: number, rot: number, seed: number) => {
      const [x, z] = lonLatToLocal(lon, lat);
      const geo = new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const n = 1 + 0.18 * Math.sin(vx * 7 + seed) * Math.cos(vz * 5 + seed * 2);
        pos.setXYZ(i, vx * sx * n, vy * h * (0.7 + 0.3 * n), vz * sz * n);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, rock);
      m.position.set(x, -2, z);
      m.rotation.y = rot;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    // Château d'If (îlot ≈ 3 ha) et son fort
    const ifIsland = island(5.3253, 43.2798, 160, 95, 22, 0.3, 1);
    const [ix, iz] = lonLatToLocal(5.3253, 43.2798);
    const fort = new THREE.Mesh(new THREE.BoxGeometry(28, 14, 28), this.stone);
    fort.position.set(ix, 20, iz);
    const towers = [[-14, -14], [14, -14], [14, 14]].map(([dx, dz]) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.5, 18, 14), this.stone); t.position.set(ix + dx, 22, iz + dz); return t; });
    this.group.add(fort, ...towers);
    void ifIsland;
    // Frioul : Ratonneau et Pomègues
    island(5.3125, 43.2862, 900, 260, 60, 0.35, 2);
    island(5.2990, 43.2700, 1100, 240, 75, 0.15, 3);
    this.scene.add(this.group);
  }

  /** soir de match : projecteurs du stade */
  stadiumLit = false;

  update(night: number): void {
    const on = this.stadiumLit && night > 0.2;
    this.group.traverse((o) => {
      if (o.name === 'stadium_light') ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 6 : 0;
      if (o.name === 'stadium_point') (o as THREE.PointLight).intensity = on ? 5000 : 0;
    });
    const l = this.group.getObjectByName('ndg_light') as THREE.PointLight | undefined;
    if (l) l.intensity = night * 900;
    this.gold.emissiveIntensity = 0.15 + night * 0.9;
    this.group.traverse((o) => {
      if (o.name === 'lighthouse_lamp') ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = night * 4;
    });
  }
}
