// Eingabe: Tastatur, Maus, TV-Fernbedienung und Gamepad (Schwerpunkt: Google Stadia Controller im
// Bluetooth-Modus). Rohe Gamepads werden zuerst auf ein virtuelles Standard-Pad (W3C "standard"
// Layout, 17 Tasten + 4 Achsen) abgebildet. Meldet ein TV-Browser kein Standard-Layout, legt der
// Einrichtungsassistent eine Zuordnung pro Controller-ID an. Darauf setzen frei belegbare Aktionen auf.

export type Action =
  | 'jump' | 'interact' | 'drop' | 'flashlight' | 'sprint' | 'sneak' | 'crawl' | 'inventory' | 'camera' | 'map' | 'pause' | 'fog'
  | 'confirm' | 'back' | 'up' | 'down' | 'left' | 'right' | 'tabL' | 'tabR'
  | 'throttle' | 'brake' | 'yawL' | 'yawR' | 'boost' | 'land' | 'planeLight';

export const ACTION_LABELS: Partial<Record<Action, string>> = {
  jump: 'Springen', interact: 'Interagieren', drop: 'Gegenstand ablegen', flashlight: 'Taschenlampe', sprint: 'Rennen',
  sneak: 'Schleichen', crawl: 'Ducken / Kriechen', inventory: 'Inventar', camera: 'Kameraperspektive', map: 'Karte', pause: 'Pause',
  fog: 'Wichtelnebel', throttle: 'Flieger: Schub', brake: 'Flieger: Bremsen', yawL: 'Flieger: Seitenruder links', yawR: 'Flieger: Seitenruder rechts',
  boost: 'Flieger: Zauberantrieb', land: 'Flieger: Landen', planeLight: 'Flieger: Licht',
};
export const REBINDABLE: Action[] = ['jump', 'interact', 'drop', 'flashlight', 'sprint', 'sneak', 'crawl', 'fog', 'inventory', 'camera', 'map', 'pause', 'throttle', 'brake', 'yawL', 'yawR', 'boost', 'land', 'planeLight'];

// Standard-Tastenindizes
export const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, SEL: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16 };
export const STD_NAMES = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', '⋯', '☰', 'L3', 'R3', '▲', '▼', '◀', '▶', 'Stadia'];
export const XBOX_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '▲', '▼', '◀', '▶', 'Xbox'];
export const PS_NAMES = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', '▲', '▼', '◀', '▶', 'PS'];

export const DEFAULT_PAD: Record<string, number> = {
  jump: B.A, crawl: B.B, interact: B.X, drop: B.Y, flashlight: B.LB, fog: B.RB, sneak: B.LT, sprint: B.RT, map: B.SEL, pause: B.START,
  camera: B.RS, inventory: B.UP, throttle: B.RT, brake: B.LT, yawL: B.LB, yawR: B.RB, boost: B.A, land: B.X, planeLight: B.Y,
};
export const DEFAULT_KEYS: Record<string, string[]> = {
  jump: ['Space'], interact: ['KeyE'], drop: ['KeyR'], flashlight: ['KeyF'], sprint: ['ShiftLeft', 'ShiftRight'], sneak: ['ControlLeft', 'ControlRight'],
  crawl: ['KeyC'], inventory: ['KeyQ'], camera: ['KeyV'], map: ['KeyM'], pause: ['Escape', 'TVBack', 'KeyP'], fog: ['KeyG'],
  throttle: ['ShiftLeft', 'ShiftRight'], brake: ['ControlLeft', 'ControlRight'], yawL: ['KeyQ'], yawR: ['KeyE'], boost: ['Space'], land: ['KeyL', 'Enter'], planeLight: ['KeyF'],
};

/** Physische Zuordnung eines Nicht-Standard-Pads: Quelle je virtueller Taste/Achse */
export type Src = { k: 'b'; i: number } | { k: 'a'; i: number; s: 1 | -1; rest: number } | { k: 'h'; i: number; v: number };
export interface PadMapping { buttons: (Src | null)[]; axes: ({ i: number; s: 1 | -1 } | null)[]; }

export interface InputSettings {
  deadzone: number; lookSens: number; invertY: boolean; padBinds: Record<string, number>; keyBinds: Record<string, string[]>;
  mappings: Record<string, PadMapping>; vibration: boolean;
}
export function defaultInputSettings(): InputSettings {
  return { deadzone: 0.16, lookSens: 1, invertY: false, padBinds: { ...DEFAULT_PAD }, keyBinds: JSON.parse(JSON.stringify(DEFAULT_KEYS)), mappings: {}, vibration: true };
}

