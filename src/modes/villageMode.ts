// Weihnachtsdorf als Knotenpunkt: Kamerafahrten zu den Orten, Gespräche mit dem Weihnachtsmann,
// Minispiele, Verbesserungen kaufen, Wunschzettel lesen – und der Abflug.
import * as THREE from 'three';
import type { Game } from '../main';
import type { OutdoorWorld } from '../world/outdoor';
import { V3 } from '../world/outdoorCommon';
import { esc, h } from '../ui/ui';
import { timingGame, wrappingGame, reindeerGame } from '../ui/minigames';
import { UPGRADES, MAT_LABEL } from '../missions/data';
import { WISH_SPOTS } from './flightMode';

export type HubKind = 'intro' | 'emergency' | 'finale' | 'side' | 'free';
interface Shot { pos: THREE.Vector3; look: THREE.Vector3 }

const WISH_TEXTS = [
  'Ich wünsche mir, dass Oma Weihnachten bei uns ist.', 'Einen Schlitten, der ganz schnell fährt!', 'Dass mein Hund wieder gesund wird.', 'Ein Buch über Sterne.',
  'Dass Papa nicht mehr so viel arbeiten muss.', 'Schnee bis zum Fenster!', 'Einen Malkasten mit 100 Farben.', 'Dass alle Kinder ein Geschenk bekommen.',
  'Eine Eisenbahn, die um den Baum fährt.', 'Dass meine Freundin wieder neben mir sitzt.', 'Ein Teddy für meine kleine Schwester.', 'Frieden auf der ganzen Welt.',
];

