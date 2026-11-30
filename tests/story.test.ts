import { describe, expect, it } from 'vitest';
import { MAIN_STORY } from '../src/game/story/main';
import { SIDE_STORY } from '../src/game/story/side';
import type { Step, StoryDef } from '../src/game/story/Script';

const all: StoryDef[] = [...MAIN_STORY, ...SIDE_STORY];
const ids = new Set(['m1_retour', 'm2_livraison', 'm3_goelands', ...all.map((d) => d.id)]);
const flat = (steps: Step[]): Step[] => steps.flatMap((s) => (s.t === 'if' || s.t === 'ifRep' ? [s, ...flat(s.then), ...flat(s.else ?? [])] : [s]));
const inMarseille = ([lon, lat]: [number, number]) => lon > 5.228 && lon < 5.533 && lat > 43.169 && lat < 43.392;

describe('phase 5 : campagne', () => {
  it('40 missions principales (3 écrites à la main + 34 scriptées + 3 finales exclusives) et 30 secondaires', () => {
    const finals = MAIN_STORY.filter((d) => d.id.startsWith('m40'));
    expect(3 + MAIN_STORY.length - finals.length + 1).toBe(40);
    expect(finals.length).toBe(3);
    expect(SIDE_STORY.length).toBe(30);
    expect(ids.size).toBe(3 + all.length);
  });

  it('prérequis existants, lieux dans la commune', () => {
    for (const d of all) {
      for (const r of d.requires ?? []) expect(ids.has(r), `${d.id} → ${r}`).toBe(true);
      expect(inMarseille(d.start), d.id).toBe(true);
      for (const s of flat(d.steps)) {
        const pts: [number, number][] = [];
        if ('at' in s) pts.push(s.at as [number, number]);
        if ('to' in s) pts.push(s.to as [number, number]);
        if ('from' in s && s.from) pts.push(s.from as [number, number]);
        if (s.t === 'race') pts.push(...(s.pts as [number, number][]));
        if (s.t === 'collect') pts.push(...s.items.map((i) => i[0] as [number, number]));
        for (const p of pts.filter(Array.isArray)) expect(inMarseille(p), `${d.id} ${s.t}`).toBe(true);
      }
    }
  });

  it('chaque combinaison de choix mène à exactement une fin', () => {
    const finals = MAIN_STORY.filter((d) => d.id.startsWith('m40'));
    const seen = new Set<string>();
    for (const c1 of ['gaby', 'ines']) for (const c2 of ['police', 'seul', 'large']) {
      const ok = finals.filter((f) => f.when!({ choices: { c1, c2 }, rep: { gaby: 0, ines: 0, police: 0, quartier: 0 }, ending: null }));
      expect(ok.length, `${c1}/${c2}`).toBe(1);
      seen.add(ok[0].id);
    }
    expect(seen.size).toBe(3);
  });

  it('les choix 1 et 2 sont posés dans les missions 22 et 32', () => {
    const c = (id: string) => flat(MAIN_STORY.find((d) => d.id === id)!.steps).find((s) => s.t === 'choice');
    expect(c('m22_choix')).toMatchObject({ key: 'c1' });
    expect(c('m32_choix2')).toMatchObject({ key: 'c2' });
  });
});
