// Familienmitglieder als individuell proportionierte, prozedural animierte Figuren in Schlafkleidung.
import * as THREE from 'three';
import { Rig, Pose } from '../rig';
import { fabric, plaid, knit, skin, pbr } from '../../engine/rendering/textures';

export type MemberId = 'mama' | 'papa' | 'tochter' | 'sohn';
interface Look { height: number; build: number; skin: number; hair: number; longHair: boolean; pj: () => THREE.Material; pants: () => THREE.Material; voice: number; beard?: boolean }
export const LOOKS: Record<MemberId, Look> = {
  mama: { height: 16.8, build: 0.95, skin: 0xf1c7a8, hair: 0x6b3a1e, longHair: true, pj: () => pbr(fabric(0x7d3f6a, 56, 'pjm')), pants: () => pbr(fabric(0x5a2d4c, 56, 'pjm2')), voice: 1.25 },
  papa: { height: 18.2, build: 1.12, skin: 0xe6b892, hair: 0x3b2a1e, longHair: false, pj: () => pbr(plaid(0x24405e, 0x162638, 0xb83a2e)), pants: () => pbr(plaid(0x24405e, 0x162638, 0xb83a2e)), voice: 0.8, beard: true },
  tochter: { height: 13.6, build: 0.78, skin: 0xf6d0b4, hair: 0xd9a54a, longHair: true, pj: () => pbr(knit(0xe58fa6, 'pjt')), pants: () => pbr(fabric(0xf1c2cf, 40, 'pjt2')), voice: 1.6 },
  sohn: { height: 12.4, build: 0.78, skin: 0xf3cbae, hair: 0x8a5a2b, longHair: false, pj: () => pbr(fabric(0x3f7d5a, 40, 'pjs')), pants: () => pbr(fabric(0x2c5a40, 40, 'pjs2')), voice: 1.5 },
};