export interface VPad { buttons: number[]; axes: number[]; id: string; index: number; standard: boolean; kind: 'stadia' | 'xbox' | 'ps' | 'generic'; }

export function padKind(id: string): VPad['kind'] {
  const s = id.toLowerCase();
  if (s.includes('stadia') || (s.includes('18d1') && s.includes('9400'))) return 'stadia';
  if (s.includes('xbox') || s.includes('045e') || s.includes('xinput')) return 'xbox';
  if (s.includes('playstation') || s.includes('dualshock') || s.includes('dualsense') || s.includes('054c') || s.includes('wireless controller')) return 'ps';
  return 'generic';
}

const TV_KEYS: Record<number, string> = { 10009: 'TVBack', 461: 'TVBack', 8: 'TVBack', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 13: 'Enter', 415: 'TVPlay', 19: 'TVPause', 10252: 'TVPlay' };

export class Input {
  keys = new Set<string>();
  private prevActions = new Set<Action>();
  private curActions = new Set<Action>();
  private analogs = new Map<Action, number>();
  mouseDX = 0; mouseDY = 0;
  pointerLocked = false;
  pad: VPad | null = null;
  rawPads: Gamepad[] = [];
  lastDevice: 'kb' | 'pad' = 'kb';
  move = { x: 0, y: 0 };
  look = { x: 0, y: 0 };
  onPadChange?: (msg: string) => void;
  captureCb: ((btn: number) => void) | null = null;
  private knownIds = new Set<string>();
  private navT = 0; private navDir = ''; private navHeld = 0;
  private pressedKeysFrame = new Set<string>();
  textInputActive = false;

