// Ambiance sonore entièrement synthétisée (Web Audio API) : aucun enregistrement protégé.
// Moteur, pneus, klaxon, sirènes, ville, mouettes, vagues, cigales, vent, pluie, tonnerre,
// pas (bruits CC0 synthétisés), et stations de radio fictives dont la musique est générée en temps réel.
import type { Game, GameSystem } from '../game/Game';
import { bus } from '../core/EventBus';
import { RadioStation, STATIONS } from './Radio';

export class AudioSystem implements GameSystem {
  ctx: AudioContext | null = null;
  master!: GainNode;
  private sfx!: GainNode;
  music!: GainNode;
  private noiseBuf!: AudioBuffer;
  private engine: { osc1: OscillatorNode; osc2: OscillatorNode; filt: BiquadFilterNode; gain: GainNode; noise: AudioBufferSourceNode; ng: GainNode } | null = null;
  private skid: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private horn: { o1: OscillatorNode; o2: OscillatorNode; gain: GainNode } | null = null;
  private siren: { o: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;
  private amb: Record<string, { gain: GainNode; filt?: BiquadFilterNode }> = {};
  radio: RadioStation | null = null;
  radioIndex = -1;
  /** Musique d'ambiance forcée hors véhicule (bar, boîte de nuit). */
  forceRadio = false;
  private nextGull = 3;
  private nextCityHorn = 6;
  /** contexte de quartier fourni par la session (identité sonore) */
  district = { marketPos: null as null | { x: number; z: number }, stadium: null as null | { x: number; z: number }, match: false, station: null as null | { x: number; z: number } };
  private nextShip = 20;
  private nextTrain = 15;
  private nextChant = 4;
  private crowd: GainNode | null = null;
  alwaysUpdate = true;

  constructor(private game: Game) {
    bus.on('notify', () => undefined);
    game.env.onThunder = (delay) => setTimeout(() => this.thunder(), delay * 1000);
    game.player.onFootstep = (s) => this.footstep(s);
  }

  /** Doit être appelé après un geste de l'utilisateur (politique d'autoplay). */
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.game.settings.data.masterVolume;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = this.game.settings.data.musicVolume; this.music.connect(this.master);
    this.game.settings.onChange((s) => { this.master.gain.value = s.masterVolume; this.music.gain.value = s.musicVolume; });
    // bruit blanc réutilisable
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // ambiances en boucle
    this.amb.city = this.loopNoise(400, 'lowpass', 0);
    this.amb.waves = this.loopNoise(700, 'lowpass', 0);
    this.amb.wind = this.loopNoise(900, 'bandpass', 0);
    this.amb.rain = this.loopNoise(4000, 'highpass', 0);
    this.amb.cicadas = this.cicadas();
  }

