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