  constructor(public s: InputSettings) {
    addEventListener('keydown', (e) => {
      const code = e.code || TV_KEYS[e.keyCode] || '';
      const tv = TV_KEYS[e.keyCode];
      if (this.textInputActive && !['Escape', 'Enter', 'ArrowUp', 'ArrowDown'].includes(code)) return;
      if (tv === 'TVBack' || e.keyCode === 10009 || e.keyCode === 461) { this.keys.add('TVBack'); this.pressedKeysFrame.add('TVBack'); e.preventDefault(); }
      if (!code) return;
      if (!this.keys.has(code)) this.pressedKeysFrame.add(code);
      this.keys.add(code); this.lastDevice = 'kb';
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace'].includes(code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      const code = e.code || TV_KEYS[e.keyCode] || '';
      this.keys.delete(code);
      if (e.keyCode === 10009 || e.keyCode === 461 || e.keyCode === 8) this.keys.delete('TVBack');
    });
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => { if (this.pointerLocked) { this.mouseDX += e.movementX; this.mouseDY += e.movementY; this.lastDevice = 'kb'; } });
    addEventListener('mousedown', (e) => { if (this.pointerLocked) { this.keys.add('Mouse' + e.button); this.pressedKeysFrame.add('Mouse' + e.button); } });
    addEventListener('mouseup', (e) => this.keys.delete('Mouse' + e.button));
    document.addEventListener('pointerlockchange', () => { this.pointerLocked = document.pointerLockElement != null; });
    addEventListener('gamepadconnected', (e: any) => this.onPadChange?.(`Controller verbunden: ${prettyPadName(e.gamepad.id)}`));
    addEventListener('gamepaddisconnected', (e: any) => this.onPadChange?.(`Controller getrennt: ${prettyPadName(e.gamepad.id)} – bitte wieder einschalten`));
  }

  requestPointerLock(el: HTMLElement) { try { (el.requestPointerLock as any)?.call(el)?.catch?.(() => {}); } catch { /* im TV-Browser meist nicht verfügbar */ } }
  exitPointerLock() { try { document.exitPointerLock?.(); } catch { /* */ } }

  /** einmal pro Frame aufrufen */
  update(dt: number) {
    this.prevActions = this.curActions;
    this.curActions = new Set();
    this.analogs.clear();
    this.pollPads();
    const p = this.pad;
    const dz = this.s.deadzone;
    let mx = 0, my = 0, lx = 0, ly = 0;
    if (p) {
      [mx, my] = radial(p.axes[0], p.axes[1], dz);
      [lx, ly] = radial(p.axes[2], p.axes[3], dz);
      if (Math.abs(mx) + Math.abs(my) + Math.abs(lx) + Math.abs(ly) > 0.05 || p.buttons.some((b) => b > 0.5)) this.lastDevice = 'pad';
      if (this.captureCb) {
        const idx = p.buttons.findIndex((b) => b > 0.6);
        if (idx >= 0 && !this.capturePrevDown) { const cb = this.captureCb; this.captureCb = null; cb(idx); }
        this.capturePrevDown = idx >= 0;
        return;
      }
      for (const [a, bi] of Object.entries(this.s.padBinds)) {
        const v = p.buttons[bi] ?? 0;
        if (v > 0.4) this.curActions.add(a as Action);
        this.analogs.set(a as Action, Math.max(this.analogs.get(a as Action) ?? 0, v));
      }
      if (p.buttons[B.A] > 0.5) this.curActions.add('confirm');
      if (p.buttons[B.B] > 0.5) this.curActions.add('back');
      if (p.buttons[B.UP] > 0.5 || my < -0.6) this.curActions.add('up');
      if (p.buttons[B.DOWN] > 0.5 || my > 0.6) this.curActions.add('down');
      if (p.buttons[B.LEFT] > 0.5 || mx < -0.6) this.curActions.add('left');
      if (p.buttons[B.RIGHT] > 0.5 || mx > 0.6) this.curActions.add('right');
      if (p.buttons[B.LB] > 0.5) this.curActions.add('tabL');
      if (p.buttons[B.RB] > 0.5) this.curActions.add('tabR');
    }
    // Tastatur
    for (const [a, codes] of Object.entries(this.s.keyBinds)) if (codes.some((c) => this.keys.has(c))) { this.curActions.add(a as Action); this.analogs.set(a as Action, 1); }
    const k = (c: string) => this.keys.has(c);
    if (k('Enter') || k('NumpadEnter')) this.curActions.add('confirm');
    if (k('Space') && !this.gameplayKeys) this.curActions.add('confirm');
    if (k('Escape') || k('Backspace') || k('TVBack')) this.curActions.add('back');
    if (k('ArrowUp') || (k('KeyW') && !this.gameplayKeys)) this.curActions.add('up');
    if (k('ArrowDown') || (k('KeyS') && !this.gameplayKeys)) this.curActions.add('down');
    if (k('ArrowLeft') || (k('KeyA') && !this.gameplayKeys)) this.curActions.add('left');
    if (k('ArrowRight') || (k('KeyD') && !this.gameplayKeys)) this.curActions.add('right');
    if (k('PageUp')) this.curActions.add('tabL');
    if (k('PageDown')) this.curActions.add('tabR');
    if (k('Mouse0')) this.curActions.add('interact');
    if (k('Mouse2')) this.curActions.add('drop');
    let kx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    let ky = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
    if (kx || ky) { const l = Math.hypot(kx, ky); kx /= l; ky /= l; mx = kx; my = ky; }
    this.move.x = mx; this.move.y = my;
    const ms = 0.0028 * this.s.lookSens;
    this.look.x = lx * 2.6 * this.s.lookSens * dt + this.mouseDX * ms;
    this.look.y = (ly * 1.8 * this.s.lookSens * dt + this.mouseDY * ms) * (this.s.invertY ? -1 : 1);
    if (k('KeyJ')) this.look.x -= 2 * dt; if (k('KeyL') && this.gameplayKeys) this.look.x += 2 * dt;
    this.mouseDX = this.mouseDY = 0;
    this.pressedKeysFrame.clear();
  }
  private capturePrevDown = true;
  /** true, solange gespielt wird (WASD/Space sind dann keine Menütasten) */
  gameplayKeys = false;

  down(a: Action) { return this.curActions.has(a); }
  pressed(a: Action) { return this.curActions.has(a) && !this.prevActions.has(a); }
  released(a: Action) { return !this.curActions.has(a) && this.prevActions.has(a); }
  analog(a: Action) { return this.analogs.get(a) ?? 0; }
  consume(a: Action) { this.prevActions.add(a); }

  /** Menünavigation mit Wiederholung bei gehaltener Richtung */
  nav(dt: number): '' | 'up' | 'down' | 'left' | 'right' {
    const d = (['up', 'down', 'left', 'right'] as const).find((x) => this.down(x)) ?? '';
    if (d !== this.navDir) { this.navDir = d; this.navHeld = 0; this.navT = 0; return d; }
    if (!d) return '';
    this.navHeld += dt; this.navT += dt;
    if (this.navHeld > 0.38 && this.navT > 0.11) { this.navT = 0; return d; }
    return '';
  }

  private pollPads() {
    let list: (Gamepad | null)[] = [];
    try { list = Array.from(navigator.getGamepads ? navigator.getGamepads() : []); } catch { list = []; }
    this.rawPads = list.filter((g): g is Gamepad => !!g && g.connected !== false);
    for (const g of this.rawPads) if (!this.knownIds.has(g.id)) { this.knownIds.add(g.id); if (!this.onPadChange) continue; }
    // aktives Pad: das zuletzt benutzte, bevorzugt Stadia
    let g = this.rawPads.find((x) => this.pad && x.index === this.pad.index) ?? null;
    const active = this.rawPads.find((x) => x.buttons.some((b) => b.pressed));
    if (active) g = active;
    if (!g) g = this.rawPads.find((x) => padKind(x.id) === 'stadia') ?? this.rawPads[0] ?? null;
    this.pad = g ? this.virtualize(g) : null;
  }

  virtualize(g: Gamepad): VPad {
    const map = this.s.mappings[g.id];
    const kind = padKind(g.id);
    if (g.mapping === 'standard' && !map) {
      const buttons = g.buttons.map((b) => b.value || (b.pressed ? 1 : 0));
      while (buttons.length < 17) buttons.push(0);
      return { buttons, axes: [g.axes[0] ?? 0, g.axes[1] ?? 0, g.axes[2] ?? 0, g.axes[3] ?? 0], id: g.id, index: g.index, standard: true, kind };
    }
    const m = map ?? guessMapping(g);
    const buttons = m.buttons.map((src) => readSrc(g, src));
    while (buttons.length < 17) buttons.push(0);
    const axes = m.axes.map((a) => (a ? (g.axes[a.i] ?? 0) * a.s : 0));
    return { buttons, axes, id: g.id, index: g.index, standard: false, kind };
  }

  buttonNames(): string[] {
    if (!this.pad) return STD_NAMES;
    return this.pad.kind === 'xbox' ? XBOX_NAMES : this.pad.kind === 'ps' ? PS_NAMES : STD_NAMES;
  }
  /** Beschriftung der Taste für eine Aktion, passend zum zuletzt benutzten Gerät */
  glyph(a: Action | 'move' | 'look'): string {
    if (this.lastDevice === 'pad' && this.pad) {
      if (a === 'move') return 'L-Stick'; if (a === 'look') return 'R-Stick';
      if (a === 'confirm') return this.buttonNames()[B.A]; if (a === 'back') return this.buttonNames()[B.B];
      const bi = this.s.padBinds[a]; return bi !== undefined ? this.buttonNames()[bi] : '?';
    }
    if (a === 'move') return 'WASD'; if (a === 'look') return 'Maus';
    if (a === 'confirm') return 'Enter'; if (a === 'back') return 'Esc';
    const c = this.s.keyBinds[a]?.[0] ?? '?';
    return c.replace('Key', '').replace('Left', '').replace('Right', '').replace('Space', 'Leertaste').replace('Control', 'Strg').replace('Escape', 'Esc');
  }

  rumble(strong = 0.5, weak = 0.5, ms = 120) {
    if (!this.s.vibration || !this.pad) return;
    const g = this.rawPads.find((x) => x.index === this.pad!.index) as any;
    try { g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch { /* nicht unterstützt */ }
  }
}

