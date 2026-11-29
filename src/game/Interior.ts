// Intérieurs jouables : appartement du personnage (studio fictif du Panier). L'intérieur est une pièce
// modulaire placée hors du monde visible ; la porte d'entrée est positionnée sur une vraie rue du Panier.
import * as THREE from 'three';
import { RAPIER, Groups, groups } from '../physics/Physics';
import { bus } from '../core/EventBus';
import type { Game } from './Game';
import type { PlayerSystem, Interactable } from './PlayerSystem';
import type { CharacterModel } from '../assets/Assets';

const BASE = new THREE.Vector3(0, -600, 0);

export class Interior {
  group = new THREE.Group();
  inside = false;
  door: THREE.Vector3;
  private colliders: RAPIER.Collider[] = [];
  private lights: THREE.Light[] = [];
  onSleep: (() => void) | null = null;
  private outfits: CharacterModel[] = ['m_casual', 'm_casual2', 'm_suit', 'm_worker', 'm_beach', 'm_punk', 'f_casual', 'f_formal', 'f_suit', 'f_worker', 'f_punk'];

  constructor(private game: Game, private ps: PlayerSystem, doorXZ: [number, number]) {
    const g = game;
    const y = g.world.heights.height(doorXZ[0], doorXZ[1]);
    this.door = new THREE.Vector3(doorXZ[0], y, doorXZ[1]);
    this.build();
    g.scene.add(this.group);
    this.group.visible = false;
    // porte extérieure : marqueur visible
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.3, 0.12), new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: 0.6 }));
    doorMesh.position.copy(this.door).add(new THREE.Vector3(0, 1.15, 0));
    g.scene.add(doorMesh);
    const it: Interactable = { id: 'apt_enter', pos: this.door, radius: 2.2, label: 'entrer dans votre appartement', active: () => !this.inside, action: () => this.enter() };
    ps.interactables.push(it);
    const P = (x: number, z: number) => BASE.clone().add(new THREE.Vector3(x, 0, z));
    ps.interactables.push(
      { id: 'apt_exit', pos: P(0, 3.6), radius: 1.4, label: 'sortir', active: () => this.inside, action: () => this.exit() },
      { id: 'apt_bed', pos: P(-2.6, -2.4), radius: 1.6, label: 'dormir (sauvegarde, +8 h)', active: () => this.inside, action: () => this.sleep() },
      { id: 'apt_wardrobe', pos: P(2.9, -2.6), radius: 1.3, label: 'changer de tenue', active: () => this.inside, action: () => this.changeOutfit() },
      { id: 'apt_fridge', pos: P(2.9, 1.6), radius: 1.3, label: 'manger (8 €)', active: () => this.inside, action: () => this.eat() },
    );
  }

  private build(): void {
    const g = this.game;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe9dcc6, roughness: 0.9, map: g.mats.textures.plaster });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xc8a27c, roughness: 0.7, map: g.mats.textures.cobble });
    const tileMat = new THREE.MeshStandardMaterial({ color: 0xb4532a, roughness: 0.6 }); // tomettes provençales
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.5 });
    const fabric = new THREE.MeshStandardMaterial({ color: 0x2f5d7c, roughness: 0.95 });
    const W = 7, D = 8, H = 3.2;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, collide = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      if (collide) {
        geo.computeBoundingBox();
        const s = new THREE.Vector3(); geo.boundingBox!.getSize(s);
        this.colliderDescs.push({ x: BASE.x + x, y: BASE.y + y, z: BASE.z + z, hx: s.x / 2, hy: s.y / 2, hz: s.z / 2 });
      }
      return m;
    };
    add(new THREE.BoxGeometry(W, 0.2, D), tileMat, 0, -0.1, 0, true);
    add(new THREE.BoxGeometry(W, 0.2, D), white, 0, H + 0.1, 0);
    add(new THREE.BoxGeometry(0.2, H, D), wallMat, -W / 2, H / 2, 0, true);
    add(new THREE.BoxGeometry(0.2, H, D), wallMat, W / 2, H / 2, 0, true);
    add(new THREE.BoxGeometry(W, H, 0.2), wallMat, 0, H / 2, -D / 2, true);
    add(new THREE.BoxGeometry(W, H, 0.2), wallMat, 0, H / 2, D / 2, true);
    // fenêtre avec persiennes vertes et vue lumineuse
    const glow = new THREE.MeshBasicMaterial({ color: 0xbfe2ff });
    add(new THREE.PlaneGeometry(1.4, 1.7), glow, -W / 2 + 0.11, 1.7, -0.5).rotation.y = Math.PI / 2;
    for (const dz of [-1.35, 0.35]) add(new THREE.BoxGeometry(0.05, 1.8, 0.7), new THREE.MeshStandardMaterial({ color: 0x3f6b48 }), -W / 2 + 0.15, 1.7, dz);
    // lit
    add(new THREE.BoxGeometry(1.6, 0.45, 2.1), wood, -2.4, 0.23, -2.6, true);
    add(new THREE.BoxGeometry(1.5, 0.2, 2.0), fabric, -2.4, 0.55, -2.6);
    add(new THREE.BoxGeometry(1.2, 0.15, 0.4), white, -2.4, 0.7, -3.4);
    // armoire
    add(new THREE.BoxGeometry(1.2, 2.2, 0.6), wood, 2.9, 1.1, -3.4, true);
    // cuisine : plan de travail et frigo
    add(new THREE.BoxGeometry(0.7, 0.9, 2.4), white, 3.1, 0.45, 0.5, true);
    add(new THREE.BoxGeometry(0.7, 1.9, 0.7), new THREE.MeshStandardMaterial({ color: 0xd8dde0, metalness: 0.4, roughness: 0.3 }), 3.1, 0.95, 2.0, true);
    // table et chaises
    add(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 20), wood, 0.5, 0.75, 0.6);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8), wood, 0.5, 0.37, 0.6, true);
    // canapé
    add(new THREE.BoxGeometry(2.0, 0.5, 0.8), fabric, -2.3, 0.25, 1.8, true);
    add(new THREE.BoxGeometry(2.0, 0.6, 0.2), fabric, -2.3, 0.7, 2.15);
    // affiche de l'OM ? non : affiche originale « Marseille, mer & soleil »
    const c = document.createElement('canvas'); c.width = 256; c.height = 360;
    const x = c.getContext('2d')!;
    const grd = x.createLinearGradient(0, 0, 0, 360); grd.addColorStop(0, '#ffb347'); grd.addColorStop(0.6, '#ff6f61'); grd.addColorStop(0.61, '#1b5e8c'); grd.addColorStop(1, '#0b3a52');
    x.fillStyle = grd; x.fillRect(0, 0, 256, 360);
    x.fillStyle = '#fff3c4'; x.beginPath(); x.arc(128, 200, 50, Math.PI, 0); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 36px Arial'; x.textAlign = 'center'; x.fillText('MARSEILLE', 128, 60); x.font = '20px Arial'; x.fillText('mer & soleil', 128, 92);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    add(new THREE.PlaneGeometry(0.9, 1.26), new THREE.MeshStandardMaterial({ map: tex }), 0, 1.8, -D / 2 + 0.11);
    // porte intérieure
    add(new THREE.BoxGeometry(1.1, 2.2, 0.1), wood, 0, 1.1, D / 2 - 0.12);
    const l1 = new THREE.PointLight(0xffe2b8, 8, 12, 1.5); l1.position.set(0, 2.9, 0);
    const l2 = new THREE.PointLight(0xbfe2ff, 4, 8, 1.5); l2.position.set(-3, 1.8, -0.5);
    this.group.add(l1, l2);
    this.lights.push(l1, l2);
    this.group.position.copy(BASE);
    void floorMat;
  }

  private colliderDescs: { x: number; y: number; z: number; hx: number; hy: number; hz: number }[] = [];

  enter(): void {
    const g = this.game;
    if (g.player.vehicle) return;
    this.inside = true;
    g.indoor = true;
    this.group.visible = true;
    for (const d of this.colliderDescs) {
      this.colliders.push(g.phys.world.createCollider(RAPIER.ColliderDesc.cuboid(d.hx, d.hy, d.hz).setTranslation(d.x, d.y, d.z).setCollisionGroups(groups(Groups.STATIC, 0xffff))));
    }
    g.player.teleport(BASE.clone().add(new THREE.Vector3(0, 0.05, 2.8)), Math.PI);
    g.rig.yaw = 0;
    g.rig.distance = 2.6;
    g.scene.fog = null;
    bus.emit('notify', { text: 'Votre studio du Panier', kind: 'info', ms: 2000 });
  }

  exit(): void {
    const g = this.game;
    this.inside = false;
    g.indoor = false;
    this.group.visible = false;
    for (const c of this.colliders) g.phys.world.removeCollider(c, false);
    this.colliders = [];
    g.scene.fog = g.env.fog;
    g.rig.distance = 4.2;
    g.player.teleport(this.door.clone().add(new THREE.Vector3(0, 0.1, 1.2)), 0);
  }

  private sleep(): void {
    const g = this.game;
    g.clock.minutes += 8 * 60;
    if (g.clock.minutes >= 1440) { g.clock.minutes -= 1440; g.clock.day++; }
    g.player.stats.health = g.player.stats.maxHealth;
    g.player.stats.stamina = 100;
    bus.emit('notify', { text: `Bonne nuit… Il est ${g.clock.label()}. Partie sauvegardée.`, kind: 'info' });
    this.onSleep?.();
  }

  private async changeOutfit(): Promise<void> {
    const g = this.game;
    const i = this.outfits.indexOf(g.player.outfit);
    const next = this.outfits[(i + 1) % this.outfits.length];
    await g.player.changeOutfit(next, g.scene);
    g.player.char.groundAt = g.groundY;
    bus.emit('notify', { text: 'Nouvelle tenue !', kind: 'info', ms: 1500 });
  }

  private eat(): void {
    const g = this.game;
    if (!g.economy.pay(8, 'Courses : panisses et pan bagnat')) return;
    g.player.stats.hunger = 0;
    g.player.stats.health = Math.min(g.player.stats.maxHealth, g.player.stats.health + 30);
    g.player.char.play('PickUp_Table');
    bus.emit('notify', { text: 'Miam ! Santé et faim restaurées.', kind: 'info' });
  }
}
