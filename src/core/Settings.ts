// Réglages joueur (persistés dans localStorage, avec repli silencieux si indisponible).

export type Quality = 'economie' | 'faible' | 'moyen' | 'eleve' | 'ultra';
export type QualityChoice = Quality | 'auto';
export const QUALITY_ORDER: Quality[] = ['economie', 'faible', 'moyen', 'eleve', 'ultra'];
export const QUALITY_LABEL: Record<Quality, string> = { economie: 'Économie', faible: 'Faible', moyen: 'Moyen', eleve: 'Élevé', ultra: 'Ultra' };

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
  post: boolean; // post-traitement (ombrage d'ambiance, éclat, étalonnage) : désactivé = rendu direct, bien plus léger
  crowdModels: number; // nombre de modèles de passants précalculés pour la foule
}

export const QUALITY: Record<Quality, QualityPreset> = {
  // PC sans carte graphique dédiée (puce graphique intégrée, rendu logiciel) : rendu direct sans post-traitement
  economie: { pixelRatio: 0.6, shadows: false, shadowMapSize: 512, viewDistance: 340, detailDistance: 100, ao: false, bloom: false, antialias: false, traffic: 14, peds: 18, crowd: 350, lampLights: 0, post: false, crowdModels: 5 },
  faible: { pixelRatio: 0.75, shadows: false, shadowMapSize: 1024, viewDistance: 500, detailDistance: 160, ao: false, bloom: false, antialias: false, traffic: 24, peds: 32, crowd: 800, lampLights: 0, post: false, crowdModels: 7 },
  moyen: { pixelRatio: 1, shadows: true, shadowMapSize: 1024, viewDistance: 750, detailDistance: 240, ao: false, bloom: true, antialias: true, traffic: 44, peds: 70, crowd: 1800, lampLights: 4, post: true, crowdModels: 11 },
  eleve: { pixelRatio: 1, shadows: true, shadowMapSize: 2048, viewDistance: 1000, detailDistance: 320, ao: true, bloom: true, antialias: true, traffic: 60, peds: 100, crowd: 3000, lampLights: 8, post: true, crowdModels: 11 },
  ultra: { pixelRatio: 1.5, shadows: true, shadowMapSize: 4096, viewDistance: 1400, detailDistance: 420, ao: true, bloom: true, antialias: true, traffic: 75, peds: 130, crowd: 4500, lampLights: 12, post: true, crowdModels: 11 },
};

export interface SettingsData {
  quality: QualityChoice;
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
  quality: 'auto', mouseSensitivity: 1, invertY: false, fov: 65, masterVolume: 0.8, musicVolume: 0.6,
  subtitles: true, showFps: true, timeScale: 0.5,
};

// v2 : passage de tous les joueurs à la qualité automatique (les réglages v1 sont ignorés)
const KEY = 'gtm.settings.v2';

export class Settings {
  data: SettingsData;
  private listeners = new Set<(s: SettingsData) => void>();

  constructor() {
    let stored: Partial<SettingsData> = {};
    try { stored = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { stored = {}; }
    this.data = { ...DEFAULTS, ...stored };
    if (this.data.quality !== 'auto' && !QUALITY[this.data.quality]) this.data.quality = 'auto';
  }

  /** Qualité automatique : palier courant, plafond (selon la carte graphique détectée) et échelle de résolution. */
  autoTier: Quality = 'faible';
  autoCap: Quality = 'eleve';
  renderScale = 1;

  /** Palier effectif (choix du joueur, ou palier courant de la qualité automatique). */
  get tier(): Quality { return this.data.quality === 'auto' ? this.autoTier : this.data.quality; }

  get preset(): QualityPreset {
    const base = QUALITY[this.tier];
    return this.data.quality === 'auto' ? { ...base, pixelRatio: base.pixelRatio * this.renderScale } : base;
  }

  update(patch: Partial<SettingsData>): void {
    this.data = { ...this.data, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* stockage indisponible */ }
    for (const l of this.listeners) l(this.data);
  }

  onChange(fn: (s: SettingsData) => void): void { this.listeners.add(fn); }
}

export interface GpuInfo { name: string; kind: 'logiciel' | 'integre' | 'dedie' | 'inconnu' }

/** Identifie la puce graphique (nom fourni par le navigateur quand il l'expose). */
export function detectGpu(renderer: { getContext(): WebGLRenderingContext | WebGL2RenderingContext }): GpuInfo {
  let name = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
  } catch { name = ''; }
  const n = name.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/.test(n)) return { name, kind: 'logiciel' };
  if (/nvidia|geforce|quadro|rtx|gtx|radeon rx|radeon pro|radeon r9|arc a\d|rx \d{3,4}/.test(n)) return { name, kind: 'dedie' };
  if (/intel|uhd|iris|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d+|mali|adreno|powervr|apple|videocore/.test(n)) return { name, kind: 'integre' };
  return { name, kind: 'inconnu' };
}

/** Palier de départ et plafond de la qualité automatique selon le matériel (affiné ensuite par la mesure des images/s). */
export function autoStart(gpu: GpuInfo): { start: Quality; cap: Quality } {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  if (gpu.kind === 'logiciel') return { start: 'economie', cap: 'economie' };
  if (gpu.kind === 'integre') {
    if (/apple/.test(gpu.name.toLowerCase())) return { start: 'faible', cap: 'eleve' };
    return { start: cores >= 8 && mem >= 8 ? 'faible' : 'economie', cap: 'moyen' };
  }
  if (gpu.kind === 'dedie') return { start: cores >= 8 ? 'eleve' : 'moyen', cap: 'ultra' };
  return { start: 'faible', cap: 'eleve' };
}

/** Suggestion de qualité selon le matériel détecté (heuristique, ajustable par le joueur). */
/** Suggestion de qualité selon le matériel détecté (heuristique, ajustable par le joueur). */
export function guessQuality(renderer: { capabilities: { maxTextureSize: number } }): Quality {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores >= 12 && mem >= 8 && renderer.capabilities.maxTextureSize >= 16384) return 'eleve';
  if (cores >= 6) return 'moyen';
  return 'faible';
}
