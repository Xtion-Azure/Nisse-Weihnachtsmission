// Prüft die Sonderabläufe programmatisch (Schlittenfinale, Notfallflug, Abschied & Ende)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + e.stack));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
await page.goto('http://localhost:4173/');
await page.waitForFunction(() => window.__nisse && window.__nisse.mode === null, null, { timeout: 60000 });
await page.waitForTimeout(1500);
const ev = (f, a) => page.evaluate(f, a);
const shot = (n) => page.screenshot({ path: `tests/shots/${n}.png` });
// Schlittenfinale
await ev(() => { const G = window.__nisse; G.save.started = true; G.startDay(26); });
await page.waitForTimeout(800); await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__nisse.village && window.__nisse.village.active, null, { timeout: 180000 });
await page.waitForTimeout(1500);
await ev(() => { const G = window.__nisse; G.village.done.add('wrapping'); G.village.done.add('stable'); });
// Primärknopf (letzter .fx im Hub) auslösen
await ev(() => { const b = [...document.querySelectorAll('.hub .fx')].find((x) => x.textContent.includes('losfliegen')); b.click(); });
await page.waitForFunction(() => window.__nisse.flight.state === 'fly' && window.__nisse.flight.sleigh, null, { timeout: 60000 });
await page.waitForTimeout(2500);
await ev(() => { const f = window.__nisse.flight; f.sleighU = 0.45; f.pos.copy(f.sleigh.root.position).add({ x: 0, y: 2, z: -12 }); f.yaw = f.sleigh.root.rotation.y; });
await page.waitForTimeout(2500); await shot('20-sleigh');
console.log('sleigh', await ev(() => JSON.stringify({ deliveries: window.__nisse.flight.res.deliveries, cones: window.__nisse.flight.cones.length })));
// Flug beenden → Haus mit Geschenken
await ev(() => { const f = window.__nisse.flight; f.sleighU = 1; f.stop(true); });
await page.waitForFunction(() => window.__nisse.house.state === 'play', null, { timeout: 30000 });
await page.waitForTimeout(1500); await shot('21-gifts-house');
console.log('gifts', await ev(() => window.__nisse.house.props.filter((p) => p.def.tags.includes('gift')).length));
// Abschied: Ende
await ev(() => { const G = window.__nisse; G.ui.clear(); G.startDay(29); });
await page.waitForTimeout(800); await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__nisse.house.state === 'play', null, { timeout: 30000 });
await ev(() => { const G = window.__nisse; const r = G.run; r.def.objectives.forEach((o, i) => { if (o.kind !== 'flight') { r.sticky[i] = true; r.prog[i] = 99; } }); r.completeFlight('village'); G.endNight(r); });
await page.waitForFunction(() => document.querySelector(".panel h2")?.textContent.includes("geschafft"), null, { timeout: 200000 }); await page.waitForTimeout(1500); await shot('22-farewell-results');
await page.keyboard.press('Enter');
await page.waitForTimeout(20000); await shot("23-ending-cine");
await page.waitForFunction(() => document.querySelector(".ending"), null, { timeout: 200000 }); await page.waitForTimeout(1500); await shot("24-ending");
console.log('finished', await ev(() => window.__nisse.save.finished));
console.log('ERRORS:\n' + errors.join('\n'));
await browser.close();
