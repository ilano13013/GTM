// Retargeting : clips de la Universal Animation Library (Quaternius, squelette « DEF-* »)
// vers les personnages modulaires Quaternius (squelette « Hips / Abdomen / … »).
// Méthode : rotation monde relative à la pose de repos (pose T), recalculée dans l'espace local de la cible.
// Adapté du module de retargeting de WARBOUND (même auteur).
import * as THREE from 'three';
import { Assets } from './Assets';

const san = (s: string) => s.replace(/\s/g, '_').replace(/[[\].:/]/g, '');

// UAL1 (nomenclature Unreal) -> personnages modulaires Quaternius
const CORE: [string, string][] = [
  ['pelvis', 'Hips'], ['spine_01', 'Abdomen'], ['spine_02', 'Torso'], ['spine_03', 'Chest'], ['neck_01', 'Neck'], ['Head', 'Head'],
];
for (const [s, t] of [['l', 'L'], ['r', 'R']]) CORE.push(
  [`clavicle_${s}`, `Shoulder.${t}`], [`upperarm_${s}`, `UpperArm.${t}`], [`lowerarm_${s}`, `LowerArm.${t}`], [`hand_${s}`, `Hand.${t}`],
  [`thigh_${s}`, `UpperLeg.${t}`], [`calf_${s}`, `LowerLeg.${t}`], [`foot_${s}`, `Foot.${t}`],
);
const HIPS = 'pelvis';

function boneMap(target: THREE.Object3D): Map<string, THREE.Object3D> {
  const byName = new Map<string, THREE.Object3D>();
  target.traverse((o) => { if (o.name) byName.set(o.name, o); });
  const map = new Map<string, THREE.Object3D>();
  for (const [s, t] of CORE) { const b = byName.get(san(t)) ?? byName.get(t); if (b) map.set(s, b); }
  for (const [side, T] of [['l', 'L'], ['r', 'R']]) {
    for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      const cap = f[0].toUpperCase() + f.slice(1);
      const tgt = [1, 2, 3, 4].map((n) => byName.get(san(`${cap}${n}.${T}`))).filter((x): x is THREE.Object3D => !!x);
      const src = [1, 2, 3].map((n) => `${f}_0${n}_${side}`);
      const pairs: [string, THREE.Object3D][] = tgt.length >= 3 ? src.map((s, i) => [s, tgt[i]]) : tgt.length === 2 ? [[src[1], tgt[0]], [src[2], tgt[1]]] : [];
      for (const [s, t] of pairs) map.set(s, t);
    }
  }
  return map;
}

let srcScene: THREE.Object3D | null = null;
let srcMixer: THREE.AnimationMixer | null = null;
const srcRest = new Map<string, THREE.Quaternion>();
const srcHipsRest = new THREE.Vector3();
const ANIM_KEY = 'anims/ual1';

function prepareSource(): boolean {
  if (srcScene) return true;
  const g = Assets.gltf(ANIM_KEY);
  if (!g) return false;
  srcScene = g.scene.clone(true);
  srcMixer = new THREE.AnimationMixer(srcScene);
  const tpose = g.animations.find((a) => a.name === 'A_TPose');
  if (tpose) { const a = srcMixer.clipAction(tpose); a.play(); srcMixer.update(0); }
  srcScene.updateMatrixWorld(true);
  srcScene.traverse((o) => { srcRest.set(o.name, o.getWorldQuaternion(new THREE.Quaternion())); });
  srcScene.getObjectByName(HIPS)?.getWorldPosition(srcHipsRest);
  srcMixer.stopAllAction();
  return true;
}

const cache = new Map<string, Map<string, THREE.AnimationClip>>();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();

