// Einstiegspunkt: Spielschleife, Menüs (Titel, Kalender, Album, Einstellungen, Steuerung mit
// Controller-Assistent), Kampagnenablauf vom 28. November bis 27. Dezember, Spielstände.
import * as THREE from 'three';
import { Renderer, PROFILES, isSmartTV, ProfileName } from './engine/rendering/renderer';
import { configureTextures } from './engine/rendering/textures';
import { Input, ACTION_LABELS, REBINDABLE, Action, DEFAULT_PAD, DEFAULT_KEYS, WIZARD_STEPS, detectChange, prettyPadName, PadMapping, Src, B } from './engine/input/input';
import { Audio } from './engine/audio/audio';
import { UI, h, esc } from './ui/ui';
import { timingGame } from './ui/minigames';
import { loadSave, loadSettings, writeSave, writeSettings, newSave, SaveData, Settings, Difficulty, loadPhotos, addPhoto } from './savegame/save';
import { CAMPAIGN, RECIPES, MAT_LABEL, ACHIEVEMENTS, UPGRADES } from './missions/data';
import { MissionRun } from './missions/runtime';
import { HouseMode } from './modes/houseMode';
import type { OutdoorWorld } from './world/outdoor';
import type { FlightMode, FlightKind, FlightResult } from './modes/flightMode';
import type { VillageMode, HubKind } from './modes/villageMode';

export interface DiffCfg { wake: number; vision: number; trip: number; fog: number; nightSec: number; hints: 'full' | 'normal' | 'minimal' }
const DIFFS: Record<Difficulty, DiffCfg & { label: string; desc: string }> = {
  gemuetlich: { label: 'Gemütlich', desc: 'Für Kinder: Familie schläft tief, viel Wichtelnebel, keine Zeitbegrenzung, einfache Flugsteuerung.', wake: 0.5, vision: 0.55, trip: 0.4, fog: 99, nightSec: 0, hints: 'full' },
  abenteuer: { label: 'Abenteuer', desc: 'Ausgewogen: aufmerksame Familie, begrenzter Nebel, eine Nacht dauert etwa 15 Minuten.', wake: 1, vision: 1, trip: 1, fog: 3, nightSec: 900, hints: 'normal' },
  meister: { label: 'Meisterwichtel', desc: 'Für Profis: leichter Schlaf, scharfe Augen, kaum Nebel, wenig Zeit und kaum Hinweise.', wake: 1.5, vision: 1.4, trip: 1.6, fog: 1, nightSec: 600, hints: 'minimal' },
};
interface Mode { update(dt: number): void; render(dt: number): void }

export class Game {
  R!: Renderer; input!: Input; audio = new Audio(); ui!: UI;
  settings!: Settings; save!: SaveData;
  house!: HouseMode;
  world?: OutdoorWorld; flight?: FlightMode; village?: VillageMode;
  mode: Mode | null = null;
  frameDt = 0.016;
  private last = performance.now();
  private fpsEl = h('div', 'fps hidden');
  private titleCam = new THREE.PerspectiveCamera(55, 1, 0.05, 900);
  private titleT = 0;
  run: MissionRun | null = null;

  async boot() {
    const bar = document.getElementById('bootbar')!, msg = document.getElementById('bootmsg')!;
    const prog = async (k: number, m: string) => { bar.style.width = Math.round(k * 100) + '%'; msg.textContent = m; await new Promise((r) => setTimeout(r, 16)); };
    await prog(0.05, 'Einstellungen laden …');
    this.settings = await loadSettings();
    this.save = (await loadSave()) ?? newSave();
    const prof: ProfileName = this.settings.profile === 'auto' ? (isSmartTV() ? 'kompat' : 'standard') : this.settings.profile;
    const P = PROFILES[prof]; configureTextures(P.texSize, P.aniso);
    await prog(0.12, 'Grafik starten …');
    try { this.R = new Renderer(document.getElementById('game')!, prof); }
    catch (e: any) { msg.innerHTML = esc(e.message) + '<br>Bitte im TV-Browser die Hardwarebeschleunigung aktivieren oder einen anderen Browser verwenden.'; return; }
    this.R.dynamicRes = this.settings.dynamicRes; this.R.r.toneMappingExposure = this.settings.brightness;
    this.input = new Input(this.settings.input);
    this.ui = new UI(this.input, this.audio);
    this.applyAudio(); this.applyUiScale();
    document.getElementById('ui')!.appendChild(this.fpsEl); this.fpsEl.classList.toggle('hidden', !this.settings.showFps);
    this.input.onPadChange = (m) => { this.ui.toast(m); this.updatePadState(); };
    const unlock = () => this.audio.unlock();
    addEventListener('keydown', unlock); addEventListener('pointerdown', unlock); addEventListener('gamepadconnected', unlock);
    await prog(0.25, 'Das Familienhaus wird eingerichtet …');
    this.house = new HouseMode(this);
    await prog(0.9, 'Schneeflocken werden gezählt …');
    // Shader vorkompilieren (verhindert Ruckler beim ersten Bild)
    this.house.cam.position.set(30, 8, 45); this.house.cam.lookAt(40, 4, 10);
    try { this.R.r.compile(this.house.scene, this.house.cam); } catch { /* */ }
    await prog(1, 'Fertig!');
    document.getElementById('boot')!.classList.add('gone');
    setTimeout(() => document.getElementById('boot')?.remove(), 900);
    this.house.house.setTreeLights(true);
    this.titleMenu();
    requestAnimationFrame((t) => this.loop(t));
    (window as any).__nisse = this;
  }

