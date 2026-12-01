// Personnage animé (joueur et PNJ) : modèle Quaternius CC0 + animations UAL retargetées,
// mélange de locomotion, actions ponctuelles, poses (conduite, assis, nage) et IK de jambes (pieds au sol).
import * as THREE from 'three';
import type { Ragdoll } from './Ragdoll';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Assets, CHARACTER_MODELS, type CharacterModel } from '../assets/Assets';
import { inPlace, retargetClips } from '../assets/Retarget';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ANIMS = ['Idle_Loop', 'Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Jump_Start', 'Jump_Loop', 'Jump_Land',
  'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Driving_Loop', 'Sitting_Idle_Loop', 'Sitting_Talking_Loop',
  'Idle_Talking_Loop', 'Punch_Jab', 'Punch_Cross', 'Roll', 'Hit_Chest', 'Hit_Head', 'Death01', 'Interact', 'PickUp_Table',
  'Pistol_Idle_Loop', 'Pistol_Aim_Neutral', 'Pistol_Shoot', 'Pistol_Reload', 'Dance_Loop', 'Sitting_Enter', 'Sitting_Exit', 'Fixing_Kneeling'];

const LOCO = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop'] as const;
const LOCO_SPEED = [0, 1.45, 3.6, 6.4]; // vitesses de référence des cycles (m/s)

export type Pose = 'none' | 'drive' | 'sit' | 'swim' | 'crouch' | 'aim' | 'dead' | 'talk' | 'dance';

const TARGET_HEIGHT = 1.78;

export class Character {
  root = new THREE.Group();
  model!: THREE.Object3D;
  mixer!: THREE.AnimationMixer;
  actions = new Map<string, THREE.AnimationAction>();
  private loco: THREE.AnimationAction[] = [];
  private poseAction: THREE.AnimationAction | null = null;
  private oneShot: THREE.AnimationAction | null = null;
  private oneShotEnd = 0;
  pose: Pose = 'none';
  speed = 0;
  bones: Record<string, THREE.Bone | undefined> = {};
  headMeshes: THREE.Object3D[] = [];
  height = TARGET_HEIGHT;
  private time = 0;
  ikEnabled = true;
  groundAt: ((x: number, z: number) => number) | null = null;
  /** ragdoll physique actif (l'animation est alors suspendue) */
  ragdoll: Ragdoll | null = null;
  lodSkip = 0;
  private lodCounter = 0;
  private hipsOffset = 0;

  static async create(model: CharacterModel, formal = false): Promise<Character> {
    const c = new Character();
    await c.init(model, formal);
    return c;
  }