/** Clips convertis pour un squelette (mis en cache par clé ; `target` doit être en pose de repos). */
export function retargetClips(skeletonKey: string, target: THREE.Object3D, names: string[], fps = 30): Map<string, THREE.AnimationClip> {
  let out = cache.get(skeletonKey);
  if (!out) { out = new Map(); cache.set(skeletonKey, out); }
  const missing = names.filter((n) => !out!.has(n));
  if (!missing.length || !prepareSource()) return out;
  const g = Assets.gltf(ANIM_KEY)!;
  const map = boneMap(target);
  target.updateMatrixWorld(true);
  const tRestWorld = new Map<THREE.Object3D, THREE.Quaternion>();
  const order: THREE.Object3D[] = [];
  target.traverse((o) => { order.push(o); tRestWorld.set(o, o.getWorldQuaternion(new THREE.Quaternion())); });
  const mapped = new Map<THREE.Object3D, string>();
  for (const [s, t] of map) mapped.set(t, s);
  const hips = map.get(HIPS);
  const hipsRestW = hips ? hips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  const hipsParentInv = hips && hips.parent ? hips.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  const ratio = srcHipsRest.y > 0.01 ? hipsRestW.y / srcHipsRest.y : 1;
  const topQ = new Map<THREE.Object3D, THREE.Quaternion>();
  const srcNodes = new Map<string, THREE.Object3D>();
  srcScene!.traverse((o) => srcNodes.set(o.name, o));
  for (const name of missing) {
    const clip = g.animations.find((a) => a.name === name);
    if (!clip) continue;
    srcMixer!.stopAllAction();
    const action = srcMixer!.clipAction(clip); action.play();
    const n = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(n);
    const qVals = new Map<THREE.Object3D, Float32Array>();
    for (const t of map.values()) qVals.set(t, new Float32Array(n * 4));
    const pVals = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = Math.min(clip.duration, (i / (n - 1)) * clip.duration);
      times[i] = t; action.time = t; srcMixer!.update(0); srcScene!.updateMatrixWorld(true);
      topQ.clear();
      for (const o of order) {
        const parentW = o.parent && topQ.has(o.parent) ? topQ.get(o.parent)! : o.parent ? tRestWorld.get(o.parent) || o.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
        const sName = mapped.get(o);
        let w: THREE.Quaternion;
        if (sName && srcNodes.has(sName)) {
          srcNodes.get(sName)!.getWorldQuaternion(_q);
          w = _q.multiply(_q2.copy(srcRest.get(sName)!).invert()).multiply(tRestWorld.get(o)!).clone();
          const local = _q2.copy(parentW).invert().multiply(w);
          local.toArray(qVals.get(o)!, i * 4);
        } else w = parentW.clone().multiply(o.quaternion);
        topQ.set(o, w);
      }
      if (hips) {
        srcNodes.get(HIPS)!.getWorldPosition(_v);
        _v.sub(srcHipsRest).multiplyScalar(ratio).add(hipsRestW).applyMatrix4(hipsParentInv);
        _v.toArray(pVals, i * 3);
      }
    }
    const tracks: THREE.KeyframeTrack[] = [];
    for (const [o, vals] of qVals) tracks.push(new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, vals));
    if (hips) tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, pVals));
    out.set(name, new THREE.AnimationClip(name, clip.duration, tracks));
    srcMixer!.stopAllAction();
  }
  return out;
}

/** Os du haut du corps (pour superposer visée / coups sur la locomotion). */
export function isUpperBone(name: string): boolean {
  return /Abdomen|Torso|Chest|Neck|Head|Shoulder|Arm|Hand|Index|Middle|Ring|Pinky|Thumb/.test(name);
}

export function splitClip(clip: THREE.AnimationClip, upper: boolean): THREE.AnimationClip {
  const tracks = clip.tracks.filter((t) => isUpperBone(t.name.split('.')[0]) === upper);
  return new THREE.AnimationClip(clip.name + (upper ? '_up' : '_low'), clip.duration, tracks);
}

/** Supprime la translation horizontale des hanches (locomotion « sur place », le déplacement vient du jeu). */
export function inPlace(clip: THREE.AnimationClip): THREE.AnimationClip {
  const c = clip.clone();
  for (const t of c.tracks) {
    if (!t.name.endsWith('.position')) continue;
    const v = t.values;
    const x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
  return c;
}
