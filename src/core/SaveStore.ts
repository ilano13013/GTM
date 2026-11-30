// Sauvegardes dans IndexedDB (aucun compte, aucune donnée envoyée sur le réseau).
// Repli en mémoire si IndexedDB est indisponible (navigation privée stricte).

export interface SaveGame {
  version: 1;
  slot: string;
  mode: 'histoire' | 'libre';
  savedAt: number;
  playTime: number;
  player: { x: number; y: number; z: number; heading: number; health: number; outfit: string; tint?: number | null; fitness?: number };
  residents?: Record<string, { met?: number; hurtDay?: number; dead?: boolean }>;
  shops?: { owned: string[]; pending: Record<string, number> };
  money: { cash: number; bank: number; transactions: { t: number; label: string; amount: number }[] };
  clock: { day: number; minutes: number };
  missions: { completed: string[]; current: string | null; step: number };
  story?: { choices: Record<string, string>; rep: Record<string, number>; ending: string | null };
  vehicles: { id: string; model: string; color: number; x: number; z: number; heading: number; fuel: number; health: number }[];
  rides?: { kind: string; x: number; z: number; heading: number; fuel: number; health: number }[];
  stats: Record<string, number>;
  properties: string[];
  inventory: Record<string, number>;
  photos: number;
  contactsUnlocked: string[];
  messages: { from: string; text: string; t: number; read: boolean }[];
}

const DB = 'gtm';
const STORE = 'saves';
const PHOTOS = 'photos';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'slot' });
      if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS, { autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const memory = new Map<string, SaveGame>();
const memPhotos: { t: number; dataUrl: string }[] = [];

export const SaveStore = {
  async save(s: SaveGame): Promise<void> {
    memory.set(s.slot, s);
    try {
      const db = await open();
      await new Promise<void>((res, rej) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(s);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
    } catch { /* mémoire seulement */ }
  },
  async load(slot: string): Promise<SaveGame | null> {
    try {
      const db = await open();
      return await new Promise<SaveGame | null>((res, rej) => {
        const req = db.transaction(STORE).objectStore(STORE).get(slot);
        req.onsuccess = () => res((req.result as SaveGame) ?? null);
        req.onerror = () => rej(req.error);
      });
    } catch { return memory.get(slot) ?? null; }
  },
  async remove(slot: string): Promise<void> {
    memory.delete(slot);
    try {
      const db = await open();
      db.transaction(STORE, 'readwrite').objectStore(STORE).delete(slot);
    } catch { /* ignoré */ }
  },
  async addPhoto(dataUrl: string): Promise<void> {
    memPhotos.push({ t: Date.now(), dataUrl });
    try {
      const db = await open();
      db.transaction(PHOTOS, 'readwrite').objectStore(PHOTOS).add({ t: Date.now(), dataUrl });
    } catch { /* mémoire seulement */ }
  },
  async photos(): Promise<{ t: number; dataUrl: string }[]> {
    try {
      const db = await open();
      return await new Promise((res, rej) => {
        const req = db.transaction(PHOTOS).objectStore(PHOTOS).getAll();
        req.onsuccess = () => res(req.result as { t: number; dataUrl: string }[]);
        req.onerror = () => rej(req.error);
      });
    } catch { return memPhotos; }
  },
};
