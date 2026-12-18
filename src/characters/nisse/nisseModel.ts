// Nisse: ca. 12 cm großer Weihnachtswichtel (1,2 Einheiten). Rote, gekrümmte Mütze, Wollmantel,
// Lederstiefel, Handschuhe, Rucksack, Bart und blinzelnde Augen. Taschenlampe in der rechten Hand.
import * as THREE from 'three';
import { Rig, bentCone, Pose } from '../rig';
import { knit, fabric, leather, skin, pbr } from '../../engine/rendering/textures';

export class NisseModel {
  rig: Rig;
  hat!: THREE.Mesh; pom!: THREE.Mesh;
  flash: THREE.SpotLight;
  flashTarget = new THREE.Object3D();
  lamp: THREE.Mesh;
  backpack: THREE.Mesh;
  eyes: THREE.Mesh[] = [];
  private blinkT = 2;
  private hatSway = 0;

  constructor() {
    const coat = new THREE.MeshPhysicalMaterial({ ...matParams(pbr(knit(0x355e3b))), sheen: 0.6, sheenColor: new THREE.Color(0x88aa88), sheenRoughness: 0.6 });
    const trousers = pbr(fabric(0x4a4f63, 64, 'tr'), { roughness: 0.95 });
    const boots = pbr(leather(0x4a2c18), { roughness: 0.55 });
    const gloves = pbr(knit(0x9e2a22, 'gl'), { roughness: 0.9 });
    const skinM = pbr(skin(0xf0c4a0), { roughness: 0.6 });
    this.rig = new Rig({ height: 1.2, legLen: 0.38, torsoLen: 0.42, shoulderW: 0.3, hipW: 0.15, armLen: 0.34, limbR: 0.045, headR: 0.15, torsoR: [0.2, 0.16, 0.15] },
      { torso: coat, legs: trousers, arms: coat, skin: skinM, hands: gloves, feet: boots });
    const r = this.rig;
    r.root.name = 'Nisse';
    // Gürtel
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.022, 6, 24), boots); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.72, 1); belt.position.y = 0.1; r.j.spine.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.3 })); buckle.position.set(0, 0.1, 0.13); r.j.spine.add(buckle);
    // Kopf: Nase, Bart, Augen, Ohren
    const H = r.head;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), pbr(skin(0xe89a86), { roughness: 0.5 })); nose.position.set(0, -0.01, 0.145); H.add(nose);
    const beardM = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 1, map: knit(0xffffff, 'beard').map });
    const beardG = new THREE.SphereGeometry(0.16, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
    const bp = beardG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); if (y < 0) bp.setY(i, y * (1.7 + Math.abs(bp.getX(i)) * -2)); }
    beardG.computeVertexNormals();
    const beard = new THREE.Mesh(beardG, beardM); beard.position.set(0, -0.02, 0.05); beard.scale.set(1, 1, 0.8); beard.castShadow = true; H.add(beard);
    const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.2 });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), eyeM); e.position.set(s * 0.055, 0.035, 0.13); H.add(e); this.eyes.push(e);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(0.008, 0.008, 0.018); e.add(hl);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.04, 2, 6), beardM); brow.rotation.z = Math.PI / 2 + s * 0.2; brow.position.set(s * 0.06, 0.075, 0.125); H.add(brow);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), skinM); ear.scale.set(0.5, 1, 0.8); ear.position.set(s * 0.14, 0.0, 0); H.add(ear);
    }
    // Mütze: Krempe + gebogener Kegel + Bommel
    const hatM = new THREE.MeshPhysicalMaterial({ ...matParams(pbr(fabric(0xb3201b, 40, 'hat'))), sheen: 0.8, sheenColor: new THREE.Color(0xff8080), sheenRoughness: 0.5 });
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.035, 8, 24), pbr(knit(0xe8e2d4, 'brim'))); brim.rotation.x = Math.PI / 2; brim.position.y = 0.07; H.add(brim);
    const { mesh, tip } = bentCone(0.16, 0.48, 0.22, hatM);
    mesh.position.y = 0.07; H.add(mesh); this.hat = mesh;
    this.pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), brim.material); this.pom.position.copy(tip); mesh.add(this.pom);
    // Rucksack
    const bg = new THREE.BoxGeometry(0.22, 0.24, 0.1, 3, 3, 2);
    const bpos = bg.attributes.position as THREE.BufferAttribute; const v = new THREE.Vector3();
    for (let i = 0; i < bpos.count; i++) { v.fromBufferAttribute(bpos, i); const n = v.clone().normalize(); v.lerp(n.multiplyScalar(v.length()), 0.35); bpos.setXYZ(i, v.x, v.y, v.z); }
    bg.computeVertexNormals();
    this.backpack = new THREE.Mesh(bg, boots); this.backpack.position.set(0, 0.24, -0.15); this.backpack.castShadow = true; r.j.spine.add(this.backpack);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 10), pbr(fabric(0x8a6d4a, 30, 'roll'))); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.15, 0); this.backpack.add(roll);
    // Taschenlampe
    this.lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x8c8c8c, metalness: 0.9, roughness: 0.35 }));
    this.lamp.rotation.x = Math.PI / 2; this.lamp.position.set(0, -0.03, 0.05); r.handR.add(this.lamp);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 12), new THREE.MeshBasicMaterial({ color: 0xfff2c8 })); lens.position.y = 0.061; lens.rotation.x = -Math.PI / 2; this.lamp.add(lens);
    this.flash = new THREE.SpotLight(0xfff0d0, 0, 70, 0.42, 0.45, 1.6);
    this.flash.position.set(0, 0.25, 0.1);
    r.root.add(this.flash); r.root.add(this.flashTarget); this.flashTarget.position.set(0, -0.6, 6);
    this.flash.target = this.flashTarget;
    r.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).receiveShadow = false; });
  }
  get root() { return this.rig.root; }

  setFlash(on: boolean, intensity = 320) { this.flash.intensity = on ? intensity : 0; ((this.lamp.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(on ? 0xfff6d8 : 0x333333); }

  animate(pose: Pose, dt: number, t: number, speed: number) {
    this.rig.apply(pose, dt);
    // Mützenschwung mit Trägheit
    this.hatSway += ((-speed * 0.12) - this.hatSway) * Math.min(1, dt * 4);
    this.hat.rotation.x = this.hatSway + Math.sin(t * 2.1) * 0.03;
    this.hat.rotation.z = Math.sin(t * 1.3) * 0.04;
    // Blinzeln (bewegliche Mimik)
    this.blinkT -= dt;
    const s = this.blinkT < 0.12 ? 0.15 : 1;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    for (const e of this.eyes) e.scale.y = s;
  }
}
function matParams(m: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterialParameters {
  return { map: m.map, normalMap: m.normalMap, roughness: 0.9, color: m.color };
}
