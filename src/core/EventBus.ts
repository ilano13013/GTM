// Bus d'événements typé, découple simulation, interface et audio.
export interface GameEvents {
  notify: { text: string; kind?: 'info' | 'money' | 'mission' | 'police' | 'warn'; ms?: number };
  subtitle: { speaker?: string; text: string; ms?: number };
  crime: { kind: 'assault' | 'carjack' | 'theft' | 'shooting' | 'hitPed' | 'copAssault' | 'kill'; x: number; z: number; severity: number };
  money: { delta: number; reason: string; account: 'cash' | 'bank' };
  wanted: { level: number };
  missionComplete: { id: string };
  enterVehicle: { id: number };
  exitVehicle: { id: number };
  phoneCall: { contact: string };
  photo: { dataUrl: string };
  pedHit: { x: number; z: number; killed: boolean };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) { set = new Set(); this.handlers.set(type, set); }
    set.add(fn as Handler<never>);
    return () => set!.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of [...set]) (fn as Handler<GameEvents[K]>)(payload);
  }
}

export const bus = new EventBus();
