import { describe, expect, it } from 'vitest';
import { SHOPS, Shops, type ShopDef } from '../src/game/Shops';
import { RIDE_SPECS } from '../src/actors/Ride';
import { lonLatToLocal } from '../src/world/Landmarks';

const isOpen = (def: ShopDef, h: number) => Shops.prototype.isOpen.call({ game: { clock: { minutes: h * 60 } } } as unknown as Shops, def);

describe('phase 4 : commerces', () => {
  it('commerces placés dans Marseille (centre-ville) et identifiants uniques', () => {
    expect(new Set(SHOPS.map((s) => s.id)).size).toBe(SHOPS.length);
    for (const s of SHOPS) {
      const [x, z] = lonLatToLocal(s.lon, s.lat);
      expect(Math.hypot(x, z)).toBeLessThan(3000);
      expect(s.price).toBeGreaterThan(s.income * 50);
    }
  });

  it('horaires, y compris ouverture après minuit', () => {
    const boul = SHOPS.find((s) => s.kind === 'boulangerie')!;
    const club = SHOPS.find((s) => s.kind === 'club')!;
    expect(isOpen(boul, 7)).toBe(true);
    expect(isOpen(boul, 21)).toBe(false);
    expect(isOpen(club, 23.5)).toBe(true);
    expect(isOpen(club, 3)).toBe(true);
    expect(isOpen(club, 15)).toBe(false);
  });
});

describe('phase 4 : deux-roues et bateaux', () => {
  it('caractéristiques cohérentes', () => {
    expect(RIDE_SPECS.velo.motor).toBe(false);
    expect(RIDE_SPECS.pointu.boat && RIDE_SPECS.semirigide.boat).toBe(true);
    expect(RIDE_SPECS.moto.maxSpeed).toBeGreaterThan(RIDE_SPECS.scooter.maxSpeed);
    for (const s of Object.values(RIDE_SPECS)) { expect(s.price).toBeGreaterThan(0); expect(s.accel).toBeGreaterThan(0); }
  });
});

import { Residents, type Resident } from '../src/game/Residents';

describe('phase 4 : habitants persistants', () => {
  const R = Object.create(Residents.prototype) as Residents;
  R.memory = {};
  (R as unknown as { game: unknown }).game = { clock: { day: 0, hours: 12 } };
  const r: Resident = { id: 'r1_2_0', name: 'Fanny Fabre', model: 'f_casual', job: 'employé de bureau', home: [0, 0], work: [800, 0], lunch: [300, 100], leisure: [100, 400], shop: [50, 50], leisureLabel: 'en terrasse', workLabel: 'au bureau', fem: true };

  it('emploi du temps continu sur 24 h, identique pour un même jour', () => {
    for (const day of [0, 3, 4, 10]) {
      const s = R.schedule(r, day);
      expect(s[0].from).toBe(0);
      expect(s[s.length - 1].to).toBe(24);
      for (let i = 1; i < s.length; i++) expect(s[i].from).toBeCloseTo(s[i - 1].to);
      expect(R.schedule(r, day)).toEqual(s);
    }
  });

  it('au bureau un mardi à 10 h, chez elle à 3 h, loisirs le samedi', () => {
    expect(R.whereIs(r, 0, 10).at).toBe('work');
    expect(R.whereIs(r, 0, 3).label).toBe('chez elle');
    expect(R.whereIs(r, 4, 16.5).at).toBe('leisure'); // jour 4 = samedi
  });

  it('blessé : convalescence le lendemain, puis reprise', () => {
    R.memory[r.id] = { hurtDay: 5 };
    expect(R.schedule(r, 6)[0].label).toContain('convalescence');
    expect(R.whereIs(r, 8, 10).at).toBe('work');
  });
});
