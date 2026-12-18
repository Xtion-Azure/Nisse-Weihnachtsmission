// Minispiele im 10-Fuß-Stil, komplett mit dem Controller spielbar:
// Zeitpunkt-Spiel (Werkstatt, Werkbank), Geschenke verpacken, Rentiere füttern.
import type { UI } from './ui';
import { h, esc } from './ui';
import type { Input } from '../engine/input/input';
import type { Audio } from '../engine/audio/audio';
import { B } from '../engine/input/input';

type Ctx = { ui: UI; input: Input; audio: Audio };

function stage(ctx: Ctx, title: string, hint: string) {
  const el = h('div', 'mg'); const st = h('div', 'stage'); el.appendChild(st);
  st.innerHTML = `<h2>${esc(title)}</h2><div class="hint">${hint}</div>`;
  const body = h('div', ''); st.appendChild(body);
  const score = h('div', 'score'); st.appendChild(score);
  return { el, body, score };
}

/** Zeitpunkt-Spiel: Markierung pendelt, im grünen Bereich A drücken. Ergebnis 0..1 */
export function timingGame(ctx: Ctx, title: string, rounds = 4, speed = 1, label = 'Treffer'): Promise<number> {
  return new Promise((res) => {
    const { el, body, score } = stage(ctx, title, `Drücke ${ctx.ui.key(ctx.input.glyph('confirm'))}, wenn die goldene Markierung im grünen Bereich ist.`);
    const track = h('div', 'track'); const zone = h('div', 'zone'); const cur = h('div', 'cur'); track.append(zone, cur); body.appendChild(track);
    const info = h('div', 'note'); body.appendChild(info);
    let r = 0, hits = 0, x = 0, dir = 1, zx = 0.4, zw = 0.2, wait = 0;
    const next = () => { zw = Math.max(0.09, 0.22 - r * 0.03); zx = 0.1 + Math.random() * (0.8 - zw); zone.style.left = zx * 100 + '%'; zone.style.width = zw * 100 + '%'; };
    next();
    const draw = () => { cur.style.left = `calc(${x * 100}% - .4vh)`; score.textContent = `${label}: ${hits} / ${rounds}`; info.textContent = `Runde ${Math.min(rounds, r + 1)} von ${rounds}`; };
    ctx.ui.push({ el, keepGame: false, onBack: () => {}, onUpdate: (dt) => {
      if (wait > 0) { wait -= dt; if (wait <= 0) { if (r >= rounds) { ctx.ui.pop(); res(hits / rounds); return; } next(); } draw(); return; }
      x += dir * dt * (0.7 + r * 0.12) * speed; if (x > 1) { x = 1; dir = -1; } if (x < 0) { x = 0; dir = 1; }
      if (ctx.input.pressed('confirm') || ctx.input.pressed('interact')) {
        ctx.input.consume('confirm');
        const ok = x >= zx && x <= zx + zw; if (ok) { hits++; ctx.audio.chime(); ctx.input.rumble(0.2, 0.4, 80); } else ctx.audio.ui('error');
        zone.style.background = ok ? '#9fe0a8aa' : '#ff6b5b88'; setTimeout(() => (zone.style.background = ''), 400);
        r++; wait = 0.6;
      }
      draw();
    } });
  });
}

const PAPERS = [{ name: 'Rot mit Sternen', c: '#b01e1e', p: '★' }, { name: 'Grün kariert', c: '#2f6b4f', p: '▦' }, { name: 'Gold gepunktet', c: '#c89b2a', p: '•' }, { name: 'Blau mit Flocken', c: '#2f5f8a', p: '❄' }];
const KIDS = ['Mia', 'Jonas', 'Emil', 'Lotta', 'Ben', 'Ida', 'Finn', 'Nele'];

