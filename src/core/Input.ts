// Entrées unifiées : clavier, souris (pointer lock) et manette (API Gamepad, disposition standard).
// Les actions sont abstraites : le reste du jeu ne lit jamais une touche directement.

export type Action =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'crouch' | 'interact' | 'enterVehicle'
  | 'medkit' | 'cover' | 'attack' | 'aim' | 'reload' | 'dodge' | 'camera' | 'phone' | 'map' | 'pause' | 'handbrake' | 'horn'
  | 'lights' | 'indicatorLeft' | 'indicatorRight' | 'radio' | 'weaponNext' | 'lookBack' | 'confirm' | 'cancel';

const KEYMAP: Record<string, Action[]> = {
  KeyW: ['forward'], ArrowUp: ['forward'], KeyZ: ['forward'],
  KeyS: ['back'], ArrowDown: ['back'],
  KeyA: ['left'], KeyQ: ['left'], ArrowLeft: ['left'],
  KeyD: ['right'], ArrowRight: ['right'],
  ShiftLeft: ['sprint'], ShiftRight: ['sprint'],
  Space: ['jump', 'handbrake'],
  ControlLeft: ['crouch'], KeyC: ['crouch'],
  KeyE: ['interact'], KeyF: ['enterVehicle'],
  KeyR: ['reload'], AltLeft: ['dodge'],
  KeyV: ['camera'], KeyP: ['phone'], Backquote: ['phone'], KeyM: ['map'], KeyK: ['medkit'], KeyG: ['cover'],
  Escape: ['pause', 'cancel'], KeyH: ['horn'], KeyL: ['lights'],
  Comma: ['indicatorLeft'], Period: ['indicatorRight'], KeyN: ['radio'], Tab: ['weaponNext'],
  KeyB: ['lookBack'], Enter: ['confirm'], Backspace: ['cancel'],
};

export class Input {
  private down = new Set<Action>();
  private pressed = new Set<Action>();
  private released = new Set<Action>();
  private keyDown = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  locked = false;
  /** valeurs analogiques (manette) : -1..1 */
  moveX = 0;
  moveY = 0;
  lookX = 0;
  lookY = 0;
  throttle = 0;
  brake = 0;
  usingGamepad = false;
  enabled = true;
  private padPrev: boolean[] = [];
  private canvas: HTMLElement;
  typedText = '';
  /** entrées forcées (tests automatisés) */
  forced = new Set<Action>();
  private forcedPrev = new Set<Action>();

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (this.keyDown.has(e.code)) return;
      this.keyDown.add(e.code);
      this.usingGamepad = false;
      for (const a of KEYMAP[e.code] ?? []) { this.down.add(a); this.pressed.add(a); }
    });
    window.addEventListener('keyup', (e) => {
      this.keyDown.delete(e.code);
      for (const a of KEYMAP[e.code] ?? []) {
        // une action peut être liée à plusieurs touches : on ne la relâche que si plus aucune n'est enfoncée
        const still = Object.entries(KEYMAP).some(([k, acts]) => this.keyDown.has(k) && acts.includes(a));
        if (!still) { this.down.delete(a); this.released.add(a); }
      }
    });
    window.addEventListener('blur', () => { this.down.clear(); this.keyDown.clear(); });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && this.enabled) { this.requestLock(); }
      const a: Action | null = e.button === 0 ? 'attack' : e.button === 2 ? 'aim' : null;
      if (a) { this.down.add(a); this.pressed.add(a); }
    });
    window.addEventListener('mouseup', (e) => {
      const a: Action | null = e.button === 0 ? 'attack' : e.button === 2 ? 'aim' : null;
      if (a) { this.down.delete(a); this.released.add(a); }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    window.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.canvas; });
  }

  requestLock(): void {
    if (document.pointerLockElement !== this.canvas) {
      try { (this.canvas.requestPointerLock as () => Promise<void> | void)?.call(this.canvas)?.catch?.(() => undefined); } catch { /* navigateur sans pointer lock */ }
    }
  }

  releaseLock(): void { if (document.pointerLockElement) document.exitPointerLock(); }

  isDown(a: Action): boolean { return this.enabled && this.down.has(a); }
  wasPressed(a: Action): boolean { return this.enabled && this.pressed.has(a); }
  wasReleased(a: Action): boolean { return this.released.has(a); }
  /** Lecture ignorant `enabled` (menus). */
  pressedRaw(a: Action): boolean { return this.pressed.has(a); }

  /** À appeler une fois par image avant la simulation. */
  poll(): void {
    for (const a of this.forced) { if (!this.down.has(a)) this.pressed.add(a); this.down.add(a); }
    for (const a of this.forcedPrev) if (!this.forced.has(a)) { this.down.delete(a); this.released.add(a); }
    this.forcedPrev = new Set(this.forced);
    const keyX = (this.down.has('right') ? 1 : 0) - (this.down.has('left') ? 1 : 0);
    const keyY = (this.down.has('forward') ? 1 : 0) - (this.down.has('back') ? 1 : 0);
    this.moveX = keyX; this.moveY = keyY; this.lookX = 0; this.lookY = 0;
    this.throttle = this.down.has('forward') ? 1 : 0;
    this.brake = this.down.has('back') ? 1 : 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && [...pads].find((p) => p && p.connected);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      const ax = dz(pad.axes[0] ?? 0), ay = dz(pad.axes[1] ?? 0);
      const rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0);
      const rt = pad.buttons[7]?.value ?? 0, lt = pad.buttons[6]?.value ?? 0;
      if (ax || ay || rx || ry || rt > 0.1 || lt > 0.1 || pad.buttons.some((b) => b.pressed)) this.usingGamepad = true;
      if (this.usingGamepad) {
        this.moveX = ax; this.moveY = -ay; this.lookX = rx; this.lookY = ry;
        this.throttle = Math.max(this.throttle, rt); this.brake = Math.max(this.brake, lt);
      }
      // A saut, B esquive, X attaque, Y véhicule, LB téléphone, RB frein à main, L3 sprint, R3 caméra, Start pause, Back carte
      const map: [number, Action][] = [[0, 'jump'], [1, 'dodge'], [2, 'attack'], [3, 'enterVehicle'], [4, 'phone'], [5, 'handbrake'],
        [10, 'sprint'], [11, 'camera'], [9, 'pause'], [8, 'map'], [12, 'interact'], [13, 'crouch'], [14, 'indicatorLeft'], [15, 'indicatorRight'], [6, 'aim'], [7, 'attack']];
      for (const [i, a] of map) {
        const now = !!pad.buttons[i]?.pressed;
        const prev = !!this.padPrev[i];
        if (now && !prev) { this.down.add(a); this.pressed.add(a); if (a === 'jump') this.pressed.add('confirm'); if (a === 'dodge') this.pressed.add('cancel'); }
        if (!now && prev) { this.down.delete(a); this.released.add(a); }
        this.padPrev[i] = now;
      }
    }
  }

  /** À appeler en fin d'image. */
  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
