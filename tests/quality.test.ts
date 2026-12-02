import { describe, expect, it } from 'vitest';
import { AdaptiveQuality } from '../src/core/AdaptiveQuality';
import { autoStart, type Settings } from '../src/core/Settings';

function fakeSettings(tier: 'economie' | 'faible' | 'moyen' | 'eleve' | 'ultra', cap: typeof tier) {
  const o: { data: { quality: string }; autoTier: string; autoCap: string; renderScale: number; readonly tier: string } = { data: { quality: 'auto' }, autoTier: tier, autoCap: cap, renderScale: 1, get tier() { return o.autoTier; } };
  return o as unknown as Settings;
}
/** Simule `seconds` secondes de jeu à `fps` images/s. */
function run(a: AdaptiveQuality, fps: number, seconds: number) { for (let t = 0; t < seconds; t += 1 / fps) a.update(1 / fps, true); }

describe('qualité automatique', () => {
  it('baisse d\'abord la résolution, puis le palier, jamais sous Économie', () => {
    const s = fakeSettings('moyen', 'ultra');
    let all = 0, scale = 0;
    const a = new AdaptiveQuality(s, () => scale++, () => all++);
    run(a, 15, 20);
    expect(scale).toBeGreaterThan(0);
    expect(s.renderScale).toBeLessThan(1);
    run(a, 15, 120);
    expect(s.autoTier).toBe('economie');
    expect(all).toBeGreaterThanOrEqual(2);
    expect(s.renderScale).toBeGreaterThanOrEqual(0.5);
  });

  it('remonte la résolution puis le palier quand la machine a de la marge, sans dépasser le plafond', () => {
    const s = fakeSettings('economie', 'faible');
    s.renderScale = 0.6;
    const a = new AdaptiveQuality(s, () => {}, () => {});
    run(a, 60, 300);
    expect(s.autoTier).toBe('faible');
    run(a, 60, 300);
    expect(s.autoTier).toBe('faible'); // plafond (puce intégrée)
  });

  it('stable entre 28 et 52 images/s', () => {
    const s = fakeSettings('moyen', 'ultra');
    const a = new AdaptiveQuality(s, () => {}, () => {});
    run(a, 40, 120);
    expect(s.autoTier).toBe('moyen');
    expect(s.renderScale).toBe(1);
  });

  it('point de départ selon la carte graphique détectée', () => {
    expect(autoStart({ name: 'SwiftShader', kind: 'logiciel' })).toEqual({ start: 'economie', cap: 'economie' });
    expect(autoStart({ name: 'Intel(R) UHD Graphics 620', kind: 'integre' }).cap).toBe('moyen');
    expect(autoStart({ name: 'NVIDIA GeForce RTX 3060', kind: 'dedie' }).cap).toBe('ultra');
  });
});