/** Geschenke verpacken: Papier nach Wunsch wählen, Falt-Folge drücken, Schleife binden */
export function wrappingGame(ctx: Ctx, count = 3): Promise<number> {
  return new Promise((res) => {
    const { el, body, score } = stage(ctx, 'Geschenke verpacken', 'Wähle das Papier, das sich das Kind gewünscht hat. Dann falten (Tastenfolge) und Schleife binden.');
    let gi = 0, pts = 0, phase: 'paper' | 'fold' | 'bow' = 'paper', wish = 0, sel = 0, seq: number[] = [], si = 0, timer = 0, bowX = 0, bowDir = 1;
    const names = ctx.input.buttonNames(); const btns = [B.A, B.B, B.X, B.Y]; const keyOf = ['Enter', 'Esc', 'E', 'R'];
    const glyphFor = (b: number) => (ctx.input.lastDevice === 'pad' ? names[b] : keyOf[btns.indexOf(b)]);
    const newGift = () => { wish = Math.floor(Math.random() * PAPERS.length); sel = 0; phase = 'paper'; draw(); };
    const draw = () => {
      score.textContent = `Geschenk ${Math.min(count, gi + 1)} von ${count} · Punkte: ${pts}`;
      if (phase === 'paper') {
        body.innerHTML = `<p style="font-size:2.4vh">${esc(KIDS[(gi * 3) % KIDS.length])} wünscht sich: <b style="color:var(--gold)">${esc(PAPERS[wish].name)}</b></p>`;
        const row = h('div', 'row');
        PAPERS.forEach((p, i) => { const c = h('div', 'btn card' + (i === sel ? ' focus' : ''), `<div style="width:11vh;height:11vh;border-radius:1vh;background:${p.c};display:flex;align-items:center;justify-content:center;font-size:5vh;color:#fff8">${p.p.repeat(1)}</div><div>${esc(p.name)}</div>`); row.appendChild(c); });
        body.appendChild(row);
        body.appendChild(h('div', 'note', `◀ ▶ wählen, ${esc(ctx.input.glyph('confirm'))} bestätigen`));
      } else if (phase === 'fold') {
        body.innerHTML = `<p style="font-size:2.4vh">Falten! Drücke die Tasten der Reihe nach (${Math.max(0, timer).toFixed(1)} s)</p>`;
        const s = h('div', 'seq'); seq.forEach((b, i) => s.appendChild(h('span', i < si ? 'ok' : i === si ? 'now' : '', esc(glyphFor(b))))); body.appendChild(s);
      } else {
        body.innerHTML = `<p style="font-size:2.4vh">Schleife binden: ${esc(ctx.input.glyph('confirm'))} im grünen Bereich!</p><div class="track"><div class="zone" style="left:42%;width:16%"></div><div class="cur" style="left:${bowX * 100}%"></div></div>`;
      }
    };
    const pressedBtn = (): number => {
      const p = ctx.input.pad; const prev = (pressedBtn as any).prev ?? [];
      const now = btns.map((b) => (p?.buttons[b] ?? 0) > 0.5 || ctx.input.keys.has(['Enter', 'Escape', 'KeyE', 'KeyR'][btns.indexOf(b)]));
      (pressedBtn as any).prev = now;
      for (let i = 0; i < 4; i++) if (now[i] && !prev[i]) return btns[i];
      return -1;
    };
    newGift();
    ctx.ui.push({ el, onBack: () => {}, onUpdate: (dt) => {
      const nav = ctx.input.nav(dt);
      if (phase === 'paper') {
        pressedBtn();
        if (nav === 'left') { sel = (sel + PAPERS.length - 1) % PAPERS.length; ctx.audio.ui('move'); draw(); }
        if (nav === 'right') { sel = (sel + 1) % PAPERS.length; ctx.audio.ui('move'); draw(); }
        if (ctx.input.pressed('confirm')) {
          ctx.input.consume('confirm');
          if (sel === wish) { pts += 2; ctx.audio.chime(); } else { ctx.audio.ui('error'); ctx.ui.toast('Das war nicht das gewünschte Papier …'); }
          phase = 'fold'; seq = Array.from({ length: 5 }, () => btns[Math.floor(Math.random() * 4)]); si = 0; timer = 6; (pressedBtn as any).prev = [true, true, true, true]; draw();
        }
      } else if (phase === 'fold') {
        timer -= dt; const b = pressedBtn();
        if (b >= 0) { if (b === seq[si]) { si++; ctx.audio.ui('move'); ctx.audio.rustle(undefined, 0.15); } else { timer -= 1; ctx.audio.ui('error'); ctx.input.rumble(0.3, 0.1, 80); } }
        if (si >= seq.length || timer <= 0) { pts += si >= seq.length ? 2 : 0; phase = 'bow'; bowX = 0; draw(); ctx.input.consume('confirm'); }
        else draw();
      } else {
        bowX += bowDir * dt * 0.9; if (bowX > 1) { bowX = 1; bowDir = -1; } if (bowX < 0) { bowX = 0; bowDir = 1; }
        if (ctx.input.pressed('confirm')) {
          ctx.input.consume('confirm');
          const ok = bowX > 0.42 && bowX < 0.58; if (ok) { pts += 2; ctx.audio.chime(); } else ctx.audio.ui('error');
          gi++; if (gi >= count) { ctx.ui.pop(); res(pts / (count * 6)); return; }
          newGift(); return;
        }
        draw();
      }
    } });
  });
}

