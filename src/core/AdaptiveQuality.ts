// Qualité automatique : mesure les images/s pendant la partie et ajuste d'abord la résolution de rendu (sans
// coupure), puis le palier de qualité (ombres, post-traitement, distance de vue, foule, circulation) si la
// résolution minimale ne suffit pas ; remonte prudemment quand la machine a de la marge. Plafond fixé selon la
// carte graphique détectée (aucune montée au-delà sur une puce intégrée).
import { QUALITY_ORDER, QUALITY_LABEL, type Settings } from './Settings';

const LOW_FPS = 28; // en dessous : on allège
const HIGH_FPS = 52; // au-dessus : on peut enrichir
const WINDOW = 1.5; // s de mesure
const MIN_SCALE = 0.5, MAX_SCALE = 1;

export class AdaptiveQuality {
  private acc = 0;
  private frames = 0;
  private settle = 6; // s d'attente après un changement (compilation des shaders, chargements)
  private goodTime = 0;
  /** dernière mesure (images/s) */
  fps = 60;
  onTierChange: ((label: string) => void) | null = null;

  constructor(private settings: Settings, private applyScale: () => void, private applyAll: () => void) {}

  /** À appeler à chaque image de jeu (pas dans les menus, ni onglet masqué). */
  update(dt: number, active: boolean): void {
    const s = this.settings;
    if (s.data.quality !== 'auto' || !active || dt <= 0 || dt > 0.5) return;
    if (this.settle > 0) { this.settle -= dt; return; }
    this.acc += dt;
    this.frames++;
    if (this.acc < WINDOW) return;
    this.fps = this.frames / this.acc;
    this.acc = 0; this.frames = 0;
    const tierIdx = QUALITY_ORDER.indexOf(s.autoTier);
    const capIdx = QUALITY_ORDER.indexOf(s.autoCap);
    if (this.fps < LOW_FPS) {
      this.goodTime = 0;
      if (s.renderScale > MIN_SCALE + 0.01) {
        // baisse de résolution proportionnelle au manque d'images/s
        const k = this.fps < 18 ? 0.15 : 0.08;
        s.renderScale = Math.max(MIN_SCALE, s.renderScale - k);
        this.applyScale();
        this.settle = 1;
      } else if (tierIdx > 0) {
        s.autoTier = QUALITY_ORDER[tierIdx - 1];
        s.renderScale = 0.85;
        this.applyAll();
        this.settle = 6;
        this.onTierChange?.(`Qualité automatique : ${QUALITY_LABEL[s.autoTier]} (images/s trop basses)`);
      }
    } else if (this.fps > HIGH_FPS) {
      this.goodTime += WINDOW;
      if (s.renderScale < MAX_SCALE - 0.01) {
        if (this.goodTime >= 3) { s.renderScale = Math.min(MAX_SCALE, s.renderScale + 0.05); this.applyScale(); this.goodTime = 0; this.settle = 1; }
      } else if (this.goodTime >= 12 && tierIdx < capIdx) {
        s.autoTier = QUALITY_ORDER[tierIdx + 1];
        s.renderScale = 0.8;
        this.applyAll();
        this.goodTime = 0;
        this.settle = 6;
        this.onTierChange?.(`Qualité automatique : ${QUALITY_LABEL[s.autoTier]} (la machine a de la marge)`);
      }
    } else this.goodTime = 0;
  }

  /** Après un changement de réglage manuel ou un chargement. */
  reset(): void { this.settle = 6; this.acc = 0; this.frames = 0; this.goodTime = 0; }

  /** Texte d'état (compteur d'images/s). */
  label(): string {
    const s = this.settings;
    return s.data.quality === 'auto' ? `auto ${QUALITY_LABEL[s.autoTier].toLowerCase()} ${Math.round(s.renderScale * 100)} %` : QUALITY_LABEL[s.tier].toLowerCase();
  }
}
