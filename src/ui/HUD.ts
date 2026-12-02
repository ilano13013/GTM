// Interface en jeu : identité visuelle originale (pas de reprise d'interfaces existantes).
import { bus } from '../core/EventBus';
import { WEATHER_LABEL } from '../world/Environment';
import type { Game } from '../game/Game';
import type { Police } from '../game/Police';
import type { PlayerSystem } from '../game/PlayerSystem';
import type { Navigation } from '../game/Navigation';
import type { Transit } from '../game/Transit';
import type { AudioSystem } from '../audio/AudioSystem';
import { STATIONS } from '../audio/Radio';

const fmtMoney = (v: number) => v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export class HUD {
  root: HTMLDivElement;
  private el: Record<string, HTMLElement> = {};
  objective = '';
  objectiveSub = '';
  private notes: HTMLDivElement;
  private subtitle: HTMLDivElement;
  private subTimer = 0;
  private lastStreet = '';
  private streetTimer = 0;
  visible = true;
  timer: { label: string; until: number } | null = null;

  constructor(private game: Game, private police: Police, private ps: PlayerSystem, private nav: Navigation, private transit: Transit, private audio: AudioSystem, parent: HTMLElement) {
    const r = document.createElement('div');
    r.className = 'hud';
    r.innerHTML = `
      <div class="hud-tr">
        <div class="wanted">${'<i>★</i>'.repeat(5)}</div>
        <div class="money"><span class="cash"></span><small class="bank"></small></div>
        <div class="clock"><b class="time"></b> <span class="day"></span> · <span class="weather"></span></div>
      </div>
      <div class="hud-tl"><div class="objective hidden"><b></b><span></span></div><div class="timer hidden"></div><div class="notes"></div></div>
      <div class="hud-bl">
        <div class="bars"><div class="bar hp"><i></i></div><div class="bar armor"><i></i></div><div class="bar stam"><i></i></div></div>
      </div>
      <div class="location"><b class="street"></b><span class="district"></span></div>
      <div class="speedo hidden"><b class="kmh">0</b><small>km/h</small><div class="gear"></div><div class="fuel"><i></i></div><div class="dmg"><i></i></div><div class="vname"></div><div class="radio"></div></div>
      <div class="gps hidden"><b class="gps-dist"></b><span class="gps-next"></span></div>
      <div class="prompt hidden"></div>
      <div class="subtitle hidden"></div>
      <div class="crosshair hidden"></div>
      <div class="ammo hidden"></div>
      <div class="ride hidden"></div>
      <div class="fps"></div>`;
    parent.appendChild(r);
    this.root = r;
    for (const k of ['cash', 'bank', 'time', 'day', 'weather', 'street', 'district', 'kmh', 'gear', 'vname', 'radio', 'prompt', 'crosshair', 'ammo', 'fps', 'ride', 'timer'])
      this.el[k] = r.querySelector('.' + k) as HTMLElement;
    this.el.objective = r.querySelector('.objective')!;
    this.el.speedo = r.querySelector('.speedo')!;
    this.el.gps = r.querySelector('.gps')!;
    this.el.gpsDist = r.querySelector('.gps-dist')!;
    this.el.gpsNext = r.querySelector('.gps-next')!;
    this.el.hp = r.querySelector('.hp i')!;
    this.el.armor = r.querySelector('.armor i')!;
    this.el.stam = r.querySelector('.stam i')!;
    this.el.fuel = r.querySelector('.fuel i')!;
    this.el.dmg = r.querySelector('.dmg i')!;
    this.el.wanted = r.querySelector('.wanted')!;
    this.el.location = r.querySelector('.location')!;
    this.notes = r.querySelector('.notes')!;
    this.subtitle = r.querySelector('.subtitle')!;
    bus.on('notify', (n) => this.notify(n.text, n.kind ?? 'info', n.ms ?? 4000));
    bus.on('subtitle', (s) => this.showSubtitle(s.speaker, s.text, s.ms ?? 3500));
    bus.on('money', () => undefined);
  }

  notify(text: string, kind: string, ms: number): void {
    const d = document.createElement('div');
    d.className = `note ${kind}`;
    d.textContent = text;
    this.notes.prepend(d);
    while (this.notes.children.length > 5) this.notes.lastElementChild!.remove();
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, ms);
    if (kind === 'money') this.audio.ui('money');
    if (kind === 'mission') this.audio.ui('mission');
  }

  showSubtitle(speaker: string | undefined, text: string, ms: number): void {
    if (!this.game.settings.data.subtitles) return;
    this.subtitle.innerHTML = speaker ? `<b>${speaker} :</b> ${text}` : text;
    this.subtitle.classList.remove('hidden');
    this.subTimer = ms / 1000;
  }

  setObjective(title: string, sub = ''): void {
    this.objective = title;
    this.objectiveSub = sub;
    const o = this.el.objective;
    o.classList.toggle('hidden', !title);
    (o.querySelector('b') as HTMLElement).textContent = title;
    (o.querySelector('span') as HTMLElement).textContent = sub;
  }

  update(dt: number): void {
    this.root.classList.toggle('hidden', !this.visible);
    if (!this.visible) return;
    const g = this.game;
    const p = g.player;
    this.el.cash.textContent = fmtMoney(g.economy.cash);
    this.el.bank.textContent = `Banque ${fmtMoney(g.economy.bank)}`;
    this.el.time.textContent = g.clock.label();
    this.el.day.textContent = g.clock.dayLabel();
    this.el.weather.textContent = WEATHER_LABEL[g.env.weather];
    // étoiles de recherche
    const stars = this.el.wanted.children;
    for (let k = 0; k < 5; k++) {
      const on = k < this.police.level;
      const blink = on && !this.police.seen && Math.floor(g.time * 3) % 2 === 0;
      (stars[k] as HTMLElement).className = on ? (blink ? 'on blink' : 'on') : '';
    }
    this.el.hp.style.width = `${(p.stats.health / p.stats.maxHealth) * 100}%`;
    this.el.armor.style.width = `${p.stats.armor}%`;
    this.el.armor.parentElement!.classList.toggle('hidden', p.stats.armor <= 0);
    this.el.stam.style.width = `${p.stats.stamina}%`;
    this.el.hp.parentElement!.classList.toggle('low', p.stats.health < 30);
    // lieu
    this.streetTimer -= dt;
    if (this.streetTimer <= 0) {
      this.streetTimer = 0.5;
      const f = g.focus;
      const street = g.world.graph.streetAt(f.x, f.z);
      if (street && street !== this.lastStreet) {
        this.lastStreet = street;
        this.el.street.textContent = street;
        const dist = g.world.districtAt(f.x, f.z);
        const arr = g.world.arrondissementAt(f.x, f.z);
        this.el.district.textContent = [dist, arr].filter(Boolean).join(' · ');
        this.el.location.classList.remove('fade');
        void this.el.location.offsetWidth;
        this.el.location.classList.add('fade');
      }
    }
    // véhicule
    const v = p.mount;
    this.el.speedo.classList.toggle('hidden', !v);
    if (v) {
      this.el.kmh.textContent = String(Math.round(Math.abs(v.forwardSpeed) * 3.6));
      this.el.gear.textContent = v.forwardSpeed < -0.5 ? 'R' : v.speed < 0.3 ? 'N' : String(v.gear);
      this.el.fuel.style.width = `${v.fuel * 100}%`;
      this.el.dmg.style.width = `${(v.health / 1000) * 100}%`;
      this.el.vname.textContent = v.spec.label;
      this.el.radio.textContent = this.audio.radioIndex >= 0 ? `📻 ${STATIONS[this.audio.radioIndex].name}` : '📻 N : radio';
    }
    // GPS
    const navOn = !!this.nav.target;
    this.el.gps.classList.toggle('hidden', !navOn);
    if (navOn) {
      const d = this.nav.remaining;
      this.el.gpsDist.textContent = this.nav.arrived ? 'Arrivé' : d > 1000 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d / 10) * 10} m`;
      this.el.gpsNext.textContent = this.nav.arrived ? this.nav.targetLabel : this.nav.nextStreet ? `vers ${this.nav.nextStreet}` : this.nav.targetLabel;
    }
    // invites
    const prompt = this.transit.prompt || this.ps.prompt;
    this.el.prompt.classList.toggle('hidden', !prompt);
    this.el.prompt.textContent = prompt;
    // visée
    this.el.crosshair.classList.toggle('hidden', !p.aiming);
    this.el.ammo.classList.toggle('hidden', p.weapon !== 'pistolet');
    this.el.ammo.textContent = `Pistolet Calanque-9 · ${p.ammo.clip} / ${p.ammo.reserve}`;
    // trajet en transport
    const r = this.transit.riding;
    this.el.ride.classList.toggle('hidden', !r);
    if (r) {
      const next = g.world.transit.stops[r.pat.p.stops[Math.min(r.nextStop, r.pat.p.stops.length - 1)]]?.name ?? '';
      this.el.ride.innerHTML = `<b style="background:${r.pat.route.color};color:${r.pat.route.text}">${r.pat.route.short}</b> → ${r.pat.p.headsign}<br><small>Prochain arrêt : ${next} · E : demander l'arrêt</small>`;
    }
    // chronomètre de mission
    this.el.timer.classList.toggle('hidden', !this.timer);
    if (this.timer) {
      const rem = Math.max(0, this.timer.until - g.time);
      this.el.timer.textContent = `${this.timer.label} ${Math.floor(rem / 60)}:${String(Math.floor(rem % 60)).padStart(2, '0')}`;
      this.el.timer.classList.toggle('urgent', rem < 15);
    }
    // sous-titres
    if (this.subTimer > 0) { this.subTimer -= dt; if (this.subTimer <= 0) this.subtitle.classList.add('hidden'); }
    this.el.fps.textContent = g.settings.data.showFps ? `${Math.round(g.fps)} i/s · ${g.adaptive.label()}` : '';
  }
}
