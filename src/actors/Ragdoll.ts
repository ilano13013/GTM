// Ragdoll physique : 11 corps rigides Rapier (bassin, buste, tête, bras, avant-bras, cuisses, jambes)
// reliés par des articulations sphériques. À l'activation, l'animation s'arrête et les os du squelette
// suivent les corps simulés. Les transformations d'origine sont restaurées à la libération (réutilisation).
import * as THREE from 'three';
import { RAPIER, Groups, groups, type Physics } from '../physics/Physics';
import type { Character } from './Character';

interface Part { bone: THREE.Bone; body: RAPIER.RigidBody; parent: number }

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
      r.parts.push({ bone, body, parent });
    });
    char.ragdoll = r;
    Ragdoll.active.push(r);
    return r;
  }

  /** Recopie l'état physique dans le squelette (appelé à chaque image par le personnage). */
  sync(dt: number): void {
    this.age += dt;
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
