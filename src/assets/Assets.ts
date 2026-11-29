// Chargement des modèles glTF optimisés (compression meshopt), avec cache.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, GLTF>();
const pending = new Map<string, Promise<GLTF>>();

export const Assets = {
  async load(key: string): Promise<GLTF> {
    if (cache.has(key)) return cache.get(key)!;
    if (!pending.has(key)) {
      pending.set(key, loader.loadAsync(`${import.meta.env.BASE_URL}assets/models/${key}.glb`).then((g) => { cache.set(key, g); return g; }));
    }
    return pending.get(key)!;
  },
  gltf(key: string): GLTF | undefined { return cache.get(key); },
  async loadAll(keys: string[], progress?: (p: number) => void): Promise<void> {
    let done = 0;
    await Promise.all(keys.map((k) => this.load(k).then(() => progress?.(++done / keys.length))));
  },
};

export const CHARACTER_MODELS = {
  m_casual: 'chars/m_casual', m_casual2: 'chars/m_casual2', m_beach: 'chars/m_beach', m_suit: 'chars/m_suit', m_worker: 'chars/m_worker', m_punk: 'chars/m_punk',
  f_casual: 'chars/f_casual', f_formal: 'chars/f_formal', f_suit: 'chars/f_suit', f_worker: 'chars/f_worker', f_punk: 'chars/f_punk',
} as const;
export type CharacterModel = keyof typeof CHARACTER_MODELS;

export const CAR_MODELS = ['sedan', 'sedanSports', 'hatchbackSports', 'suv', 'suvLuxury', 'taxi', 'van', 'delivery', 'truck', 'police', 'ambulance', 'firetruck', 'race'] as const;
export type CarModel = (typeof CAR_MODELS)[number];

export function disposeObject(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) m.geometry?.dispose();
  });
}
