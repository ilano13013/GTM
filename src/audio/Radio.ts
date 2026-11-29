// Stations de radio fictives. La musique est composée en temps réel par un séquenceur génératif
// (gammes, motifs rythmiques, basses, arpèges) : œuvres originales, aucune musique protégée.
// La station parlée diffuse des flashs fictifs par synthèse vocale.

export interface StationDef {
  name: string;
  genre: string;
  bpm: number;
  scale: number[]; // demi-tons
  root: number; // note MIDI de base
  style: 'rap' | 'electro' | 'pop' | 'med' | 'talk' | 'hiphop';
  swing: number;
}

export const STATIONS: StationDef[] = [
  { name: 'Calanque FM', genre: 'Électro', bpm: 124, scale: [0, 3, 5, 7, 10], root: 45, style: 'electro', swing: 0 },
  { name: 'Planète Massilia', genre: 'Rap marseillais (instrumentaux)', bpm: 88, scale: [0, 1, 5, 7, 8], root: 41, style: 'rap', swing: 0.12 },
  { name: 'Radio Bonne Mère', genre: 'Pop', bpm: 112, scale: [0, 2, 4, 7, 9], root: 48, style: 'pop', swing: 0 },
  { name: 'Mare Nostrum', genre: 'Musique méditerranéenne', bpm: 96, scale: [0, 1, 4, 5, 7, 8, 10], root: 50, style: 'med', swing: 0.08 },
  { name: 'Boom Bap Joliette', genre: 'Hip-hop', bpm: 92, scale: [0, 3, 5, 7, 10], root: 43, style: 'hiphop', swing: 0.18 },
  { name: 'Radio Pastaga', genre: 'Infos et humeur locale (fictives)', bpm: 0, scale: [0], root: 0, style: 'talk', swing: 0 },
];

