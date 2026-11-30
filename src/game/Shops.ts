// Commerces fictifs placés dans de vraies rues de Marseille : boulangerie, bar, supérette, salle de sport,
// boutique de vêtements et boîte de nuit. Chaque commerce a un intérieur jouable (pièce modulaire hors du
// monde visible), des horaires, des achats, peut être braqué ou racheté (revenus quotidiens).
import * as THREE from 'three';
import { RAPIER, Groups, groups } from '../physics/Physics';
import { bus } from '../core/EventBus';
import { Character } from '../actors/Character';
import type { CharacterModel } from '../assets/Assets';
import { lonLatToLocal } from '../world/Landmarks';
import { EdgeFlag } from '../world/types';
import type { Game } from './Game';
import type { PlayerSystem } from './PlayerSystem';
import type { AudioSystem } from '../audio/AudioSystem';
import type { Police } from './Police';

export type ShopKind = 'boulangerie' | 'bar' | 'superette' | 'sport' | 'vetements' | 'club';

export interface ShopDef {
  id: string; kind: ShopKind; name: string; street: string; lon: number; lat: number;
  open: number; close: number; price: number; income: number;
}

/** Enseignes fictives ; seules les rues sont réelles. */
export const SHOPS: ShopDef[] = [
  { id: 'boul_panier', kind: 'boulangerie', name: 'Fournil du Panier', street: 'rue du Panier', lon: 5.36795, lat: 43.29905, open: 6, close: 20, price: 85000, income: 420 },
  { id: 'bar_rive', kind: 'bar', name: 'Bar des Pointus', street: 'quai de Rive-Neuve', lon: 5.37045, lat: 43.29265, open: 7, close: 25, price: 140000, income: 650 },
  { id: 'sup_cane', kind: 'superette', name: 'Supérette Canebière', street: 'La Canebière', lon: 5.37905, lat: 43.29780, open: 7, close: 23, price: 120000, income: 560 },
  { id: 'gym_cast', kind: 'sport', name: 'Phocée Fitness', street: 'avenue du Prado', lon: 5.38330, lat: 43.28430, open: 6, close: 23, price: 160000, income: 600 },
  { id: 'vet_ferr', kind: 'vetements', name: 'Atelier Saint-Ferréol', street: 'rue Saint-Ferréol', lon: 5.37760, lat: 43.29330, open: 10, close: 19, price: 180000, income: 700 },
  { id: 'club_jul', kind: 'club', name: 'Le Sémaphore', street: 'cours Julien', lon: 5.38290, lat: 43.29395, open: 23, close: 30, price: 320000, income: 1400 },
];

const KIND_LABEL: Record<ShopKind, string> = { boulangerie: 'Boulangerie', bar: 'Bar', superette: 'Supérette', sport: 'Salle de sport', vetements: 'Vêtements', club: 'Boîte de nuit' };
const OUTFITS: [CharacterModel, string, number][] = [
  ['m_casual', 'Sweat et jean', 60], ['m_casual2', 'Blouson cuir', 120], ['m_suit', 'Costume', 380], ['m_worker', 'Tenue de chantier', 70],
  ['m_beach', 'Tenue de plage', 45], ['m_punk', 'Style punk', 140], ['f_casual', 'Décontracté (F)', 60], ['f_formal', 'Tailleur (F)', 260],
  ['f_suit', 'Costume (F)', 380], ['f_worker', 'Tenue de travail (F)', 70], ['f_punk', 'Style punk (F)', 140],
];
const TINTS: [string, number][] = [['Bleu OM', 0x2c9ad6], ['Blanc', 0xf1efe9], ['Noir', 0x1d1d1f], ['Rouge', 0xb3261e], ['Vert pin', 0x2f6b3f], ['Sable', 0xcdb38a], ['Jaune mimosa', 0xf2c230]];

type ColliderDesc = { x: number; y: number; z: number; hx: number; hy: number; hz: number };
type Item = [string, number, () => void];
interface ShopState { def: ShopDef; door: THREE.Vector3; base: THREE.Vector3; group: THREE.Group | null; npcs: Character[]; lastRobbed: number }

