// Gemeinsames Gelenk-Rig für Nisse und die Familie. Animationen entstehen prozedural:
// Jede Pose liefert Zielwinkel pro Gelenk, die weich überblendet werden (keine harten Schnitte).
// Die Schrittfrequenz ist an die tatsächlich zurückgelegte Strecke gekoppelt, damit die
// Füße nicht über den Boden gleiten.
import * as THREE from 'three';

export type JointName = 'hips' | 'spine' | 'neck' | 'lSh' | 'lEl' | 'rSh' | 'rEl' | 'lHip' | 'lKnee' | 'rHip' | 'rKnee';
export type Pose = Partial<Record<JointName, [number, number, number]>> & { hipY?: number; hipZ?: number; rootPitch?: number };

export interface RigDims {
  height: number; legLen: number; torsoLen: number; shoulderW: number; hipW: number; armLen: number;
  limbR: number; headR: number; torsoR: [number, number, number]; // Radien Hüfte, Taille, Brust
}
export interface RigMats { torso: THREE.Material; legs: THREE.Material; arms: THREE.Material; skin: THREE.Material; hands: THREE.Material; feet: THREE.Material }

export class Rig {
  root = new THREE.Group();
  body = new THREE.Group();        // für Neigung (Kriechen, Liegen)
  j = {} as Record<JointName, THREE.Group>;
  head!: THREE.Group;
  handR!: THREE.Group; handL!: THREE.Group;
  cur: Record<string, number[]> = {};
  hipBase: number;
  phase = 0;
  blend = 10;
  private curHipY = 0; private curHipZ = 0; private curPitch = 0;

