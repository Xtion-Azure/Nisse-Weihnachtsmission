// Weihnachtsmann, Rentiere und Schlitten (prozedural, mit Skelett-Animation über das Rig)
import * as THREE from 'three';
import { Rig, bentCone } from '../rig';
import { knit, pbr, leather, skin, wood, fabric } from '../../engine/rendering/textures';
import { NisseModel } from '../nisse/nisseModel';

export class SantaModel {
  rig: Rig;
  t = 0;
  constructor() {
    const coat = pbr(knit(0xa81c1c, 'santaCoat'), { roughness: 0.85 });
    const fur = new THREE.MeshStandardMaterial({ color: 0xf6f2ea, roughness: 1 });
    const boots = pbr(leather(0x1a1410));
    const sk = pbr(skin(0xe8b8a0));
    this.rig = new Rig({ height: 1.9, legLen: 0.82, torsoLen: 0.7, shoulderW: 0.5, hipW: 0.24, armLen: 0.62, limbR: 0.075, headR: 0.15, torsoR: [0.34, 0.4, 0.3] },
      { torso: coat, legs: coat, arms: coat, skin: sk, hands: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 }), feet: boots });
    const r = this.rig;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 8, 24), boots); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.74, 1); belt.position.y = 0.2; r.j.spine.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.03), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.3 })); buckle.position.set(0, 0.2, 0.28); r.j.spine.add(buckle);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 6, 20), fur); hem.rotation.x = Math.PI / 2; hem.scale.set(1, 0.74, 1); hem.position.y = -0.06; r.j.spine.add(hem);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.7), fur); beard.scale.set(1.05, 1.6, 0.8); beard.rotation.x = Math.PI; beard.position.set(0, -0.06, 0.06); r.head.add(beard);
    const must = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.14, 4, 8), fur); must.rotation.z = Math.PI / 2; must.position.set(0, -0.02, 0.14); r.head.add(must);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe08a7a, roughness: 0.6 })); nose.position.set(0, 0.02, 0.15); r.head.add(nose);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a2a, roughness: 0.2 })); e.position.set(s * 0.05, 0.06, 0.135); r.head.add(e); const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.05, 3, 6), fur); b.rotation.z = Math.PI / 2; b.position.set(s * 0.05, 0.1, 0.13); r.head.add(b); }
    const { mesh: hat, tip } = bentCone(0.15, 0.4, 0.5, coat); hat.position.y = 0.09; r.head.add(hat);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.035, 8, 20), fur); brim.rotation.x = Math.PI / 2; brim.position.y = 0.1; r.head.add(brim);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), fur); hat.add(pom); pom.position.copy(tip);
    r.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }
  get root() { return this.rig.root; }
  update(dt: number, mode: 'idle' | 'wave' | 'talk' | 'sit' = 'idle') {
    this.t += dt; const t = this.t;
    let p = Rig.idle(t);
    if (mode === 'wave') p = { ...p, rSh: [-2.6, 0, -0.4 + Math.sin(t * 7) * 0.3], rEl: [-0.4, 0, 0] };
    if (mode === 'talk') p = { ...p, rSh: [-0.8 + Math.sin(t * 2) * 0.2, 0, -0.3], rEl: [-1.2, 0, 0], neck: [Math.sin(t * 3) * 0.08, Math.sin(t * 0.7) * 0.2, 0] };
    if (mode === 'sit') p = { ...Rig.sit(), rSh: [-1, 0, -0.2], lSh: [-1, 0, 0.2], rEl: [-0.6, 0, 0], lEl: [-0.6, 0, 0] };
    this.rig.apply(p, dt);
  }
}

