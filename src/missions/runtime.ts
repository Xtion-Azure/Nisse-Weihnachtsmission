// Laufzeitzustand einer Mission: wertet Ziele anhand der tatsächlichen Lage der Gegenstände aus.
import * as THREE from 'three';
import type { MissionDef, Obj } from './data';
import type { Prop } from '../world/familyHouse/props';
import type { House } from '../world/familyHouse/house';

export interface Anchor { id: string; pos: THREE.Vector3; rotY: number; tags: string[]; obj: number; bonus: boolean; prop: Prop | null; marker?: THREE.Object3D; active: boolean }
export interface ActionPt { key: string; pos: THREE.Vector3; obj: Obj & { kind: 'action' }; objIndex: number; bonus: boolean; done: boolean; marker?: THREE.Object3D }

const GATE_EFFECTS = ['door', 'mailbox', 'letter', 'removeDoor', 'find'];
export function isGate(o: Obj) { return o.kind === 'flight' || (o.kind === 'action' && GATE_EFFECTS.includes(o.effect)); }

export class MissionRun {
  prog: number[]; bonusProg: number[];
  sticky: boolean[];                 // einmal erledigt bleibt erledigt (Aktionen, Flüge, Herstellen)
  crafted: Record<string, number> = {};
  flights = 0;
  caught = 0; fogUsed = 0;
  spawnedAfterFlight = false;
  elapsed = 0;
  started = false;
  constructor(public def: MissionDef, public index: number, public diffIdx: number) {
    this.prog = def.objectives.map(() => 0);
    this.bonusProg = (def.bonus ?? []).map(() => 0);
    this.sticky = def.objectives.map(() => false);
  }
  need(o: Obj) {
    if (o.kind === 'stack') return o.levels[this.diffIdx];
    if (o.kind === 'flight') return 1;
    return o.count;
  }
  done(i: number) { return this.sticky[i] || this.prog[i] >= this.need(this.def.objectives[i]); }
  /** aktive Ziele: alle offenen bis zum nächsten "Tor" (Flug, Türbau …); ein Tor öffnet sich erst, wenn alles davor erledigt ist */
  active(): number[] {
    const objs = this.def.objectives; const out: number[] = [];
    for (let k = 0; k < objs.length; k++) {
      if (isGate(objs[k])) {
        if (this.done(k)) continue;
        let prev = true; for (let j = 0; j < k; j++) if (!this.done(j)) prev = false;
        if (prev) out.push(k);
        break;
      }
      if (!this.sticky[k]) out.push(k);
    }
    return out;
  }
  allDone() { return this.def.objectives.every((_, i) => this.done(i)); }
  /** nächstes offenes Flugziel (für die Katzenklappe) */
  pendingFlight(): (Obj & { kind: 'flight' }) | null {
    const a = this.active(); for (const i of a) { const o = this.def.objectives[i]; if (o.kind === 'flight' && !this.done(i)) return o; } return null;
  }
  completeFlight(to: 'village' | 'house') {
    const i = this.def.objectives.findIndex((o, k) => o.kind === 'flight' && o.to === to && !this.done(k));
    if (i >= 0) { this.sticky[i] = true; this.prog[i] = 1; }
  }

  evaluate(props: Prop[], anchors: Anchor[], actions: ActionPt[], house: House) {
    const ev = (o: Obj, i: number, bonus: boolean): number => {
      switch (o.kind) {
        case 'zone': {
          const z = house.zones.get(o.zone); if (!z) return 0;
          const box = z.box.clone().expandByScalar(0.4);
          return props.filter((p) => !p.carried && o.tags.some((t) => p.def.tags.includes(t)) && box.containsPoint(p.mesh.position) && p.body.velocity.length() < 1.5).length;
        }
        case 'snap': return anchors.filter((a) => o.anchors.includes(a.id) && a.prop && o.tags.some((t) => a.prop!.def.tags.includes(t))).length;
        case 'stack': {
          const z = house.zones.get(o.zone); if (!z) return 0;
          let top = -Infinity;
          for (const p of props) if (!p.carried && o.tags.some((t) => p.def.tags.includes(t)) && z.box.containsPoint(p.mesh.position) && p.body.velocity.length() < 0.6) top = Math.max(top, p.mesh.position.y);
          if (top === -Infinity) return 0;
          // Ebenen über dem Boden des Bereichs (ein Becher ist 0,9 hoch)
          return Math.round((top - z.box.min.y) / 0.88) + 1;
        }
        case 'action': return actions.filter((a) => a.objIndex === i && a.bonus === bonus && a.done).length;
        case 'craft': return this.crafted[o.recipe] ?? 0;
        case 'flight': return this.sticky[i] ? 1 : 0;
      }
    };
    this.def.objectives.forEach((o, i) => {
      if (this.sticky[i]) return;
      this.prog[i] = ev(o, i, false);
      if ((o.kind === 'action' || o.kind === 'craft') && this.prog[i] >= this.need(o)) this.sticky[i] = true;
    });
    // erledigte Tore frieren alles davor ein (z. B. verbrauchtes Baumaterial nach dem Türbau)
    this.def.objectives.forEach((o, i) => { if (isGate(o) && this.sticky[i]) for (let j = 0; j < i; j++) if (!this.sticky[j]) { this.sticky[j] = true; this.prog[j] = Math.max(this.prog[j], this.need(this.def.objectives[j])); } });
    (this.def.bonus ?? []).forEach((o, i) => (this.bonusProg[i] = ev(o, i, true)));
  }
  bonusDone() { return (this.def.bonus ?? []).every((o, i) => this.bonusProg[i] >= this.need(o)); }
  stars() {
    let s = 1;
    if (!this.def.bonus?.length || this.bonusDone()) s++;
    if (this.caught === 0) s++;
    return s;
  }
}
