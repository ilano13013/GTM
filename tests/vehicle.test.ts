import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Physics, RAPIER } from '../src/physics/Physics';
import { Vehicle } from '../src/actors/Vehicle';

/** Véhicule de test sans modèle 3D (dimensions d'une berline Kenney à l'échelle du jeu). */
function testVehicle(): Vehicle {
  const v = new Vehicle('sedan', 0xff0000);
  const anyV = v as unknown as { wheels: THREE.Object3D[]; wheelBase: THREE.Vector3[]; bodyMeshes: THREE.Mesh[] };
  v.halfExtents.set(1.0, 0.95, 2.2);
  for (const [x, z] of [[0.89, -1.17], [-0.89, -1.17], [0.89, 1.17], [-0.89, 1.17]]) {
    const w = new THREE.Object3D();
    v.root.add(w);
    anyV.wheels.push(w);
    anyV.wheelBase.push(new THREE.Vector3(x, 0.53, z));
  }
  anyV.bodyMeshes.push(new THREE.Mesh());
  return v;
}

describe('physique des véhicules (Rapier)', () => {
  let phys: Physics;
  beforeAll(async () => {
    phys = new Physics();
    await phys.init();
    // sol plat de 400 × 400 m
    phys.world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
  });

  const run = (v: Vehicle, seconds: number, throttle: number, steer = 0, brake = 0) => {
    for (let i = 0; i < seconds * 60; i++) {
      v.drive(1 / 60, throttle, brake, steer, false);
      phys.step(1 / 60);
      v.sync(1 / 60, 0);
      v.checkImpact();
    }
  };

  it('se pose sur ses roues sans se retourner ni s\'abîmer', () => {
    const v = testVehicle();
    v.spawnPhysics(phys, new THREE.Vector3(0, 0, 0), 0);
    run(v, 3, 0);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(v.root.quaternion);
    expect(up.y).toBeGreaterThan(0.98);
    expect(v.health).toBeGreaterThan(900);
    for (let i = 0; i < 4; i++) expect(v.controller.wheelIsInContact(i)).toBe(true);
    const lv = v.body.linvel();
    expect(Math.hypot(lv.x, lv.z)).toBeLessThan(0.3);
    v.removePhysics(phys);
  });

  it('avance vers l\'avant (+Z local) à l\'accélération et freine', () => {
    const v = testVehicle();
    v.spawnPhysics(phys, new THREE.Vector3(20, 0, 0), 0);
    run(v, 1, 0);
    run(v, 4, 1);
    expect(v.forwardSpeed).toBeGreaterThan(8);
    expect(v.root.position.z).toBeGreaterThan(10);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(v.root.quaternion);
    expect(up.y).toBeGreaterThan(0.95);
    run(v, 4, 0, 0, 1);
    expect(Math.abs(v.forwardSpeed)).toBeLessThan(2);
    v.removePhysics(phys);
  });

  it('tourne à droite quand on braque à droite (direction négative = droite)', () => {
    const v = testVehicle();
    v.spawnPhysics(phys, new THREE.Vector3(-40, 0, 0), 0);
    run(v, 1, 0);
    run(v, 2, 1);
    const h0 = v.heading;
    run(v, 1.5, 0.6, -1);
    // cap : atan2(x, z) ; vers la droite en regardant +Z = vers -X → le cap diminue
    let d = v.heading - h0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    expect(d).toBeLessThan(-0.2);
    v.removePhysics(phys);
  });

  it('marche arrière', () => {
    const v = testVehicle();
    v.spawnPhysics(phys, new THREE.Vector3(60, 0, 0), 0);
    run(v, 1, 0);
    run(v, 3, 0, 0, 1);
    expect(v.forwardSpeed).toBeLessThan(-2);
    v.removePhysics(phys);
  });

  it('ne dépasse pas sa vitesse maximale', () => {
    const v = testVehicle();
    v.spawnPhysics(phys, new THREE.Vector3(-80, 0, -150), 0);
    run(v, 1, 0);
    run(v, 14, 1);
    expect(v.forwardSpeed).toBeGreaterThan(25);
    expect(v.forwardSpeed).toBeLessThan(v.spec.maxSpeed * 1.05);
    v.removePhysics(phys);
  });

  it('un choc frontal contre un mur abîme le véhicule', () => {
    phys.world.createCollider(RAPIER.ColliderDesc.cuboid(5, 3, 0.5).setTranslation(100, 1.5, 45));
    const v = testVehicle();
    v.spawnPhysics(phys, new THREE.Vector3(100, 0, 0), 0);
    run(v, 1, 0);
    run(v, 8, 1);
    expect(v.health).toBeLessThan(1000);
    expect(v.root.position.z).toBeLessThan(45);
    v.removePhysics(phys);
  });
});