export class HumanModel {
  rig: Rig;
  look: Look;
  private t = 0;
  constructor(public id: MemberId) {
    const L = (this.look = LOOKS[id]);
    const H = L.height, b = L.build;
    const skinM = pbr(skin(L.skin), { roughness: 0.55 });
    const slip = pbr(knit(0x9b8f80, 'slip'));
    this.rig = new Rig({
      height: H, legLen: H * 0.47, torsoLen: H * 0.3, shoulderW: H * 0.2 * b, hipW: H * 0.1 * b, armLen: H * 0.36, limbR: H * 0.032 * b, headR: H * (id === 'sohn' || id === 'tochter' ? 0.075 : 0.065),
      torsoR: [H * 0.09 * b, H * 0.08 * b, H * 0.095 * b],
    }, { torso: L.pj(), legs: L.pants(), arms: L.pj(), skin: skinM, hands: skinM, feet: slip }, 14);
    const head = this.rig.head; const hr = this.rig.d.headR;
    const hairM = new THREE.MeshStandardMaterial({ color: L.hair, roughness: 0.75, map: knit(L.hair, 'hair' + id).map });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(hr * 1.06, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM); cap.rotation.x = -0.25; cap.position.z = -hr * 0.08; head.add(cap);
    if (L.longHair) { const back = new THREE.Mesh(new THREE.CapsuleGeometry(hr * 0.85, hr * 1.6, 4, 10), hairM); back.position.set(0, -hr * 0.8, -hr * 0.55); back.scale.set(1.1, 1, 0.55); head.add(back); }
    if (L.beard) { const bd = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.98, 14, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.4), hairM); bd.position.z = hr * 0.06; head.add(bd); }
    const eyeM = new THREE.MeshStandardMaterial({ color: 0x2a1e16, roughness: 0.2 });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.12, 8, 6), eyeM); e.position.set(s * hr * 0.36, hr * 0.12, hr * 0.88); head.add(e); }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.16, 8, 6), skinM); nose.scale.set(0.8, 1, 1.1); nose.position.set(0, -hr * 0.08, hr * 0.98); head.add(nose);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(hr * 0.22, hr * 0.035, 4, 10, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8a3a3a })); mouth.rotation.z = Math.PI; mouth.position.set(0, -hr * 0.38, hr * 0.86); head.add(mouth);
    this.mouth = mouth;
    this.rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
  }
  mouth: THREE.Mesh;
  get root() { return this.rig.root; }

  pose(kind: 'lie' | 'sitUp' | 'stand' | 'walk' | 'look' | 'inspect' | 'surprise' | 'laugh' | 'clap' | 'point' | 'read' | 'yawn', dt: number, speed = 0) {
    this.t += dt;
    const t = this.t;
    let p: Pose;
    switch (kind) {
      case 'lie': p = { ...Rig.idle(t * 0.5), rootPitch: -Math.PI / 2, lSh: [0, 0, 0.1], rSh: [0, 0, -0.1] }; break;
      case 'sitUp': p = { ...Rig.sit(), spine: [0.2, 0, 0], neck: [0, Math.sin(t) * 0.3, 0] }; break;
      case 'walk': p = this.rig.walk(Math.min(1, speed / 8), false); break;
      case 'look': p = { ...Rig.idle(t), neck: [0.05, Math.sin(t * 0.9) * 0.9, 0], spine: [0, Math.sin(t * 0.9) * 0.25, 0] }; break;
      case 'inspect': p = { ...Rig.idle(t), spine: [0.55, 0, 0], neck: [0.25, Math.sin(t * 0.7) * 0.3, 0], lHip: [-0.3, 0, 0], rHip: [-0.3, 0, 0], lKnee: [0.5, 0, 0], rKnee: [0.5, 0, 0], hipY: -0.6, rSh: [-0.9, 0, -0.1], rEl: [-0.6, 0, 0] }; break;
      case 'surprise': p = { ...Rig.idle(t), lSh: [-2.6, 0, 0.5], rSh: [-2.6, 0, -0.5], lEl: [-0.4, 0, 0], rEl: [-0.4, 0, 0], neck: [-0.2, 0, 0], spine: [-0.1, 0, 0] }; break;
      case 'laugh': { const s = Math.sin(t * 14) * 0.08; p = { ...Rig.idle(t), spine: [0.15 + s, 0, 0], neck: [-0.3 - s, 0, 0], lSh: [-0.5, 0, 0.3], rSh: [-0.5, 0, -0.3], lEl: [-1.4, 0, 0], rEl: [-1.4, 0, 0] }; break; }
      case 'clap': { const s = Math.sin(t * 12); p = { ...Rig.idle(t), lSh: [-1.2, 0.3 + s * 0.25, 0.1], rSh: [-1.2, -0.3 - s * 0.25, -0.1], lEl: [-0.9, 0, 0], rEl: [-0.9, 0, 0] }; break; }
      case 'point': p = { ...Rig.idle(t), rSh: [-1.5, 0, -0.1], rEl: [-0.1, 0, 0], neck: [0.15, 0, 0] }; break;
      case 'read': p = { ...Rig.idle(t), lSh: [-1.0, 0, 0.2], rSh: [-1.0, 0, -0.2], lEl: [-1.0, 0, 0], rEl: [-1.0, 0, 0], neck: [0.35, 0, 0] }; break;
      case 'yawn': p = { ...Rig.idle(t), lSh: [-2.8, 0, 0.3], rSh: [-2.8, 0, -0.3], lEl: [-0.3, 0, 0], rEl: [-0.3, 0, 0], neck: [-0.3, 0, 0], spine: [-0.15, 0, 0] }; break;
      default: p = Rig.idle(t);
    }
    this.rig.apply(p, dt, kind === 'lie' ? 3 : 6);
    this.mouth.scale.y = kind === 'laugh' || kind === 'surprise' || kind === 'yawn' ? 2.2 : 1;
  }
}