export class Reindeer {
  root = new THREE.Group();
  legs: THREE.Group[] = [];
  head: THREE.Group;
  t = Math.random() * 10;
  constructor(public name: string, color = 0x6e4a30) {
    const fur = pbr(fabric(color, 30, 'rd' + color), { roughness: 1 });
    const pale = new THREE.MeshStandardMaterial({ color: 0xe6d8c0, roughness: 1 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.0, 6, 12), fur); body.rotation.x = Math.PI / 2; body.position.y = 1.2; this.root.add(body);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), pale); chest.scale.set(0.9, 1, 0.6); chest.position.set(0, 1.15, 0.6); this.root.add(chest);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.8, 10), fur); neck.position.set(0, 1.62, 0.72); neck.rotation.x = 0.6; this.root.add(neck);
    this.head = new THREE.Group(); this.head.position.set(0, 1.98, 0.95); this.root.add(this.head);
    const hm = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.32, 4, 10), fur); hm.rotation.x = Math.PI / 2 - 0.3; hm.position.z = 0.12; this.head.add(hm);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), dark); nose.position.set(0, -0.05, 0.38); this.head.add(nose);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark); eye.position.set(s * 0.1, 0.06, 0.18); this.head.add(eye);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 6), fur); ear.position.set(s * 0.15, 0.12, 0); ear.rotation.z = -s * 1.1; this.head.add(ear);
      // Geweih: verzweigte Stangen
      const ant = new THREE.Group(); ant.position.set(s * 0.08, 0.15, -0.02); this.head.add(ant);
      const am = new THREE.MeshStandardMaterial({ color: 0xc8b090, roughness: 0.8 });
      const seg = (len: number, r: number, rx: number, rz: number, parent: THREE.Object3D, y = 0) => { const g = new THREE.Group(); g.position.y = y; g.rotation.set(rx, 0, rz); const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, len, 5), am); m.position.y = len / 2; g.add(m); parent.add(g); return g; };
      const main = seg(0.45, 0.03, -0.3, -s * 0.5, ant);
      const up = seg(0.35, 0.025, -0.2, s * 0.3, main, 0.45); seg(0.18, 0.018, 0.6, -s * 0.2, main, 0.25); seg(0.15, 0.015, 0.5, s * 0.4, up, 0.2); seg(0.15, 0.015, -0.5, -s * 0.3, up, 0.32);
    }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), pale); tail.position.set(0, 1.35, -0.75); this.root.add(tail);
    for (const [x, z] of [[-0.2, 0.5], [0.2, 0.5], [-0.2, -0.5], [0.2, -0.5]]) {
      const l = new THREE.Group(); l.position.set(x, 1.0, z); this.root.add(l);
      const up = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.55, 8), fur); up.position.y = -0.27; l.add(up);
      const kn = new THREE.Group(); kn.position.y = -0.55; l.add(kn);
      const lo = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.45, 8), fur); lo.position.y = -0.22; kn.add(lo);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.06, 8), dark); hoof.position.y = -0.45; kn.add(hoof);
      this.legs.push(l);
    }
    // Geschirr mit Glöckchen
    const harness = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 6, 20), new THREE.MeshStandardMaterial({ color: 0x8a1a1a, roughness: 0.6 })); harness.position.set(0, 1.25, 0.35); this.root.add(harness);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.25 })); bell.position.set(0, 0.9, 0.62); this.root.add(bell);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }
  update(dt: number, mode: 'stand' | 'eat' | 'fly' | 'walk') {
    this.t += dt; const t = this.t;
    if (mode === 'fly') { this.legs.forEach((l, i) => { const ph = t * 6 + (i < 2 ? 0 : Math.PI * 0.6); l.rotation.x = Math.sin(ph) * 0.9; (l.children[1] as THREE.Group).rotation.x = Math.max(0, Math.sin(ph + 1)) * 1.2; }); this.head.rotation.x = -0.2; }
    else if (mode === 'walk') this.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 5 + i * Math.PI * 0.5) * 0.4));
    else { this.legs.forEach((l) => (l.rotation.x *= 0.9)); this.head.rotation.x = mode === 'eat' ? 0.9 + Math.sin(t * 3) * 0.1 : Math.sin(t * 0.5) * 0.1; this.head.rotation.y = mode === 'stand' ? Math.sin(t * 0.3) * 0.3 : 0; }
  }
}

export class Sleigh {
  root = new THREE.Group();
  santa = new SantaModel();
  deer: Reindeer[] = [];
  sack: THREE.Mesh;
  constructor() {
    const red = new THREE.MeshPhysicalMaterial({ color: 0x9a1414, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.3 });
    // geschwungener Schlittenkörper (Extrusion eines Profils)
    const s = new THREE.Shape(); s.moveTo(-1.3, 0); s.lineTo(1.0, 0); s.quadraticCurveTo(1.6, 0.1, 1.5, 0.8); s.quadraticCurveTo(1.35, 1.0, 1.1, 0.7); s.lineTo(0.6, 0.6); s.lineTo(-0.9, 0.9); s.quadraticCurveTo(-1.5, 1.4, -1.3, 0);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 1.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), red);
    body.rotation.y = -Math.PI / 2; body.position.set(0.65, 0.45, 0); this.root.add(body);
    for (const x of [-0.6, 0.6]) {
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0.5, -1.2), new THREE.Vector3(x, 0, -1), new THREE.Vector3(x, 0, 1), new THREE.Vector3(x, 0.3, 1.6), new THREE.Vector3(x, 0.7, 1.5)]);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(c, 30, 0.05, 6), gold));
    }
    this.sack = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), pbr(fabric(0x7a5a3a, 20, 'sack'))); this.sack.scale.set(1, 1.2, 1); this.sack.position.set(0, 1.4, -0.9); this.root.add(this.sack);
    this.santa.root.position.set(0, 0.6, 0.1); this.root.add(this.santa.root);
    const names = ['Komet', 'Funkel', 'Flocke', 'Zimt', 'Nordlicht', 'Tanne'];
    names.forEach((n, i) => { const r = new Reindeer(n); r.root.position.set((i % 2 ? 0.7 : -0.7), 0.2, 4 + Math.floor(i / 2) * 2.6); r.root.scale.setScalar(0.85); this.deer.push(r); this.root.add(r.root); });
    const rein = new THREE.LineBasicMaterial({ color: 0x6a1a1a });
    const pts: number[] = []; for (const d of this.deer) pts.push(0, 1.0, 1.3, d.root.position.x, 1.3, d.root.position.z);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); this.root.add(new THREE.LineSegments(g, rein));
    const lamp = new THREE.PointLight(0xffd080, 6, 18, 2); lamp.position.set(0, 1.6, 1.6); this.root.add(lamp);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }
  update(dt: number, flying: boolean) { this.santa.update(dt, 'sit'); for (const d of this.deer) d.update(dt, flying ? 'fly' : 'stand'); }
}

/** Werkstattwichtel (größer skalierte Wichtel mit eigener Farbe), laufen durchs Dorf */
export function workshopElf(color: number) {
  const n = new NisseModel(); n.flash.visible = false; n.root.scale.setScalar(0.42);
  n.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m && (m as any).name === 'coat') m.color.set(color); });
  return n;
}
void wood;
