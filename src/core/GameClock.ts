// Horloge du monde : heure de jeu (minutes depuis minuit), jour, position du soleil réelle à Marseille.

export class GameClock {
  day = 0; // jours écoulés depuis le début (0 = mardi 1er décembre 2026, jour de référence GTFS)
  minutes = 8 * 60; // 08:00
  scale = 0.5; // minutes de jeu par seconde réelle
  paused = false;

  update(dt: number): void {
    if (this.paused) return;
    this.minutes += dt * this.scale;
    while (this.minutes >= 1440) { this.minutes -= 1440; this.day++; }
  }

  get hours(): number { return this.minutes / 60; }
  /** secondes depuis minuit (pour les horaires GTFS) */
  get seconds(): number { return this.minutes * 60; }
  /** 0 = dimanche … 6 = samedi ; le jour 0 est le mardi 1er décembre 2026 */
  get dayOfWeek(): number { return (2 + this.day) % 7; }
  /** jour de l'année (1er décembre = 335) */
  get dayOfYear(): number { return (334 + this.day) % 365 + 1; }
  get dayType(): 'semaine' | 'samedi' | 'dimanche' {
    const d = (2 + this.day) % 7; // 0 dimanche, 6 samedi
    return d === 0 ? 'dimanche' : d === 6 ? 'samedi' : 'semaine';
  }

  label(): string {
    const h = Math.floor(this.minutes / 60), m = Math.floor(this.minutes % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  dayLabel(): string {
    return ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'][(2 + this.day) % 7];
  }
}

/**
 * Position du soleil (élévation, azimut en radians) pour Marseille (43,295° N) au jour de l'année donné.
 * Formules astronomiques simplifiées (précision ~1°), heure solaire approchée depuis l'heure légale (UTC+1 en hiver).
 */
export function sunPosition(dayOfYear: number, hoursLocal: number, latDeg = 43.295, lonDeg = 5.374): { elevation: number; azimuth: number } {
  const rad = Math.PI / 180;
  const decl = -23.44 * rad * Math.cos((2 * Math.PI / 365) * (dayOfYear + 10));
  const utcOffset = dayOfYear > 88 && dayOfYear < 299 ? 2 : 1;
  const solarHours = hoursLocal - utcOffset + lonDeg / 15;
  const ha = (solarHours - 12) * 15 * rad;
  const lat = latDeg * rad;
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
  const elevation = Math.asin(sinEl);
  const cosAz = (Math.sin(decl) - Math.sin(elevation) * Math.sin(lat)) / (Math.cos(elevation) * Math.cos(lat));
  let azimuth = Math.acos(Math.max(-1, Math.min(1, cosAz))); // depuis le nord
  if (ha > 0) azimuth = 2 * Math.PI - azimuth;
  return { elevation, azimuth };
}
