// Végétation et mobilier urbain instanciés (une poignée d'appels de rendu pour toute la ville).
// Les arbres sont placés dans les emprises de végétation IGN ; les essences sont méditerranéennes
// (pin parasol, platane, cyprès, haies, garrigue, palmiers décoratifs le long des quais).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldUniforms } from './Materials';

function colorize(g: THREE.BufferGeometry, c: THREE.Color, jitter = 0.08, seed = 1): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    const j = 1 - jitter + ((s % 1000) / 1000) * jitter * 2;
    col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function blob(radius: number, sx: number, sy: number, sz: number, rough: number, seed: number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 2) * Math.sin(v.z * 3.7 + seed * 3);
    v.multiplyScalar(1 + n * rough);
    p.setXYZ(i, v.x * sx, v.y * sy, v.z * sz);
  }
  g.computeVertexNormals();
  return g;
}

interface Species { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; scale: number }

function makeSpecies(): Species[] {
  const bark = new THREE.Color(0x6b5643);
  // 0 : pin parasol — tronc élancé incliné, houppier plat en ombrelle
  const pineTrunk = new THREE.CylinderGeometry(0.18, 0.32, 9, 7, 4);
  pineTrunk.translate(0, 4.5, 0);
  const pp = pineTrunk.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) pp.setX(i, pp.getX(i) + Math.pow(pp.getY(i) / 9, 2) * 0.9);
  pineTrunk.computeVertexNormals();
  const pineCrown = mergeGeometries([
    blob(3.2, 1.35, 0.42, 1.25, 0.18, 1).translate(0.9, 9.4, 0),
    blob(2.2, 1.3, 0.45, 1.2, 0.2, 2).translate(-0.8, 9.0, 0.9),
    blob(2.0, 1.3, 0.45, 1.2, 0.2, 3).translate(1.9, 8.8, -1.2),
  ])!;
  // 1 : platane / chêne vert — houppier arrondi
  const plTrunk = new THREE.CylinderGeometry(0.22, 0.34, 5, 7, 2).translate(0, 2.5, 0);
  const plCrown = mergeGeometries([
    blob(2.8, 1.1, 0.9, 1.1, 0.22, 4).translate(0, 6.4, 0),
    blob(2.0, 1, 0.9, 1, 0.25, 5).translate(1.4, 5.6, 0.8),
    blob(1.9, 1, 0.9, 1, 0.25, 6).translate(-1.3, 5.8, -0.7),
  ])!;
  // 2 : cyprès de Provence — fuseau sombre
  const cyTrunk = new THREE.CylinderGeometry(0.12, 0.2, 1.6, 6).translate(0, 0.8, 0);
  const cyCrown = blob(1, 1.05, 4.6, 1.05, 0.08, 7).translate(0, 5.4, 0);
  // 3 : haie / arbuste taillé
  const hTrunk = new THREE.CylinderGeometry(0.05, 0.08, 0.4, 5).translate(0, 0.2, 0);
  const hCrown = blob(0.9, 1.3, 0.8, 1.1, 0.2, 8, 1).translate(0, 0.9, 0);
  // 4 : garrigue (romarin, ciste, chêne kermès)
  const gTrunk = new THREE.CylinderGeometry(0.04, 0.06, 0.3, 5).translate(0, 0.15, 0);
  const gCrown = blob(0.7, 1.2, 0.6, 1.2, 0.35, 9, 1).translate(0, 0.45, 0);
  // 5 : palmier (Phoenix) — décor des quais
  const paTrunk = new THREE.CylinderGeometry(0.28, 0.36, 7.5, 8, 6).translate(0, 3.75, 0);
  const fronds: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 11; k++) {
    const f = new THREE.PlaneGeometry(0.9, 4.2, 1, 6);
    const fp = f.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const y = fp.getY(i) + 2.1;
      fp.setXYZ(i, fp.getX(i) * (1 - y / 4.6), 0, y);
      fp.setY(i, -Math.pow(y / 4.2, 2) * 1.8);
    }
    f.rotateY((k / 11) * Math.PI * 2);
    f.translate(0, 7.6, 0);
    fronds.push(f);
  }
  const paCrown = mergeGeometries(fronds)!;
  paCrown.computeVertexNormals();
  return [
    { trunk: colorize(pineTrunk, new THREE.Color(0x7a5a44)), crown: colorize(pineCrown, new THREE.Color(0x3d5a2a), 0.15, 3), scale: 1 },
    { trunk: colorize(plTrunk, new THREE.Color(0x8d8270)), crown: colorize(plCrown, new THREE.Color(0x4f6b31), 0.18, 4), scale: 1 },
    { trunk: colorize(cyTrunk, bark), crown: colorize(cyCrown, new THREE.Color(0x2c4222), 0.12, 5), scale: 1 },
    { trunk: colorize(hTrunk, bark), crown: colorize(hCrown, new THREE.Color(0x46612e), 0.2, 6), scale: 1 },
    { trunk: colorize(gTrunk, bark), crown: colorize(gCrown, new THREE.Color(0x6b7550), 0.25, 7), scale: 1 },
    { trunk: colorize(paTrunk, new THREE.Color(0x7d6a50)), crown: colorize(paCrown, new THREE.Color(0x4c6b2c), 0.2, 8), scale: 1 },
  ];
}

