// Rauchtest: startet das gebaute Spiel in Chromium, simuliert Tastatur & Gamepad, macht Screenshots.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || 'tests/shots';
const steps = (process.env.STEPS || 'title').split(',');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + e.stack));
await page.goto(URL);
await page.waitForFunction(() => document.getElementById('boot') === null || document.getElementById('boot').classList.contains('gone'), null, { timeout: 120000 });
await page.waitForTimeout(2500);
const shot = async (n) => { await page.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
const key = async (k, wait = 400) => { await page.keyboard.press(k); await page.waitForTimeout(wait); };
await shot('01-title');
const g = (fn) => page.evaluate(fn);
if (steps.includes('house')) {
  // direkt eine Nacht starten (1. Dezember)
  await g(() => { const G = window.__nisse; G.save.started = true; G.startDay(3); });
  await page.waitForTimeout(1500); await shot('02-intro');
  await key('Enter', 2500); await shot('03-house');
  // etwas laufen
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); await page.keyboard.up('KeyW');
  await page.waitForTimeout(500); await shot('04-walk');
  await g(() => { const G = window.__nisse; G.house.player.teleport(new (G.house.cam.position.constructor)(20, 0.2, 30), Math.PI); });
  await page.waitForTimeout(1500); await shot('05-living');
  await key('KeyM', 800); await shot('06-map'); await key('KeyM', 500);
  await key('Escape', 800); await shot('07-pause'); await key('Escape', 500);
  console.log(JSON.stringify(await g(() => { const G = window.__nisse; return { fps: G.R.fps, calls: G.R.stats.calls, tris: G.R.stats.tris, active: G.run.active(), pos: G.house.player.pos }; })));
}
if (steps.includes('morning')) {
  await g(() => { const G = window.__nisse; G.house.state = 'play'; G.house.finishNight(); });
  await page.waitForTimeout(12000); await shot('08-morning');
  await page.waitForFunction(() => document.querySelector('.panel h2')?.textContent.includes('geschafft'), null, { timeout: 200000 }); await page.waitForTimeout(1200); await shot('09-results');
}
if (steps.includes('flight')) {
  await g(() => { const G = window.__nisse; G.ui.clear(); G.save.started = true; G.startDay(1); });
  await page.waitForTimeout(1000); await key('Enter', 500);
  await page.waitForFunction(() => window.__nisse.flight && window.__nisse.flight.state === 'fly', null, { timeout: 180000 });
  await page.waitForTimeout(2000); await shot('10-flight');
  await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(4000); await page.keyboard.up('ShiftLeft'); await shot('11-flight2');
  await g(() => { const f = window.__nisse.flight; f.pos.set(330, 60, 220); f.yaw = 0.5; f.pitch = -0.1; });
  await page.waitForTimeout(2500); await shot('12-town');
  console.log(JSON.stringify(await g(() => { const G = window.__nisse; return { fps: G.R.fps, calls: G.R.stats.calls, tris: G.R.stats.tris, crashes: G.flight.res.crashes }; })));
}
if (steps.includes('village')) {
  await g(() => { const G = window.__nisse; G.ui.clear(); G.save.started = true; G.startDay(0); });
  await page.waitForTimeout(1000); await key('Enter', 500);
  await page.waitForFunction(() => window.__nisse.village && window.__nisse.village.active, null, { timeout: 180000 });
  await page.waitForTimeout(3500); await shot('13-village');
  await key('Enter', 1500); await shot('14-santa');
}
console.log('ERRORS:\n' + errors.slice(0, 30).join('\n'));
await browser.close();
