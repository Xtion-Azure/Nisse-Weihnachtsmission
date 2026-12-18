// 10-Fuß-Benutzeroberfläche für Fernseher: komplett per Steuerkreuz/Stick/Fernbedienung bedienbar.
// Fokussierbare Elemente tragen die Klasse "fx"; die Navigation wählt räumlich das nächste Element.
import type { Input } from '../engine/input/input';
import type { Audio } from '../engine/audio/audio';

export const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e;
}

export interface Screen {
  el: HTMLElement;
  onBack?: () => void;
  onUpdate?: (dt: number) => void;
  /** eigene Richtungsbehandlung; true = verbraucht */
  onDir?: (d: 'up' | 'down' | 'left' | 'right') => boolean;
  focus?: HTMLElement | null;
  keepGame?: boolean;
}

export class UI {
  root: HTMLElement;
  hud: HTMLElement;
  stack: Screen[] = [];
  private toastBox: HTMLElement;
  private subBox: HTMLElement;
  private fadeEl: HTMLElement;
  prompt: HTMLElement;
  constructor(public input: Input, public audio: Audio) {
    this.root = document.getElementById('ui')!;
    this.hud = h('div', 'hud hidden'); this.root.appendChild(this.hud);
    this.prompt = h('div', 'prompt hidden'); this.root.appendChild(this.prompt);
    this.subBox = h('div', 'subs'); this.root.appendChild(this.subBox);
    this.toastBox = h('div', 'toasts'); this.root.appendChild(this.toastBox);
    this.fadeEl = h('div', 'fade'); this.root.appendChild(this.fadeEl);
    this.root.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('.fx') as HTMLElement | null;
      if (t && this.top && this.top.el.contains(t)) { this.setFocus(t); }
    });
  }
  get top() { return this.stack[this.stack.length - 1]; }
  get open() { return this.stack.length > 0; }

  push(s: Screen) {
    s.el.classList.add('screen');
    this.root.appendChild(s.el);
    this.stack.push(s);
    requestAnimationFrame(() => s.el.classList.add('in'));
    const f = s.focus ?? (s.el.querySelector('.fx.default') as HTMLElement) ?? (s.el.querySelector('.fx') as HTMLElement);
    if (f) this.setFocus(f, false);
    this.input.textInputActive = false;
    return s;
  }
  pop() {
    const s = this.stack.pop();
    if (s) { s.el.remove(); }
    const t = this.top; if (t) { const f = t.focus && t.el.contains(t.focus) ? t.focus : t.el.querySelector('.fx') as HTMLElement; if (f) this.setFocus(f, false); }
  }
  clear() { while (this.stack.length) this.pop(); }
  replace(s: Screen) { this.pop(); this.push(s); }

  setFocus(el: HTMLElement, sound = true) {
    const t = this.top; if (!t) return;
    t.el.querySelectorAll('.fx.focus').forEach((x) => x.classList.remove('focus'));
    el.classList.add('focus'); t.focus = el;
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (sound) this.audio.ui('move');
  }

  update(dt: number) {
    const t = this.top; if (!t) return;
    t.onUpdate?.(dt);
    if (this.top !== t) return;
    const d = this.input.nav(dt);
    if (d) {
      if (t.onDir?.(d)) return;
      const f = t.focus;
      if (f && f.dataset.range !== undefined && (d === 'left' || d === 'right')) { this.stepRange(f, d === 'left' ? -1 : 1); return; }
      this.move(d);
    }
    if (this.input.pressed('confirm')) {
      const f = t.focus;
      if (f && !f.classList.contains('disabled')) { this.input.consume('confirm'); this.audio.ui('ok'); f.click(); }
      else if (f) this.audio.ui('error');
    } else if (this.input.pressed('back') || this.input.pressed('pause')) {
      this.input.consume('back'); this.input.consume('pause');
      if (t.onBack) { this.audio.ui('back'); t.onBack(); }
    }
  }
  private stepRange(f: HTMLElement, dir: number) {
    const min = +f.dataset.min!, max = +f.dataset.max!, st = +f.dataset.step!;
    const v = Math.max(min, Math.min(max, +(f.dataset.value ?? 0) + dir * st));
    f.dataset.value = String(+v.toFixed(3)); this.audio.ui('move');
    f.dispatchEvent(new CustomEvent('change', { detail: v }));
  }
  private move(d: 'up' | 'down' | 'left' | 'right') {
    const t = this.top!; const cur = t.focus;
    const all = Array.from(t.el.querySelectorAll('.fx')) as HTMLElement[];
    const vis = all.filter((e) => e.offsetParent !== null);
    if (!cur) { if (vis[0]) this.setFocus(vis[0]); return; }
    const a = cur.getBoundingClientRect(); const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null, bs = Infinity;
    for (const e of vis) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(); const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main = 0, side = 0;
      if (d === 'up') { main = -dy; side = Math.abs(dx); } if (d === 'down') { main = dy; side = Math.abs(dx); }
      if (d === 'left') { main = -dx; side = Math.abs(dy); } if (d === 'right') { main = dx; side = Math.abs(dy); }
      if (main <= 4) continue;
      const score = main + side * 2.2;
      if (score < bs) { bs = score; best = e; }
    }
    if (best) this.setFocus(best);
  }

  // --------------------------------------------------------- Bausteine
  button(label: string, onClick: () => void, cls = '') { const b = h('button', 'fx btn ' + cls, label); b.addEventListener('click', onClick); return b; }
  range(label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, onChange: (v: number) => void) {
    const r = h('div', 'fx range');
    r.dataset.range = ''; r.dataset.min = String(min); r.dataset.max = String(max); r.dataset.step = String(step); r.dataset.value = String(value);
    const draw = () => { const v = +r.dataset.value!; r.innerHTML = `<span>${esc(label)}</span><b>◀ ${esc(fmt(v))} ▶</b><i style="width:${((v - min) / (max - min)) * 100}%"></i>`; };
    draw();
    r.addEventListener('change', (e: any) => { onChange(e.detail); draw(); });
    r.addEventListener('click', () => { const v = +r.dataset.value!; const n = v + step > max ? min : v + step; r.dataset.value = String(+n.toFixed(3)); r.dispatchEvent(new CustomEvent('change', { detail: n })); });
    return r;
  }
  toggle(label: string, value: boolean, onChange: (v: boolean) => void) {
    const b = h('button', 'fx btn toggle');
    const draw = () => (b.innerHTML = `<span>${esc(label)}</span><b>${value ? 'An' : 'Aus'}</b>`);
    draw(); b.addEventListener('click', () => { value = !value; onChange(value); draw(); });
    return b;
  }
  choice<T extends string>(label: string, opts: [T, string][], value: T, onChange: (v: T) => void) {
    const b = h('button', 'fx btn toggle');
    let i = Math.max(0, opts.findIndex((o) => o[0] === value));
    const draw = () => (b.innerHTML = `<span>${esc(label)}</span><b>◀ ${esc(opts[i][1])} ▶</b>`);
    draw();
    const set = (d: number) => { i = (i + d + opts.length) % opts.length; onChange(opts[i][0]); draw(); };
    b.addEventListener('click', () => set(1));
    (b as any).dirHandler = set;
    b.dataset.choice = '';
    return b;
  }

  /** Bildschirm mit Titel, Inhalt und Zurück */
  panel(title: string, sub = '', cls = '') {
    const el = h('div', 'panel ' + cls);
    el.innerHTML = `<header><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</header>`;
    const body = h('div', 'body'); el.appendChild(body);
    return { el, body };
  }
  /** Menü-Screen; Pfeiltasten links/rechts auf Auswahlfeldern ändern Werte */
  pushPanel(el: HTMLElement, onBack?: () => void, extra: Partial<Screen> = {}) {
    const wrap = h('div', 'modal'); wrap.appendChild(el);
    const scr: Screen = {
      el: wrap, onBack: onBack ?? (() => this.pop()),
      onDir: (d) => {
        const f = scr.focus as any;
        if (f?.dirHandler && (d === 'left' || d === 'right')) { f.dirHandler(d === 'left' ? -1 : 1); this.audio.ui('move'); return true; }
        return false;
      }, ...extra,
    };
    return this.push(scr);
  }

  // --------------------------------------------------------- Dialoge
  dialog(lines: { who: string; text: string; portrait?: string }[]): Promise<void> {
    return new Promise((res) => {
      let i = 0;
      const el = h('div', 'dialog');
      const draw = () => { const l = lines[i]; el.innerHTML = `<div class="who">${esc(l.who)}</div><div class="txt">${esc(l.text)}</div><div class="more">${esc(this.input.glyph('confirm'))} weiter</div>`; };
      draw();
      const next = () => { i++; if (i >= lines.length) { this.pop(); res(); } else { draw(); this.audio.ui('move'); } };
      el.addEventListener('click', next);
      this.push({ el, keepGame: true, onUpdate: () => { if (this.input.pressed('confirm') || this.input.pressed('interact')) { this.input.consume('confirm'); next(); } } });
    });
  }
  confirm(text: string, yes = 'Ja', no = 'Nein'): Promise<boolean> {
    return new Promise((res) => {
      const { el, body } = this.panel(text, '', 'small');
      const done = (v: boolean) => { this.pop(); res(v); };
      body.append(this.button(yes, () => done(true), 'default'), this.button(no, () => done(false)));
      this.pushPanel(el, () => done(false));
    });
  }
  /** Bildschirmtastatur für Namenseingabe ohne physische Tastatur */
  osk(title: string, value: string, max = 14): Promise<string | null> {
    return new Promise((res) => {
      const { el, body } = this.panel(title, 'Mit dem Steuerkreuz wählen, A drücken. Tastatur funktioniert auch.', 'osk');
      const out = h('div', 'oskval'); body.appendChild(out);
      let v = value;
      const draw = () => (out.textContent = v + '▏');
      draw();
      const rows = ['QWERTZUIOPÜ', 'ASDFGHJKLÖÄ', 'YXCVBNM-ß.', ''];
      let caps = false;
      const grid = h('div', 'oskgrid'); body.appendChild(grid);
      const keys: HTMLElement[] = [];
      const build = () => {
        grid.innerHTML = '';
        rows.forEach((r) => {
          const row = h('div', 'oskrow');
          for (const ch of r) { const c = caps || v.length === 0 ? ch : ch.toLowerCase(); const b = this.button(c, () => { if (v.length < max) v += c; draw(); if (caps) { caps = false; } }); keys.push(b); row.appendChild(b); }
          grid.appendChild(row);
        });
        const row = h('div', 'oskrow');
        row.append(this.button('⇧', () => { caps = !caps; build(); }), this.button('Leerzeichen', () => { if (v.length < max) v += ' '; draw(); }, 'wide'), this.button('⌫', () => { v = v.slice(0, -1); draw(); }), this.button('Fertig', () => finish(v.trim() || value), 'ok'));
        grid.appendChild(row);
      };
      build();
      const finish = (r: string | null) => { removeEventListener('keydown', kd, true); this.input.textInputActive = false; this.pop(); res(r); };
      const kd = (e: KeyboardEvent) => {
        if (e.key.length === 1 && /[\p{L}\d \-.]/u.test(e.key)) { if (v.length < max) v += e.key; draw(); e.stopPropagation(); }
        else if (e.key === 'Backspace') { v = v.slice(0, -1); draw(); e.stopPropagation(); e.preventDefault(); }
      };
      addEventListener('keydown', kd, true);
      this.pushPanel(el, () => finish(null));
      this.input.textInputActive = true;
    });
  }

  toast(text: string, kind = '') {
    const t = h('div', 'toast ' + kind, esc(text)); this.toastBox.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3800);
  }
  subtitle(who: string, text: string, sec = 3.5) {
    const s = h('div', 'sub', `${who ? `<b>${esc(who)}:</b> ` : ''}${esc(text)}`); this.subBox.appendChild(s);
    setTimeout(() => s.classList.add('out'), sec * 1000); setTimeout(() => s.remove(), sec * 1000 + 600);
  }
  clearSubs() { this.subBox.innerHTML = ''; }
  fade(to: 0 | 1, sec = 0.6): Promise<void> {
    this.fadeEl.style.transition = `opacity ${sec}s`;
    this.fadeEl.style.opacity = String(to);
    return new Promise((r) => setTimeout(r, sec * 1000 + 30));
  }
  setPrompt(html: string | null) {
    if (!html) { this.prompt.classList.add('hidden'); return; }
    if (this.prompt.innerHTML !== html) this.prompt.innerHTML = html;
    this.prompt.classList.remove('hidden');
  }
  key(label: string) { return `<kbd>${esc(label)}</kbd>`; }
}