  private loop(now: number) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000)); this.last = now; this.frameDt = dt;
    this.input.update(dt);
    // jede Eingabe am Controller entsperrt das Audio (Autoplay-Regeln)
    if (!this.audio.ctx && this.input.pad && this.input.pad.buttons.some((b) => b > 0.5)) this.audio.unlock();
    this.ui.update(dt);
    const paused = this.ui.open && !this.ui.top!.keepGame;
    if (this.mode) { if (!paused) this.mode.update(dt); this.mode.render(dt); }
    else this.renderTitle(dt);
    this.audio.update();
    if (this.settings.showFps) this.fpsEl.textContent = `${Math.round(this.R.fps)} FPS · ${Math.round(this.R.scale * 100)} % Auflösung · ${this.R.stats.calls} Draw Calls`;
  }
  private renderTitle(dt: number) {
    this.titleT += dt; const t = this.titleT * 0.05;
    this.house.house.update(dt, this.titleT);
    const c = this.titleCam; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix();
    c.position.set(26 + Math.sin(t) * 10, 9 + Math.sin(t * 0.7) * 2, 34 + Math.cos(t) * 6); c.lookAt(42, 7, 9);
    this.R.render(this.house.scene, c, dt);
  }

  // ------------------------------------------------------------------ Hilfen
  diff(): DiffCfg { return DIFFS[this.save.difficulty]; }
  diffIdx() { return (['gemuetlich', 'abenteuer', 'meister'] as Difficulty[]).indexOf(this.save.difficulty); }
  persist() { return writeSave(this.save); }
  saveSettings() { this.input.s = this.settings.input; return writeSettings(this.settings); }
  applyAudio() { this.audio.volumes = { ...this.settings.volumes }; this.audio.applyVolumes(); }
  applyUiScale() { (document.getElementById('ui')!.style as any).zoom = String(this.settings.uiScale); }
  unlock(id: string) { if (this.save.achievements.includes(id)) return; this.save.achievements.push(id); this.ui.toast(`🏆 Erfolg: ${ACHIEVEMENTS[id]}`, 'gold'); this.audio.stinger('success'); }
  private padState?: HTMLElement;
  updatePadState() {
    if (!this.padState) return;
    const p = this.input.pad;
    this.padState.innerHTML = p ? `🎮 <b>${esc(prettyPadName(p.id))}</b> ${p.standard ? '· Standard-Layout' : this.settings.input.mappings[p.id] ? '· eigene Belegung' : '· automatische Belegung'}` : '🎮 Kein Controller erkannt – drücke eine Taste am Controller.<br>Bedienung auch mit Fernbedienung oder Tastatur möglich.';
  }
  async ensureWorld() {
    if (this.world) return;
    const { el, body } = this.ui.panel('Die Winterwelt wird erschaffen …', 'Das dauert auf manchen Fernsehern einen Moment.', 'small');
    const bar = h('div', 'bar'); const i = h('i'); bar.appendChild(i); body.appendChild(bar);
    const m = h('div', 'note'); body.appendChild(m);
    this.ui.pushPanel(el, () => {});
    await new Promise((r) => setTimeout(r, 60));
    const [{ OutdoorWorld }, { FlightMode }, { VillageMode }] = await Promise.all([import('./world/outdoor'), import('./modes/flightMode'), import('./modes/villageMode')]);
    this.world = new OutdoorWorld(this.R, (k, s) => { i.style.width = k * 100 + '%'; m.textContent = s; });
    this.flight = new FlightMode(this, this.world);
    this.village = new VillageMode(this, this.world);
    try { this.R.r.compile(this.world.scene, this.flight.cam); } catch { /* */ }
    this.ui.pop();
  }
  private async transition(fn: () => Promise<void> | void) { await this.ui.fade(1, 0.5); await fn(); await this.ui.fade(0, 0.6); }

  // ------------------------------------------------------------------ Titel & Menüs
  titleMenu() {
    this.mode = null; this.run = null; this.house.exit();
    this.ui.clear(); this.audio.setMood('menu'); this.audio.unitScale = 0.1;
    this.house.house.setMorning(false); this.house.house.setTreeLights(true);
    const el = h('div', 'title');
    el.innerHTML = `<div class="logo">Nisse</div><div class="tag">Die geheime Weihnachtsmission</div>`;
    const menu = h('div', 'menu'); el.appendChild(menu);
    if (this.save.started) {
      const d = CAMPAIGN[Math.min(this.save.day, CAMPAIGN.length - 1)];
      menu.appendChild(this.ui.button(`Fortsetzen <b>${this.save.finished ? 'Abenteuer beendet' : esc(d.date)}</b>`, () => (this.save.finished ? this.calendar() : this.startDay(this.save.day)), 'default'));
    }
    menu.appendChild(this.ui.button('Neues Spiel', () => this.newGame(), this.save.started ? '' : 'default'));
    menu.appendChild(this.ui.button('Weihnachtskalender', () => this.calendar()));
    menu.appendChild(this.ui.button('Weihnachtsalbum', () => this.album()));
    if (this.save.finished) menu.appendChild(this.ui.button('Freies Spiel', () => this.freePlay()));
    menu.appendChild(this.ui.button('Steuerung & Controller', () => this.controls()));
    menu.appendChild(this.ui.button('Einstellungen', () => this.settingsMenu()));
    menu.appendChild(this.ui.button('Erfolge', () => this.achievements()));
    const foot = h('div', 'foot', 'Ein Wichtelabenteuer im Advent · Bedienung mit Controller, Fernbedienung oder Tastatur');
    el.appendChild(foot);
    this.padState = h('div', 'padstate'); el.appendChild(this.padState); this.updatePadState();
    this.ui.push({ el, onBack: () => {}, onUpdate: () => { if (Math.random() < 0.03) this.updatePadState(); } });
    // Hinweis auf den Einrichtungsassistenten bei nicht standardisierten Controllern
    setTimeout(() => { const p = this.input.pad; if (p && !p.standard && !this.settings.input.mappings[p.id]) this.ui.toast('Tipp: Unter „Steuerung & Controller“ kannst du deinen Controller einrichten.'); }, 2500);
  }

  private async newGame() {
    if (this.save.started && !(await this.ui.confirm('Neues Spiel starten? Der bisherige Fortschritt wird überschrieben.'))) return;
    const diff = await new Promise<Difficulty | null>((res) => {
      const { el, body } = this.ui.panel('Schwierigkeit wählen', 'Du kannst sie später nicht mehr ändern.');
      (Object.keys(DIFFS) as Difficulty[]).forEach((d, i) => body.appendChild(this.ui.button(`${DIFFS[d].label} <span class="note" style="max-width:40vw;text-align:right">${esc(DIFFS[d].desc)}</span>`, () => { this.ui.pop(); res(d); }, i === 1 ? 'default' : '')));
      this.ui.pushPanel(el, () => { this.ui.pop(); res(null); });
    });
    if (!diff) return;
    const s = newSave(); s.difficulty = diff;
    const names: [keyof SaveData['names'], string][] = [['nisse', 'Wie heißt dein Wichtel?'], ['tochter', 'Wie heißt die Tochter der Familie?'], ['sohn', 'Wie heißt der Sohn?'], ['mama', 'Wie soll die Mutter heißen?'], ['papa', 'Wie soll der Vater heißen?']];
    for (const [k, q] of names) { const v = await this.ui.osk(q, s.names[k], 14); if (v === null) return; s.names[k] = v; }
    s.started = true; this.save = s; this.settings.simpleFlight = diff === 'gemuetlich';
    await this.persist(); await this.saveSettings();
    this.house.members.forEach((m) => (m.alertness = 0));
    this.startDay(0);
  }

  calendar() {
    const { el, body } = this.ui.panel('Weihnachtskalender', 'Jede Tür ist eine Nacht. Bereits erlebte Nächte kannst du wiederholen.');
    const grid = h('div', 'cal'); body.appendChild(grid);
    loadPhotos().then((ph) => {
      CAMPAIGN.forEach((d, i) => {
        const res = this.save.results[d.id]; const locked = !this.save.finished && i > this.save.day;
        const num = d.id.startsWith('d') ? String(+d.id.slice(1)) : d.date.split('.')[0];
        const b = h('button', `fx door${res ? ' done' : ''}${locked ? ' locked' : ''}${i === this.save.day ? ' cur' : ''}`);
        const img = ph.find((p) => p.day === d.id)?.img;
        b.innerHTML = `${img ? `<img src="${img}" alt="">` : ''}<span class="n">${esc(num)}</span><span class="t">${esc(d.title)}</span>${res ? `<span class="st">${'★'.repeat(res.stars)}${'☆'.repeat(3 - res.stars)}</span>` : ''}`;
        b.addEventListener('click', () => { if (locked) { this.audio.ui('error'); this.ui.toast('Diese Tür öffnet sich erst später im Advent.'); return; } this.ui.pop(); this.startDay(i); });
        grid.appendChild(b);
      });
      const cur = grid.querySelector('.cur') as HTMLElement; if (cur) this.ui.setFocus(cur, false);
    });
    body.appendChild(this.ui.button('Zurück', () => this.ui.pop()));
    this.ui.pushPanel(el);
  }
  async album() {
    const ph = await loadPhotos();
    const { el, body } = this.ui.panel('Weihnachtsalbum', ph.length ? 'Erinnerungen an jeden Morgen mit der Familie.' : 'Noch leer – nach jeder Nacht kommt hier ein Foto der Familie hinein.');
    const grid = h('div', 'album'); body.appendChild(grid);
    for (const p of ph.sort((a, b) => CAMPAIGN.findIndex((c) => c.id === a.day) - CAMPAIGN.findIndex((c) => c.id === b.day))) {
      const f = h('figure', 'fx'); f.innerHTML = `<img src="${p.img}" alt=""><figcaption>${esc(p.title)}</figcaption>`; grid.appendChild(f);
      f.addEventListener('click', () => { const v = h('div', 'map', `<img src="${p.img}" style="max-width:84vw;max-height:80vh;border-radius:2vh">`); this.ui.push({ el: v, onBack: () => this.ui.pop() }); v.addEventListener('click', () => this.ui.pop()); });
    }
    body.appendChild(this.ui.button('Zurück', () => this.ui.pop()));
    this.ui.pushPanel(el);
  }
  achievements() {
    const { el, body } = this.ui.panel('Erfolge', `${this.save.achievements.length} von ${Object.keys(ACHIEVEMENTS).length} freigeschaltet`);
    const g = h('div', 'inv'); body.appendChild(g);
    for (const [k, v] of Object.entries(ACHIEVEMENTS)) g.appendChild(h('div', '', this.save.achievements.includes(k) ? `🏆 <b>${esc(v)}</b>` : `<span class="note">🔒 ${esc(v)}</span>`));
    const st = this.save.stats;
    body.appendChild(h('div', 'note', `Nächte: ${st.nights} · Flüge: ${st.flights} · Bruchlandungen: ${st.crashes} · Entdeckt: ${st.discovered} · Geschenke verpackt: ${st.wrapped} · Wunschzettel: ${this.save.wishes.length}/12`));
    body.appendChild(this.ui.button('Zurück', () => this.ui.pop()));
    this.ui.pushPanel(el);
  }

  settingsMenu() {
    const S = this.settings, u = this.ui;
    const { el, body } = u.panel('Einstellungen', 'Mit ◀ ▶ Werte ändern. Grafikprofile wirken sofort; die Texturqualität beim nächsten Start.');
    const g2 = h('div', 'grid2'); body.appendChild(g2);
    g2.appendChild(u.choice('Grafikprofil', [['auto', 'Automatisch'], ['kompat', 'Kompatibilität'], ['standard', 'Standard'], ['hoch', 'Hoch'], ['ultra', 'Ultra']], S.profile, (v) => { S.profile = v as any; const p: ProfileName = v === 'auto' ? (isSmartTV() ? 'kompat' : 'standard') : (v as ProfileName); this.R.setProfile(p); this.saveSettings(); }));
    g2.appendChild(u.toggle('Dynamische Auflösung', S.dynamicRes, (v) => { S.dynamicRes = v; this.R.dynamicRes = v; if (!v) { this.R.scale = 1; this.R.resize(); } this.saveSettings(); }));
    g2.appendChild(u.range('Helligkeit', S.brightness, 0.6, 1.8, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { S.brightness = v; this.R.r.toneMappingExposure = v; this.saveSettings(); }));
    g2.appendChild(u.range('Sichtfeld', S.fov, 55, 95, 5, (v) => v + '°', (v) => { S.fov = v; this.house.cam.fov = v; this.saveSettings(); }));
    g2.appendChild(u.range('Gesamtlautstärke', S.volumes.master, 0, 1, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { S.volumes.master = v; this.applyAudio(); this.saveSettings(); }));
    g2.appendChild(u.range('Musik', S.volumes.music, 0, 1, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { S.volumes.music = v; this.applyAudio(); this.saveSettings(); }));
    g2.appendChild(u.range('Effekte', S.volumes.sfx, 0, 1, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { S.volumes.sfx = v; this.applyAudio(); this.saveSettings(); }));
    g2.appendChild(u.range('Schriftgröße', S.uiScale, 0.8, 1.4, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { S.uiScale = v; this.applyUiScale(); this.saveSettings(); }));
    g2.appendChild(u.toggle('Untertitel', S.subtitles, (v) => { S.subtitles = v; this.saveSettings(); }));
    g2.appendChild(u.toggle('Ich-Perspektive im Haus', S.firstPerson, (v) => { S.firstPerson = v; this.house.player.firstPerson = v; this.saveSettings(); }));
    g2.appendChild(u.toggle('Einfache Flugsteuerung', !!S.simpleFlight, (v) => { S.simpleFlight = v; this.saveSettings(); }));
    g2.appendChild(u.toggle('FPS-Anzeige', S.showFps, (v) => { S.showFps = v; this.fpsEl.classList.toggle('hidden', !v); this.saveSettings(); }));
    body.appendChild(u.button('Leistungstest (10 Sekunden) – empfiehlt ein Profil', () => this.benchmark()));
    body.appendChild(u.button('Zurück', () => u.pop()));
    u.pushPanel(el);
  }
  private async benchmark() {
    this.ui.clear();
    await this.ensureWorld();
    const f = this.flight!; const w = this.world!;
    const prevMode = this.mode; const cam = f.cam; let t = 0; const times: number[] = [];
    const dyn = this.R.dynamicRes; this.R.dynamicRes = false; this.R.scale = 1; this.R.resize();
    this.mode = { update: (dt) => { t += dt; times.push(dt); const a = t * 0.12; cam.position.set(-200 + Math.cos(a) * 300, 70, Math.sin(a) * 300); cam.lookAt(200, 10, 200); w.update(dt, t, cam); }, render: (dt) => this.R.render(w.scene, cam, dt) };
    const lab = h('div', 'awake', 'Leistungstest läuft …'); this.ui.hud.innerHTML = ''; this.ui.hud.appendChild(lab); this.ui.hud.classList.remove('hidden');
    await new Promise((r) => setTimeout(r, 10000));
    this.R.dynamicRes = dyn; this.ui.hud.classList.add('hidden');
    const avg = times.slice(30).reduce((a, b) => a + b, 0) / Math.max(1, times.length - 30); const fps = 1 / avg;
    const rec: ProfileName = fps > 55 ? (this.R.profileName === 'kompat' ? 'standard' : 'hoch') : fps > 40 ? 'standard' : 'kompat';
    this.mode = prevMode;
    if (await this.ui.confirm(`Gemessen: ${Math.round(fps)} Bilder pro Sekunde im Profil „${PROFILES[this.R.profileName].label}“. Empfohlen: „${PROFILES[rec].label}“. Übernehmen?`)) { this.settings.profile = rec; this.R.setProfile(rec); this.saveSettings(); }
    this.titleMenu();
  }

  // ------------------------------------------------------------------ Steuerung & Controller-Einrichtung
  controls() {
    const u = this.ui;
    const { el, body } = u.panel('Steuerung & Controller', 'Stadia Controller: im Bluetooth-Modus mit dem Fernseher koppeln (Stadia-Taste + Y gedrückt halten).');
    body.appendChild(u.button('Tastenbelegung anzeigen und ändern', () => this.bindings()));
    body.appendChild(u.button('Controller-Test', () => this.padTest()));
    body.appendChild(u.button('Controller einrichten (Assistent für Stadia & andere)', () => this.wizard()));
    body.appendChild(u.range('Stick-Totzone', this.settings.input.deadzone, 0.05, 0.4, 0.01, (v) => Math.round(v * 100) + ' %', (v) => { this.settings.input.deadzone = v; this.saveSettings(); }));
    body.appendChild(u.range('Kamera-Empfindlichkeit', this.settings.input.lookSens, 0.3, 2.5, 0.1, (v) => v.toFixed(1), (v) => { this.settings.input.lookSens = v; this.saveSettings(); }));
    body.appendChild(u.toggle('Y-Achse umkehren (Kamera & Flug)', this.settings.input.invertY, (v) => { this.settings.input.invertY = v; this.saveSettings(); }));
    body.appendChild(u.toggle('Vibration', this.settings.input.vibration, (v) => { this.settings.input.vibration = v; this.saveSettings(); if (v) this.input.rumble(0.6, 0.6, 250); }));
    body.appendChild(u.button('Zurück', () => u.pop()));
    u.pushPanel(el);
  }
  private bindings() {
    const u = this.ui, S = this.settings.input;
    const { el, body } = u.panel('Tastenbelegung', 'Wähle eine Aktion und drücke dann die gewünschte Controller-Taste.');
    const draw = () => {
      body.innerHTML = '';
      const names = this.input.buttonNames();
      const grid = h('div', 'grid2'); body.appendChild(grid);
      for (const a of REBINDABLE) {
        const b = u.button(`${esc(ACTION_LABELS[a] ?? a)} <b>${esc(names[S.padBinds[a]] ?? '–')} · ${esc((S.keyBinds[a] ?? []).map((k) => k.replace('Key', '').replace('Left', '')).join('/'))}</b>`, () => {
          const { el: e2, body: b2 } = u.panel(`„${ACTION_LABELS[a]}“ belegen`, 'Drücke jetzt die gewünschte Taste am Controller …', 'small');
          b2.appendChild(h('div', 'note', 'Abbrechen: Esc oder Zurück auf der Fernbedienung'));
          u.pushPanel(e2, () => { this.input.captureCb = null; u.pop(); });
          setTimeout(() => (this.input.captureCb = (btn) => { S.padBinds[a] = btn; this.saveSettings(); u.pop(); this.audio.ui('ok'); draw(); }), 250);
        });
        grid.appendChild(b);
      }
      body.appendChild(u.button('Standardbelegung wiederherstellen', () => { S.padBinds = { ...DEFAULT_PAD }; S.keyBinds = JSON.parse(JSON.stringify(DEFAULT_KEYS)); this.saveSettings(); draw(); }));
      body.appendChild(u.button('Zurück', () => u.pop()));
    };
    draw(); u.pushPanel(el);
  }
  private padTest() {
    const u = this.ui;
    const { el, body } = u.panel('Controller-Test', 'Drücke Tasten und bewege die Sticks. Beenden: ☰ (Menü) lange halten oder Esc.');
    const out = h('div', 'ctrl'); body.appendChild(out);
    const raw = h('div', 'note'); body.appendChild(raw);
    let hold = 0;
    u.push({ el: (() => { const m = h('div', 'modal'); m.appendChild(el); return m; })(), onBack: () => u.pop(), onUpdate: (dt) => {
      const p = this.input.pad; const names = this.input.buttonNames();
      if (!p) { out.innerHTML = '<div>Kein Controller erkannt</div>'; return; }
      out.innerHTML = names.map((n, i) => `<div><span>${esc(n)}</span><b>${(p.buttons[i] ?? 0) > 0.05 ? '●'.repeat(Math.max(1, Math.round((p.buttons[i] ?? 0) * 5))) : '·'}</b></div>`).join('') +
        `<div><span>Linker Stick</span><b>${p.axes[0].toFixed(2)} / ${p.axes[1].toFixed(2)}</b></div><div><span>Rechter Stick</span><b>${p.axes[2].toFixed(2)} / ${p.axes[3].toFixed(2)}</b></div>`;
      const g = this.input.rawPads.find((x) => x.index === p.index);
      raw.textContent = g ? `${g.id} · Layout: ${g.mapping || 'nicht standardisiert'} · ${g.buttons.length} Tasten, ${g.axes.length} Achsen · Rohachsen: ${Array.from(g.axes).map((a) => a.toFixed(2)).join(' ')}` : '';
      hold = (p.buttons[B.START] ?? 0) > 0.5 ? hold + dt : 0; if (hold > 1.2) u.pop();
    } });
  }
  /** Einrichtungsassistent: ordnet jede Taste und Achse des Rohgeräts zu (für TV-Browser ohne Standard-Layout) */
  private wizard() {
    const u = this.ui;
    const g0 = this.input.rawPads[0];
    if (!g0) { u.toast('Kein Controller gefunden. Bitte Controller einschalten und eine Taste drücken.'); return; }
    const pick = () => this.input.rawPads.find((x) => x.buttons.some((b) => b.pressed)) ?? this.input.rawPads.find((x) => x.index === g0.index) ?? g0;
    const id = pick().id;
    const map: PadMapping = { buttons: Array(17).fill(null), axes: [null, null, null, null] };
    const el = h('div', 'modal'); const p = h('div', 'panel'); el.appendChild(p);
    let step = 0, rest: number[] = [], restB: boolean[] = [], waitRelease = 0.6;
    const snap = () => { const g = this.input.rawPads.find((x) => x.id === id); if (!g) return; rest = Array.from(g.axes); restB = g.buttons.map((b) => b.pressed || b.value > 0.6); };
    const draw = () => { p.innerHTML = `<header><h2>Controller einrichten</h2><p>${esc(prettyPadName(id))} · Schritt ${step + 1} von ${WIZARD_STEPS.length}</p></header><div class="body"><div style="font-size:4vh;text-align:center;margin:3vh 0;color:var(--gold)">${esc(WIZARD_STEPS[step].label)}</div><div class="note">Taste nicht vorhanden? Mit Esc / Zurück (Fernbedienung) überspringen. Danach loslassen.</div></div>`; };
    const finish = () => {
      // fehlende Achsen ergänzen
      for (let i = 0; i < 4; i++) if (!map.axes[i]) map.axes[i] = { i, s: 1 };
      this.settings.input.mappings[id] = map; this.saveSettings(); u.pop(); this.audio.stinger('success'); u.toast('Controller eingerichtet! Du kannst die Belegung jederzeit neu einrichten.');
    };
    const prevGameplay = this.input.gameplayKeys;
    snap(); draw();
    // während des Assistenten darf die alte Zuordnung keine Menüaktionen auslösen
    const savedMap = this.settings.input.mappings[id]; delete this.settings.input.mappings[id];
    u.push({ el, onBack: () => {}, onUpdate: (dt) => {
      const g = this.input.rawPads.find((x) => x.id === id);
      if (this.input.keys.has('Escape') || this.input.keys.has('TVBack') || this.input.keys.has('Backspace')) { this.input.keys.delete('Escape'); this.input.keys.delete('TVBack'); this.input.keys.delete('Backspace'); step++; waitRelease = 0.4; if (step >= WIZARD_STEPS.length) return finish(); draw(); return; }
      if (!g) return;
      if (waitRelease > 0) { waitRelease -= dt; if (waitRelease <= 0) snap(); return; }
      const src = detectChange(g, rest, restB); if (!src) return;
      const tg = WIZARD_STEPS[step].target;
      if (tg.b !== undefined) map.buttons[tg.b] = src;
      else if (tg.ax !== undefined && src.k === 'a') map.axes[tg.ax] = { i: src.i, s: src.s };
      this.audio.ui('ok'); this.input.rumble(0.2, 0.3, 60);
      step++; waitRelease = 0.7;
      if (step >= WIZARD_STEPS.length) return finish();
      draw();
    } });
    void prevGameplay; void savedMap; void (null as unknown as Src);
  }

  // ------------------------------------------------------------------ Kampagne
  async startDay(i: number) {
    i = Math.max(0, Math.min(CAMPAIGN.length - 1, i));
    const def = CAMPAIGN[i];
    this.ui.clear(); this.audio.setMood('menu');
    if (i > this.save.day) this.save.day = i;
    const run = (this.run = new MissionRun(def, i, this.diffIdx()));
    this.persist();
    // Kalendertür mit Auftrag
    await new Promise<void>((res) => {
      const { el, body } = this.ui.panel(def.date, def.title);
      body.appendChild(h('div', '', `<p style="font-size:2.5vh;line-height:1.5;max-width:60vw">${esc(def.intro.replace(/\{nisse\}/g, this.save.names.nisse))}</p>`));
      body.appendChild(h('div', 'note', `Spielidee: ${esc(def.mechanic)} · Schwierigkeit: ${esc(DIFFS[this.save.difficulty].label)}`));
      body.appendChild(this.ui.button('Los geht’s!', () => { this.ui.pop(); res(); }, 'default'));
      body.appendChild(this.ui.button('Zurück zum Hauptmenü', () => { this.ui.pop(); this.titleMenu(); }));
      this.ui.pushPanel(el, () => { this.ui.pop(); this.titleMenu(); });
    });
    if (this.run !== run) return;
    this.audio.stinger('success');
    if (def.location === 'village') {
      await this.ensureWorld();
      if (def.village === 'intro') {
        await this.hub('intro');
        const r = await this.fly('training', 'village');
        if (!r.done) return;
        run.completeFlight('village');
        await this.ui.dialog([{ who: 'Weihnachtsmann', text: `Wunderbar geflogen, ${this.save.names.nisse}! Morgen geht deine Reise zur Familie los.` }]);
        return this.endNight(run);
      }
      if (def.village === 'finale') {
        const k = await this.hub('finale'); if (k !== 'depart') return;
        run.completeFlight('village');
        const r = await this.fly('sleigh', 'village'); if (!r.done) return;
        (run as any).sleigh = r;
        run.completeFlight('house');
        await this.transition(() => { this.mode = this.house; this.house.enter(run, { fromFlight: true }); });
        this.ui.dialog([{ who: 'Weihnachtsmann', text: 'Wir sind da! Bring die Geschenke durch die Katzenklappe an die leuchtenden Übergabepunkte unter dem Baum.' }]);
        return;
      }
    }
    const pf = run.pendingFlight();
    if (pf && pf.to === 'house' && run.active()[0] === run.def.objectives.indexOf(pf)) {
      await this.ensureWorld();
      const r = await this.fly('toHouse', 'village'); if (!r.done) return;
      run.completeFlight('house');
      await this.transition(() => { this.mode = this.house; this.house.enter(run, { fromFlight: true }); });
      if (def.id === 'n29') this.ui.dialog([{ who: this.save.names.nisse, text: 'Da ist das Haus! Irgendwo hier muss der magische Wichtelzugang sein … Mit der Taschenlampe finde ich ihn bestimmt.' }]);
      return;
    }
    await this.transition(() => { this.mode = this.house; this.house.enter(run); });
  }
  private async hub(kind: HubKind) {
    await this.ensureWorld();
    this.house.exit();
    await this.transition(() => { this.mode = this.village!; });
    const r = await this.village!.open(kind);
    if (r === 'menu') { this.titleMenu(); }
    return r;
  }
  private async fly(kind: FlightKind, from: 'village' | 'house'): Promise<FlightResult> {
    await this.ensureWorld(); this.house.exit();
    let p!: Promise<FlightResult>;
    await this.transition(() => { this.mode = this.flight!; p = this.flight!.start(kind, { from }); });
    return p;
  }

  /** Ausflug über die Hangar-Garage im Wichtelhaus */
  async sideTrip(run: MissionRun) {
    this.house.exit();
    const r = await this.fly('toVillage', 'house'); if (!r.done) return;
    const k = await this.hub('side'); if (k !== 'depart') return;
    const r2 = await this.fly('toHouse', 'village'); if (!r2.done) return;
    await this.transition(() => { this.mode = this.house; this.house.enter(run, { fromFlight: true }); });
  }
  /** Katzenklappe: Flugziel der Mission */
  async flightFromHouse(run: MissionRun) {
    const o = run.pendingFlight(); if (!o) return;
    this.house.exit();
    if (o.to === 'village') {
      const r = await this.fly('toVillage', 'house'); if (!r.done) return;
      run.completeFlight('village');
      if (run.def.village === 'return') return this.endNight(run);
      if (run.def.village === 'emergency') {
        const k = await this.hub('emergency'); if (k !== 'depart') return;
        const r2 = await this.fly('toHouse', 'village'); if (!r2.done) return;
        run.completeFlight('house');
      }
      await this.transition(() => { this.mode = this.house; this.house.enter(run, { fromFlight: true }); });
    }
  }

  /** Ende einer Nacht: Morgensequenz, Bewertung, Belohnungen, Album */
  async endNight(run: MissionRun) {
    const def = run.def; const stars = run.stars();
    let photo = '';
    if (!def.noMorning) {
      await this.ui.fade(1, 0.8);
      this.mode = this.house;
      this.house.exit(); this.house.state = 'cutscene';
      photo = await this.house.morning(stars);
      await this.ui.fade(1, 0.6);
    }
    this.mode = this.house; this.house.state = 'off';
    // Belohnungen
    const prev = this.save.results[def.id];
    const score = Math.round(stars * 1000 + Math.max(0, 600 - run.elapsed) + (run.caught ? 0 : 500));
    if (!prev || prev.stars < stars) { this.save.stars += stars - (prev?.stars ?? 0); this.save.results[def.id] = { stars, score, noticed: run.caught, date: def.date }; }
    const mats = Object.keys(MAT_LABEL); const gained: string[] = [];
    for (let k = 0; k < 2; k++) { const m = mats[Math.floor(Math.random() * mats.length)]; this.save.materials[m] = (this.save.materials[m] ?? 0) + 1; gained.push(MAT_LABEL[m]); }
    this.save.stats.nights++;
    for (const m of this.house.members) this.save.memory[m.id] = Math.max(0, Math.min(3, m.alertness * 0.9));
    if (photo) addPhoto({ day: def.id, title: `${def.date}: ${def.title}`, img: photo });
    if (run.caught === 0 && run.fogUsed === 0 && this.save.difficulty !== 'gemuetlich') this.unlock('silent');
    if (stars === 3 && def.focus === 'tree') this.unlock('tree');
    if (CAMPAIGN.filter((c) => c.id.startsWith('d')).every((c) => this.save.results[c.id])) this.unlock('pranks');
    if (this.save.memoriesFound.length >= 5) this.unlock('memories');
    const nextI = run.index + 1;
    if (this.save.day <= run.index) this.save.day = Math.min(CAMPAIGN.length - 1, nextI);
    await this.persist();
    this.audio.stinger(stars >= 2 ? 'success' : 'fail');
    // Ergebnisbildschirm
    await new Promise<void>((res) => {
      const { el, body } = this.ui.panel(`${def.date} – geschafft!`, def.title);
      if (photo) body.appendChild(h('div', '', `<img src="${photo}" style="width:100%;max-width:52vw;border-radius:1.4vh;display:block;margin:auto">`));
      body.appendChild(h('div', '', `<div style="font-size:6vh;color:var(--gold);text-align:center;letter-spacing:.4vh">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>`));
      const sl = (run as any).sleigh as FlightResult | undefined;
      body.appendChild(h('div', 'inv', `<div>Auftrag<br><b>erfüllt</b></div><div>Bonusziele<br><b>${def.bonus?.length ? (run.bonusDone() ? 'erfüllt' : 'offen') : '–'}</b></div><div>Entdeckt<br><b>${run.caught === 0 ? 'nie' : run.caught + '×'}</b></div>` + (sl ? `<div>Geschenke richtig<br><b>${sl.delivered}/${sl.deliveries}</b></div>` : '') + `<div>Belohnung<br><b>★ + ${gained.join(', ')}</b></div>`));
      body.appendChild(h('div', 'note', 'Sterne: 1 für den Auftrag, 1 für alle Bonusziele, 1 wenn dich niemand entdeckt hat.'));
      const last = def.id === 'n27';
      body.appendChild(this.ui.button(last ? 'Weiter' : 'Nächste Nacht', () => { this.ui.pop(); res(); }, 'default'));
      if (!last) body.appendChild(this.ui.button('Zum Hauptmenü', () => { this.ui.pop(); this.titleMenu(); }));
      this.ui.pushPanel(el, () => {});
      this.ui.fade(0, 0.6);
    });
    if (this.run !== run) return;
    if (def.id === 'n27') return this.ending();
    this.startDay(nextI);
  }
  async dawnFail(run: MissionRun) {
    this.audio.stinger('fail');
    const { el, body } = this.ui.panel('Die Sonne geht auf …', 'Die Familie wacht gleich auf. Die Überraschung ist noch nicht fertig.');
    body.appendChild(this.ui.button('Nacht wiederholen', () => { this.ui.pop(); this.house.resetNight(); this.house.state = 'off'; this.house.enter(run); }, 'default'));
    body.appendChild(this.ui.button('Zum Hauptmenü', () => { this.ui.pop(); this.titleMenu(); }));
    this.ui.pushPanel(el, () => {});
  }
  async ending() {
    await this.ensureWorld();
    this.mode = null as any;
    this.mode = { update: () => {}, render: () => {} };
    await this.ui.fade(1, 0.6);
    await this.flight!.endingCinematic();
    const el = h('div', 'ending', `<div style="text-align:center">Bis zum nächsten Weihnachtsfest.<div style="font-family:Nunito,sans-serif;font-size:2.2vh;color:var(--dim);margin-top:3vh">Danke fürs Spielen! ${esc(this.save.names.nisse)} kehrt im nächsten Advent zurück.<br>Freies Spiel ist jetzt freigeschaltet.</div></div>`);
    this.save.finished = true; if (this.save.stats.discovered === 0) this.unlock('undetected'); await this.persist();
    this.audio.stinger('success');
    await new Promise<void>((res) => { this.ui.push({ el, onBack: () => { this.ui.pop(); res(); }, onUpdate: () => { if (this.input.pressed('confirm')) { this.input.consume('confirm'); this.ui.pop(); res(); } } }); });
    this.titleMenu();
  }
  async freePlay() {
    await this.ensureWorld();
    const choice = await new Promise<string | null>((res) => {
      const { el, body } = this.ui.panel('Freies Spiel', 'Erkunde die Welt ohne Aufträge.');
      body.appendChild(this.ui.button('Weihnachtsdorf besuchen', () => { this.ui.pop(); res('village'); }, 'default'));
      body.appendChild(this.ui.button('Freier Flug über die Winterwelt', () => { this.ui.pop(); res('fly'); }));
      body.appendChild(this.ui.button('Das Familienhaus erkunden', () => { this.ui.pop(); res('house'); }));
      body.appendChild(this.ui.button('Zurück', () => { this.ui.pop(); res(null); }));
      this.ui.pushPanel(el, () => { this.ui.pop(); res(null); });
    });
    if (!choice) return;
    if (choice === 'house') { const run = new MissionRun({ ...CAMPAIGN[CAMPAIGN.length - 2], objectives: [], bonus: [], spawns: [] }, 99, this.diffIdx()); this.run = run; await this.transition(() => { this.mode = this.house; this.house.enter(run, { free: true }); }); return; }
    while (true) {
      const k = choice === 'fly' ? 'freeflight' : await this.hub('free');
      if (k === 'menu' || k === undefined) return this.titleMenu();
      await this.fly('free', 'village');
      if (choice === 'fly') return this.titleMenu();
    }
  }

  // ------------------------------------------------------------------ In-Game-Menüs
  openPause() {
    const u = this.ui, run = this.run;
    const { el, body } = u.panel('Pause', run ? `${run.def.date}: ${run.def.title}` : '');
    body.appendChild(u.button('Weiterspielen', () => u.pop(), 'default'));
    body.appendChild(u.button('Karte', () => { u.pop(); this.openMap(this.house); }));
    body.appendChild(u.button('Inventar', () => { u.pop(); this.openInventory(this.house); }));
    body.appendChild(u.button('Auftrag lesen', () => { u.pop(); if (run) this.showMissionLetter(run); }));
    body.appendChild(u.button('Steuerung', () => this.controlsSheet()));
    body.appendChild(u.button('Einstellungen', () => this.settingsMenu()));
    if (run && run.index < 99) body.appendChild(u.button('Nacht neu beginnen', async () => { if (await u.confirm('Die Nacht von vorn beginnen?')) { u.pop(); await this.transition(() => { this.house.state = 'off'; this.house.enter(run); }); } }));
    body.appendChild(u.button('Speichern & Hauptmenü', async () => { await this.persist(); u.pop(); this.titleMenu(); }));
    u.pushPanel(el);
  }
  openFlightPause(f: FlightMode) {
    const u = this.ui;
    const { el, body } = u.panel('Pause', 'Papierflug');
    body.appendChild(u.button('Weiterfliegen', () => u.pop(), 'default'));
    body.appendChild(u.toggle('Einfache Flugsteuerung', !!this.settings.simpleFlight, (v) => { this.settings.simpleFlight = v; this.saveSettings(); }));
    body.appendChild(u.button('Zurück zum letzten Kontrollpunkt', () => { u.pop(); f.pos.copy(f.checkpoint.pos); f.yaw = f.checkpoint.yaw; f.pitch = 0; f.roll = 0; f.v = 13; }));
    body.appendChild(u.button('Steuerung', () => this.controlsSheet()));
    body.appendChild(u.button('Einstellungen', () => this.settingsMenu()));
    if (f.kind === 'free') body.appendChild(u.button('Flug beenden', () => { u.pop(); f.stop(true); }));
    body.appendChild(u.button('Speichern & Hauptmenü', async () => { await this.persist(); u.pop(); f.stop(false); this.titleMenu(); }));
    u.pushPanel(el);
  }
  controlsSheet() {
    const u = this.ui, inp = this.input;
    const { el, body } = u.panel('Steuerung', inp.pad ? prettyPadName(inp.pad.id) : 'Tastatur & Maus');
    const rows: [string, string][] = [['Bewegen', inp.glyph('move')], ['Kamera', inp.glyph('look')]];
    for (const a of REBINDABLE) rows.push([ACTION_LABELS[a] ?? a, inp.glyph(a as Action)]);
    body.appendChild(h('div', 'ctrl', rows.map(([a, b]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')));
    body.appendChild(h('div', 'note', 'Klettern: gegen kletterbare Flächen (Bücherregal, Treppe, Tischdecke, Vorhänge) laufen. Kanten: Springen hält sich fest und zieht hoch.'));
    body.appendChild(u.button('Zurück', () => u.pop()));
    u.pushPanel(el);
  }
  showMissionLetter(run: MissionRun) {
    this.ui.dialog([{ who: `Brief des Weihnachtsmanns – ${run.def.date}`, text: run.def.intro.replace(/\{nisse\}/g, this.save.names.nisse) }]);
  }
  openMap(m: HouseMode) {
    const u = this.ui; const H = m.house; const p = m.player.pos;
    const floor = m.inElf() ? -1 : p.y > 25 ? 1 : 0;
    const c = document.createElement('canvas'); c.width = 1400; c.height = 900; const x = c.getContext('2d')!;
    x.fillStyle = '#0e1a30'; x.fillRect(0, 0, c.width, c.height);
    const sc = 11, ox = 80, oz = 60; const P = (v: THREE.Vector3) => [ox + v.x * sc, oz + v.z * sc];
    x.font = 'bold 26px Nunito, sans-serif'; x.textAlign = 'center';
    for (const r of H.rooms.filter((r) => r.floor === Math.max(0, floor))) {
      const [x0, z0] = P(r.box.min), [x1, z1] = P(r.box.max);
      x.fillStyle = '#1d2f52'; x.strokeStyle = '#8fa6d6'; x.lineWidth = 3; x.fillRect(x0, z0, x1 - x0, z1 - z0); x.strokeRect(x0, z0, x1 - x0, z1 - z0);
      x.fillStyle = '#b9c2d6'; x.fillText(r.name, (x0 + x1) / 2, (z0 + z1) / 2);
    }
    const dot = (v: THREE.Vector3, col: string, r: number, label?: string) => { const [a, b] = P(v); x.fillStyle = col; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); if (label) { x.fillStyle = '#fff'; x.font = '22px Nunito, sans-serif'; x.fillText(label, a, b - r - 6); } };
    const sameFloor = (v: THREE.Vector3) => (floor === 1 ? v.y > 25 : v.y > -5 && v.y < 25);
    if (floor >= 0) {
      const act = new Set(m.run.active());
      for (const a of m.anchors) if (a.active && !a.prop && sameFloor(a.pos) && (a.bonus || act.has(a.obj))) dot(a.pos, '#9fe0a8', 9);
      for (const a of m.actions) if (!a.done && sameFloor(a.pos) && (a.bonus || act.has(a.objIndex)) && !a.obj.needsFlash) dot(a.pos, '#f2c14e', 10);
      for (const hch of H.hatches) if (sameFloor(hch.pos)) dot(hch.pos, '#7ec8ff', 8, 'Gang');
      if (H.elfDoor.visible && floor === 0) dot(new THREE.Vector3(1, 0, 38), '#ff9d7a', 10, 'Wichteltür');
      for (const mm of m.members) if (sameFloor(mm.pos)) dot(mm.pos, mm.awake ? '#ff6b5b' : '#c58bd8', 13, this.save.names[mm.id] + (mm.awake ? ' (wach!)' : ' (schläft)'));
      dot(p, '#f2c14e', 15, this.save.names.nisse);
    } else { x.fillStyle = '#f2c14e'; x.font = 'bold 40px Nunito'; x.fillText('Du bist im Wichtelhaus (hinter der Wand im Flur)', 700, 450); }
    x.fillStyle = '#b9c2d6'; x.font = '24px Nunito, sans-serif'; x.textAlign = 'left';
    x.fillText(floor === 1 ? 'Obergeschoss' : floor === 0 ? 'Erdgeschoss' : 'Wichtelhaus', 30, 870);
    x.fillText('● Gold: Aufgaben  ● Grün: Ablageorte  ● Blau: Wichtelgänge  ● Rot: wache Familie', 330, 870);
    const el = h('div', 'map'); el.appendChild(c);
    u.push({ el, onBack: () => u.pop(), onUpdate: () => { if (this.input.pressed('map')) { this.input.consume('map'); u.pop(); } } });
  }
  openInventory(m: HouseMode) {
    const u = this.ui, S = this.save;
    const { el, body } = u.panel('Inventar', `★ ${S.stars} Sterne`);
    const grid = h('div', 'inv'); body.appendChild(grid);
    for (const [k, v] of Object.entries(S.materials)) grid.appendChild(h('div', '', `${esc(MAT_LABEL[k] ?? k)}<br><b>${v}</b>`));
    grid.appendChild(h('div', '', `In der Hand<br><b>${esc(m.player.carried?.def.label ?? '–')}</b>`));
    grid.appendChild(h('div', '', `Wichtelnebel<br><b>${m.fog > 50 ? '∞' : m.fog}</b>`));
    grid.appendChild(h('div', '', `Wunschzettel<br><b>${S.wishes.length}/12</b>`));
    body.appendChild(h('div', 'note', `Verbesserungen: ${S.upgrades.length ? S.upgrades.map((id) => UPGRADES.find((x) => x.id === id)?.label).join(', ') : 'noch keine'}`));
    body.appendChild(h('div', 'note', `Wichtelhaus-Deko: ${S.decorations.length ? S.decorations.join(', ') : 'noch keine – bastle sie an der Werkbank'}`));
    body.appendChild(u.button('Zurück', () => u.pop()));
    u.pushPanel(el, undefined, { onUpdate: () => { if (this.input.pressed('inventory')) { this.input.consume('inventory'); u.pop(); } } });
  }
  openWorkbench(cb: (recipe: string) => void) {
    const u = this.ui, S = this.save;
    const { el, body } = u.panel('Werkbank', 'Wähle, was du basteln möchtest. Zum Gelingen im richtigen Moment drücken!');
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(h('div', 'note', 'Vorrat: ' + Object.entries(S.materials).map(([k, v]) => `${MAT_LABEL[k] ?? k} ${v}`).join(' · ')));
      const grid = h('div', 'grid2'); body.appendChild(grid);
      for (const [id, r] of Object.entries(RECIPES)) {
        const can = Object.entries(r.cost).every(([k, v]) => (S.materials[k] ?? 0) >= v);
        const isDeco = !!r.out.deco; const has = isDeco && S.decorations.includes(r.out.deco!);
        const b = u.button(`${esc(r.label)} <b>${has ? 'vorhanden' : Object.entries(r.cost).map(([k, v]) => `${v} ${MAT_LABEL[k]}`).join(', ')}</b>`, async () => {
          if (has) { u.toast('Diese Dekoration hängt schon in deinem Wichtelhaus.'); return; }
          if (!can) { this.audio.ui('error'); u.toast('Dafür fehlt Material. Hol dir mehr im Weihnachtsdorf oder durch Streiche.'); return; }
          const sc = await timingGame(this, `${r.label} basteln`, 3, 0.9, 'Gelungen');
          if (sc <= 0) { u.toast('Hoppla, nicht gelungen – versuch es noch einmal. Das Material bleibt dir.'); return; }
          for (const [k, v] of Object.entries(r.cost)) S.materials[k] -= v;
          S.crafted[id] = (S.crafted[id] ?? 0) + 1;
          this.audio.chime(); u.toast(`${r.label} fertig!`); cb(id); this.persist(); draw();
        }, can && !has ? '' : 'disabled');
        grid.appendChild(b);
      }
      body.appendChild(u.button('Fertig', () => u.pop()));
    };
    draw(); u.pushPanel(el);
  }
}

new Game().boot();