  constructor(public d: RigDims, m: RigMats, segs = 12) {
    this.root.add(this.body);
    const g = (name: JointName, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); this.j[name] = o; this.cur[name] = [0, 0, 0]; return o;
    };
    this.hipBase = d.legLen;
    const hips = g('hips', this.body, 0, d.legLen, 0);
    const spine = g('spine', hips, 0, d.torsoLen * 0.1, 0);
    // Rumpf als Drehkörper (glatte Silhouette statt Kisten)
    const [r0, r1, r2] = d.torsoR;
    const T = d.torsoLen;
    const prof = [new THREE.Vector2(0.001, -T * 0.12), new THREE.Vector2(r0 * 0.85, -T * 0.1), new THREE.Vector2(r0, 0.05 * T), new THREE.Vector2(r1, 0.4 * T), new THREE.Vector2(r2, 0.75 * T), new THREE.Vector2(r2 * 0.85, 0.9 * T), new THREE.Vector2(d.limbR * 1.3, 0.98 * T), new THREE.Vector2(0.001, T)];
    const tg = new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(18), segs);
    tg.scale(1, 1, 0.72);
    const torso = new THREE.Mesh(tg, m.torso); torso.castShadow = true; spine.add(torso);
    const neck = g('neck', spine, 0, T * 0.97, 0);
    this.head = new THREE.Group(); this.head.position.y = d.headR * 0.95; neck.add(this.head);
    const headM = new THREE.Mesh(new THREE.SphereGeometry(d.headR, segs + 4, segs), m.skin); headM.scale.set(0.92, 1.05, 0.98); headM.castShadow = true; this.head.add(headM);
    const limb = (len: number, r: number, mat: THREE.Material, parent: THREE.Object3D) => {
      const mm = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, Math.max(6, segs - 2)), mat);
      mm.position.y = -len / 2; mm.castShadow = true; parent.add(mm); return mm;
    };
    const ua = d.armLen * 0.52, fa = d.armLen * 0.48;
    for (const s of [-1, 1]) {
      const sh = g(s < 0 ? 'lSh' : 'rSh', spine, s * d.shoulderW / 2, T * 0.85, 0);
      limb(ua, d.limbR, m.arms, sh);
      const el = g(s < 0 ? 'lEl' : 'rEl', sh, 0, -ua, 0);
      limb(fa, d.limbR * 0.9, m.arms, el);
      const hand = new THREE.Group(); hand.position.y = -fa; el.add(hand);
      const hm = new THREE.Mesh(new THREE.SphereGeometry(d.limbR * 1.25, 10, 8), m.hands); hm.scale.set(0.9, 1.2, 0.7); hm.castShadow = true; hand.add(hm);
      if (s < 0) this.handL = hand; else this.handR = hand;
    }
    const th = d.legLen * 0.5, sh2 = d.legLen * 0.5;
    for (const s of [-1, 1]) {
      const hp = g(s < 0 ? 'lHip' : 'rHip', hips, s * d.hipW / 2, 0, 0);
      limb(th, d.limbR * 1.25, m.legs, hp);
      const kn = g(s < 0 ? 'lKnee' : 'rKnee', hp, 0, -th, 0);
      limb(sh2, d.limbR * 1.05, m.legs, kn);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(d.limbR * 1.35, 10, 8), m.feet);
      foot.scale.set(1, 0.65, 2); foot.position.set(0, -sh2 + d.limbR * 0.5, d.limbR * 1.2); foot.castShadow = true; kn.add(foot);
    }
  }

  /** Bewegungsphase anhand der zurückgelegten Strecke (Schrittlänge in Einheiten) */
  advance(dist: number, stride: number) { this.phase += (dist / stride) * Math.PI; }

  apply(p: Pose, dt: number, k = this.blend) {
    const a = 1 - Math.exp(-k * dt);
    for (const name of Object.keys(this.j) as JointName[]) {
      const t = p[name] ?? [0, 0, 0];
      const c = this.cur[name];
      for (let i = 0; i < 3; i++) c[i] += (t[i] - c[i]) * a;
      this.j[name].rotation.set(c[0], c[1], c[2]);
    }
    this.curHipY += ((p.hipY ?? 0) - this.curHipY) * a;
    this.curHipZ += ((p.hipZ ?? 0) - this.curHipZ) * a;
    this.curPitch += ((p.rootPitch ?? 0) - this.curPitch) * a;
    this.j.hips.position.y = this.hipBase + this.curHipY;
    this.j.hips.position.z = this.curHipZ;
    this.body.rotation.x = this.curPitch;
  }

  // ------------------------------------------------------------ Posen-Bibliothek
  static idle(t: number): Pose {
    const b = Math.sin(t * 1.6) * 0.03;
    return { spine: [b, 0, 0], neck: [-b, Math.sin(t * 0.4) * 0.15, 0], lSh: [0.05, 0, 0.12], rSh: [0.05, 0, -0.12], lEl: [-0.15, 0, 0], rEl: [-0.15, 0, 0], lHip: [0, 0, 0.02], rHip: [0, 0, -0.02] };
  }
  walk(amt: number, run: boolean, crouch = 0): Pose {
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const A = (run ? 0.75 : 0.5) * amt;
    const bob = Math.abs(c) * (run ? 0.06 : 0.03) * this.d.legLen * amt;
    const lean = (run ? 0.18 : 0.06) * amt + crouch * 0.35;
    return {
      hipY: bob - crouch * this.d.legLen * 0.32,
      hips: [0, s * 0.08 * amt, 0],
      spine: [lean, -s * 0.12 * amt, 0],
      neck: [-lean * 0.6, s * 0.06 * amt, 0],
      lHip: [s * A - crouch * 0.6, 0, 0.03], rHip: [-s * A - crouch * 0.6, 0, -0.03],
      lKnee: [Math.max(0, -c) * A * 1.4 + crouch * 1.1, 0, 0], rKnee: [Math.max(0, c) * A * 1.4 + crouch * 1.1, 0, 0],
      lSh: [-s * A * 0.9, 0, 0.15], rSh: [s * A * 0.9, 0, -0.15],
      lEl: [-0.3 - (run ? 0.9 : 0.2) * amt, 0, 0], rEl: [-0.3 - (run ? 0.9 : 0.2) * amt, 0, 0],
    };
  }
  crawl(amt: number): Pose {
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    return {
      rootPitch: 1.25, hipY: -this.d.legLen * 0.55, hipZ: -this.d.legLen * 0.2,
      spine: [0.1, 0, 0], neck: [-1.1, 0, 0],
      lSh: [-1.5 + s * 0.4 * amt, 0, 0.1], rSh: [-1.5 - s * 0.4 * amt, 0, -0.1], lEl: [-0.4, 0, 0], rEl: [-0.4, 0, 0],
      lHip: [-0.9 - s * 0.35 * amt, 0, 0.1], rHip: [-0.9 + s * 0.35 * amt, 0, -0.1], lKnee: [1.6 + c * 0.2, 0, 0], rKnee: [1.6 - c * 0.2, 0, 0],
    };
  }
  climb(): Pose {
    const s = Math.sin(this.phase);
    return {
      spine: [0.15, 0, 0], neck: [-0.4, 0, 0],
      lSh: [-2.6 + s * 0.4, 0, 0.2], rSh: [-2.6 - s * 0.4, 0, -0.2], lEl: [-0.5 - Math.max(0, s) * 0.6, 0, 0], rEl: [-0.5 - Math.max(0, -s) * 0.6, 0, 0],
      lHip: [-0.6 - s * 0.5, 0, 0.1], rHip: [-0.6 + s * 0.5, 0, -0.1], lKnee: [0.9 + s * 0.5, 0, 0], rKnee: [0.9 - s * 0.5, 0, 0],
    };
  }
  static air(vy: number): Pose {
    const up = vy > 0;
    return { spine: [0.1, 0, 0], lSh: [-0.6, 0, 0.6], rSh: [-0.6, 0, -0.6], lEl: [-0.6, 0, 0], rEl: [-0.6, 0, 0], lHip: [up ? -0.9 : -0.3, 0, 0.1], rHip: [up ? -0.3 : -0.5, 0, -0.1], lKnee: [up ? 1.3 : 0.4, 0, 0], rKnee: [up ? 0.5 : 0.6, 0, 0] };
  }
  static carry(base: Pose): Pose { return { ...base, lSh: [-2.7, 0, 0.35], rSh: [-2.7, 0, -0.35], lEl: [-0.5, 0, 0], rEl: [-0.5, 0, 0] }; }
  static sit(): Pose { return { hipY: -0.05, lHip: [-1.5, 0, 0.1], rHip: [-1.5, 0, -0.1], lKnee: [1.5, 0, 0], rKnee: [1.5, 0, 0], lSh: [-0.6, 0, 0.1], rSh: [-0.6, 0, -0.1], lEl: [-0.8, 0, 0], rEl: [-0.8, 0, 0] }; }
  static work(t: number): Pose { const s = Math.sin(t * 9); return { spine: [0.35, 0, 0], neck: [0.2, 0, 0], lSh: [-1.1 + s * 0.15, 0, 0.2], rSh: [-1.2 - s * 0.25, 0, -0.2], lEl: [-1, 0, 0], rEl: [-1.1 + s * 0.3, 0, 0], lHip: [-0.2, 0, 0], rHip: [-0.2, 0, 0], lKnee: [0.4, 0, 0], rKnee: [0.4, 0, 0], hipY: -0.05 }; }
}

/** Gebogene, spitz zulaufende Röhre (Wichtelmütze) */
export function bentCone(r0: number, len: number, bend: number, mat: THREE.Material, segs = 14) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(0, t * len * (1 - 0.25 * t), -Math.pow(t, 2.2) * bend)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, 24, 1, segs, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const tmp = new THREE.Vector3();
  // Radius entlang der Kurve verjüngen
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / (segs + 1)); const t = ring / 24;
    const c = curve.getPoint(t); tmp.fromBufferAttribute(pos, i).sub(c);
    const r = r0 * Math.pow(1 - t, 1.1) + 0.004;
    tmp.multiplyScalar(r).add(c); pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true;
  const tip = curve.getPoint(1);
  return { mesh: m, tip };
}