function radial(x: number, y: number, dz: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m < dz) return [0, 0];
  const k = Math.min(1, (m - dz) / (1 - dz)) / m;
  return [x * k, y * k];
}
function readSrc(g: Gamepad, src: Src | null): number {
  if (!src) return 0;
  if (src.k === 'b') { const b = g.buttons[src.i]; return b ? (b.value || (b.pressed ? 1 : 0)) : 0; }
  const v = g.axes[src.i] ?? 0;
  if (src.k === 'h') return Math.abs(v - src.v) < 0.1 ? 1 : 0;
  // Trigger, die bei -1 ruhen, laufen bis +1 (Spanne 2), Sticks ruhen bei 0 (Spanne 1)
  const span = src.rest * src.s < -0.5 ? 2 : 1;
  return Math.max(0, Math.min(1, ((v - src.rest) * src.s) / span));
}
/** Heuristik für Controller ohne Standard-Layout (häufig in TV-Browsern) */
export function guessMapping(g: Gamepad): PadMapping {
  const kind = padKind(g.id);
  const buttons: (Src | null)[] = [];
  for (let i = 0; i < 17; i++) buttons.push(i < g.buttons.length ? { k: 'b', i } : null);
  if (kind === 'stadia' && g.buttons.length >= 15 && g.buttons.length < 17) {
    // Rohes HID-Layout des Stadia-Controllers (Bluetooth): A B X Y L1 R1 L3 R3 ⋯ ☰ Stadia L2 R2 Assistant Capture
    const order = [0, 1, 2, 3, 4, 5, 11, 12, 8, 9, 6, 7, -1, -1, -1, -1, 10];
    order.forEach((src, i) => (buttons[i] = src >= 0 ? { k: 'b', i: src } : null));
  }
  // Steuerkreuz als Hat-Achse (Chromium meldet sie oft als letzte Achse mit Rasterwerten)
  if (g.axes.length >= 6 && !buttons[12]) {
    const hi = g.axes.length - 1;
    buttons[12] = { k: 'h', i: hi, v: -1 }; buttons[15] = { k: 'h', i: hi, v: -0.43 }; buttons[13] = { k: 'h', i: hi, v: 0.14 }; buttons[14] = { k: 'h', i: hi, v: 0.71 };
  }
  const axes = [{ i: 0, s: 1 as const }, { i: 1, s: 1 as const }, { i: 2, s: 1 as const }, { i: g.axes.length >= 6 ? 5 : 3, s: 1 as const }];
  if (kind === 'stadia' || g.axes.length < 6) axes[3] = { i: 3, s: 1 };
  return { buttons, axes };
}