export class VillageMode {
  cam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 4000);
  shot: Shot; private cur: Shot;
  private t = 0;
  active = false;
  done = new Set<string>();
  constructor(public g: Game, public world: OutdoorWorld) {
    const s = world.village.spots;
    this.shot = this.shotFor(s.tree, 46, 14, 0.4); this.cur = { pos: this.shot.pos.clone(), look: this.shot.look.clone() };
  }
  private shotFor(p: THREE.Vector3, dist: number, hgt: number, ang: number, lookY = 3): Shot {
    return { pos: p.clone().add(V3(Math.sin(ang) * dist, hgt, Math.cos(ang) * dist)), look: p.clone().add(V3(0, lookY, 0)) };
  }
  update(dt: number) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 1.6);
    this.cur.pos.lerp(this.shot.pos, k); this.cur.look.lerp(this.shot.look, k);
    this.cam.position.copy(this.cur.pos).add(V3(Math.sin(this.t * 0.2) * 1.5, Math.sin(this.t * 0.3) * 0.5, 0)); this.cam.lookAt(this.cur.look);
    this.world.update(dt, this.t, this.cam);
    const fwd = new THREE.Vector3(); this.cam.getWorldDirection(fwd); this.g.audio.setListener(this.cam.position, fwd, 1);
  }
  render(dt: number) { this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix(); this.g.R.render(this.world.scene, this.cam, dt); }

  /** öffnet das Dorfmenü; löst auf, wenn abgeflogen werden soll */
  open(kind: HubKind): Promise<'depart' | 'menu' | 'training' | 'freeflight'> {
    const g = this.g; const S = this.world.village.spots; const N = g.save.names.nisse;
    this.active = true; this.done.clear();
    g.audio.unitScale = 1; g.audio.setMood('village');
    const shots: Record<string, Shot> = {
      santa: this.shotFor(S.santa, 12, 3, 0.5, 1.5), workshop: this.shotFor(S.workshop, 22, 6, -1.0), wrapping: this.shotFor(S.wrapping, 22, 6, -1.3),
      stable: this.shotFor(S.stable.clone().add(V3(-25, 0, 0)), 26, 9, 0.9), shop: this.shotFor(S.hangar, 30, 8, 0.2), post: this.shotFor(S.post, 18, 5, Math.PI + 0.4), depart: this.shotFor(S.pad, 30, 10, 0.3), tree: this.shotFor(S.tree, 48, 16, 0.4, 10),
    };
    this.shot = shots.tree;
    return new Promise((res) => {
      const { el, body } = g.ui.panel('Weihnachtsdorf', kind === 'finale' ? 'Heiligabend! Alles muss heute fertig werden.' : kind === 'emergency' ? 'Notfall in der Werkstatt!' : 'Das Herz der Weihnachtsmagie', 'hubpanel');
      const wrap = h('div', 'hub'); wrap.appendChild(el);
      const stars = h('div', 'note'); el.insertBefore(stars, body);
      const drawStars = () => (stars.innerHTML = `Sterne: <b style="color:var(--gold)">★ ${g.save.stars}</b> · Material: ${Object.entries(g.save.materials).map(([k, v]) => `${esc(MAT_LABEL[k] ?? k)} ${v}`).join(', ')}`);
      drawStars();
      const finish = (r: 'depart' | 'menu' | 'training' | 'freeflight') => { this.active = false; g.ui.pop(); res(r); };
      const required = kind === 'finale' ? ['wrapping', 'stable'] : kind === 'emergency' ? ['workshop'] : kind === 'intro' ? ['santa'] : [];
      const items: { id: string; label: () => string; act: () => Promise<void> | void }[] = [
        { id: 'santa', label: () => 'Mit dem Weihnachtsmann sprechen' + mark('santa'), act: () => this.talk(kind) },
        { id: 'workshop', label: () => (kind === 'emergency' ? 'Materialpaket in der Spielzeugwerkstatt holen' : 'Spielzeugwerkstatt (Minispiel)') + mark('workshop'), act: async () => {
          const sc = await timingGame(g, kind === 'emergency' ? 'Materialpaket schnüren' : 'Spielzeug bauen', 4, 1);
          const st = Math.round(sc * 3); g.save.stars += st; g.save.stats.toys += Math.round(sc * 4);
          const mats = Object.keys(MAT_LABEL); for (let i = 0; i < 2 + Math.round(sc * 2); i++) { const m = mats[Math.floor(Math.random() * mats.length)]; g.save.materials[m] = (g.save.materials[m] ?? 0) + 1; }
          g.ui.toast(`Gut gemacht! +${st} ★ und neues Bastelmaterial.`); } },
        { id: 'wrapping', label: () => 'Geschenke verpacken' + mark('wrapping'), act: async () => {
          const sc = await wrappingGame(g, 3); g.save.stats.wrapped += 3; const st = Math.round(sc * 3); g.save.stars += st;
          g.ui.toast(`${Math.round(sc * 100)} % perfekt verpackt! +${st} ★`); if (g.save.stats.wrapped >= 12) g.unlock('wrap'); } },
        { id: 'stable', label: () => 'Rentiere füttern' + mark('stable'), act: async () => { const sc = await reindeerGame(g); const st = Math.round(sc * 2); g.save.stars += st; g.ui.toast(`Die Rentiere sind satt und zufrieden! +${st} ★`); } },
        { id: 'shop', label: () => 'Papierflieger verbessern', act: () => this.shop() },
        { id: 'post', label: () => `Wichtelpost: Wunschzettel (${g.save.wishes.length}/${WISH_SPOTS.length})`, act: () => this.post() },
      ];
      const mark = (id: string) => (required.includes(id) ? (this.done.has(id) ? ' ✔' : ' ❗') : '');
      const primary = kind === 'intro' ? 'Flugtraining starten' : kind === 'finale' ? 'Mit dem Weihnachtsmann losfliegen!' : kind === 'free' ? 'Freier Flug' : 'Zurück zur Familie fliegen';
      const build = () => {
        body.innerHTML = '';
        for (const it of items) {
          const b = g.ui.button(it.label(), async () => { this.shot = shots[it.id]; await it.act(); this.done.add(it.id); drawStars(); build(); g.persist(); });
          b.addEventListener('focus', () => {}); (b as any).shot = it.id; body.appendChild(b);
        }
        const p = g.ui.button(primary, () => {
          const missing = required.filter((r) => !this.done.has(r));
          if (missing.length) { g.ui.toast('Zuerst: ' + missing.map((m) => items.find((i) => i.id === m)!.label().replace(/ [❗✔]$/, '')).join(', ')); return; }
          this.shot = shots.depart; finish(kind === 'intro' ? 'training' : kind === 'free' ? 'freeflight' : 'depart');
        }, 'default'); (p as any).shot = 'depart'; body.appendChild(p);
        if (kind === 'free' || kind === 'side') body.appendChild(g.ui.button(kind === 'free' ? 'Zurück zum Hauptmenü' : 'Spiel speichern', () => { if (kind === 'free') finish('menu'); else { g.persist(); g.ui.toast('Gespeichert.'); } }));
      };
      build();
      g.ui.push({ el: wrap, keepGame: true, onBack: () => { if (kind === 'free') finish('menu'); }, onUpdate: () => { const f = g.ui.top?.focus as any; if (f?.shot && shots[f.shot]) this.shot = shots[f.shot]; } });
    });
  }

  private async talk(kind: HubKind) {
    const g = this.g; const N = g.save.names.nisse; const fam = g.save.names;
    const W = 'Weihnachtsmann';
    const lines: Record<HubKind, { who: string; text: string }[]> = {
      intro: [
        { who: W, text: `Ho ho ho! Da bist du ja, ${N}. Ich habe einen ganz besonderen Auftrag für dich.` },
        { who: W, text: `In der Stadt wohnt eine Familie: ${fam.mama}, ${fam.papa}, ${fam.tochter} und ${fam.sohn}. Sie brauchen dieses Jahr ein bisschen extra Weihnachtszauber.` },
        { who: W, text: 'Du ziehst bei ihnen ein und sorgst jeden Abend im Advent für eine kleine, liebevolle Überraschung.' },
        { who: W, text: 'Aber denk daran: Niemand darf dich sehen! Wenn doch – benutze deinen Wichtelnebel.' },
        { who: W, text: 'Hier ist deine Ausrüstung: eine Taschenlampe, ein Beutel Wichtelnebel und dein eigener Papierflieger.' },
        { who: W, text: 'Bevor du losfliegst, zeig mir im Flugtraining, was du kannst. Fliege durch alle goldenen Ringe und lande auf der Bahn!' },
      ],
      emergency: [
        { who: W, text: `${N}! Gut, dass du da bist. Der Familie fehlen Geschenke – ein Paket ist im Schneesturm verloren gegangen.` },
        { who: W, text: 'Hol dir in der Spielzeugwerkstatt ein Materialpaket und bring es unter den Weihnachtsbaum der Familie.' },
      ],
      finale: [
        { who: W, text: 'Heute ist Heiligabend! Hilf uns beim Verpacken und füttere die Rentiere – dann fliegen wir gemeinsam.' },
        { who: W, text: 'Du fliegst neben meinem Schlitten. Bring an jedem Haus das Geschenk, das sich das Kind wünscht – und lass dich nicht sehen!' },
        { who: W, text: 'Unser letzter Halt ist deine Familie. Leg dort die Geschenke an die magischen Übergabepunkte.' },
      ],
      side: [{ who: W, text: `Schön, dich zu sehen, ${N}! Ruh dich aus, bastle, verbessere deinen Flieger – aber vergiss die Familie nicht.` }],
      free: [{ who: W, text: `Weihnachten ist vorbei, ${N} – aber die Magie bleibt. Flieg, wohin du willst!` }],
    };
    const prev = this.shot; await g.ui.dialog(lines[kind]); this.shot = prev;
  }
  private shop() {
    const g = this.g;
    return new Promise<void>((res) => {
      const { el, body } = g.ui.panel('Papierflieger-Werkstatt', `Verbesserungen kosten Sterne. Du hast ★ ${g.save.stars}.`);
      const draw = () => {
        body.innerHTML = '';
        (el.querySelector('header p') as HTMLElement).textContent = `Verbesserungen kosten Sterne. Du hast ★ ${g.save.stars}.`;
        for (const u of UPGRADES) {
          const owned = g.save.upgrades.includes(u.id); const isDesign = u.id.startsWith('design_');
          const active = isDesign && g.save.planeDesign === u.id;
          const b = g.ui.button(`${esc(u.label)} <span class="note">${esc(u.desc)}</span>`, () => {
            if (owned) { if (isDesign) { g.save.planeDesign = active ? 'weiss' : u.id; g.audio.chime(); draw(); } return; }
            if (g.save.stars < u.cost) { g.audio.ui('error'); g.ui.toast('Nicht genug Sterne. Spiele Streiche oder Minispiele!'); return; }
            g.save.stars -= u.cost; g.save.upgrades.push(u.id); if (isDesign) g.save.planeDesign = u.id; g.audio.stinger('success'); g.persist(); draw();
          });
          b.insertAdjacentHTML('beforeend', `<b>${owned ? (isDesign ? (active ? 'Aktiv' : 'Auswählen') : 'Gekauft') : '★ ' + u.cost}</b>`);
          body.appendChild(b);
        }
        body.appendChild(g.ui.button('Zurück', () => { g.ui.pop(); res(); }));
      };
      draw(); g.ui.pushPanel(el, () => { g.ui.pop(); res(); });
    });
  }
  private post() {
    const g = this.g;
    return new Promise<void>((res) => {
      const { el, body } = g.ui.panel('Wichtelpost', 'Wunschzettel, die du auf deinen Flügen gefunden hast. Sie liegen verstreut über der Winterlandschaft.');
      const list = h('div', 'inv');
      WISH_SPOTS.forEach((_, i) => list.appendChild(h('div', '', g.save.wishes.includes('w' + i) ? `✉ <b>Wunsch ${i + 1}</b><br><span class="note">${esc(WISH_TEXTS[i])}</span>` : `<span class="note">✉ Wunsch ${i + 1}: noch nicht gefunden</span>`)));
      body.appendChild(list);
      body.appendChild(g.ui.button('Zurück', () => { g.ui.pop(); res(); }));
      g.ui.pushPanel(el, () => { g.ui.pop(); res(); });
    });
  }
}
