// Joue automatiquement l'histoire et les missions secondaires (pilote automatique des missions) dans Chromium.
// Usage : node tools/qa/story.mjs [url] [filtre]   → rapport JSON dans docs/RAPPORT_MISSIONS.json
// Le pilote automatique accomplit chaque étape à la place du joueur (téléportation, poursuites résolues, adversaires
// mis K.O.) en passant par les vrais objets du jeu ; il vérifie l'enchaînement, les conditions et les choix,
// pas l'habileté du joueur ni la difficulté.
import { createRequire } from 'module';
import { execSync } from 'child_process';
import fs from 'fs';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:5173/?auto=libre&q=faible&h=10';
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.waitForFunction('window.gtmSession && window.gtmSession.started', null, { timeout: 240000, polling: 1000 });
await page.waitForTimeout(2000);

// prépare : pilote automatique, journal des échecs
await page.evaluate(() => {
  const m = window.gtmSession.missions;
  m.autoplay = true;
  window.gtm.headless = true; // pas de rendu pendant le test : simulation seule
  window.__fails = [];
  const orig = m.fail.bind(m);
  m.fail = (r) => { window.__fails.push(`${m.active?.def.id}: ${r}`); orig(r); };
  window.gtm.player.stats.maxHealth = 1e6; window.gtm.player.stats.health = 1e6; // invulnérable pendant le test
  window.gtmSession.police.enabled = false;
});

async function play(id) {
  const t0 = Date.now();
  const ok = await page.evaluate(async (id) => {
    const s = window.gtmSession, g = window.gtm, m = s.missions;
    window.__fails.length = 0;
    m.start(id);
    const until = performance.now() + 240000;
    while (m.active && performance.now() < until) {
      await g.simulateAsync(30);
      g.player.stats.health = g.player.stats.maxHealth;
      if (g.player.dead) { s.ps.respawn(); }
    }
    const done = m.completed.has(id);
    if (m.active) m.fail('délai dépassé (test)');
    return { done, fails: [...window.__fails] };
  }, id);
  return { id, ...ok, s: Math.round((Date.now() - t0) / 1000) };
}

const report = { date: new Date().toISOString(), runs: [], errors };
const order = await page.evaluate(() => window.gtmSession.missions.defs.filter((d) => d.kind !== 'emploi').map((d) => ({ id: d.id, kind: d.kind })));
const filter = process.argv[3] ? new RegExp(process.argv[3]) : null;

// 1) histoire jusqu'à la 39 avec le choix 1 = Gaby, choix 2 = police ; puis secondaires
await page.evaluate(() => { window.gtmSession.missions.autoChoices = { 'Choix 1 — À qui confiez-vous votre avenir ?': 0, 'Choix 2 — Comment en finir avec les Goélands ?': 0 }; });
for (let pass = 0; pass < 3; pass++) {
  for (const { id } of order) {
    if (filter && !filter.test(id)) continue;
    if (id.startsWith('m40')) continue;
    const can = await page.evaluate((id) => { const m = window.gtmSession.missions; return m.canStart(m.defs.find((d) => d.id === id)); }, id);
    if (!can) continue;
    const r = await play(id);
    report.runs.push(r);
    console.log(`${r.done ? 'OK ' : 'ÉCHEC'} ${id} (${r.s} s)${r.fails.length ? ' — ' + r.fails.join(' | ') : ''}`);
  }
}
// 2) les trois finales : on rejoue les choix concernés (snapshot de l'état)
const finals = [['m40_bonnemere', { c1: 'gaby', c2: 'police' }], ['m40_pharenoir', { c1: 'ines', c2: 'seul' }], ['m40_large', { c1: 'gaby', c2: 'large' }]];
for (const [id, ch] of finals) {
  if (filter && !filter.test(id)) continue;
  const can = await page.evaluate(([id, ch]) => { const m = window.gtmSession.missions; m.story.choices = { ...ch }; m.story.ending = null; for (const f of ['m40_bonnemere', 'm40_pharenoir', 'm40_large']) m.completed.delete(f); return m.canStart(m.defs.find((d) => d.id === id)); }, [id, ch]);
  if (!can) { report.runs.push({ id, done: false, fails: ['non disponible'] }); console.log(`ÉCHEC ${id} non disponible`); continue; }
  const r = await play(id);
  r.ending = await page.evaluate(() => window.gtmSession.missions.story.ending);
  report.runs.push(r);
  console.log(`${r.done ? 'OK ' : 'ÉCHEC'} ${id} → fin « ${r.ending} » (${r.s} s)${r.fails.length ? ' — ' + r.fails.join(' | ') : ''}`);
}
report.summary = await page.evaluate(() => ({ progress: window.gtmSession.missions.progress(), rep: window.gtmSession.missions.story.rep }));
report.ok = report.runs.filter((r) => r.done).length;
report.total = report.runs.length;
console.log(`\n${report.ok}/${report.total} missions terminées · erreurs JS : ${errors.length}`);
if (errors.length) console.log(errors.slice(0, 10).join('\n'));
if (!filter) fs.writeFileSync('docs/RAPPORT_MISSIONS.json', JSON.stringify(report, null, 1));
await browser.close();
