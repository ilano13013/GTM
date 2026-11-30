// Caméra : 3e personne orbitale avec collision, épaule en visée, 1re personne, poursuite et habitacle en véhicule.
import * as THREE from 'three';
import type { Input } from '../core/Input';
import type { Physics } from '../physics/Physics';
import type { Player } from './Player';

export type CamMode = 'third' | 'first';

export class CameraRig {
  yaw = Math.PI;
  pitch = -0.18;
  distance = 4.2;
  mode: CamMode = 'third';
  vehicleMode: 'chase' | 'hood' | 'interior' = 'chase';
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private lagYaw = 0;
  sensitivity = 1;
  invertY = false;
  private freeLookTimer = 0;
  shake = 0;
  cinematic: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;

  constructor(public camera: THREE.PerspectiveCamera, private phys: Physics) {}

  update(dt: number, input: Input, player: Player, groundY: (x: number, z: number) => number, baseFov: number): void {
    if (this.cinematic) {
      this.pos.lerp(this.cinematic.pos, Math.min(1, dt * 2));
      this.look.lerp(this.cinematic.target, Math.min(1, dt * 2.5));
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.look);
      return;
    }
    const sens = 0.0024 * this.sensitivity;
    const dx = input.mouseDX * sens + input.lookX * dt * 2.6;
    const dy = (input.mouseDY * sens + input.lookY * dt * 2.0) * (this.invertY ? -1 : 1);
    this.yaw -= dx;
    this.pitch = Math.max(-1.25, Math.min(0.7, this.pitch - dy));
    if (Math.abs(dx) + Math.abs(dy) > 0.0005) this.freeLookTimer = 1.6;
    else this.freeLookTimer -= dt;
    if (input.wasPressed('camera')) {
      if (player.mount) this.vehicleMode = this.vehicleMode === 'chase' ? 'interior' : this.vehicleMode === 'interior' ? 'hood' : 'chase';
      else this.mode = this.mode === 'third' ? 'first' : 'third';
    }
    if (input.wheel) this.distance = Math.max(2, Math.min(9, this.distance + input.wheel * 0.5));

    let fov = baseFov;
    const v = player.mount;
    const shakeOff = new THREE.Vector3((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, 0);
    this.shake = Math.max(0, this.shake - dt * 2);
    if (v) {
      player.char.showHead(this.vehicleMode !== 'interior');
      const he = v.halfExtents;
      const fwd = v.forward(new THREE.Vector3());
      const vHeading = Math.atan2(fwd.x, fwd.z);
      // la caméra revient derrière le véhicule quand on ne la manipule pas
      if (this.freeLookTimer <= 0 && v.speed > 2) {
        let d = vHeading + Math.PI - this.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.yaw += d * Math.min(1, dt * 2.2);
        this.pitch += (-0.16 - this.pitch) * Math.min(1, dt * 1.5);
      }
      if (input.isDown('lookBack')) this.lagYaw = vHeading; else this.lagYaw = this.yaw;
      const yaw = input.isDown('lookBack') ? vHeading : this.yaw;
      if (this.vehicleMode === 'interior' || this.vehicleMode === 'hood') {
        const seat = v.seatOffset.clone();
        if (this.vehicleMode === 'hood') seat.set(0, he.y * 2 + 0.1, he.z * 0.6);
        else seat.y += 0.75;
        const p = seat.applyMatrix4(v.root.matrixWorld);
        this.camera.position.copy(p);
        const lookDir = new THREE.Vector3(Math.sin(this.yaw + Math.PI), this.pitch * 0.6, Math.cos(this.yaw + Math.PI));
        if (this.freeLookTimer <= 0) lookDir.copy(fwd).setY(fwd.y + this.pitch * 0.3);
        this.camera.lookAt(p.clone().add(lookDir));
        fov = baseFov + 5;
      } else {
        const dist = Math.max(5.5, he.z * 2.6) + Math.min(3, v.speed * 0.05);
        const target = v.root.position.clone().add(new THREE.Vector3(0, he.y * 1.6 + 0.6, 0));
        const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(yaw) * Math.cos(this.pitch));
        const want = target.clone().addScaledVector(dir, dist);
        const hit = this.phys.ray(target.x, target.y, target.z, dir.x, dir.y, dir.z, dist);
        if (hit) want.copy(target).addScaledVector(dir, Math.max(1.5, hit.toi - 0.3));
        want.y = Math.max(want.y, groundY(want.x, want.z) + 0.5);
        this.pos.lerp(want, Math.min(1, dt * 9));
        this.camera.position.copy(this.pos).add(shakeOff);
        this.camera.lookAt(target);
        fov = baseFov + Math.min(14, v.speed * 0.28);
      }
    } else {
      player.char.showHead(this.mode !== 'first');
      // mort : la caméra suit le corps (ragdoll)
      const p = player.char.ragdoll && !player.char.ragdoll.frozen ? player.char.ragdoll.hips.add(new THREE.Vector3(0, -0.9, 0)) : player.char.root.position;
      if (this.mode === 'first') {
        const head = new THREE.Vector3(0, player.crouching ? 1.15 : 1.66, 0.12).applyAxisAngle(new THREE.Vector3(0, 1, 0), player.heading).add(p);
        this.camera.position.copy(head);
        const dir = new THREE.Vector3(Math.sin(this.yaw + Math.PI) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw + Math.PI) * Math.cos(this.pitch));
        this.camera.lookAt(head.clone().add(dir));
        // en 1re personne, le corps suit la caméra
        player.heading = this.yaw + Math.PI;
      } else {
        const aim = player.aiming;
        const dist = aim ? 1.6 : this.distance;
        const shoulder = aim ? 0.55 : 0.35;
        const height = player.crouching ? 1.15 : player.swimming ? 0.2 : 1.55;
        const target = p.clone().add(new THREE.Vector3(0, height, 0));
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        target.addScaledVector(right, shoulder);
        const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
        const want = target.clone().addScaledVector(dir, dist);
        const hit = this.phys.ray(target.x, target.y, target.z, dir.x, dir.y, dir.z, dist + 0.2);
        if (hit) want.copy(target).addScaledVector(dir, Math.max(0.4, hit.toi - 0.25));
        want.y = Math.max(want.y, groundY(want.x, want.z) + 0.3);
        this.pos.lerp(want, Math.min(1, dt * (aim ? 18 : 14)));
        if (this.pos.distanceTo(want) > 6) this.pos.copy(want);
        this.camera.position.copy(this.pos).add(shakeOff);
        this.look.lerp(target, Math.min(1, dt * 20));
        this.camera.lookAt(target);
        if (aim) fov = baseFov - 18;
        if (player.sprinting) fov = baseFov + 6;
      }
    }
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
  }

  /** Direction de visée (pour les tirs) : centre de l'écran. */
  aimRay(): { origin: THREE.Vector3; dir: THREE.Vector3 } {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return { origin: this.camera.position.clone(), dir };
  }
}