export class Shops {
  list: ShopState[] = [];
  owned = new Set<string>();
  current: ShopState | null = null;
  private colliders: RAPIER.Collider[] = [];
  private colliderDescs: { x: number; y: number; z: number; hx: number; hy: number; hz: number }[] = [];
  private lastDay = -1;
  private prevRadio = -1;
  /** Séances de musculation réussies (augmente l'endurance et la force). */
  fitness = 0;
  private repWindow = 0;
  private reps = 0;
  private lifting = false;

  constructor(private game: Game, private ps: PlayerSystem, private audio: AudioSystem, private police: Police, private stats: Record<string, number>) {
    SHOPS.forEach((def, i) => {
      const [x, z] = lonLatToLocal(def.lon, def.lat);
      const n = game.world.graph.nearestEdge(x, z, (e) => !!(e.flags & EdgeFlag.Ped), 80);
      const dx = n ? n.px : x, dz = n ? n.pz : z;
      const door = new THREE.Vector3(dx, game.world.heights.height(dx, dz), dz);
      const base = new THREE.Vector3(60 + i * 40, -600, 0);
      const st: ShopState = { def, door, base, group: null, npcs: [], lastRobbed: -1e9 };
      this.list.push(st);
      this.buildSign(st);
      const P = (ox: number, oz: number) => base.clone().add(new THREE.Vector3(ox, 0, oz));
      const inside = () => this.current === st;
      ps.interactables.push(
        { id: `shop_in_${def.id}`, pos: door, radius: 2.4, label: `entrer : ${def.name} (${KIND_LABEL[def.kind]})`, active: () => !this.current && !game.player.mount, action: () => this.enter(st) },
        { id: `shop_out_${def.id}`, pos: P(0, 5.2), radius: 1.5, label: 'sortir', active: inside, action: () => this.exit() },
        { id: `shop_buy_${def.id}`, pos: P(0, -2.4), radius: 1.8, label: this.counterLabel(def.kind), active: inside, action: () => this.counter(st) },
        { id: `shop_rob_${def.id}`, pos: P(1.6, -2.4), radius: 1.2, label: 'braquer la caisse', active: () => inside() && game.player.weapon === 'pistolet' && !this.owned.has(def.id), action: () => this.rob(st) },
        { id: `shop_own_${def.id}`, pos: P(-3.6, -4.4), radius: 1.4, label: '', active: inside, action: () => this.office(st) },
      );
      const own = ps.interactables[ps.interactables.length - 1];
      Object.defineProperty(own, 'label', { get: () => (this.owned.has(def.id) ? 'bureau du gérant : relever la caisse' : `racheter le commerce (${def.price.toLocaleString('fr-FR')} €)`) });
      if (def.kind === 'sport') ps.interactables.push({ id: 'gym_bench', pos: P(-2.5, 1.5), radius: 1.4, label: 'musculation (appuyez sur E en rythme)', active: () => inside() && !this.lifting, action: () => this.startLift() });
      if (def.kind === 'club') ps.interactables.push({ id: 'club_dance', pos: P(0, 0.5), radius: 2.5, label: 'danser', active: () => inside() && game.player.char.pose !== 'dance', action: () => this.dance() });
    });
  }

  isOpen(def: ShopDef, minutes = this.game.clock.minutes): boolean {
    const h = minutes / 60;
    return def.close > 24 ? h >= def.open || h < def.close - 24 : h >= def.open && h < def.close;
  }

  private counterLabel(k: ShopKind): string {
    return { boulangerie: 'acheter (navettes, pan bagnat…)', bar: 'commander au comptoir', superette: 'passer à la caisse', sport: 'abonnement / boisson', vetements: 'essayer et acheter des vêtements', club: 'commander au bar' }[k];
  }

