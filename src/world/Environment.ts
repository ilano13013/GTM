// Ciel, soleil, lune, météo, mer et horizon. Le soleil suit sa position astronomique réelle à Marseille.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { sunPosition } from '../core/GameClock';
import type { WorldMaterials } from './Materials';
import { worldUniforms } from './Materials';
import { decodeInt16 } from './Heightfield';
import type { WorldData } from './WorldData';

export type Weather = 'soleil' | 'nuageux' | 'pluie' | 'orage' | 'brouillard' | 'mistral' | 'canicule';

export const WEATHER_LABEL: Record<Weather, string> = {
  soleil: 'Ensoleillé', nuageux: 'Nuageux', pluie: 'Pluie', orage: 'Orage', brouillard: 'Brouillard', mistral: 'Mistral', canicule: 'Canicule',
};

interface WeatherParams { cloud: number; rain: number; fog: number; wind: number; wet: number; heat: number }
const PARAMS: Record<Weather, WeatherParams> = {
  soleil: { cloud: 0.05, rain: 0, fog: 0.00022, wind: 0.2, wet: 0, heat: 0.3 },
  nuageux: { cloud: 0.7, rain: 0, fog: 0.0003, wind: 0.35, wet: 0, heat: 0 },
  pluie: { cloud: 0.95, rain: 0.7, fog: 0.0009, wind: 0.45, wet: 1, heat: 0 },
  orage: { cloud: 1, rain: 1, fog: 0.0012, wind: 0.7, wet: 1, heat: 0 },
  brouillard: { cloud: 0.6, rain: 0, fog: 0.0045, wind: 0.05, wet: 0.35, heat: 0 },
  mistral: { cloud: 0.0, rain: 0, fog: 0.00012, wind: 1, wet: 0, heat: 0 },
  canicule: { cloud: 0.0, rain: 0, fog: 0.00035, wind: 0.1, wet: 0, heat: 1 },
};

