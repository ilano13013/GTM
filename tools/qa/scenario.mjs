// Scénario de test dans Chromium : node tools/qa/scenario.mjs <scenario.json>
// Étapes : {"goto":url} {"wait":ms} {"eval":js} {"down":code} {"up":code} {"press":code} {"hold":[code,ms]} {"shot":path} {"until":js,"timeout":ms}
import { createRequire } from 'module';
import { execSync } from 'child_process';
import fs from 'fs';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const steps = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const vp = process.env.VP ? process.env.VP.split('x').map(Number) : [1280, 720];
const page = await browser.newPage({ viewport: { width: vp[0], height: vp[1] } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || /Chunk/.test(m.text())) errors.push(`[error] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
for (const s of steps) {
  if (s.goto) await page.goto(s.goto);
  if (s.wait) await page.waitForTimeout(s.wait);
  if (s.until) { await page.waitForFunction(s.until, null, { timeout: s.timeout ?? 180000, polling: 1000 }); }
  if (s.eval) { const r = await page.evaluate(s.eval); if (r !== undefined) console.log('eval:', JSON.stringify(r)); }
  if (s.down) await page.keyboard.down(s.down);
  if (s.up) await page.keyboard.up(s.up);
  if (s.press) await page.keyboard.press(s.press);
  if (s.hold) { await page.keyboard.down(s.hold[0]); await page.waitForTimeout(s.hold[1]); await page.keyboard.up(s.hold[0]); }
  if (s.shot) { await page.screenshot({ path: s.shot }); console.log('capture', s.shot); }
}
console.log(errors.slice(0, 20).join('\n') || 'aucune erreur JS');
await browser.close();