  private buildSign(st: ShopState): void {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const x = c.getContext('2d')!;
    const col = { boulangerie: '#7a4a1e', bar: '#1d4f6e', superette: '#2f6b3f', sport: '#b3261e', vetements: '#2b2b2b', club: '#4b1d6e' }[st.def.kind];
    x.fillStyle = col; x.fillRect(0, 0, 512, 96);
    x.fillStyle = '#fff'; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(st.def.name, 256, 50);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
    sign.position.copy(st.door).add(new THREE.Vector3(0, 3.1, 0));
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.1, 6), new THREE.MeshStandardMaterial({ color: 0x333333 }));
    post.position.copy(st.door).add(new THREE.Vector3(0, 1.55, 0));
    // orientation : face à la rue (approximation : face au sud/est selon la tangente du trottoir)
    const n = this.game.world.graph.nearestEdge(st.door.x, st.door.z, () => true, 20);
    if (n) { const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }; this.game.world.graph.sample(n.edge, n.s, p); sign.rotation.y = Math.atan2(p.dx, p.dz) + Math.PI / 2; }
    this.game.scene.add(sign, post);
  }

  // ----------------------------------------------------------------------------------------------
  private async build(st: ShopState): Promise<void> {
    const g = this.game;
    const group = new THREE.Group();
    st.group = group;
    group.position.copy(st.base);
    const k = st.def.kind;
    const W = 10, D = 12, H = 3.6;
    const descs: typeof this.colliderDescs = [];
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, collide = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
      group.add(m);
      if (collide) {
        geo.computeBoundingBox();
        const s = new THREE.Vector3(); geo.boundingBox!.getSize(s);
        descs.push({ x: st.base.x + x, y: st.base.y + y, z: st.base.z + z, hx: s.x / 2, hy: s.y / 2, hz: s.z / 2 });
      }
      return m;
    };
    const M = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
    const theme = {
      boulangerie: { wall: 0xf1e2c4, floor: 0xb4532a }, bar: { wall: 0xd8c7a6, floor: 0x5a4030 }, superette: { wall: 0xeef0ee, floor: 0xbfc3c4 },
      sport: { wall: 0x3a3f45, floor: 0x26292c }, vetements: { wall: 0xf4f1ec, floor: 0xa98563 }, club: { wall: 0x16121e, floor: 0x0d0b12 },
    }[k];
    const wall = M(theme.wall, { map: g.mats.textures.plaster, roughness: 0.9 });
    add(new THREE.BoxGeometry(W, 0.2, D), M(theme.floor), 0, -0.1, 0, true);
    add(new THREE.BoxGeometry(W, 0.2, D), M(k === 'club' ? 0x050408 : 0xf2f0ea), 0, H + 0.1, 0);
    add(new THREE.BoxGeometry(0.2, H, D), wall, -W / 2, H / 2, 0, true);
    add(new THREE.BoxGeometry(0.2, H, D), wall, W / 2, H / 2, 0, true);
    add(new THREE.BoxGeometry(W, H, 0.2), wall, 0, H / 2, -D / 2, true);
    add(new THREE.BoxGeometry(W, H, 0.2), wall, 0, H / 2, D / 2, true);
    // vitrine côté rue (lumière du jour)
    add(new THREE.PlaneGeometry(6, 2.2), new THREE.MeshBasicMaterial({ color: k === 'club' ? 0x221133 : 0xcfe6f5 }), 0, 1.6, D / 2 - 0.11).rotation.y = Math.PI;
    add(new THREE.BoxGeometry(1.2, 2.3, 0.1), M(0x3a2a1a), 0, 1.15, D / 2 - 0.13);
    // comptoir
    const counterMat = M(k === 'bar' || k === 'boulangerie' ? 0x7a5232 : k === 'club' ? 0x2a1f3a : 0xdddddd, { roughness: 0.45 });
    add(new THREE.BoxGeometry(5, 1.05, 0.8), counterMat, 0, 0.53, -3.4, true);
    add(new THREE.BoxGeometry(5.1, 0.06, 0.9), M(0x9a9a9a, { metalness: 0.5, roughness: 0.3 }), 0, 1.08, -3.4);
    // caisse
    add(new THREE.BoxGeometry(0.4, 0.25, 0.35), M(0x222222), 1.6, 1.24, -3.4);
    // bureau du gérant
    add(new THREE.BoxGeometry(1.4, 0.75, 0.7), M(0x5a4030), -3.6, 0.38, -5.0, true);
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    switch (k) {
      case 'boulangerie': {
        add(new THREE.BoxGeometry(5, 0.35, 0.7), M(0xe8e1d4, { roughness: 0.2, transparent: true, opacity: 0.6 }), 0, 1.28, -3.4);
        const bread = M(0xc58a3e, { roughness: 0.8 });
        for (let i = 0; i < 14; i++) add(new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), bread, -2.2 + i * 0.32, 1.85, -5.7).rotation.z = Math.PI / 2 + rnd(-0.1, 0.1);
        for (let i = 0; i < 10; i++) add(new THREE.SphereGeometry(0.09, 8, 6), bread, -2 + i * 0.3, 1.2, -3.35);
        add(new THREE.BoxGeometry(5, 0.05, 0.4), M(0x7a5232), 0, 1.7, -5.7);
        break;
      }
      case 'bar': {
        for (let i = 0; i < 4; i++) {
          const x = -3 + (i % 2) * 6, z = 0.5 + Math.floor(i / 2) * 2.8;
          add(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 16), M(0xdedad2), x, 0.75, z);
          add(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 8), M(0x222222), x, 0.37, z, true);
        }
        const bottles = [0x2f6b3f, 0x8a5a1e, 0xe8d89a, 0x6e1d1d];
        for (let i = 0; i < 18; i++) add(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 8), M(bottles[i % 4], { roughness: 0.15, transparent: true, opacity: 0.8 }), -2.4 + i * 0.28, 1.95, -5.75);
        add(new THREE.BoxGeometry(5.4, 0.05, 0.4), M(0x7a5232), 0, 1.78, -5.75);
        // écran de télé (match)
        add(new THREE.PlaneGeometry(1.6, 0.9), new THREE.MeshBasicMaterial({ color: 0x2e8b3a }), 4.88, 2.4, 0).rotation.y = -Math.PI / 2;
        break;
      }
      case 'superette': {
        const cols = [0xd94f3d, 0x3d7fd9, 0xf2c230, 0x5cb85c, 0xffffff];
        for (let r = 0; r < 3; r++) {
          const x = -3 + r * 3;
          add(new THREE.BoxGeometry(0.8, 1.8, 5), M(0xcfd2d4, { metalness: 0.3 }), x, 0.9, 1.8, true);
          for (let s = 0; s < 3; s++) for (let i = 0; i < 12; i++) add(new THREE.BoxGeometry(0.85, 0.28, 0.3), M(cols[(i + s + r) % cols.length]), x, 0.4 + s * 0.55, -0.3 + i * 0.38);
        }
        add(new THREE.BoxGeometry(0.8, 1.9, 4), M(0xf4f7f8, { metalness: 0.4, roughness: 0.2 }), 4.5, 0.95, 2, true);
        break;
      }
      case 'sport': {
        const metal = M(0x8c9196, { metalness: 0.8, roughness: 0.3 });
        add(new THREE.BoxGeometry(0.5, 0.45, 1.6), M(0x111111), -2.5, 0.23, 1.5, true);
        add(new THREE.CylinderGeometry(0.025, 0.025, 1.8, 8), metal, -2.5, 1.05, 1.0).rotation.z = Math.PI / 2;
        for (const s of [-0.8, 0.8]) add(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 18), M(0x1a1a1a), -2.5 + s, 1.05, 1.0).rotation.z = Math.PI / 2;
        for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.8, 1.4, 1.8), M(0x2b2b2b), 3.6, 0.7, -0.5 + i * 2.4, true);
        add(new THREE.PlaneGeometry(9, 2.4), M(0xaab8c4, { metalness: 1, roughness: 0.05 }), 0, 1.7, -5.88);
        break;
      }
      case 'vetements': {
        const cols = TINTS.map((t) => t[1]);
        for (const x of [-3, 3]) {
          add(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 6), M(0x999999, { metalness: 0.8 }), x, 1.6, 1.5).rotation.x = Math.PI / 2;
          for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(0.5, 0.7, 0.04), M(cols[i % cols.length], { roughness: 0.95 }), x, 1.15, 0.5 + i * 0.25).rotation.y = Math.PI / 2;
        }
        add(new THREE.PlaneGeometry(0.9, 2), M(0xc8d4dc, { metalness: 1, roughness: 0.05 }), -4.88, 1.2, -1).rotation.y = Math.PI / 2;
        break;
      }
      case 'club': {
        add(new THREE.BoxGeometry(6, 0.1, 6), M(0x1a1030, { emissive: 0x3b1a6e, emissiveIntensity: 0.6 }), 0, 0.05, 0.8);
        add(new THREE.BoxGeometry(2, 1.1, 0.8), M(0x111111), 0, 0.55, 4.6, true); // cabine du DJ
        break;
      }
    }
    // éclairage
    if (k === 'club') {
      const cols = [0xff2a6d, 0x05d9e8, 0x9b5de5, 0xf2c230];
      cols.forEach((c, i) => { const l = new THREE.PointLight(c, 18, 10, 1.4); l.position.set(-3 + i * 2, 3, 0.8); group.add(l); });
    } else {
      const l = new THREE.PointLight(0xfff1dc, 14, 16, 1.3); l.position.set(0, 3.2, 0); group.add(l);
      const l2 = new THREE.PointLight(0xfff1dc, 8, 12, 1.4); l2.position.set(0, 3.2, -4); group.add(l2);
    }
    group.add(new THREE.AmbientLight(0xffffff, k === 'club' ? 0.15 : 0.35));
    g.scene.add(group);
    this.colliderDescs = descs;
    (st as ShopState & { descs?: typeof descs }).descs = descs;
    // personnel et clients
    const staff: [CharacterModel, number, number, number, 'talk' | 'dance' | 'none'][] = [[k === 'club' ? 'm_punk' : k === 'sport' ? 'm_beach' : 'f_worker', 0, -4.3, 0, 'none']];
    if (k === 'bar') staff.push(['m_casual2', -3, 1.0, Math.PI / 2, 'talk'], ['f_casual', 3, 3.3, -Math.PI / 2, 'talk']);
    if (k === 'club') staff.push(['f_punk', -1.2, 0.2, 0.6, 'dance'], ['m_casual', 1.3, 1.6, -2, 'dance'], ['f_casual', 0.6, -0.6, 3, 'dance'], ['m_casual2', -1.5, 2.2, 2.4, 'dance']);
    if (k === 'superette' || k === 'vetements') staff.push(['f_casual', 1.5, 2.5, 2, 'none']);
    for (const [m, x, z, h, pose] of staff) {
      try {
        const c = await Character.create(m);
        c.root.position.set(x, 0, z);
        c.root.rotation.y = h;
        c.groundAt = null;
        if (pose !== 'none') c.setPose(pose);
        group.add(c.root);
        st.npcs.push(c);
      } catch { /* modèle indisponible : commerce sans personnage */ }
    }
  }

  async enter(st: ShopState): Promise<void> {
    const g = this.game;
    if (g.player.mount || this.current) return;
    const open = this.isOpen(st.def);
    if (!open && !this.owned.has(st.def.id)) {
      bus.emit('notify', { text: `${st.def.name} est fermé. Horaires : ${st.def.open} h – ${st.def.close % 24} h.`, kind: 'info' });
      return;
    }
    if (!st.group) await this.build(st);
    this.current = st;
    st.group!.visible = true;
    g.indoor = true;
    const descs = (st as ShopState & { descs?: ColliderDesc[] }).descs ?? [];
    for (const d of descs) this.colliders.push(g.phys.world.createCollider(RAPIER.ColliderDesc.cuboid(d.hx, d.hy, d.hz).setTranslation(d.x, d.y, d.z).setCollisionGroups(groups(Groups.STATIC, 0xffff))));
    g.player.teleport(st.base.clone().add(new THREE.Vector3(0, 0.05, 4.6)), Math.PI);
    g.rig.yaw = 0;
    g.rig.distance = 3;
    g.scene.fog = null;
    if (st.def.kind === 'club' || st.def.kind === 'bar') {
      this.prevRadio = this.audio.radioIndex;
      this.audio.setRadio(st.def.kind === 'club' ? 0 : 3);
      this.audio.forceRadio = true;
    }
    bus.emit('notify', { text: `${st.def.name} — ${st.def.street}${this.owned.has(st.def.id) ? ' (votre commerce)' : ''}`, kind: 'info', ms: 2200 });
  }

  exit(): void {
    const g = this.game;
    const st = this.current;
    if (!st) return;
    this.current = null;
    st.group!.visible = false;
    g.indoor = false;
    for (const c of this.colliders) g.phys.world.removeCollider(c, false);
    this.colliders = [];
    g.scene.fog = g.env.fog;
    g.rig.distance = 4.2;
    if (g.player.char.pose === 'dance') g.player.char.setPose('none');
    if (this.audio.forceRadio) { this.audio.forceRadio = false; this.audio.setRadio(this.prevRadio); }
    this.lifting = false;
    g.player.teleport(st.door.clone().add(new THREE.Vector3(0, 0.1, 0)), 0);
  }

  // ----------------------------------------------------------------------------------------------
  private buy(price: number, label: string, effect: () => void): void {
    if (!this.game.economy.pay(price, label)) { bus.emit('notify', { text: 'Fonds insuffisants.', kind: 'warn' }); return; }
    effect();
    this.game.player.char.play('PickUp_Table');
  }

  /** Menu du comptoir (choix cyclique : chaque appui propose l'article suivant). */
  private menuIndex = 0;
  private counter(st: ShopState): void {
    const p = this.game.player, s = p.stats;
    const heal = (n: number) => { s.health = Math.min(s.maxHealth, s.health + n); };
    const table: Record<ShopKind, Item[]> = {
      boulangerie: [
        ['Navettes de Saint-Victor', 4, () => { s.hunger = Math.max(0, s.hunger - 30); heal(10); }],
        ['Pan bagnat', 7, () => { s.hunger = 0; heal(35); }],
        ['Fougasse aux olives', 5, () => { s.hunger = Math.max(0, s.hunger - 50); heal(20); }],
      ],
      bar: [['Café serré', 2, () => { s.stamina = 100; }], ['Panisses', 5, () => { s.hunger = Math.max(0, s.hunger - 40); heal(15); }], ['Diabolo menthe', 3, () => { s.stamina = 100; heal(5); }]],
      superette: [
        ['Trousse de soins', 25, () => { this.medkits++; bus.emit('notify', { text: `Trousse de soins rangée (${this.medkits}). Touche K pour l'utiliser.`, kind: 'info' }); }],
        ['Sandwich et eau', 6, () => { s.hunger = 0; heal(25); }],
        ['Boisson énergisante', 3, () => { s.stamina = 100; }],
        ['Canne à pêche', 35, () => { this.onRod?.(); bus.emit('notify', { text: 'Canne à pêche achetée : approchez-vous d\'un quai ou des rochers (E : pêcher).', kind: 'info', ms: 4000 }); }],
      ],
      sport: [['Shaker protéiné', 4, () => { s.stamina = 100; heal(10); }], ['Séance de sauna', 12, () => { heal(60); }]],
      vetements: OUTFITS.map(([m, label, price]) => [label, price, () => void this.wear(m)] as [string, number, () => void])
        .concat(TINTS.map(([label, c]) => [`Teinture : ${label}`, 30, () => { p.setTint(c); }] as [string, number, () => void])),
      club: [['Cocktail sans alcool', 9, () => { s.stamina = 100; }], ['Entrée carré VIP', 150, () => { this.stats.respect = (this.stats.respect ?? 0) + 5; bus.emit('notify', { text: '+5 respect. Les habitués vous saluent.', kind: 'info' }); }]],
    };
    const items = table[st.def.kind];
    const [label, price, effect] = items[this.menuIndex % items.length];
    this.menuIndex++;
    const next = items[this.menuIndex % items.length];
    this.buy(price, `${st.def.name} : ${label}`, effect);
    bus.emit('notify', { text: `${label} (${price} €). Prochain article : ${next[0]} (${next[1]} €) — appuyez à nouveau sur E.`, kind: 'money', ms: 3500 });
  }

  medkits = 0;
  onRod: (() => void) | null = null;
  useMedkit(): void {
    const s = this.game.player.stats;
    if (this.medkits <= 0) { bus.emit('notify', { text: 'Aucune trousse de soins (Supérette Canebière).', kind: 'warn' }); return; }
    this.medkits--;
    s.health = Math.min(s.maxHealth, s.health + 60);
    bus.emit('notify', { text: `Soigné ! Trousses restantes : ${this.medkits}`, kind: 'info' });
  }

  private async wear(m: CharacterModel): Promise<void> {
    const g = this.game;
    await g.player.changeOutfit(m, g.scene);
    g.player.char.groundAt = g.groundY;
    bus.emit('notify', { text: 'Nouvelle tenue !', kind: 'info', ms: 1500 });
  }

  private rob(st: ShopState): void {
    const g = this.game;
    if ((g.clock.day * 1440 + g.clock.minutes) - st.lastRobbed < 24 * 60) { bus.emit('notify', { text: 'La caisse est vide, elle a déjà été vidée aujourd\'hui.', kind: 'warn' }); return; }
    st.lastRobbed = (g.clock.day * 1440 + g.clock.minutes);
    const amount = Math.round(150 + Math.random() * (st.def.income * 0.8));
    g.economy.earn(amount, `Braquage : ${st.def.name}`);
    for (const n of st.npcs) n.play('Hit_Chest');
    bus.emit('notify', { text: `Vous avez pris ${amount} € dans la caisse. L'alarme est déclenchée !`, kind: 'police' });
    const d = st.door;
    bus.emit('crime', { kind: 'shooting', x: d.x, z: d.z, severity: 3 });
    this.police.setLevel(Math.max(this.police.level, 2));
  }

  private office(st: ShopState): void {
    const g = this.game, def = st.def;
    if (this.owned.has(def.id)) {
      const pending = Math.round(this.pending.get(def.id) ?? 0);
      if (pending <= 0) { bus.emit('notify', { text: `Caisse relevée. Revenu estimé : ~${def.income} € par jour.`, kind: 'info' }); return; }
      this.pending.set(def.id, 0);
      g.economy.earn(pending, `Recette : ${def.name}`);
      bus.emit('notify', { text: `Vous relevez la recette : ${pending} €.`, kind: 'money' });
      return;
    }
    if (!g.economy.pay(def.price, `Rachat : ${def.name}`)) { bus.emit('notify', { text: `Il faut ${def.price.toLocaleString('fr-FR')} € pour racheter ${def.name}.`, kind: 'warn' }); return; }
    this.owned.add(def.id);
    bus.emit('notify', { text: `Vous êtes le nouveau gérant de ${def.name} ! Recette quotidienne : ~${def.income} €.`, kind: 'money', ms: 5000 });
    this.onChange?.();
  }
  onChange: (() => void) | null = null;
  /** Recettes en attente (relevées au bureau ou virées automatiquement chaque nuit à 50 %). */
  pending = new Map<string, number>();

  private startLift(): void {
    this.lifting = true;
    this.reps = 0;
    this.repWindow = 0;
    this.game.player.char.setPose('crouch');
    bus.emit('notify', { text: 'Appuyez sur E quand la barre est verte : 10 répétitions.', kind: 'info', ms: 3000 });
  }

  private dance(): void {
    const g = this.game;
    g.player.char.setPose('dance');
    bus.emit('notify', { text: 'Vous dansez ! (déplacez-vous pour arrêter)', kind: 'info', ms: 2000 });
  }

  /** Jauge de musculation (0–1) affichée par le HUD ; null hors séance. */
  liftGauge: number | null = null;

  private gaugeEl: HTMLDivElement | null = null;
  private drawGauge(): void {
    if (this.liftGauge === null) { if (this.gaugeEl) this.gaugeEl.style.display = 'none'; return; }
    if (!this.gaugeEl) {
      this.gaugeEl = document.createElement('div');
      this.gaugeEl.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);width:260px;height:18px;border-radius:9px;background:linear-gradient(90deg,#444 0%,#444 80%,#2e9d4a 80%);border:2px solid #fff;z-index:20';
      const cur = document.createElement('i');
      cur.style.cssText = 'position:absolute;top:-4px;width:6px;height:22px;background:#fff;border-radius:3px';
      this.gaugeEl.appendChild(cur);
      document.body.appendChild(this.gaugeEl);
    }
    this.gaugeEl.style.display = 'block';
    (this.gaugeEl.firstChild as HTMLElement).style.left = `${this.liftGauge * 254}px`;
  }

  update(dt: number): void {
    this.updateInner(dt);
    this.drawGauge();
  }

  private updateInner(dt: number): void {
    const g = this.game;
    // recettes quotidiennes des commerces possédés
    if (this.lastDay < 0) this.lastDay = g.clock.day;
    if (g.clock.day !== this.lastDay) {
      this.lastDay = g.clock.day;
      let total = 0;
      for (const id of this.owned) {
        const def = SHOPS.find((s) => s.id === id)!;
        const weather = g.env.rainAmount > 0.3 ? (def.kind === 'bar' ? 0.75 : def.kind === 'superette' ? 1.1 : 0.9) : def.kind === 'bar' ? 1.2 : 1;
        const weekend = (g.clock.day % 7 === 4 || g.clock.day % 7 === 5) && (def.kind === 'club' || def.kind === 'bar') ? 1.5 : 1;
        const v = def.income * weather * weekend * (0.8 + Math.random() * 0.4);
        this.pending.set(id, (this.pending.get(id) ?? 0) + v * 0.5);
        total += v * 0.5;
      }
      if (total > 0) {
        g.economy.earn(Math.round(total), 'Virement : recettes de vos commerces', 'bank');
        bus.emit('notify', { text: `Vos commerces ont rapporté ${Math.round(total * 2)} € (moitié virée à la banque, moitié à relever en caisse).`, kind: 'money', ms: 5000 });
      }
    }
    const st = this.current;
    if (!st) { this.liftGauge = null; return; }
    for (const n of st.npcs) n.update(dt, 0, { grounded: true });
    // fermeture : on est poliment raccompagné
    if (!this.isOpen(st.def) && !this.owned.has(st.def.id)) { bus.emit('notify', { text: 'On ferme ! Le commerce baisse le rideau.', kind: 'info' }); this.exit(); return; }
    if (g.player.char.pose === 'dance' && (Math.abs(g.input.moveX) + Math.abs(g.input.moveY)) > 0.2) g.player.char.setPose('none');
    if (g.player.char.pose === 'dance') { g.player.stats.stamina = Math.max(0, g.player.stats.stamina - dt * 3); this.stats.danse = (this.stats.danse ?? 0) + dt; }
    if (this.lifting) {
      this.repWindow += dt * 1.6;
      this.liftGauge = (Math.sin(this.repWindow * Math.PI) + 1) / 2;
      if (g.input.wasPressed('interact')) {
        if (this.liftGauge > 0.8) { this.reps++; g.player.stats.stamina = Math.max(0, g.player.stats.stamina - 4); bus.emit('notify', { text: `Répétition ${this.reps}/10`, kind: 'info', ms: 600 }); }
        else bus.emit('notify', { text: 'Trop tôt ! Attendez la zone verte.', kind: 'warn', ms: 700 });
      }
      if (this.reps >= 10 || (Math.abs(g.input.moveX) + Math.abs(g.input.moveY)) > 0.2) {
        if (this.reps >= 10) {
          this.fitness = Math.min(100, this.fitness + 5);
          g.player.fitness = this.fitness;
          bus.emit('notify', { text: `Séance terminée ! Forme physique : ${this.fitness}/100 (endurance et coups renforcés).`, kind: 'info', ms: 3500 });
        }
        this.lifting = false;
        this.liftGauge = null;
        g.player.char.setPose('none');
      }
    } else this.liftGauge = null;
  }
}