  private loopNoise(freq: number, type: BiquadFilterType, vol: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filt).connect(gain).connect(this.sfx);
    src.start();
    return { gain, filt };
  }

  private cicadas() {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 4300;
    const am = ctx.createOscillator(); am.frequency.value = 38;
    const amg = ctx.createGain(); amg.gain.value = 0.5;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4500; bp.Q.value = 6;
    const vca = ctx.createGain(); vca.gain.value = 0.5;
    am.connect(amg).connect(vca.gain);
    o.connect(bp).connect(vca).connect(gain).connect(this.sfx);
    o.start(); am.start();
    return { gain };
  }

  private ensureEngine(): void {
    if (this.engine || !this.ctx) return;
    const ctx = this.ctx;
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
    const osc2 = ctx.createOscillator(); osc2.type = 'square';
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 600; filt.Q.value = 3;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const noise = ctx.createBufferSource(); noise.buffer = this.noiseBuf; noise.loop = true;
    const ng = ctx.createGain(); ng.gain.value = 0;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 300;
    osc1.connect(filt); osc2.connect(filt); filt.connect(gain).connect(this.sfx);
    noise.connect(nf).connect(ng).connect(this.sfx);
    osc1.start(); osc2.start(); noise.start();
    this.engine = { osc1, osc2, filt, gain, noise, ng };
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1800; sf.Q.value = 2;
    const sg = ctx.createGain(); sg.gain.value = 0;
    src.connect(sf).connect(sg).connect(this.sfx); src.start();
    this.skid = { src, gain: sg };
    const o1 = ctx.createOscillator(); o1.type = 'square'; o1.frequency.value = 415;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 523;
    const hg = ctx.createGain(); hg.gain.value = 0;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 2200;
    o1.connect(hf); o2.connect(hf); hf.connect(hg).connect(this.sfx); o1.start(); o2.start();
    this.horn = { o1, o2, gain: hg };
    const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 700;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.4;
    const lg = ctx.createGain(); lg.gain.value = 350;
    lfo.connect(lg).connect(so.frequency);
    const sgn = ctx.createGain(); sgn.gain.value = 0;
    so.connect(sgn).connect(this.sfx); so.start(); lfo.start();
    this.siren = { o: so, lfo, gain: sgn };
  }

  update(dt: number): void {
    if (!this.ctx) return;
    const g = this.game;
    const t = this.ctx.currentTime;
    const paused = g.paused;
    this.ensureEngine();
    const v = g.player.mount;
    const e = this.engine!;
    const set = (p: AudioParam, val: number, tc = 0.08) => p.setTargetAtTime(val, t, tc);
    if (v && !paused) {
      const rpm = v.rpm;
      set(e.osc1.frequency, 22 + rpm / 60 * 1.1);
      set(e.osc2.frequency, 11 + rpm / 120);
      set(e.filt.frequency, 280 + rpm * 0.35 + v.throttle * 900);
      set(e.gain.gain, v.health > 0 && v.fuel > 0 ? 0.07 + v.throttle * 0.08 : 0);
      set(e.ng.gain, Math.min(0.12, v.speed * 0.004));
      set(this.skid!.gain.gain, v.skid * 0.12);
      set(this.horn!.gain.gain, v.horn ? 0.08 : 0, 0.01);
    } else {
      set(e.gain.gain, 0); set(e.ng.gain, 0); set(this.skid!.gain.gain, 0); set(this.horn!.gain.gain, 0, 0.01);
    }
    // sirènes : intensité selon la police la plus proche
    let sirenVol = 0;
    const pol = (g as unknown as { police?: { units: { car: { pos: { distanceTo(p: unknown): number } } }[] } }).police;
    if (pol && !paused) for (const u of pol.units) sirenVol = Math.max(sirenVol, Math.max(0, 1 - u.car.pos.distanceTo(g.focus) / 220));
    set(this.siren!.gain.gain, sirenVol * 0.06, 0.3);
    // ambiances spatialisées (proximité de la mer, végétation, densité urbaine)
    const f = g.focus;
    const sea = this.nearSea(f.x, f.z);
    const h = g.clock.hours;
    const day = 1 - g.env.night;
    set(this.amb.city.gain.gain, paused ? 0 : 0.05 + 0.05 * day, 0.5);
    set(this.amb.waves.gain.gain, paused ? 0 : sea * (0.06 + g.env.wind * 0.1), 0.5);
    this.amb.waves.filt!.frequency.setTargetAtTime(500 + Math.sin(g.time * 0.6) * 250, t, 0.3);
    set(this.amb.wind.gain.gain, paused ? 0 : g.env.wind * 0.1, 0.5);
    this.amb.wind.filt!.frequency.setTargetAtTime(500 + Math.sin(g.time * 0.33) * 300 + g.env.wind * 400, t, 0.4);
    set(this.amb.rain.gain.gain, paused ? 0 : g.env.rainAmount * 0.07, 0.5);
    const cicadaTime = h > 10 && h < 20 && g.env.rainAmount < 0.1 ? 1 : 0;
    set(this.amb.cicadas.gain.gain, paused ? 0 : cicadaTime * (0.004 + g.env.heat * 0.012) * (1 - sea * 0.6), 1);
    if (!paused) {
      this.nextGull -= dt;
      if (this.nextGull < 0) { this.nextGull = 4 + Math.random() * 10; if (sea > 0.2 && day > 0.3) this.gull(sea); }
      this.districtSounds(dt, sea, day);
      this.nextCityHorn -= dt;
      if (this.nextCityHorn < 0) { this.nextCityHorn = 8 + Math.random() * 20; if (day > 0.2) this.distantHorn(); }
    }
    this.radio?.update(this.ctx, (!!v || this.forceRadio) && !paused);
  }

  private seaCache = { x: 1e9, z: 1e9, v: 0 };
  private nearSea(x: number, z: number): number {
    if (Math.hypot(x - this.seaCache.x, z - this.seaCache.z) < 20) return this.seaCache.v;
    let n = 0, tot = 0;
    for (let a = 0; a < 8; a++) for (const r of [40, 90, 150]) {
      tot++;
      if (this.game.world.isSea(x + Math.cos(a) * r, z + Math.sin(a) * r)) n++;
    }
    this.seaCache = { x, z, v: n / tot };
    return n / tot;
  }

  private gull(vol: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const fm = ctx.createOscillator(); fm.frequency.value = 30;
      const fmg = ctx.createGain(); fmg.gain.value = 120;
      fm.connect(fmg).connect(o.frequency);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 4;
      const g = ctx.createGain(); g.gain.value = 0;
      const st = t + k * 0.32;
      o.frequency.setValueAtTime(1700, st); o.frequency.linearRampToValueAtTime(1150, st + 0.25);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.03 * vol + 0.01, st + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.28);
      o.connect(bp).connect(g).connect(this.sfx);
      o.start(st); fm.start(st); o.stop(st + 0.3); fm.stop(st + 0.3);
    }
  }

  private distantHorn(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 380 + Math.random() * 120;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + 0.02); g.gain.setValueAtTime(0.012, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 0.35);
    o.connect(lp).connect(g).connect(this.sfx); o.start(t); o.stop(t + 0.4);
  }

  /** Identité sonore des quartiers : port, gare, marché, stade. */
  private districtSounds(dt: number, sea: number, day: number): void {
    const ctx = this.ctx!;
    const f = this.game.focus;
    const near = (p: { x: number; z: number } | null, r: number) => (p ? Math.max(0, 1 - Math.hypot(p.x - f.x, p.z - f.z) / r) : 0);
    // cornes de navires (port de commerce, ferries)
    this.nextShip -= dt;
    if (this.nextShip < 0) { this.nextShip = 45 + Math.random() * 60; if (sea > 0.15) this.shipHorn(0.04 + sea * 0.06); }
    // trains près de la gare Saint-Charles
    const st = near(this.district.station, 500);
    this.nextTrain -= dt;
    if (this.nextTrain < 0) { this.nextTrain = 25 + Math.random() * 30; if (st > 0) this.trainPass(st); }
    // brouhaha (marché, stade) : bruit filtré par formants, intensité selon la distance
    const market = near(this.district.marketPos, 220) * day;
    const stadium = this.district.match ? near(this.district.stadium, 1100) : 0;
    if (!this.crowd) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 650; f1.Q.value = 1.4;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1300; f2.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.7; const lg = ctx.createGain(); lg.gain.value = 220;
      lfo.connect(lg).connect(f1.frequency); lfo.start();
      src.connect(f1).connect(g); src.connect(f2).connect(g); g.connect(this.sfx); src.start();
      this.crowd = g;
    }
    this.crowd.gain.setTargetAtTime(this.game.paused ? 0 : market * 0.05 + stadium * 0.12, ctx.currentTime, 0.6);
    // chants de supporters (mélodies originales) : voyelles synthétisées et clappements
    if (stadium > 0.05) {
      this.nextChant -= dt;
      if (this.nextChant < 0) { this.nextChant = 6 + Math.random() * 6; this.chant(stadium); }
    }
  }

  private shipHorn(vol: number): void {
    const ctx = this.ctx!; const t = ctx.currentTime;
    for (const fr of [82, 123]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.3); g.gain.setValueAtTime(vol, t + 2.6); g.gain.linearRampToValueAtTime(0, t + 3.4);
      o.connect(lp).connect(g).connect(this.sfx); o.start(t); o.stop(t + 3.5);
    }
  }

  private trainPass(vol: number): void {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.08 * vol, t + 3); g.gain.linearRampToValueAtTime(0, t + 8);
    // rythme des bogies sur les joints de rail
    const am = ctx.createOscillator(); am.type = 'square'; am.frequency.value = 3.2; const amg = ctx.createGain(); amg.gain.value = 0.03 * vol;
    am.connect(amg).connect(g.gain);
    src.connect(lp).connect(g).connect(this.sfx); src.start(t); am.start(t); src.stop(t + 8.2); am.stop(t + 8.2);
  }

  private chant(vol: number): void {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const melodies = [[0, 0, 4, 7, 4, 0], [7, 7, 5, 4, 2, 0], [0, 4, 0, 4, 7, 7, 5]];
    const mel = melodies[Math.floor(Math.random() * melodies.length)];
    const beat = 0.42;
    mel.forEach((n, i) => {
      const st = t + i * beat;
      for (let v = 0; v < 6; v++) { // une foule : voix légèrement désaccordées
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 196 * Math.pow(2, n / 12) * (1 + (Math.random() - 0.5) * 0.03);
        const fm = ctx.createBiquadFilter(); fm.type = 'bandpass'; fm.frequency.value = 800; fm.Q.value = 3; // voyelle « o »
        const g = ctx.createGain(); g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.006 * vol, st + 0.05); g.gain.linearRampToValueAtTime(0, st + beat * 0.95);
        o.connect(fm).connect(g).connect(this.sfx); o.start(st); o.stop(st + beat);
      }
      // clappements
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1500;
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.05 * vol, st); g2.gain.exponentialRampToValueAtTime(0.0005, st + 0.08);
      src.connect(hp).connect(g2).connect(this.sfx); src.start(st, Math.random()); src.stop(st + 0.1);
    });
  }

  thunder(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 3.5);
    src.connect(lp).connect(g).connect(this.sfx); src.start(t); src.stop(t + 3.6);
  }

  footstep(surface: 'stone' | 'sand' | 'water'): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.7 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = surface === 'water' ? 600 : 1400 + Math.random() * 600; f.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(surface === 'water' ? 0.05 : 0.035, t); g.gain.exponentialRampToValueAtTime(0.0005, t + (surface === 'water' ? 0.25 : 0.07));
    src.connect(f).connect(g).connect(this.sfx); src.start(t, Math.random()); src.stop(t + 0.3);
  }

  shot(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.2);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(this.sfx); src.start(t); src.stop(t + 0.4);
  }

  punch(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + 0.15);
  }

  ui(kind: 'click' | 'money' | 'mission' | 'phone'): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const notes = { click: [880], money: [988, 1319], mission: [523, 659, 784, 1047], phone: [1319, 1568, 1319, 1568] }[kind];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); const st = t + i * 0.09;
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.06, st + 0.01); g.gain.exponentialRampToValueAtTime(0.001, st + 0.18);
      o.connect(g).connect(this.sfx); o.start(st); o.stop(st + 0.2);
    });
  }

  /** Change de station (−1 : radio éteinte). */
  setRadio(index: number): void {
    if (!this.ctx) return;
    this.radio?.stop();
    this.radio = null;
    this.radioIndex = index;
    if (index >= 0 && index < STATIONS.length) {
      this.radio = new RadioStation(STATIONS[index], this.ctx, this.music);
      bus.emit('notify', { text: `📻 ${STATIONS[index].name} — ${STATIONS[index].genre}`, kind: 'info', ms: 2500 });
    } else bus.emit('notify', { text: '📻 Radio éteinte', kind: 'info', ms: 1500 });
  }

  nextRadio(): void { this.setRadio(this.radioIndex + 1 >= STATIONS.length ? -1 : this.radioIndex + 1); }

  /** Annonce vocale (synthèse vocale du navigateur, voix française si disponible). */
  speak(text: string, rate = 1): void {
    try {
      const s = window.speechSynthesis;
      if (!s) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      u.rate = rate;
      u.volume = this.game.settings.data.masterVolume;
      const fr = s.getVoices().find((v) => v.lang.startsWith('fr'));
      if (fr) u.voice = fr;
      s.speak(u);
    } catch { /* synthèse vocale indisponible */ }
  }
}
