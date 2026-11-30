// Point d'entrée : écran de lancement, chargement, menu principal sur panorama du Vieux-Port, puis partie.
import * as THREE from 'three';
import { Game } from './game/Game';
import { Session } from './game/Session';
import { Menu } from './ui/Menu';
import { SaveStore } from './core/SaveStore';
import { lonLatToLocal } from './world/Landmarks';
import { guessQuality } from './core/Settings';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui')!;

function webglOk(): boolean {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

/** Survol cinématique de Marseille pour le menu (caméra en orbite lente au-dessus du Vieux-Port). */
function menuFlyover(game: Game): void {
  const shots = [
    { from: lonLatToLocal(5.3625, 43.2925), h: 70, to: lonLatToLocal(5.3745, 43.2955), th: 10 },
    { from: lonLatToLocal(5.3720, 43.2860), h: 160, to: lonLatToLocal(5.3712, 43.2945), th: 5 },
    { from: lonLatToLocal(5.3805, 43.2990), h: 60, to: lonLatToLocal(5.3712, 43.2840), th: 150 },
  ];
  let i = 0;
  const apply = () => {
    const s = shots[i % shots.length];
    const tgt = new THREE.Vector3(s.to[0], s.th, s.to[1]);
    const pos = new THREE.Vector3(s.from[0], s.h, s.from[1]);
    game.menuCamera = { pos, target: tgt };
    game.camera.position.copy(pos).add(new THREE.Vector3(30, 10, 30));
    i++;
  };
  apply();
  const timer = setInterval(() => { if (!game.menuCamera) { clearInterval(timer); return; } apply(); }, 14000);
}

async function boot(): Promise<void> {
  if (!webglOk()) {
    ui.innerHTML = '<div class="fatal"><h1>GTM</h1><p>Votre navigateur ne prend pas en charge WebGL 2, nécessaire au jeu.</p></div>';
    return;
  }
  const params = new URLSearchParams(location.search);
  const game = new Game(canvas, params.get('zone') || 'marseille');
  (window as unknown as { gtm: Game }).gtm = game;
  const forced = params.get('q');
  if (forced && ['faible', 'moyen', 'eleve', 'ultra'].includes(forced)) game.settings.update({ quality: forced as 'moyen' });
  else if (!localStorage.getItem('gtm.settings.v1')) game.settings.update({ quality: guessQuality(game.renderer) });
  const menu = new Menu(ui, game.settings);
  const session = new Session(game, menu, ui);
  (window as unknown as { gtmSession: Session }).gtmSession = session;

  // écran de lancement (le geste de l'utilisateur débloque l'audio)
  if (!params.has('auto')) await new Promise<void>((res) => menu.splash(res));
  const loadP = (p: number, l: string) => menu.loading(l, p);
  await game.load(loadP);
  session.build();
  const [vx, vz] = lonLatToLocal(5.3712, 43.2945);
  game.clock.minutes = Number(params.get('h') || 0) * 60 || 16.3 * 60;
  await game.chunks.preload(vx, vz, 450, (p) => loadP(0.65 + p * 0.33, 'Construction du Vieux-Port…'));
  game.start();
  menuFlyover(game);

  const showMain = async () => {
    const story = await SaveStore.load('histoire');
    const info = story ? `Partie en cours : ${Math.floor(story.playTime / 60)} min de jeu, ${story.missions.completed.length} mission(s) terminée(s).` : 'Phase 4 « Monde vivant » : toute la commune de Marseille et les îles du Frioul, deux-roues et bateaux, commerces, terrasses et plages animées, pétanque, pêche, bus.';
    menu.main({
      continueStory: story ? () => startGame('histoire', story) : undefined,
      newStory: () => { void SaveStore.remove('histoire'); startGame('histoire', null); },
      freeMode: () => startGame('libre', null),
    }, info);
  };
  const startGame = async (mode: 'histoire' | 'libre', save: Awaited<ReturnType<typeof SaveStore.load>>) => {
    menu.loading('Préparation de la partie…', 0.6);
    try {
      await session.start(mode, save, (p, l) => menu.loading(l, p));
      if (params.get('h')) game.clock.minutes = Number(params.get('h')) * 60;
      if (!menu.root.classList.contains('banner')) menu.clear();
    } catch (e) {
      console.error(e);
      ui.innerHTML = `<div class="fatal"><h1>Erreur</h1><p>${String((e as Error)?.message ?? e)}</p></div>`;
    }
  };
  session.onQuit = () => { location.reload(); };
  if (params.get('auto') === 'libre') await startGame('libre', null);
  else if (params.get('auto') === 'histoire') await startGame('histoire', null);
  else await showMain();
}

boot().catch((e) => {
  console.error(e);
  ui.innerHTML = `<div class="fatal"><h1>Erreur de chargement</h1><p>${String(e?.message ?? e)}</p></div>`;
});
