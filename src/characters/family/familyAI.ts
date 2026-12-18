// NPC-KI der Familie: hierarchischer Zustandsautomat (Schlafen → Aufwachen → Lauschen → Nachsehen →
// Raum betreten → Beobachten → Untersuchen → Beruhigen → Zurück ins Bett), Wegpunktgraph mit A*,
// Geräuschwahrnehmung mit Dämpfung über Entfernung und Stockwerke, Sichtkegel mit Sichtlinienprüfung,
// eigenständige nächtliche Ausflüge und Erinnerung an vergangene Nächte.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { HumanModel, MemberId } from './humanModel';
import type { House, Bed } from '../../world/familyHouse/house';
import type { Physics } from '../../engine/physics/physics';
import { G_HUMAN, G_DYNAMIC, G_PLAYER } from '../../engine/physics/physics';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { plaid, knit, pbr } from '../../engine/rendering/textures';

export type FState = 'sleep' | 'waking' | 'listen' | 'getup' | 'investigate' | 'observe' | 'inspect' | 'calm' | 'return' | 'getin' | 'trip' | 'tripWait' | 'caught' | 'scripted';

interface Persona { hearing: number; depth: number; vision: number; curiosity: number; lamp: number; trip: number; tripTo: string; snore: boolean; surprised: number }
const PERSONA: Record<MemberId, Persona> = {
  mama: { hearing: 1.1, depth: 1.0, vision: 1.25, curiosity: 0.7, lamp: 0.5, trip: 0, tripTo: '', snore: false, surprised: 1 },
  papa: { hearing: 0.8, depth: 1.3, vision: 1.0, curiosity: 0.4, lamp: 0.85, trip: 0.3, tripTo: 'k_counter', snore: true, surprised: 1 },
  tochter: { hearing: 1.0, depth: 0.95, vision: 1.05, curiosity: 1.0, lamp: 0.3, trip: 0.05, tripTo: 'bath_in', snore: false, surprised: 1 },
  sohn: { hearing: 1.35, depth: 0.7, vision: 0.85, curiosity: 0.5, lamp: 0.2, trip: 0.22, tripTo: 'bath_in', snore: true, surprised: 1.8 },
};
const LINES: Record<string, Record<MemberId, string[]>> = {
  wake: { mama: ['Hm? Was war das?', 'Hat da was geklappert?'], papa: ['Hrmpf … wer poltert da?', 'Hm? Schon Morgen?'], tochter: ['Nisse? Bist du das?', 'Da war doch was!'], sohn: ['Mama? … Da war was!', 'W-wer ist da?'] },
  go: { mama: ['Ich schau mal kurz nach.'], papa: ['Na gut, ich seh nach …'], tochter: ['Ich muss nachsehen!'], sohn: ['Ich bin mutig. Ich geh nachsehen.'] },
  look: { mama: ['Hallo? Ist da jemand?'], papa: ['Hallo-o?'], tochter: ['Nisse? Ich verrat auch nichts …'], sohn: ['Ich seh dich nicht … glaub ich.'] },
  inspect: { mama: ['Das stand vorhin noch nicht hier …'], papa: ['Na sowas. Komisch.'], tochter: ['Oh! Das war bestimmt der Wichtel!'], sohn: ['Woah! Hat sich das bewegt?'] },
  calm: { mama: ['Nur der Wind. Zurück ins Bett.'], papa: ['Bestimmt die Katze von nebenan.'], tochter: ['Gute Nacht, Nisse …'], sohn: ['Ich hatte gar keine Angst …'] },
  trip: { mama: [''], papa: ['Ein Glas Wasser … und vielleicht ein Plätzchen.'], tochter: ['Ich hab Durst …'], sohn: ['Muss mal …'] },
  spot: { mama: ['Da! Da hat sich was bewegt!'], papa: ['He! Was war das Rotes?'], tochter: ['Ich hab dich gesehen, Nisse!'], sohn: ['AAH! Ein Zwerg! … oder?'] },
};
export interface AIEnv {
  difficulty: { wake: number; vision: number; trip: number };
  player: () => { pos: THREE.Vector3; vis: number; hidden: boolean } | null;
  suspicious: () => THREE.Vector3[];
  say: (who: MemberId, text: string) => void;
  caught: (m: Member) => void;
  audio: any;
}

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Member {
  model: HumanModel;
  state: FState = 'sleep';
  t = 0;
  arousal = 0;
  pos = new THREE.Vector3();
  yaw = 0;
  path: THREE.Vector3[] = [];
  pi = 0;
  target = new THREE.Vector3();
  see = 0;
  persona: Persona;
  bed: Bed;
  body: CANNON.Body;
  blanket: THREE.Mesh;
  lampsOn: string[] = [];
  snoreT = Math.random() * 4;
  noiseQ: { pos: THREE.Vector3; loud: number } | null = null;
  heardThisNight = 0;
  scripted: { pose: Parameters<HumanModel['pose']>[0]; speed?: number } = { pose: 'stand' };
  name: string;

  constructor(public id: MemberId, public house: House, public phys: Physics, public env: AIEnv, name: string, public alertness: number) {
    this.name = name;
    this.model = new HumanModel(id);
    this.persona = PERSONA[id];
    this.bed = house.beds.find((b) => b.member === id)!;
    house.group.add(this.model.root);
    const H = this.model.look.height;
    const bl = new THREE.Mesh(new RoundedBoxGeometry(H * 0.32, H * 0.14, H * 0.8, 3, H * 0.06), id === 'papa' || id === 'mama' ? pbr(plaid(0x8a2b2b, 0x5a1a1a, 0xe8d8b8)) : pbr(knit(id === 'tochter' ? 0xe58fa6 : 0x2f5f8a, 'bl' + id)));
    bl.castShadow = true; bl.receiveShadow = true;
    house.group.add(bl); this.blanket = bl;
    this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: G_HUMAN, collisionFilterMask: G_DYNAMIC | G_PLAYER });
    this.body.addShape(new CANNON.Box(new CANNON.Vec3(H * 0.11, H * 0.12, H * 0.11)), new CANNON.Vec3(0, H * 0.12, 0));
    this.body.position.set(0, -500, 0);
    phys.world.addBody(this.body);
    this.toBed();
  }

  toBed() {
    const b = this.bed; const H = this.model.look.height;
    this.pos.copy(b.head).addScaledVector(b.dir, H * 0.92); this.pos.y = b.top + H * 0.075;
    this.yaw = b.rotY; this.state = 'sleep'; this.t = 0; this.see = 0; this.arousal = 0; this.path = [];
    this.blanket.visible = true;
    this.blanket.position.copy(b.head).addScaledVector(b.dir, H * 0.55); this.blanket.position.y = b.top + H * 0.08;
    this.blanket.rotation.y = b.rotY;
    this.body.position.set(0, -500, 0);
    for (const r of this.lampsOn) this.house.setLamp(r, false);
    this.lampsOn = [];
  }
  get awake() { return this.state !== 'sleep' && this.state !== 'scripted'; }
  get standing() { return !['sleep', 'waking', 'listen', 'getin', 'scripted'].includes(this.state); }
  eye(out = new THREE.Vector3()) { return out.copy(this.pos).add(tmp2.set(0, this.state === 'waking' || this.state === 'listen' ? this.model.look.height * 0.45 : this.model.look.height * 0.92, 0)); }
  private set(s: FState) { this.state = s; this.t = 0; }
  private say(key: string) { const l = LINES[key][this.id]; const txt = l[(Math.random() * l.length) | 0]; if (txt) this.env.say(this.id, txt); }

  /** Geräusch an Position p mit Lautstärke loud (0..1.5) */
  hear(p: THREE.Vector3, loud: number) {
    if (this.state === 'scripted' || this.state === 'caught') return;
    const d = this.pos.distanceTo(p);
    const floors = Math.abs(Math.floor((p.y + 1) / 27) - Math.floor((this.pos.y + 1) / 27));
    const att = loud * this.persona.hearing / (1 + d / 22) * (floors ? 0.33 : 1);
    if (att < 0.012) return;
    if (this.state === 'sleep' || this.state === 'trip' || this.state === 'tripWait') {
      if (this.state === 'sleep') this.arousal += att * 1.6 * this.env.difficulty.wake * (1 + this.alertness * 0.35) / this.persona.depth;
      if (this.state !== 'sleep' && att > 0.08) { this.noiseQ = { pos: p.clone(), loud: att }; }
      if (this.state === 'sleep' && this.arousal > 0.45) this.noiseQ = { pos: p.clone(), loud: att };
    } else if (att > 0.06) this.noiseQ = { pos: p.clone(), loud: att };
  }

  update(dt: number) {
    this.t += dt;
    const P = this.persona;
    const H = this.model.look.height;
    let pose: Parameters<HumanModel['pose']>[0] = 'stand';
    let speed = 0;
    switch (this.state) {
      case 'sleep': {
        pose = 'lie';
        this.arousal = Math.max(0, this.arousal - dt * 0.06);
        if (P.snore) { this.snoreT -= dt; if (this.snoreT < 0) { this.snoreT = 3.5 + Math.random() * 2; this.env.audio.snore(this.eye(tmp), this.id === 'sohn' ? 1.6 : 1); } }
        if (this.arousal >= 1) { this.say('wake'); this.env.audio.voice('hm', this.eye(tmp), this.model.look.voice); this.set('waking'); this.heardThisNight++; }
        else if (P.trip > 0 && Math.random() < (P.trip * this.env.difficulty.trip / 60) * dt * 0.5) { this.set('waking'); (this as any).tripping = true; }
        break;
      }
      case 'waking': pose = 'sitUp'; this.blanket.visible = this.t < 0.4; if (this.t > 2.2) this.set('listen'); break;
      case 'listen': {
        pose = 'sitUp';
        if ((this as any).tripping) { (this as any).tripping = false; this.say('trip'); this.target.copy(this.house.nav.get(P.tripTo)!.pos); this.set('getup'); (this as any).after = 'trip'; break; }
        if (this.noiseQ && (this.noiseQ.loud > 0.05 || this.t > 1)) { this.target.copy(this.noiseQ.pos); this.noiseQ = null; this.say('go'); this.set('getup'); (this as any).after = 'investigate'; break; }
        if (this.t > 4.5) { this.env.audio.voice('yawn', this.eye(tmp), this.model.look.voice); this.toBed(); this.arousal = 0.2; }
        break;
      }
      case 'getup': {
        pose = 'stand';
        const side = this.house.spots.get('wake_' + this.id)!.pos;
        if (this.t < 0.05) { this.blanket.visible = false; this.startY = this.pos.clone(); }
        const k = Math.min(1, this.t / 1.2);
        this.pos.lerpVectors(this.startY!, side, k);
        if (k >= 1) { this.path = this.house.path(this.pos, this.floorPoint(this.target)); this.pi = 0; this.set((this as any).after); }
        break;
      }
      case 'trip': case 'investigate': case 'return': {
        pose = 'walk'; speed = this.state === 'investigate' ? 10 : 8.5;
        const arrived = this.walk(dt, speed);
        this.maybeLamp();
        if (arrived) {
          if (this.state === 'investigate') { this.say('look'); this.set('observe'); }
          else if (this.state === 'trip') this.set('tripWait');
          else { this.set('getin'); }
        }
        break;
      }
      case 'tripWait': pose = 'look'; if (this.t > 5) { this.back(); } break;
      case 'observe': {
        pose = 'look';
        if (this.noiseQ) { this.target.copy(this.noiseQ.pos); this.noiseQ = null; this.path = this.house.path(this.pos, this.floorPoint(this.target)); this.pi = 0; this.set('investigate'); break; }
        if (this.t > 1.5 && Math.random() < P.curiosity * dt * 0.8) {
          const sus = this.env.suspicious().filter((s) => s.distanceTo(this.pos) < 30 && this.los(s));
          if (sus.length) { this.target.copy(sus[0]); this.path = this.house.path(this.pos, this.floorPoint(sus[0])); this.pi = 0; this.set('inspect'); break; }
        }
        if (this.t > 6 + P.curiosity * 2) { this.say('calm'); this.back(); }
        break;
      }
      case 'inspect': {
        if (this.path.length && this.pi < this.path.length) { pose = 'walk'; speed = 7; if (this.walk(dt, speed, 5)) this.path = []; }
        else { pose = 'inspect'; this.face(this.target, dt); if ((this as any).saidI !== this) { (this as any).saidI = this; this.say('inspect'); this.env.audio.voice('hm', this.eye(tmp), this.model.look.voice); } }
        if (this.t > 7) { (this as any).saidI = null; this.say('calm'); this.back(); }
        break;
      }
      case 'getin': {
        pose = 'stand';
        if (this.t > 0.6) { this.toBed(); this.alertness = Math.min(3, this.alertness + 0.15); }
        break;
      }
      case 'caught': pose = 'surprise'; if (this.t > 2.5) { this.say('calm'); this.back(); } break;
      case 'scripted': pose = this.scripted.pose; speed = this.scripted.speed ?? 0; break;
    }
    // Sicht: nur wenn stehend/sitzend wach
    if (this.awake && this.state !== 'caught' && this.state !== 'getin') this.look(dt);
    else this.see = Math.max(0, this.see - dt);
    // Modell & Kollisionskörper
    const lying = this.state === 'sleep' || (this.state === 'scripted' && this.scripted.pose === 'lie');
    this.model.root.position.copy(this.pos);
    if (this.state === 'waking' || this.state === 'listen') {
      // aufgerichtet im Bett sitzend: Hüfte in Bettmitte
      tmp.copy(this.bed.head).addScaledVector(this.bed.dir, H * 0.42); tmp.y = this.bed.top - H * 0.42;
      this.model.root.position.copy(tmp);
      this.model.root.rotation.y = this.bed.rotY;
    } else this.model.root.rotation.y = this.yaw;
    if (lying) this.model.root.rotation.y = this.bed.rotY;
    this.model.pose(pose, dt, speed);
    if (this.standing) this.body.position.set(this.pos.x, this.pos.y, this.pos.z); else this.body.position.set(0, -500, 0);
  }
  private startY?: THREE.Vector3;

  private back() { for (const r of this.lampsOn) this.house.setLamp(r, false); this.lampsOn = []; this.path = this.house.path(this.pos, this.house.spots.get('wake_' + this.id)!.pos); this.pi = 0; this.set('return'); }
  private floorPoint(p: THREE.Vector3) { const v = p.clone(); v.y = p.y > 25 ? 27 : 0; if (p.y < -5) v.set(2, 0, 38); return v; }
  private walk(dt: number, speed: number, stopDist = 0.6) {
    if (this.pi >= this.path.length) return true;
    const tgt = this.path[this.pi];
    tmp.subVectors(tgt, this.pos);
    const d = tmp.length();
    const isLast = this.pi === this.path.length - 1;
    if (d < (isLast ? stopDist : 1.2)) { this.pi++; return this.pi >= this.path.length; }
    tmp.multiplyScalar(Math.min(d, speed * dt) / d);
    const before = this.pos.clone();
    this.pos.add(tmp);
    const flat = Math.hypot(tmp.x, tmp.z);
    if (flat > 1e-4) { const ty = Math.atan2(tmp.x, tmp.z); this.yaw = lerpAngle(this.yaw, ty, Math.min(1, dt * 8)); }
    this.model.rig.advance(before.distanceTo(this.pos), this.model.look.height * 0.36);
    // Kollisionskörper schiebt Gegenstände physikalisch weg
    this.body.velocity.set(tmp.x / dt, tmp.y / dt, tmp.z / dt);
    if (Math.random() < dt * 1.6) this.env.audio.step(this.pos.y > 26 || this.pos.y < 1 ? 'wood' : 'wood', 0.7, this.pos);
    return false;
  }
  private face(p: THREE.Vector3, dt: number) { const ty = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); this.yaw = lerpAngle(this.yaw, ty, Math.min(1, dt * 4)); }
  private maybeLamp() {
    const r = this.house.roomAt(tmp.copy(this.pos).add(UP));
    if (!r || !r.lamp || this.lampsOn.includes(r.id) || r.lamp.light.intensity > 0) return;
    if ((this as any).lampTried === r.id) return;
    (this as any).lampTried = r.id;
    if (Math.random() < this.persona.lamp && this.state === 'investigate') { this.house.setLamp(r.id, true); this.lampsOn.push(r.id); this.env.audio.tick(r.lamp.pos); }
  }
  /** Sichtlinie gegen Wände und große Möbel */
  los(target: THREE.Vector3) {
    const e = this.eye(tmp2.clone());
    const dir = target.clone().sub(e); const len = dir.length(); dir.normalize();
    const ray = new THREE.Ray(e, dir); const hit = new THREE.Vector3();
    for (const b of this.house.occluders) {
      if (b.containsPoint(e) || b.containsPoint(target)) continue;
      if (ray.intersectBox(b, hit) && hit.distanceTo(e) < len - 0.5) return false;
    }
    return true;
  }
  private look(dt: number) {
    const pl = this.env.player();
    if (!pl) return;
    const e = this.eye(new THREE.Vector3());
    const to = tmp.subVectors(pl.pos, e); const d = to.length();
    const maxD = 55 * this.persona.vision * this.env.difficulty.vision;
    let rate = 0;
    if (d < maxD) {
      to.normalize();
      const fwdYaw = this.state === 'waking' || this.state === 'listen' ? this.bed.rotY : this.yaw;
      const headYaw = fwdYaw + this.model.rig.j.neck.rotation.y + this.model.rig.j.spine.rotation.y;
      const fwd = tmp2.set(Math.sin(headYaw), 0, Math.cos(headYaw));
      const ang = Math.acos(Math.max(-1, Math.min(1, fwd.x * to.x + fwd.z * to.z) / Math.max(1e-3, Math.hypot(to.x, to.z))));
      if (ang < 1.1 && this.los(pl.pos)) {
        // Sichtbarkeit: Licht × Haltung × Bewegung (vom Spieler berechnet), Nähe verstärkt
        rate = pl.vis * (1 - d / maxD) * 2.6 * this.persona.vision * this.env.difficulty.vision / this.persona.surprised;
        if (pl.hidden) rate *= 0.12;
      }
    }
    if (rate > 0.02) this.see = Math.min(1, this.see + rate * dt);
    else this.see = Math.max(0, this.see - dt * 0.25);
    if (this.see > 0.35 && this.state === 'observe' && this.t > 1) { this.target.copy(pl.pos); this.path = this.house.path(this.pos, this.floorPoint(pl.pos)); this.pi = 0; this.set('investigate'); }
    if (this.see >= 1) { this.say('spot'); this.env.audio.voice('gasp', this.eye(tmp), this.model.look.voice); this.set('caught'); this.env.caught(this); }
  }
  confuse() { this.see = 0; if (this.awake) { this.set('caught'); this.t = 0.5; } }
  dispose() { this.phys.world.removeBody(this.body); this.model.root.parent?.remove(this.model.root); this.blanket.parent?.remove(this.blanket); }
}

export function lerpAngle(a: number, b: number, t: number) {
  let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
