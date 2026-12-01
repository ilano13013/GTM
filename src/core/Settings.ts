// Réglages joueur (persistés dans localStorage, avec repli silencieux si indisponible).

export type Quality = 'faible' | 'moyen' | 'eleve' | 'ultra';

export interface QualityPreset {
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  viewDistance: number; // m : rayon de chargement des chunks
  detailDistance: number; // m : rayon des détails (arbres, mobilier)
  ao: boolean;
  bloom: boolean;
  antialias: boolean;
  traffic: number; // nombre max de véhicules IA
  peds: number; // nombre max de piétons animés (proches)
  crowd: number; // foule lointaine (instances, poses précalculées)
  lampLights: number; // lumières dynamiques des lampadaires
}

export const QUALITY: Record<Quality, QualityPreset> = {
  faible: { pixelRatio: 0.75, shadows: false, shadowMapSize: 1024, viewDistance: 500, detailDistance: 160, ao: false, bloom: false, antialias: false, traffic: 28, peds: 40, crowd: 900, lampLights: 0 },
  moyen: { pixelRatio: 1, shadows: true, shadowMapSize: 1024, viewDistance: 750, detailDistance: 240, ao: false, bloom: true, antialias: true, traffic: 44, peds: 70, crowd: 1800, lampLights: 4 },
  eleve: { pixelRatio: 1, shadows: true, shadowMapSize: 2048, viewDistance: 1000, detailDistance: 320, ao: true, bloom: true, antialias: true, traffic: 60, peds: 100, crowd: 3000, lampLights: 8 },
  ultra: { pixelRatio: 1.5, shadows: true, shadowMapSize: 4096, viewDistance: 1400, detailDistance: 420, ao: true, bloom: true, antialias: true, traffic: 75, peds: 130, crowd: 4500, lampLights: 12 },
};

export interface SettingsData {
  quality: Quality;
  mouseSensitivity: number;
  invertY: boolean;
  fov: number;
  masterVolume: number;
  musicVolume: number;
  subtitles: boolean;
  showFps: boolean;
  timeScale: number; // minutes de jeu par seconde réelle
}

const DEFAULTS: SettingsData = {
  quality: 'moyen', mouseSensitivity: 1, invertY: false, fov: 65, masterVolume: 0.8, musicVolume: 0.6,
  subtitles: true, showFps: true, timeScale: 0.5,
};

const KEY = 'gtm.settings.v1';

export class Settings {
  data: SettingsData;
  private listeners = new Set<(s: SettingsData) => void>();

  constructor() {
    let stored: Partial<SettingsData> = {};
    try { stored = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { stored = {}; }
    this.data = { ...DEFAULTS, ...stored };
    if (!QUALITY[this.data.quality]) this.data.quality = 'moyen';
  }

  get preset(): QualityPreset { return QUALITY[this.data.quality]; }

  update(patch: Partial<SettingsData>): void {
    this.data = { ...this.data, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* stockage indisponible */ }
    for (const l of this.listeners) l(this.data);
  }

  onChange(fn: (s: SettingsData) => void): void { this.listeners.add(fn); }
}

/** Suggestion de qualité selon le matériel détecté (heuristique, ajustable par le joueur). */
export function guessQuality(renderer: { capabilities: { maxTextureSize: number } }): Quality {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores >= 12 && mem >= 8 && renderer.capabilities.maxTextureSize >= 16384) return 'eleve';
  if (cores >= 6) return 'moyen';
  return 'faible';
}