  private async init(modelKey: CharacterModel, formal: boolean): Promise<void> {
    const g = await Assets.load(CHARACTER_MODELS[modelKey]);
    await Assets.load('anims/ual1');
    const model = SkeletonUtils.clone(g.scene);
    // normalisation de la taille (modèles Quaternius ≈ 1,8 m mais échelles internes variables)
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model, true);
    const h = box.max.y - box.min.y || 1;
    const s = TARGET_HEIGHT / h;
    model.scale.multiplyScalar(s);
    model.position.y -= box.min.y * s;
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        if (/head/i.test(m.name)) this.headMeshes.push(m);
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && 'roughness' in mat) { mat.roughness = Math.max(mat.roughness, 0.7); mat.metalness = 0; }
      }
      if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
    });
    this.model = model;
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    // retargeting une fois par squelette (hommes / femmes)
    const skelKey = modelKey.startsWith('f_') ? 'f' : 'm';
    const rest = SkeletonUtils.clone(g.scene);
    const clips = retargetClips(skelKey, rest, ANIMS);
    for (const [name, clip] of clips) {
      const c = /_Loop$/.test(name) && /Walk|Jog|Sprint|Crouch_Fwd|Swim_Fwd/.test(name) ? inPlace(clip) : clip;
      const a = this.mixer.clipAction(c);
      this.actions.set(name, a);
    }
    const walkName = formal ? 'Walk_Formal_Loop' : 'Walk_Loop';
    this.loco = [this.actions.get('Idle_Loop')!, this.actions.get(walkName)!, this.actions.get('Jog_Fwd_Loop')!, this.actions.get('Sprint_Loop')!];
    for (const a of this.loco) { a.play(); a.setEffectiveWeight(0); }
    this.loco[0].setEffectiveWeight(1);
    this.mixer.update(0);
  }

  bone(name: string): THREE.Bone | undefined { return this.bones[name]; }

  /** Joue une animation ponctuelle (coup, saut, interaction) puis revient à la locomotion. */
  play(name: string, opts: { fade?: number; speed?: number; hold?: boolean } = {}): number {
    const a = this.actions.get(name);
    if (!a) return 0;
    if (this.oneShot && this.oneShot !== a) this.oneShot.fadeOut(opts.fade ?? 0.12);
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.timeScale = opts.speed ?? 1;
    a.setEffectiveWeight(1);
    a.fadeIn(opts.fade ?? 0.12);
    a.play();
    this.oneShot = a;
    const dur = a.getClip().duration / (opts.speed ?? 1);
    this.oneShotEnd = opts.hold ? Infinity : this.time + dur - 0.12;
    return dur;
  }

  get busy(): boolean { return !!this.oneShot && this.time < this.oneShotEnd; }

  stopOneShot(): void {
    if (this.oneShot) { this.oneShot.fadeOut(0.15); this.oneShot = null; }
    this.oneShotEnd = 0;
  }

  setPose(p: Pose): void {
    if (p === this.pose) return;
    this.pose = p;
    const map: Partial<Record<Pose, string>> = {
      drive: 'Driving_Loop', sit: 'Sitting_Idle_Loop', swim: 'Swim_Idle_Loop', crouch: 'Crouch_Idle_Loop', aim: 'Pistol_Aim_Neutral',
      dead: 'Death01', talk: 'Idle_Talking_Loop', dance: 'Dance_Loop',
    };
    const name = map[p];
    if (this.poseAction) this.poseAction.fadeOut(0.25);
    this.poseAction = null;
    if (name) {
      const a = this.actions.get(name)!;
      a.reset();
      a.setLoop(p === 'dead' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = true;
      a.fadeIn(0.25).play();
      this.poseAction = a;
    }
  }

  update(dt: number, speed: number, opts: { grounded?: boolean; swimming?: boolean; crouch?: boolean } = {}): void {
    this.time += dt;
    this.speed = speed;
    if (this.ragdoll) { this.ragdoll.sync(dt); return; }
    if (this.lodSkip > 0) {
      this.lodCounter++;
      if (this.lodCounter <= this.lodSkip) { this.accDt += dt; return; }
      dt += this.accDt; this.accDt = 0; this.lodCounter = 0;
    }
    if (this.oneShot && this.time >= this.oneShotEnd) { this.oneShot.fadeOut(0.2); this.oneShot = null; }
    // poses dépendant de l'état
    if (this.pose === 'none' || this.pose === 'swim' || this.pose === 'crouch') {
      const want: Pose = opts.swimming ? 'swim' : opts.crouch ? 'crouch' : 'none';
      if (want !== this.pose) this.setPose(want);
    }
    const posed = this.pose !== 'none';
    // pose nage / accroupi en mouvement
    if (this.pose === 'swim' || this.pose === 'crouch') {
      const moving = speed > 0.3;
      const fwd = this.actions.get(this.pose === 'swim' ? 'Swim_Fwd_Loop' : 'Crouch_Fwd_Loop')!;
      const idle = this.poseAction!;
      if (moving && !fwd.isRunning()) { fwd.reset().fadeIn(0.2).play(); idle.fadeOut(0.2); }
      if (!moving && fwd.isRunning() && fwd.getEffectiveWeight() > 0.5) { fwd.fadeOut(0.2); idle.reset().fadeIn(0.2).play(); }
    } else {
      for (const n of ['Swim_Fwd_Loop', 'Crouch_Fwd_Loop']) { const a = this.actions.get(n); if (a?.isRunning() && a.getEffectiveWeight() > 0) a.fadeOut(0.2); }
    }
    // poids de locomotion (cycles synchronisés en phase)
    const w = [0, 0, 0, 0];
    if (!posed) {
      if (speed < 0.05) w[0] = 1;
      else {
        let k = 0;
        while (k < 3 && speed > LOCO_SPEED[k + 1]) k++;
        if (k >= 3) w[3] = 1;
        else { const t = (speed - LOCO_SPEED[k]) / (LOCO_SPEED[k + 1] - LOCO_SPEED[k]); w[k] = 1 - t; w[k + 1] = t; }
      }
    }
    const oneShotW = this.oneShot ? this.oneShot.getEffectiveWeight() : 0;
    let lead = 1;
    for (let k = 1; k < 4; k++) if (w[k] > w[lead]) lead = k;
    const leadA = this.loco[lead];
    const phase = leadA.time / leadA.getClip().duration;
    for (let k = 0; k < 4; k++) {
      const a = this.loco[k];
      const cur = a.getEffectiveWeight();
      const target = w[k] * (1 - oneShotW * 0.85);
      a.setEffectiveWeight(cur + (target - cur) * Math.min(1, dt * 10));
      if (k > 0) {
        a.timeScale = speed > 0.05 ? Math.max(0.6, Math.min(1.4, speed / LOCO_SPEED[Math.max(1, k)])) : 1;
        if (k !== lead && w[k] > 0) a.time = phase * a.getClip().duration;
      }
    }
    this.mixer.update(dt);
    if (this.ikEnabled && opts.grounded && !posed && this.groundAt) this.legIK(dt);
  }

  private accDt = 0;

  /** IK analytique à deux os : chaque pied est posé sur le relief réel, le bassin s'abaisse si nécessaire. */
  private legIK(dt: number): void {
    const ground = this.groundAt!;
    this.root.updateMatrixWorld(true);
    const rootY = this.root.position.y;
    const legs: [string, string, string][] = [['UpperLegL', 'LowerLegL', 'FootL'], ['UpperLegR', 'LowerLegR', 'FootR']];
    const deltas: number[] = [];
    const feet: THREE.Vector3[] = [];
    for (const [, , f] of legs) {
      const foot = this.bones[f];
      if (!foot) return;
      const p = foot.getWorldPosition(new THREE.Vector3());
      feet.push(p);
      const g = ground(p.x, p.z);
      deltas.push(g - rootY);
    }
    // abaissement du bassin pour que le pied le plus bas touche le sol
    const drop = Math.min(0, Math.min(...deltas));
    this.hipsOffset += (Math.max(-0.35, drop) - this.hipsOffset) * Math.min(1, dt * 12);
    this.model.position.y = this.baseModelY() + this.hipsOffset;
    this.model.updateMatrixWorld(true);
    legs.forEach(([a, b, c], i) => {
      const A = this.bones[a]!, B = this.bones[b]!, C = this.bones[c]!;
      const pc = C.getWorldPosition(new THREE.Vector3());
      // hauteur de la cheville au-dessus du sol dans l'animation (pied à plat ≈ 0,08 m)
      const animLift = pc.y - (rootY + this.hipsOffset);
      const target = pc.clone();
      target.y = rootY + deltas[i] + Math.max(0, animLift);
      if (Math.abs(target.y - pc.y) < 0.005) return;
      twoBoneIK(A, B, C, target);
    });
  }

  private baseY: number | null = null;
  private baseModelY(): number {
    if (this.baseY === null) this.baseY = this.model.position.y;
    return this.baseY;
  }

  /** Précalcule n poses du cycle de marche en géométries statiques (couleurs des matériaux en couleurs de sommets),
   *  pour la foule lointaine dessinée par instances. Le personnage doit être à l'origine, sans rotation. */
  bakeWalk(n: number, action?: string): { frames: THREE.BufferGeometry[]; duration: number } {
    const walk = (action ? this.actions.get(action) : null) ?? this.loco[1];
    for (const a of this.actions.values()) a.setEffectiveWeight(0);
    walk.play();
    walk.setEffectiveWeight(1);
    const dur = walk.getClip().duration || 1;
    const frames: THREE.BufferGeometry[] = [];
    this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0);
    for (let k = 0; k < n; k++) {
      this.mixer.setTime((k / n) * dur);
      this.root.updateMatrixWorld(true);
      const parts: THREE.BufferGeometry[] = [];
      const v = new THREE.Vector3();
      this.model.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh) return;
        const src = m.geometry, pos = src.attributes.position, cnt = pos.count;
        const P = new Float32Array(cnt * 3), C = new Float32Array(cnt * 3);
        const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
        const base = mats[0]?.color ?? new THREE.Color(0.5, 0.5, 0.5);
        for (let i = 0; i < cnt; i++) {
          v.fromBufferAttribute(pos, i);
          if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
          v.applyMatrix4(m.matrixWorld);
          P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
          C[i * 3] = base.r; C[i * 3 + 1] = base.g; C[i * 3 + 2] = base.b;
        }
        if (src.index && src.groups.length > 1) for (const gr of src.groups) {
          const c = mats[gr.materialIndex ?? 0]?.color;
          if (!c) continue;
          for (let j = gr.start; j < gr.start + gr.count; j++) { const id = src.index.getX(j); C[id * 3] = c.r; C[id * 3 + 1] = c.g; C[id * 3 + 2] = c.b; }
        }
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.BufferAttribute(P, 3));
        gg.setAttribute('color', new THREE.BufferAttribute(C, 3));
        if (src.index) gg.setIndex(src.index.clone());
        parts.push(gg);
      });
      const merged = mergeGeometries(parts, false)!;
      merged.computeVertexNormals();
      merged.computeBoundingSphere();
      frames.push(merged);
    }
    this.mixer.setTime(0);
    return { frames, duration: dur };
  }

  showHead(v: boolean): void { for (const h of this.headMeshes) h.visible = v; }

  private tintMats: THREE.MeshStandardMaterial[] | null = null;
  private tintOrig: THREE.Color[] = [];
  /** Teinte le vêtement principal (premier matériau qui n'est ni peau, ni yeux, ni cheveux). */
  setTint(c: number | null): void {
    if (!this.tintMats) {
      this.tintMats = [];
      const seen = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      let target: string | null = null;
      this.model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const out = mats.map((mat) => {
          const name = mat.name;
          if (/skin|eye|hair|brow|white|black/i.test(name)) return mat;
          if (target === null) target = name;
          if (name !== target) return mat;
          let cl = seen.get(mat);
          if (!cl) { cl = (mat as THREE.MeshStandardMaterial).clone(); seen.set(mat, cl); this.tintMats!.push(cl); this.tintOrig.push(cl.color.clone()); }
          return cl;
        });
        m.material = Array.isArray(m.material) ? out : out[0];
      });
    }
    this.tintMats.forEach((m, i) => { if (c === null) m.color.copy(this.tintOrig[i]); else m.color.set(c).multiplyScalar(0.55); });
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** IK à deux os (D. Holden, « Simple Two Joint IK ») appliquée aux rotations locales de three.js. */
export function twoBoneIK(A: THREE.Object3D, B: THREE.Object3D, C: THREE.Object3D, t: THREE.Vector3): void {
  A.getWorldPosition(_a); B.getWorldPosition(_b); C.getWorldPosition(_c);
  const lab = _b.distanceTo(_a), lcb = _c.distanceTo(_b);
  const lat = Math.max(0.01, Math.min(t.distanceTo(_a), lab + lcb - 0.002));
  const ca = _c.clone().sub(_a).normalize(), ba = _b.clone().sub(_a).normalize();
  const ab = _a.clone().sub(_b).normalize(), cb = _c.clone().sub(_b).normalize();
  const ta = t.clone().sub(_a).normalize();
  const ac_ab_0 = Math.acos(clamp(ca.dot(ba)));
  const ba_bc_0 = Math.acos(clamp(ab.dot(cb)));
  const ac_at_0 = Math.acos(clamp(ca.dot(ta)));
  const ac_ab_1 = Math.acos(clamp((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)));
  const ba_bc_1 = Math.acos(clamp((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb)));
  const axis0 = new THREE.Vector3().crossVectors(ca, ba);
  if (axis0.lengthSq() < 1e-10) return;
  axis0.normalize();
  const axis1 = new THREE.Vector3().crossVectors(ca, ta);
  const aGr = A.getWorldQuaternion(new THREE.Quaternion());
  const bGr = B.getWorldQuaternion(new THREE.Quaternion());
  const aInv = aGr.clone().invert(), bInv = bGr.clone().invert();
  _q1.setFromAxisAngle(axis0.clone().applyQuaternion(aInv), ac_ab_1 - ac_ab_0);
  _q2.setFromAxisAngle(axis0.clone().applyQuaternion(bInv), ba_bc_1 - ba_bc_0);
  if (axis1.lengthSq() > 1e-10) _q3.setFromAxisAngle(axis1.normalize().applyQuaternion(aInv), ac_at_0);
  else _q3.identity();
  A.quaternion.multiply(_q1.multiply(_q3));
  B.quaternion.multiply(_q2);
  A.updateMatrixWorld(true);
}