export class Environment {
  sky = new Sky();
  sun = new THREE.DirectionalLight(0xfff1dc, 3);
  hemi = new THREE.HemisphereLight(0xbcd7ff, 0x8a7a66, 0.9);
  fog = new THREE.FogExp2(0xc9d8e6, 0.00022);
  water: THREE.Mesh;
  horizon: THREE.Mesh;
  private horizonIdx: THREE.BufferAttribute[] = [];
  /** Relief d'horizon allégé (qualité Économie). */
  setLowDetail(v: boolean): void { if (this.horizonIdx.length) this.horizon.geometry.setIndex(this.horizonIdx[v ? 1 : 0]); }
  stars: THREE.Points;
  rain: THREE.LineSegments;
  weather: Weather = 'soleil';
  private target: WeatherParams = { ...PARAMS.soleil };
  private cur: WeatherParams = { ...PARAMS.soleil };
  night = 0;
  sunDir = new THREE.Vector3();
  private pmrem: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private envSky = new Sky();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private lastEnvUpdate = -999;
  private lightning = 0;
  private nextLightning = 5;
  onThunder: ((delay: number) => void) | null = null;
  private shadowSize = 180;
  exposureBase = 0.5;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, mats: WorldMaterials, world: WorldData) {
    this.sky.scale.setScalar(20000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4; u.rayleigh.value = 1.2; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.setShadowSize(2048, 180);
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = this.fog;

    // mer : grand plan au niveau 0,2 m NGF (niveau moyen à Marseille, marégraphe de référence du NGF)
    const wg = new THREE.PlaneGeometry(30000, 30000, 200, 200).rotateX(-Math.PI / 2); // subdivisé : précision de profondeur près de la caméra
    this.water = new THREE.Mesh(wg, mats.water);
    this.water.position.y = 0.2;
    this.water.receiveShadow = true;
    this.water.renderOrder = 1;
    scene.add(this.water);

    // relief lointain (grille IGN de 8 m) pour l'horizon au-delà des chunks chargés
    const c = world.meta.coarse;
    const data = decodeInt16(c.data);
    // pas adaptatif : ≤ ~250 000 sommets pour l'horizon, quelle que soit l'emprise
    const step = Math.max(2, Math.ceil(Math.sqrt((c.w * c.h) / 250000)));
    const w = Math.floor((c.w - 1) / step) + 1, h = Math.floor((c.h - 1) / step) + 1;
    const pos = new Float32Array(w * h * 3);
    for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) {
      const k = r * w + q;
      pos[k * 3] = c.x0 + q * step * c.step;
      pos[k * 3 + 1] = data[r * step * c.w + q * step] / 10 - 1.2;
      pos[k * 3 + 2] = c.z0 + r * step * c.step;
    }
    const idx: number[] = [];
    for (let r = 0; r < h - 1; r++) for (let q = 0; q < w - 1; q++) {
      const a = r * w + q;
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    hg.setAttribute('aCover', new THREE.BufferAttribute(new Float32Array(w * h).map((_, k) => (pos[k * 3 + 1] < -3 ? 4 : 0)), 1));
    hg.setIndex(idx);
    hg.computeVertexNormals();
    // version allégée (une maille sur deux) pour la qualité Économie
    const low: number[] = [];
    for (let r = 0; r < h - 2; r += 2) for (let q = 0; q < w - 2; q += 2) { const a = r * w + q; low.push(a, a + 2 * w, a + 2, a + 2, a + 2 * w, a + 2 * w + 2); }
    this.horizonIdx = [hg.index!, new THREE.BufferAttribute(new Uint32Array(low), 1)];
    this.horizon = new THREE.Mesh(hg, mats.terrain);
    this.horizon.receiveShadow = true;
    scene.add(this.horizon);

    // étoiles
    const sp = new Float32Array(1500 * 3);
    for (let i = 0; i < 1500; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.95);
      sp[i * 3] = Math.sin(ph) * Math.cos(th) * 9000; sp[i * 3 + 1] = Math.cos(ph) * 9000; sp[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 9000;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);

    // pluie : segments recyclés autour de la caméra
    const rn = 6000;
    const rp = new Float32Array(rn * 6);
    for (let i = 0; i < rn; i++) {
      const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60;
      rp.set([x, y, z, x + 0.05, y - 0.7, z], i * 6);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9fb0c0, transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false;
    scene.add(this.rain);
  }

  setShadowSize(mapSize: number, extent: number): void {
    this.shadowSize = extent;
    this.sun.shadow.mapSize.set(mapSize, mapSize);
    const cam = this.sun.shadow.camera;
    cam.left = -extent; cam.right = extent; cam.top = extent; cam.bottom = -extent;
    cam.near = 1; cam.far = 1200;
    cam.updateProjectionMatrix();
    this.sun.shadow.map?.dispose();
    (this.sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
  }

  setWeather(w: Weather): void {
    this.weather = w;
    this.target = { ...PARAMS[w] };
  }

  get wind(): number { return this.cur.wind; }
  get rainAmount(): number { return this.cur.rain; }
  get heat(): number { return this.cur.heat; }
  get cloud(): number { return this.cur.cloud; }

  update(dt: number, dayOfYear: number, hours: number, focus: THREE.Vector3, camera: THREE.Camera, time: number): void {
    // transition douce de la météo (≈ 30 s)
    const k = 1 - Math.exp(-dt / 12);
    for (const key of Object.keys(this.cur) as (keyof WeatherParams)[]) this.cur[key] += (this.target[key] - this.cur[key]) * k;
    worldUniforms.uWet.value += (this.cur.wet - worldUniforms.uWet.value) * (1 - Math.exp(-dt / (this.cur.wet > worldUniforms.uWet.value ? 20 : 90)));
    worldUniforms.uWind.value = this.cur.wind;
    worldUniforms.uTime.value = time;

    const { elevation, azimuth } = sunPosition(dayOfYear, hours);
    // azimut depuis le nord, sens horaire ; repère : x = est, z = -nord
    const ce = Math.cos(elevation);
    this.sunDir.set(Math.sin(azimuth) * ce, Math.sin(elevation), -Math.cos(azimuth) * ce).normalize();
    const day = THREE.MathUtils.smoothstep(elevation, -0.1, 0.12);
    this.night = 1 - day;
    worldUniforms.uNight.value = THREE.MathUtils.smoothstep(this.night, 0.35, 0.9);
    // fenêtres allumées : plus nombreuses en soirée qu'en fin de nuit
    const h = hours;
    worldUniforms.uLitRatio.value = h > 17 || h < 1 ? 0.32 : h < 6 ? 0.08 : 0.2;

    const u = this.sky.material.uniforms;
    const elevForSky = Math.max(elevation, -0.12);
    const skyDir = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevForSky), Math.sin(elevForSky), -Math.cos(azimuth) * Math.cos(elevForSky));
    u.sunPosition.value.copy(skyDir);
    u.turbidity.value = 3 + this.cur.cloud * 9 + this.cur.heat * 3;
    u.rayleigh.value = 1.0 + this.cur.cloud * 1.5 + (1 - day) * 1.5;
    this.envSky.material.uniforms.sunPosition.value.copy(skyDir);
    this.envSky.material.uniforms.turbidity.value = u.turbidity.value;
    this.envSky.material.uniforms.rayleigh.value = u.rayleigh.value;

    const overcast = this.cur.cloud;
    const warm = THREE.MathUtils.smoothstep(elevation, -0.05, 0.35);
    this.sun.color.setRGB(1, 0.72 + 0.26 * warm, 0.5 + 0.42 * warm);
    this.sun.intensity = Math.max(0, day) * (3.2 + this.cur.heat * 0.8) * (1 - overcast * 0.75);
    // lune (lumière froide la nuit)
    if (day < 0.05) {
      this.sun.color.setRGB(0.6, 0.7, 1.0);
      this.sun.intensity = 0.25 * (1 - overcast * 0.8);
      this.sunDir.set(-this.sunDir.x, Math.abs(this.sunDir.y) + 0.4, -this.sunDir.z).normalize();
    }
    this.hemi.intensity = 0.15 + day * (0.85 + overcast * 0.5);
    this.hemi.color.setRGB(0.55 + day * 0.2, 0.65 + day * 0.18, 0.85 + day * 0.1);
    this.hemi.groundColor.setRGB(0.25 + day * 0.3, 0.22 + day * 0.25, 0.2 + day * 0.2);

    this.sun.position.copy(focus).addScaledVector(this.sunDir, 500);
    // aligne la caméra d'ombre sur la grille de texels pour éviter le scintillement
    const texel = (this.shadowSize * 2) / this.sun.shadow.mapSize.x;
    this.sun.target.position.set(Math.round(focus.x / texel) * texel, Math.round(focus.y / texel) * texel, Math.round(focus.z / texel) * texel);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 500);
    this.sun.target.updateMatrixWorld();

    // brouillard / horizon
    const fogCol = new THREE.Color().setRGB(0.62 + 0.2 * day, 0.7 + 0.17 * day, 0.78 + 0.12 * day).multiplyScalar(0.18 + 0.82 * day);
    fogCol.lerp(new THREE.Color(0.55, 0.57, 0.6).multiplyScalar(0.2 + 0.7 * day), overcast * 0.6);
    if (this.cur.heat > 0.5) fogCol.lerp(new THREE.Color(0.86, 0.8, 0.68), this.cur.heat * 0.3 * day);
    this.fog.color.copy(fogCol);
    this.fog.density = this.cur.fog * (1 + this.night * 0.3);
    this.renderer.toneMappingExposure = 0.42 + day * 0.1 - overcast * 0.04 + this.night * 0.38;
    this.exposureBase = this.renderer.toneMappingExposure;

    (this.stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.smoothstep(this.night, 0.6, 1) * (1 - overcast);
    this.stars.position.copy(camera.position);

    // pluie
    const rm = this.rain.material as THREE.LineBasicMaterial;
    rm.opacity = this.cur.rain * 0.5;
    this.rain.visible = this.cur.rain > 0.02;
    if (this.rain.visible) {
      const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      const arr = p.array as Float32Array;
      const fall = dt * 22;
      const drift = dt * this.cur.wind * 6;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= fall; arr[i + 4] -= fall; arr[i] += drift; arr[i + 3] += drift;
        if (arr[i + 1] < -5) {
          const x = (Math.random() - 0.5) * 60, y = 25 + Math.random() * 5, z = (Math.random() - 0.5) * 60;
          arr[i] = x; arr[i + 1] = y; arr[i + 2] = z; arr[i + 3] = x + 0.05 + this.cur.wind * 0.3; arr[i + 4] = y - 0.8; arr[i + 5] = z;
        }
      }
      p.needsUpdate = true;
      this.rain.position.set(camera.position.x, camera.position.y - 10, camera.position.z);
    }

    // éclairs
    if (this.weather === 'orage') {
      this.nextLightning -= dt;
      if (this.nextLightning < 0) {
        this.lightning = 1;
        this.nextLightning = 6 + Math.random() * 14;
        this.onThunder?.(0.4 + Math.random() * 2.5);
      }
    }
    if (this.lightning > 0) {
      this.lightning = Math.max(0, this.lightning - dt * 4);
      const flick = this.lightning * (0.6 + 0.4 * Math.sin(time * 90));
      this.hemi.intensity += flick * 4;
      this.renderer.toneMappingExposure += flick * 0.6;
    }

    // carte d'environnement (reflets PBR), régénérée quand le ciel change
    if (Math.abs(time - this.lastEnvUpdate) > 4) {
      this.lastEnvUpdate = time;
      this.envRT?.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.12 + day * 0.28;
    }

    this.water.position.x = Math.round(camera.position.x / 100) * 100;
    this.water.position.z = Math.round(camera.position.z / 100) * 100;
  }
}