const FOODS = [{ i: '🥕', n: 'Karotte' }, { i: '🍎', n: 'Apfel' }, { i: '🌾', n: 'Hafer' }, { i: '🍪', n: 'Lebkuchen' }];
const DEER = ['Komet', 'Funkel', 'Flocke', 'Zimt', 'Nordlicht', 'Tanne'];
/** Rentiere füttern: jedes Rentier zeigt, was es möchte – schnell das Richtige reichen */
export function reindeerGame(ctx: Ctx): Promise<number> {
  return new Promise((res) => {
    const { el, body, score } = stage(ctx, 'Rentiere füttern', 'Jedes Rentier zeigt, worauf es Hunger hat. Wähle schnell das passende Futter!');
    let i = 0, sel = 0, pts = 0, want = 0, t = 0;
    const next = () => { want = Math.floor(Math.random() * FOODS.length); t = 4.5; sel = 0; draw(); };
    const draw = () => {
      body.innerHTML = `<p style="font-size:2.6vh;text-align:center">🦌 <b>${esc(DEER[i])}</b> möchte: <span style="font-size:5vh">${FOODS[want].i}</span> <span class="note">(${Math.max(0, t).toFixed(1)} s)</span></p>`;
      const row = h('div', 'row'); FOODS.forEach((f, k) => row.appendChild(h('div', 'btn card' + (k === sel ? ' focus' : ''), `<div style="font-size:7vh">${f.i}</div><div>${esc(f.n)}</div>`))); body.appendChild(row);
      score.textContent = `Rentier ${i + 1} von ${DEER.length} · satt: ${pts}`;
    };
    next();
    ctx.ui.push({ el, onBack: () => {}, onUpdate: (dt) => {
      t -= dt; const nav = ctx.input.nav(dt);
      if (nav === 'left') { sel = (sel + 3) % 4; ctx.audio.ui('move'); } if (nav === 'right') { sel = (sel + 1) % 4; ctx.audio.ui('move'); }
      let done = false;
      if (ctx.input.pressed('confirm')) { ctx.input.consume('confirm'); if (sel === want) { pts++; ctx.audio.chime(); ctx.audio.bells(); } else ctx.audio.ui('error'); done = true; }
      if (t <= 0) { ctx.audio.ui('error'); done = true; }
      if (done) { i++; if (i >= DEER.length) { ctx.ui.pop(); res(pts / DEER.length); return; } next(); }
      else draw();
    } });
  });
}
