import { describe, expect, it } from 'vitest';
import { Economy, emptySave } from '../src/game/GameState';
import { GameClock, sunPosition } from '../src/core/GameClock';

describe('économie', () => {
  it('paie en espèces puis par carte, refuse si fonds insuffisants', () => {
    const e = new Economy(() => 0);
    e.cash = 50; e.bank = 100;
    expect(e.pay(80, 'test')).toBe(true);
    expect(e.cash).toBe(0);
    expect(e.bank).toBe(70);
    expect(e.pay(500, 'trop cher')).toBe(false);
    expect(e.total).toBe(70);
    e.earn(200, 'mission', 'bank');
    expect(e.bank).toBe(270);
    expect(e.transactions[0].amount).toBe(200);
  });

  it('dépôts et retraits', () => {
    const e = new Economy(() => 0);
    e.cash = 100; e.bank = 0;
    expect(e.deposit(150)).toBe(false);
    expect(e.deposit(60)).toBe(true);
    expect(e.withdraw(20)).toBe(true);
    expect(e.cash).toBe(60);
    expect(e.bank).toBe(40);
  });

  it('sauvegarde vierge cohérente', () => {
    const s = emptySave('histoire', 'histoire');
    expect(s.money.cash).toBe(350);
    expect(s.properties).toContain('panier');
  });
});

describe('temps et soleil', () => {
  it('le jour 0 est le mardi 1er décembre 2026 (jour de référence GTFS « semaine »)', () => {
    const c = new GameClock();
    expect(c.dayLabel()).toBe('Mardi');
    expect(c.dayType).toBe('semaine');
    expect(c.dayOfYear).toBe(335);
    c.day = 4;
    expect(c.dayType).toBe('samedi');
    c.day = 5;
    expect(c.dayType).toBe('dimanche');
  });

  it('hauteur du soleil à Marseille le 1er décembre à midi solaire ≈ 24°', () => {
    // midi solaire ≈ 12 h 39 heure légale (UTC+1, longitude 5,37° E)
    const { elevation, azimuth } = sunPosition(335, 12.64);
    expect((elevation * 180) / Math.PI).toBeGreaterThan(22);
    expect((elevation * 180) / Math.PI).toBeLessThan(26.5);
    expect(Math.abs((azimuth * 180) / Math.PI - 180)).toBeLessThan(5); // plein sud
  });

  it('nuit à 18 h et à 7 h en décembre, jour à 9 h', () => {
    expect(sunPosition(335, 18).elevation).toBeLessThan(0);
    expect(sunPosition(335, 7).elevation).toBeLessThan(0);
    expect(sunPosition(335, 9).elevation).toBeGreaterThan(0);
  });

  it('l\'horloge avance et change de jour', () => {
    const c = new GameClock();
    c.minutes = 1439;
    c.scale = 1;
    c.update(2);
    expect(c.day).toBe(1);
    expect(c.minutes).toBeCloseTo(1, 5);
  });
});
