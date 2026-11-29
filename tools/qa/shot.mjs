// Capture d'écran du jeu dans Chromium (vérification visuelle et détection d'erreurs JS).
// Usage : node tools/qa/shot.mjs <url> <sortie.png> [attente_ms] [script js à évaluer]
import { createRequire } from 'module';
import { execSync } from 'child_process';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;
const [url, out = 'shot.png', wait = '20000', evalJs = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(url);
await page.waitForTimeout(Number(wait));
if (evalJs) { const r = await page.evaluate(evalJs); if (r !== undefined) console.log('eval:', JSON.stringify(r)); await page.waitForTimeout(4000); }
await page.screenshot({ path: out });
console.log(errors.slice(0, 30).join('\n') || 'aucune erreur console');
await browser.close();