export function prettyPadName(id: string) {
  const k = padKind(id);
  if (k === 'stadia') return 'Stadia Controller';
  if (k === 'xbox') return 'Xbox Controller';
  if (k === 'ps') return 'PlayStation Controller';
  return id.replace(/\(.*?\)/g, '').trim().slice(0, 40) || 'Gamepad';
}

/** Schritte des Einrichtungsassistenten für Controller ohne Standard-Layout */
export const WIZARD_STEPS: { label: string; target: { b?: number; ax?: number } }[] = [
  { label: 'Drücke A (unten)', target: { b: B.A } }, { label: 'Drücke B (rechts)', target: { b: B.B } },
  { label: 'Drücke X (links)', target: { b: B.X } }, { label: 'Drücke Y (oben)', target: { b: B.Y } },
  { label: 'Drücke L1', target: { b: B.LB } }, { label: 'Drücke R1', target: { b: B.RB } },
  { label: 'Ziehe L2', target: { b: B.LT } }, { label: 'Ziehe R2', target: { b: B.RT } },
  { label: 'Drücke ⋯ (Optionen)', target: { b: B.SEL } }, { label: 'Drücke ☰ (Menü)', target: { b: B.START } },
  { label: 'Drücke den linken Stick (L3)', target: { b: B.LS } }, { label: 'Drücke den rechten Stick (R3)', target: { b: B.RS } },
  { label: 'Steuerkreuz ▲', target: { b: B.UP } }, { label: 'Steuerkreuz ▼', target: { b: B.DOWN } },
  { label: 'Steuerkreuz ◀', target: { b: B.LEFT } }, { label: 'Steuerkreuz ▶', target: { b: B.RIGHT } },
  { label: 'Linken Stick nach RECHTS', target: { ax: 0 } }, { label: 'Linken Stick nach UNTEN', target: { ax: 1 } },
  { label: 'Rechten Stick nach RECHTS', target: { ax: 2 } }, { label: 'Rechten Stick nach UNTEN', target: { ax: 3 } },
];

/** Wartet auf eine eindeutige Änderung am Rohgerät gegenüber dem Ruhezustand */
export function detectChange(g: Gamepad, rest: number[], restB: boolean[]): Src | null {
  for (let i = 0; i < g.buttons.length; i++) if ((g.buttons[i].pressed || g.buttons[i].value > 0.6) && !restB[i]) return { k: 'b', i };
  for (let i = 0; i < g.axes.length; i++) {
    const v = g.axes[i], r = rest[i] ?? 0;
    if (Math.abs(v - r) > 0.55) {
      // Hat-Achse: Ruhewert außerhalb [-1,1] (z. B. 1.28) oder diskrete Rasterwerte
      if (Math.abs(r) > 1.05) return { k: 'h', i, v };
      return { k: 'a', i, s: v > r ? 1 : -1, rest: r };
    }
  }
  return null;
}
