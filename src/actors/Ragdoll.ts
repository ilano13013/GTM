// Ragdoll physique : 11 corps rigides Rapier (bassin, buste, tête, bras, avant-bras, cuisses, jambes)
// reliés par des articulations sphériques. À l'activation, l'animation s'arrête et les os du squelette
// suivent les corps simulés. Les transformations d'origine sont restaurées à la libération (réutilisation).
import * as THREE from 'three';
import { RAPIER, Groups, groups, type Physics } from '../physics/Physics';
import type { Character } from './Character';

interface Part {
  bone: THREE.Bone; body: RAPIER.RigidBody; parent: number;
  /** rotation relative au parent dans la pose de départ */
  rest: THREE.Quaternion;
  /** limite : cône (angle max) ou charnière (axe local, plage de flexion, écart hors-plan) */
  limit: { cone: number } | { axis: THREE.Vector3; lo: number; hi: number; swing: number } | null;
}

/** limites articulaires (radians) : cônes pour tête, buste, épaules, hanches ; charnières pour genoux et coudes */
const CONE: Record<string, number> = { Chest: 0.55, Head: 0.75, UpperArmL: 1.9, UpperArmR: 1.9, UpperLegL: 1.3, UpperLegR: 1.3 };
const HINGE: Record<string, [number, number, 'back' | 'front']> = { LowerLegL: [0, 2.3, 'back'], LowerLegR: [0, 2.3, 'back'], LowerArmL: [0, 2.4, 'front'], LowerArmR: [0, 2.4, 'front'] };

/** os simulé, os « bout » (longueur du segment), rayon, parent (index) */
const SPEC: [string, string | null, number, number][] = [
  ['Hips', 'Chest', 0.13, -1],
  ['Chest', 'Neck', 0.14, 0],
  ['Head', null, 0.11, 1],
  ['UpperArmL', 'LowerArmL', 0.055, 1], ['LowerArmL', 'HandL', 0.045, 3],
  ['UpperArmR', 'LowerArmR', 0.055, 1], ['LowerArmR', 'HandR', 0.045, 5],
  ['UpperLegL', 'LowerLegL', 0.075, 0], ['LowerLegL', 'FootL', 0.06, 7],
  ['UpperLegR', 'LowerLegR', 0.075, 0], ['LowerLegR', 'FootR', 0.06, 9],
];

const UP = new THREE.Vector3(0, 1, 0);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qd = new THREE.Quaternion(), qt = new THREE.Quaternion(), qs = new THREE.Quaternion();
const ID = new THREE.Quaternion();

export class Ragdoll {
  static active: Ragdoll[] = [];
  static MAX = 6;
  private parts: Part[] = [];
  private saved: { bone: THREE.Bone; q: THREE.Quaternion; p: THREE.Vector3 }[] = [];
  private joints: RAPIER.ImpulseJoint[] = [];
  age = 0;

  private constructor(private char: Character, private phys: Physics) {}

  /** Crée un ragdoll à partir de la pose actuelle. `impulse` : vitesse initiale (m/s) donnée au corps. */
  static create(char: Character, phys: Physics, impulse: THREE.Vector3): Ragdoll | null {
    const bones = char.bones;
    if (!phys.isReady || !SPEC.every(([b]) => bones[b])) return null;
    while (Ragdoll.active.length >= Ragdoll.MAX) Ragdoll.active[0].release(true);
    const r = new Ragdoll(char, phys);
    char.model.updateMatrixWorld(true);
    for (const b of Object.values(bones)) if (b) r.saved.push({ bone: b, q: b.quaternion.clone(), p: b.position.clone() });
    const w = phys.world;
    // repère du personnage : gauche (hanche droite → hanche gauche), avant = gauche × haut
    const lw = bones.UpperLegL!.getWorldPosition(new THREE.Vector3()).sub(bones.UpperLegR!.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
    const fw = new THREE.Vector3().crossVectors(lw, UP).normalize();
    SPEC.forEach(([name, endName, rad, parent]) => {
      const bone = bones[name]!;
      const pos = bone.getWorldPosition(new THREE.Vector3());
      const rot = bone.getWorldQuaternion(new THREE.Quaternion());
      const end = endName && bones[endName] ? bones[endName]!.getWorldPosition(new THREE.Vector3()) : pos.clone().add(new THREE.Vector3(0, 0.22, 0).applyQuaternion(rot));
      const seg = end.clone().sub(pos);
      const len = Math.max(0.08, seg.length());
      const local = seg.clone().applyQuaternion(rot.clone().invert());
      const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(rot)
        .setLinearDamping(0.3).setAngularDamping(2.5).setCcdEnabled(true).setLinvel(impulse.x, impulse.y, impulse.z));
      const colRot = new THREE.Quaternion().setFromUnitVectors(UP, local.clone().normalize());
      const mid = local.clone().multiplyScalar(0.5);
      const half = Math.max(0.01, len / 2 - rad);
      w.createCollider(RAPIER.ColliderDesc.capsule(half, rad).setTranslation(mid.x, mid.y, mid.z).setRotation(colRot).setDensity(name === 'Hips' || name === 'Chest' ? 900 : 1000)
        .setFriction(0.9).setCollisionGroups(groups(Groups.NPC, Groups.STATIC | Groups.VEHICLE)), body);
      if (parent >= 0) {
        const pb = r.parts[parent].body;
        const pt = pb.translation(), pr = pb.rotation();
        const a1 = pos.clone().sub(new THREE.Vector3(pt.x, pt.y, pt.z)).applyQuaternion(new THREE.Quaternion(pr.x, pr.y, pr.z, pr.w).invert());
        const j = w.createImpulseJoint(RAPIER.JointData.spherical({ x: a1.x, y: a1.y, z: a1.z }, { x: 0, y: 0, z: 0 }), pb, body, true);
        j.setContactsEnabled(false);
        r.joints.push(j);
      }
      let rest = new THREE.Quaternion();
      let limit: Part['limit'] = null;
      if (parent >= 0) {
        const pr = r.parts[parent].body.rotation();
        rest = new THREE.Quaternion(pr.x, pr.y, pr.z, pr.w).invert().multiply(rot);
        if (CONE[name]) limit = { cone: CONE[name] };
        const h = HINGE[name];
        if (h) {
          // axe de flexion = axe latéral du corps, exprimé dans le repère local du segment ; signe choisi pour que
          // les genoux plient vers l'arrière et les coudes vers l'avant
          const axis = lw.clone().applyQuaternion(rot.clone().invert());
          const segW = seg.clone().normalize();
          const bent = segW.clone().applyAxisAngle(lw, 0.5);
          const towards = bent.sub(segW).dot(fw);
          const ok = h[2] === 'back' ? towards < 0 : towards > 0;
          if (!ok) axis.negate();
          limit = { axis, lo: h[0] - 0.05, hi: h[1], swing: 0.25 };
        }
      }
      r.parts.push({ bone, body, parent, rest, limit });
    });
    char.ragdoll = r;
    Ragdoll.active.push(r);
    return r;
  }

