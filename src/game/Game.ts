// Orchestrateur : rendu, monde, physique, acteurs et systèmes de jeu. La simulation (état, systèmes)
// est séparée du rendu et des entrées pour préparer un futur mode multijoueur.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Input } from '../core/Input';
import { Settings, detectGpu, autoStart, type GpuInfo } from '../core/Settings';
import { AdaptiveQuality } from '../core/AdaptiveQuality';
import { GameClock } from '../core/GameClock';
import { bus } from '../core/EventBus';
import { WorldData } from '../world/WorldData';
import { createMaterials, setAnisotropy, worldUniforms, type WorldMaterials } from '../world/Materials';
import { ChunkManager } from '../world/ChunkManager';
import { PropSystem } from '../world/Props';
import { Environment, type Weather } from '../world/Environment';
import { Landmarks } from '../world/Landmarks';
import { Physics } from '../physics/Physics';
import { Player } from '../actors/Player';
import { CameraRig } from '../actors/CameraRig';
import { Vehicle } from '../actors/Vehicle';
import { Assets, CHARACTER_MODELS } from '../assets/Assets';
import { Economy } from './GameState';
import type { SaveGame } from '../core/SaveStore';

/** Système de jeu branché sur la boucle (trafic, piétons, police, transports, missions, interface…). */
export interface GameSystem {
  update(dt: number): void;
  dispose?(): void;
}