function swayMaterial(base: THREE.MeshStandardMaterial, strength: number): THREE.MeshStandardMaterial {
  base.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, worldUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ip = vec3(0.0);
        #endif
        float hf = max(0.0, transformed.y - 1.0) * ${strength.toFixed(3)};
        float w = 0.25 + uWind * 1.6;
        float ph = ip.x * 0.13 + ip.z * 0.07;
        transformed.x += sin(uTime * (1.3 + uWind) + ph) * hf * w * 0.05 + uWind * hf * 0.06;
        transformed.z += cos(uTime * 1.1 + ph * 1.3) * hf * w * 0.035;`);
  };
  return base;
}

export class PropSystem {
  group = new THREE.Group();
  private species = makeSpecies();
  private trunks: THREE.InstancedMesh[] = [];
  private crowns: THREE.InstancedMesh[] = [];
  private lampPoles: THREE.InstancedMesh;
  private lampHeads: THREE.InstancedMesh;
  private lampHeadMat: THREE.MeshStandardMaterial;
  /** sources : clé de chunk -> données */
  private treeSources = new Map<string, Float32Array>();
  private lampSources = new Map<string, Float32Array>();
  extraTrees: number[] = []; // [x, y, z, échelle, rotation, espèce]* (palmiers décoratifs)
  private lastCenter = new THREE.Vector2(1e9, 1e9);
  private dirty = true;
  /** positions des lampes visibles (pour les lumières dynamiques) */
  activeLamps: number[] = [];

  constructor(private capacity = 9000) {
    const trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const crownMat = swayMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), 0.12);
    const caps = [3000, 2500, 800, 2500, 1500, 300];
    this.species.forEach((s, k) => {
      const t = new THREE.InstancedMesh(s.trunk, trunkMat, caps[k]);
      const c = new THREE.InstancedMesh(s.crown, crownMat, caps[k]);
      for (const m of [t, c]) { m.count = 0; m.castShadow = true; m.receiveShadow = k < 3; m.frustumCulled = false; this.group.add(m); }
      this.trunks.push(t); this.crowns.push(c);
    });
    // lampadaires : mât, crosse et lanterne
    const pole = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.11, 6.2, 8).translate(0, 3.1, 0),
      new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6).rotateZ(Math.PI / 2).translate(0.62, 6.1, 0),
      new THREE.CylinderGeometry(0.16, 0.16, 0.25, 8).translate(0, 0.12, 0),
    ])!;
    const head = new THREE.CylinderGeometry(0.22, 0.12, 0.38, 8).translate(1.22, 5.9, 0);
    this.lampPoles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x2a2d2e, roughness: 0.5, metalness: 0.7 }), 2500);
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xdedbd0, roughness: 0.3, emissive: 0xffc27a, emissiveIntensity: 0 });
    this.lampHeads = new THREE.InstancedMesh(head, this.lampHeadMat, 2500);
    for (const m of [this.lampPoles, this.lampHeads]) { m.count = 0; m.castShadow = true; m.frustumCulled = false; this.group.add(m); }
  }

  setChunk(key: string, trees: Float32Array, lamps: Float32Array): void {
    this.treeSources.set(key, trees);
    this.lampSources.set(key, lamps);
    this.dirty = true;
  }

  removeChunk(key: string): void {
    this.treeSources.delete(key);
    this.lampSources.delete(key);
    this.dirty = true;
  }

  update(cx: number, cz: number, radius: number, night: number): void {
    this.lampHeadMat.emissiveIntensity = night * 3.2;
    if (!this.dirty && Math.hypot(cx - this.lastCenter.x, cz - this.lastCenter.y) < 30) return;
    this.dirty = false;
    this.lastCenter.set(cx, cz);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const counts = this.trunks.map(() => 0);
    const r2 = radius * radius;
    const put = (arr: ArrayLike<number>) => {
      for (let k = 0; k < arr.length; k += 6) {
        const x = arr[k], z = arr[k + 2];
        if ((x - cx) ** 2 + (z - cz) ** 2 > r2) continue;
        const sp = arr[k + 5] | 0;
        const im = this.trunks[sp];
        if (!im || counts[sp] >= im.instanceMatrix.count) continue;
        const sc = arr[k + 3] * (sp === 0 ? 1.05 : 1);
        q.setFromAxisAngle(up, arr[k + 4]);
        m.compose(p.set(x, arr[k + 1], z), q, s.set(sc, sc * (0.85 + (arr[k + 4] % 0.3)), sc));
        im.setMatrixAt(counts[sp], m);
        this.crowns[sp].setMatrixAt(counts[sp], m);
        counts[sp]++;
      }
    };
    for (const t of this.treeSources.values()) put(t);
    put(this.extraTrees);
    counts.forEach((c, k) => {
      this.trunks[k].count = c; this.crowns[k].count = c;
      this.trunks[k].instanceMatrix.needsUpdate = true; this.crowns[k].instanceMatrix.needsUpdate = true;
    });
    let lc = 0;
    this.activeLamps = [];
    for (const l of this.lampSources.values()) {
      for (let k = 0; k < l.length; k += 4) {
        const x = l[k], z = l[k + 2];
        if ((x - cx) ** 2 + (z - cz) ** 2 > r2 * 0.8 || lc >= 2500) continue;
        q.setFromAxisAngle(up, l[k + 3] - Math.PI / 2);
        m.compose(p.set(x, l[k + 1], z), q, s.set(1, 1, 1));
        this.lampPoles.setMatrixAt(lc, m);
        this.lampHeads.setMatrixAt(lc, m);
        // position de la lanterne (décalée de 1,22 m le long de la crosse)
        const hx = x + Math.cos(-(l[k + 3] - Math.PI / 2)) * 1.22, hz = z + Math.sin(-(l[k + 3] - Math.PI / 2)) * 1.22;
        this.activeLamps.push(hx, l[k + 1] + 5.8, hz);
        lc++;
      }
    }
    this.lampPoles.count = this.lampHeads.count = lc;
    this.lampPoles.instanceMatrix.needsUpdate = this.lampHeads.instanceMatrix.needsUpdate = true;
  }
}