  /** Recopie l'état physique dans le squelette (appelé à chaque image par le personnage). */
  sync(dt: number): void {
    this.age += dt;
    if (this.age < 8) this.enforceLimits();
    for (let i = 0; i < this.parts.length; i++) {
      const { bone, body } = this.parts[i];
      const t = body.translation(), q = body.rotation();
      const parent = bone.parent!;
      parent.updateMatrixWorld(true);
      // position imposée pour chaque segment (certains os, comme les cuisses, ne descendent pas du bassin)
      v1.set(t.x, t.y, t.z);
      parent.worldToLocal(v1);
      bone.position.copy(v1);
      parent.getWorldQuaternion(q1);
      q2.set(q.x, q.y, q.z, q.w);
      bone.quaternion.copy(q1.invert().multiply(q2));
      bone.updateMatrixWorld(true);
    }
    // gel après stabilisation (économie CPU)
    if (this.age > 8) for (const p of this.parts) if (!p.body.isSleeping()) p.body.sleep();
  }

  /** Ramène chaque segment dans ses limites articulaires (correction de la rotation autour du pivot, qui est
   *  l'articulation elle-même : le joint n'est donc pas disloqué) et amortit la vitesse angulaire relative. */
  private enforceLimits(): void {
    for (const part of this.parts) {
      if (!part.limit || part.parent < 0) continue;
      const pb = this.parts[part.parent].body, cb = part.body;
      const pr = pb.rotation(), cr = cb.rotation();
      qa.set(pr.x, pr.y, pr.z, pr.w);
      qb.set(cr.x, cr.y, cr.z, cr.w);
      // delta = rest⁻¹ · (parent⁻¹ · enfant)
      qd.copy(part.rest).invert().multiply(qa.clone().invert().multiply(qb));
      if (qd.w < 0) { qd.x = -qd.x; qd.y = -qd.y; qd.z = -qd.z; qd.w = -qd.w; }
      let changed = false;
      const L = part.limit;
      if ('cone' in L) {
        const ang = 2 * Math.acos(Math.min(1, qd.w));
        if (ang > L.cone) { qd.slerpQuaternions(ID, qd.clone(), L.cone / ang); changed = true; }
      } else {
        // décomposition « swing-twist » autour de l'axe de la charnière
        const proj = qd.x * L.axis.x + qd.y * L.axis.y + qd.z * L.axis.z;
        qt.set(L.axis.x * proj, L.axis.y * proj, L.axis.z * proj, qd.w).normalize();
        let twist = 2 * Math.atan2(proj, qd.w);
        qs.copy(qd).multiply(qt.clone().invert());
        let swing = 2 * Math.acos(Math.min(1, Math.abs(qs.w)));
        if (twist < L.lo || twist > L.hi) { twist = Math.max(L.lo, Math.min(L.hi, twist)); changed = true; }
        if (swing > L.swing) { qs.slerpQuaternions(ID, qs.clone(), L.swing / swing); swing = L.swing; changed = true; }
        if (changed) qd.copy(qs).multiply(qt.setFromAxisAngle(L.axis, twist));
      }
      if (!changed) continue;
      const target = qa.clone().multiply(part.rest).multiply(qd);
      cb.setRotation({ x: target.x, y: target.y, z: target.z, w: target.w }, true);
      const pv = pb.angvel(), cv = cb.angvel();
      cb.setAngvel({ x: (cv.x + pv.x) / 2, y: (cv.y + pv.y) / 2, z: (cv.z + pv.z) / 2 }, true);
    }
  }

  /** Position du bassin (suivi caméra, nettoyage). */
  get hips(): THREE.Vector3 { const t = this.parts[0].body.translation(); return new THREE.Vector3(t.x, t.y, t.z); }

  release(keepPose = false): void {
    const w = this.phys.world;
    for (const j of this.joints) w.removeImpulseJoint(j, false);
    for (const p of this.parts) w.removeRigidBody(p.body);
    this.parts = [];
    this.joints = [];
    Ragdoll.active = Ragdoll.active.filter((x) => x !== this);
    if (!keepPose) for (const s of this.saved) { s.bone.quaternion.copy(s.q); s.bone.position.copy(s.p); }
    if (this.char.ragdoll === this) this.char.ragdoll = keepPose ? this.char.ragdoll : null;
    this.frozen = keepPose;
  }

  /** ragdoll libéré mais pose conservée (limite atteinte) */
  frozen = false;
}