/** Borne les valeurs HDR et élimine les NaN (disque solaire du ciel) avant le bloom. */
const ClampShader = {
  uniforms: { tDiffuse: { value: null }, uMax: { value: 3.5 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uMax; varying vec2 vUv;
    void main() { vec4 c = texture2D(tDiffuse, vUv); c.rgb = clamp(c.rgb, 0.0, uMax);
      if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c.rgb = vec3(uMax * 0.5); gl_FragColor = c; }`,
};

const GradingShader = {
  uniforms: { tDiffuse: { value: null }, uWarm: { value: 0 }, uVignette: { value: 0.28 }, uSat: { value: 1.08 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uWarm, uVignette, uSat; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb *= mix(vec3(1.0), vec3(1.06, 1.0, 0.9), uWarm);
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.18); // contraste doux
      float v = smoothstep(0.95, 0.35, length(vUv - 0.5) * 1.25);
      c.rgb *= mix(1.0, v, uVignette);
      gl_FragColor = c;
    }`,
};

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private gtao!: GTAOPass;
  private grading!: ShaderPass;
  input: Input;
  settings = new Settings();
  clock = new GameClock();
  world: WorldData;
  mats!: WorldMaterials;
  chunks!: ChunkManager;
  props!: PropSystem;
  env!: Environment;
  landmarks!: Landmarks;
  phys = new Physics();
  player!: Player;
  rig!: CameraRig;
  vehicles: Vehicle[] = [];
  economy = new Economy(() => this.clock.day * 1440 + this.clock.minutes);
  systems: GameSystem[] = [];
  running = false;
  paused = false;
  time = 0;
  private last = 0;
  fps = 60;
  /** durée réelle de la dernière image (s), sans plafond */
  rawDt = 0;
  private fpsAcc = 0;
  private fpsN = 0;
  mode: 'histoire' | 'libre' = 'libre';
  save: SaveGame | null = null;
  lampLights: THREE.PointLight[] = [];
  onFrame: ((dt: number) => void)[] = [];
  playTime = 0;
  /** mesures de performance (ms) : simulation, rendu */
  perf = { sim: 0, render: 0, frames: 0 };
  indoor = false;
  /** rendu de remplacement (ex. intérieur de la rame de métro) */
  overrideRender: ((dt: number) => void) | null = null;
  /** objets rendus mais non simulés (menu) */
  menuCamera: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;

  /** puce graphique détectée et qualité automatique (résolution dynamique + paliers) */
  gpu: GpuInfo = { name: '', kind: 'inconnu' };
  adaptive!: AdaptiveQuality;

  constructor(public canvas: HTMLCanvasElement, zone = 'marseille') {
    const preset = this.settings.preset;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: preset.antialias, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * preset.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setAnisotropy(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.camera = new THREE.PerspectiveCamera(this.settings.data.fov, window.innerWidth / window.innerHeight, 0.15, 9000);
    this.input = new Input(canvas);
    this.world = new WorldData(zone);
    window.addEventListener('resize', () => this.resize());
    this.clock.scale = this.settings.data.timeScale;
    // détection de la carte graphique : palier de départ et plafond de la qualité automatique
    this.gpu = detectGpu(this.renderer);
    const a = autoStart(this.gpu);
    this.settings.autoTier = a.start;
    this.settings.autoCap = a.cap;
    this.settings.renderScale = a.start === 'economie' ? 0.85 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.settings.preset.pixelRatio);
    this.renderer.shadowMap.enabled = this.settings.preset.shadows;
    this.adaptive = new AdaptiveQuality(this.settings, () => {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.settings.preset.pixelRatio);
      this.resize();
    }, () => this.applySettings());
    this.adaptive.onTierChange = (t) => this.emitNotify(t, 'info');
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
  }

  /** Chargement initial : données, assets, physique, environnement. */
  async load(progress: (p: number, label: string) => void): Promise<void> {
    await this.world.load((p, l) => progress(p * 0.35, l));
    progress(0.36, 'Moteur physique (Rapier)…');
    await this.phys.init();
    progress(0.4, 'Matériaux et textures (Poly Haven, CC0)…');
    this.mats = createMaterials();
    this.props = new PropSystem();
    this.scene.add(this.props.group);
    this.chunks = new ChunkManager(this.world, this.mats, this.props);
    this.scene.add(this.chunks.root);
    this.env = new Environment(this.scene, this.renderer, this.mats, this.world);
    this.landmarks = new Landmarks(this.scene, this.world, this.mats);
    this.landmarks.build();
    this.chunks.onLoad = (c) => { if (this.player?.body && this.distToChunk(c.i, c.j) < this.chunks.physicsDistance) this.phys.addChunk(c); };
    this.chunks.onUnload = (c) => this.phys.removeChunk(c);
    progress(0.45, 'Personnages et véhicules (Quaternius, Kenney, CC0)…');
    await Assets.loadAll(['anims/ual1', ...Object.values(CHARACTER_MODELS)], (p) => progress(0.45 + p * 0.15, 'Personnages et animations…'));
    await Vehicle.preload();
    progress(0.62, 'Post-traitement…');
    this.setupPost();
    this.applySettings();
    this.settings.onChange(() => { this.applySettings(); this.adaptive.reset(); });
    this.player = new Player(this.phys);
    this.rig = new CameraRig(this.camera, this.phys);
  }

  private distToChunk(i: number, j: number): number {
    const p = this.player.mount ? this.player.mount.root.position : this.player.position;
    const S = this.world.meta.chunkSize;
    const dx = Math.max(i * S - p.x, 0, p.x - (i + 1) * S), dz = Math.max(j * S - p.z, 0, p.z - (j + 1) * S);
    return Math.hypot(dx, dz);
  }

  private setupPost(): void {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
    this.gtao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 2, scale: 1.2 });
    this.gtao.blendIntensity = 0.85;
    this.composer.addPass(this.gtao);
    this.composer.addPass(new ShaderPass(ClampShader));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.5, 2.2);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grading = new ShaderPass(GradingShader);
    this.composer.addPass(this.grading);
  }

  applySettings(): void {
    const p = this.settings.preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * p.pixelRatio);
    this.renderer.shadowMap.enabled = p.shadows;
    this.env.setShadowSize(p.shadowMapSize, p.shadows ? (p.shadowMapSize >= 4096 ? 220 : 160) : 100);
    this.chunks.viewDistance = p.viewDistance;
    this.chunks.detailDistance = p.detailDistance;
    this.chunks.shadows = p.shadows;
    const low = this.settings.tier === 'economie';
    this.chunks.setLowTerrain(low);
    this.env.setLowDetail(low);
    this.camera.far = p.viewDistance * 4 + 2000;
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => (mt.needsUpdate = true)); });
    if (this.gtao) this.gtao.enabled = p.ao;
    if (this.bloom) this.bloom.enabled = p.bloom;
    this.rig && (this.rig.sensitivity = this.settings.data.mouseSensitivity);
    this.rig && (this.rig.invertY = this.settings.data.invertY);
    this.clock.scale = this.settings.data.timeScale;
    // lumières dynamiques des lampadaires (réservoir fixe pour éviter les recompilations de shaders)
    while (this.lampLights.length < p.lampLights) {
      const l = new THREE.PointLight(0xffc27a, 0, 22, 1.6);
      this.lampLights.push(l);
      this.scene.add(l);
    }
    for (let k = p.lampLights; k < this.lampLights.length; k++) this.lampLights[k].visible = false;
    this.resize();
  }

  /** Place le joueur et précharge les alentours. */
  async spawn(pos: THREE.Vector3, heading: number, progress: (p: number, label: string) => void): Promise<void> {
    progress(0.65, 'Streaming des quartiers alentour…');
    await this.chunks.preload(pos.x, pos.z, Math.min(420, this.chunks.viewDistance), (p) => progress(0.65 + p * 0.3, 'Construction des rues et des façades…'));
    for (const c of this.chunks.loaded.values()) if (this.distToChunkPos(c.i, c.j, pos) < this.chunks.physicsDistance) this.phys.addChunk(c);
    const y = this.world.heights.height(pos.x, pos.z);
    pos.y = y;
    await this.player.init((this.save?.player.outfit as keyof typeof CHARACTER_MODELS) || 'm_casual', pos);
    this.player.heading = heading;
    this.player.char.groundAt = this.groundY;
    this.player.seaAt = (x, z) => !this.indoor && this.world.isSea(x, z);
    this.scene.add(this.player.char.root);
    this.rig.yaw = heading + Math.PI;
    this.phys.step(1 / 60);
    progress(1, 'Bienvenue à Marseille');
  }

  private distToChunkPos(i: number, j: number, p: THREE.Vector3): number {
    const S = this.world.meta.chunkSize;
    const dx = Math.max(i * S - p.x, 0, p.x - (i + 1) * S), dz = Math.max(j * S - p.z, 0, p.z - (j + 1) * S);
    return Math.hypot(dx, dz);
  }

  groundY = (x: number, z: number): number => (this.indoor ? -600 : this.world.heights.height(x, z));

  /** Position de référence du joueur (à pied ou en véhicule). */
  get focus(): THREE.Vector3 {
    if (!this.player?.body) return this.menuCamera?.target ?? new THREE.Vector3();
    return this.player.mount ? this.player.mount.root.position.clone() : this.player.position;
  }

  addVehicle(v: Vehicle): Vehicle {
    if (!v.root.children.length) v.buildVisual();
    this.scene.add(v.root);
    this.vehicles.push(v);
    return v;
  }

  removeVehicle(v: Vehicle): void {
    v.dispose(this.phys);
    this.vehicles = this.vehicles.filter((x) => x !== v);
  }

  setWeather(w: Weather): void { this.env.setWeather(w); }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = () => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const now = performance.now();
      this.rawDt = (now - this.last) / 1000; // temps réel écoulé (mesure des images/s)
      const dt = Math.min(0.05, this.rawDt);
      this.last = now;
      if (this.headless) return; // tests : la simulation avance par simulate(), sans rendu
      this.frame(dt);
    };
    requestAnimationFrame(loop);
  }

  stop(): void { this.running = false; }
  /** tests automatisés : suspend le rendu de la boucle principale */
  headless = false;

  /** Simulation sans rendu (tests automatisés) : n pas de dt secondes. */
  simulate(n: number, dt = 1 / 60): void {
    for (let i = 0; i < n; i++) {
      this.input.poll();
      this.time += dt;
      this.clock.update(dt);
      const f = this.focus;
      this.chunks.update(f.x, f.z);
      for (const s of this.systems) s.update(dt);
      for (const v of this.vehicles) if (v.hasPhysics && v !== this.player.vehicle) v.drive(dt, 0, 0, 0, true);
      this.phys.step(dt);
      for (const v of this.vehicles) v.sync(dt, this.env.night);
      for (const fn of this.onFrame) fn(dt);
      this.rig.update(dt, this.input, this.player, this.groundY, this.settings.data.fov);
      this.input.endFrame();
    }
  }

  /** Comme simulate(), en rendant la main aux promesses (scripts de mission) toutes les 5 itérations. */
  async simulateAsync(n: number, dt = 1 / 60): Promise<void> {
    for (let i = 0; i < n; i += 5) {
      this.simulate(Math.min(5, n - i), dt);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  private frame(dt: number): void {
    this.input.poll();
    this.fpsAcc += this.rawDt || dt; this.fpsN++; // temps réel, non plafonné : sinon une machine lente afficherait 20 i/s
    if (this.fpsAcc > 0.5) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; }
    const simDt = this.paused ? 0 : dt;
    this.time += simDt;
    if (!this.paused) { this.clock.update(simDt); this.playTime += simDt; }
    const t0 = performance.now();
    const focus = this.focus;
    this.chunks.update(focus.x, focus.z);
    // collisions physiques seulement près du joueur
    if (this.player?.body) {
      for (const c of this.chunks.loaded.values()) {
        const d = this.distToChunk(c.i, c.j);
        if (d < this.chunks.physicsDistance && !c.physics) this.phys.addChunk(c);
        else if (d > this.chunks.physicsDistance + 80 && c.physics) this.phys.removeChunk(c);
      }
    }
    if (!this.paused && this.player?.body) {
      for (const s of this.systems) s.update(simDt);
      for (const v of this.vehicles) if (v.hasPhysics && v !== this.player.vehicle) v.drive(simDt || 1 / 60, 0, 0, 0, true);
      this.phys.step(simDt || 1 / 60);
      for (const v of this.vehicles) v.sync(simDt, this.env.night);
      this.rig.update(dt, this.input, this.player, this.groundY, this.settings.data.fov);
    } else if (this.paused && this.player?.body) {
      for (const s of this.systems) if ((s as { alwaysUpdate?: boolean }).alwaysUpdate) s.update(dt);
    }
    if (this.menuCamera) {
      this.camera.position.lerp(this.menuCamera.pos, Math.min(1, dt * 0.6));
      this.camera.lookAt(this.menuCamera.target);
    }
    for (const f of this.onFrame) f(dt);
    this.env.update(dt, this.clock.dayOfYear, this.clock.hours, focus, this.camera, this.time);
    this.props.update(focus.x, focus.z, this.settings.preset.detailDistance, worldUniforms.uNight.value);
    this.updateLampLights();
    this.landmarks.update(worldUniforms.uNight.value);
    this.bloom.threshold = 2.2 - this.env.night * 1.0;
    this.bloom.strength = 0.22 + this.env.night * 0.18;
    this.grading.uniforms.uWarm.value = 0.3 + this.env.heat * 0.6 - this.env.night * 0.4;
    const t1 = performance.now();
    if (this.overrideRender) this.overrideRender(dt);
    else if (this.settings.preset.post) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera); // rendu direct : pas de passes plein écran (machines modestes)
    const t2 = performance.now();
    this.perf.sim = this.perf.sim * 0.9 + (t1 - t0) * 0.1;
    this.perf.render = this.perf.render * 0.9 + (t2 - t1) * 0.1;
    this.perf.frames++;
    this.adaptive.update(Math.min(this.rawDt || dt, 0.45), !this.paused && !!this.player?.body && !this.menuCamera && !this.overrideRender && document.visibilityState === 'visible');
    this.input.endFrame();
  }

  private updateLampLights(): void {
    const night = worldUniforms.uNight.value;
    const lamps = this.props.activeLamps;
    const cam = this.camera.position;
    const n = this.settings.preset.lampLights;
    if (!n) return;
    // les N lampadaires les plus proches de la caméra reçoivent une vraie lumière
    const best: [number, number][] = [];
    for (let k = 0; k < lamps.length; k += 3) {
      const d = (lamps[k] - cam.x) ** 2 + (lamps[k + 2] - cam.z) ** 2;
      if (best.length < n) { best.push([d, k]); best.sort((a, b) => a[0] - b[0]); }
      else if (d < best[best.length - 1][0]) { best[best.length - 1] = [d, k]; best.sort((a, b) => a[0] - b[0]); }
    }
    this.lampLights.forEach((l, i) => {
      if (i >= n) return;
      const b = best[i];
      l.visible = !!b && night > 0.05;
      if (b) { l.position.set(lamps[b[1]], lamps[b[1] + 1] - 0.3, lamps[b[1] + 2]); l.intensity = night * 40; }
    });
  }

  emitNotify(text: string, kind: 'info' | 'money' | 'mission' | 'police' | 'warn' = 'info'): void { bus.emit('notify', { text, kind }); }
}