const TALK = [
  'Bonjour Marseille ! Il est l\'heure du flash de Radio Pastaga, vos infos complètement inventées.',
  'Circulation : ça bouchonne sur le Jarret, comme d\'habitude. Prenez le métro, ça vous détendra.',
  'Météo : grand soleil sur la rade, et le mistral promet de décoiffer les touristes cet après-midi.',
  'Insolite : un goéland a volé un sandwich sur le Vieux-Port. L\'enquête piétine.',
  'Sport : ce soir au stade, ambiance garantie. Les supporters sont déjà en train de chauffer leurs voix.',
  'Culture : nouvelle exposition au Mucem, et une file d\'attente digne d\'une boulangerie un dimanche matin.',
  'Petite annonce : vends scooter, très bon état, à peine tombé trois fois. Contactez Momo au Panier.',
  'Le saviez-vous ? La Bonne Mère veille sur la ville depuis plus de cent cinquante ans. Respect.',
  'Courrier des auditeurs : non, Madame, on ne peut pas mettre la mer plus près de chez vous.',
  'Fin du flash. Restez avec nous, et roulez doucement, hein, on n\'est pas pressés.',
];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class RadioStation {
  private nextTime = 0;
  private step = 0;
  private out: GainNode;
  private chord = 0;
  private seed = Math.random() * 1000;
  private talkIdx = 0;
  private talkTimer = 0;
  private stopped = false;
  private progression: number[];

  constructor(public def: StationDef, private ctx: AudioContext, dest: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.0;
    this.out.gain.setTargetAtTime(0.5, ctx.currentTime, 0.3);
    this.out.connect(dest);
    this.nextTime = ctx.currentTime + 0.1;
    const prog = { electro: [0, 0, 3, 4], rap: [0, 0, 1, 0], pop: [0, 3, 4, 2], med: [0, 1, 0, 3], hiphop: [0, 2, 0, 3], talk: [0] };
    this.progression = prog[def.style];
  }

  private rand(): number { this.seed = (this.seed * 9301 + 49297) % 233280; return this.seed / 233280; }

  update(ctx: AudioContext, audible: boolean): void {
    if (this.stopped) return;
    this.out.gain.setTargetAtTime(audible ? 0.5 : 0.0, ctx.currentTime, 0.2);
    if (this.def.style === 'talk') { this.updateTalk(audible); return; }
    const spb = 60 / this.def.bpm / 4; // double-croche
    while (this.nextTime < ctx.currentTime + 0.25) {
      const sw = this.step % 2 === 1 ? this.def.swing * spb : 0;
      this.schedule(this.nextTime + sw, this.step, spb);
      this.nextTime += spb;
      this.step++;
      if (this.step % 64 === 0) this.chord = (this.chord + 1) % this.progression.length;
    }
  }

  private schedule(t: number, step: number, spb: number): void {
    const s = step % 16;
    const st = this.def.style;
    const deg = this.progression[this.chord];
    const note = (k: number, oct = 0) => this.def.root + this.def.scale[(k + deg) % this.def.scale.length] + 12 * (oct + Math.floor((k + deg) / this.def.scale.length));
    // batterie
    const kickPat = st === 'electro' || st === 'pop' ? [0, 4, 8, 12] : st === 'med' ? [0, 6, 10] : [0, 7, 10];
    if (kickPat.includes(s)) this.kick(t);
    const snarePat = st === 'electro' || st === 'pop' ? [4, 12] : st === 'med' ? [8] : [4, 12];
    if (snarePat.includes(s)) this.snare(t, st === 'med' ? 0.05 : 0.12);
    if (st === 'electro' ? s % 4 === 2 : st === 'med' ? s % 2 === 0 : s % 2 === 0) this.hat(t, s % 4 === 2 ? 0.05 : 0.025);
    // basse
    const bassPat = st === 'electro' ? [0, 2, 3, 6, 8, 10, 11, 14] : st === 'med' ? [0, 3, 6, 10] : [0, 3, 8, 11];
    if (bassPat.includes(s)) this.tone(t, mtof(note(0, -1)), spb * (st === 'electro' ? 1.5 : 3), st === 'rap' || st === 'hiphop' ? 'sine' : 'sawtooth', 0.12, 400);
    // nappes / accords
    if (s === 0 && step % 32 === 0) for (const k of [0, 2, 4]) this.tone(t, mtof(note(k, 1)), spb * 30, 'triangle', st === 'pop' ? 0.035 : 0.025, 1800);
    // mélodie / arpège
    if (st === 'electro' && s % 2 === 0) this.tone(t, mtof(note([0, 2, 4, 2, 5, 4, 2, 1][(step / 2) % 8 | 0], 2)), spb * 0.9, 'square', 0.02, 2500);
    if ((st === 'med' || st === 'pop') && this.rand() < (st === 'med' ? 0.35 : 0.28)) this.tone(t, mtof(note(Math.floor(this.rand() * 6), 2)), spb * (1 + Math.floor(this.rand() * 3)), st === 'med' ? 'sawtooth' : 'triangle', 0.03, st === 'med' ? 1400 : 3000);
    if ((st === 'rap' || st === 'hiphop') && s % 8 === 6 && this.rand() < 0.6) this.tone(t, mtof(note(Math.floor(this.rand() * 4) + 2, 1)), spb * 4, 'sine', 0.05, 1500);
  }

  private tone(t: number, f: number, dur: number, type: OscillatorType, vol: number, cutoff: number): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(lp).connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }

  private kick(t: number): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.32);
  }

  private noise(t: number, dur: number, freq: number, vol: number, type: BiquadFilterType): void {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.out); s.start(t);
  }

  private snare(t: number, vol: number): void { this.noise(t, 0.18, 1800, vol, 'bandpass'); }
  private hat(t: number, vol: number): void { this.noise(t, 0.05, 7000, vol, 'highpass'); }

  private updateTalk(audible: boolean): void {
    this.talkTimer -= 1 / 60;
    if (!audible || this.talkTimer > 0) return;
    const s = window.speechSynthesis;
    if (!s || s.speaking) return;
    const u = new SpeechSynthesisUtterance(TALK[this.talkIdx++ % TALK.length]);
    u.lang = 'fr-FR';
    const fr = s.getVoices().find((v) => v.lang.startsWith('fr'));
    if (fr) u.voice = fr;
    s.speak(u);
    this.talkTimer = 2;
  }

  stop(): void {
    this.stopped = true;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    setTimeout(() => this.out.disconnect(), 600);
    if (this.def.style === 'talk') try { window.speechSynthesis?.cancel(); } catch { /* ignoré */ }
  }
}
