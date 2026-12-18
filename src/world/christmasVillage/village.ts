// Weihnachtsdorf: Haus des Weihnachtsmanns, Werkstätten, Papierflieger-Hangar mit Landebahn,
// Rentierstall, großer Weihnachtsbaum, Markt, Lichterketten und umherlaufende Werkstattwichtel.
import * as THREE from 'three';
import { pbr, wood, roof, stone, plaster, canvasText, knit } from '../../engine/rendering/textures';
import { VILLAGE, PAD, Batcher, V3, gableRoof } from '../outdoorCommon';
import { Ctx, hashf } from '../winterLandscape/landscape';
import { SantaModel, Reindeer, workshopElf } from '../../characters/santa/santa';
import { Rig } from '../../characters/rig';
import type { NisseModel } from '../../characters/nisse/nisseModel';

export interface VillageSpots { santa: THREE.Vector3; workshop: THREE.Vector3; wrapping: THREE.Vector3; stable: THREE.Vector3; hangar: THREE.Vector3; tree: THREE.Vector3; post: THREE.Vector3; pad: THREE.Vector3 }

export class Village {
  santa = new SantaModel();
  deer: Reindeer[] = [];
  elves: { m: NisseModel; c: THREE.Vector3; r: number; a: number; sp: number; work?: boolean }[] = [];
  smoke: THREE.Points[] = [];
  spots: VillageSpots;
  treeTop = new THREE.Vector3();
  constructor(ctx: Ctx) {
    const B = new Batcher(); const Y = VILLAGE.y; const C = VILLAGE;
    const logM = pbr(wood(0x6a3f22, 'log'), { roughness: 0.9 });
    const redM = pbr(wood(0x8c1c1c, 'redw'), { roughness: 0.8 });
    const greenM = pbr(wood(0x1f5a3a, 'grw'), { roughness: 0.8 });
    const roofM = pbr(roof(), { side: THREE.DoubleSide });
    const stoneM = pbr(stone(), { roughness: 0.95 });
    const winM = new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0xffb050, emissiveIntensity: 2 });
    const building = (x: number, z: number, w: number, d: number, h: number, ry: number, mat: THREE.Material, label?: string, rh = 4) => {
      B.box(w, h, d, mat, x, Y + h / 2, z, ry, 3);
      B.add(gableRoof(w, d, rh, 0.8), roofM, new THREE.Matrix4().compose(V3(x, Y + h, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1)));
      const ext = Math.max(w, d) / 2 + 0.8; ctx.col.addBox(new THREE.Box3(V3(x - ext, Y - 2, z - ext), V3(x + ext, Y + h + rh, z + ext)));
      const n = V3(Math.sin(ry), 0, Math.cos(ry)), t = V3(Math.cos(ry), 0, -Math.sin(ry));
      const nw = Math.floor(w / 3.2);
      for (let i = 0; i < nw; i++) for (let f = 0; f < Math.max(1, Math.floor(h / 4)); f++) {
        const p = V3(x, Y + 2 + f * 3.6, z).addScaledVector(n, d / 2 + 0.06).addScaledVector(t, (i - (nw - 1) / 2) * 3.2);
        B.add(new THREE.BoxGeometry(1.4, 1.6, 0.1), winM, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1)));
      }
      // Lichterkette an der Traufe
      for (let i = 0; i <= w * 1.5; i++) ctx.glows.add(V3(x, Y + h + 0.1 - Math.abs(Math.sin(i * 0.5)) * 0.25, z).addScaledVector(n, d / 2 + 0.9).addScaledVector(t, -w / 2 + i / 1.5), [0xff4848, 0xffd060, 0x58a0ff, 0x60ff90][i % 4], 0.8);
      if (label) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.3), new THREE.MeshStandardMaterial({ map: canvasText(['  ' + label], 512, 110, '#2a1a10', '#ffd890', 'bold 54px Georgia'), emissive: 0x332200, roughness: 0.8 }));
        sign.position.copy(V3(x, Y + h - 1, z).addScaledVector(n, d / 2 + 0.15)); sign.rotation.y = ry; ctx.group.add(sign);
      }
      return V3(x, Y, z).addScaledVector(n, d / 2 + 4);
    };
    // Haus des Weihnachtsmanns (Blockhaus mit Veranda)
    const santaDoor = building(C.x, C.z - 75, 22, 14, 8, 0, logM, 'Weihnachtsmann', 6);
    B.box(1.6, 6, 1.6, stoneM, C.x + 6, Y + 13, C.z - 76, 0, 2);
    const chimney = V3(C.x + 6, Y + 16.2, C.z - 76);
    for (let i = 0; i < 6; i++) B.box(0.3, 3, 0.3, logM, C.x - 9 + i * 3.6, Y + 1.5, C.z - 66.5);
    B.box(22, 0.3, 4, logM, C.x, Y + 3.1, C.z - 66.5);
    ctx.glows.add(V3(C.x - 2, Y + 2.6, C.z - 66.8), 0xffc060, 3); ctx.glows.add(V3(C.x + 2, Y + 2.6, C.z - 66.8), 0xffc060, 3);
    // Werkstätten
    const ws = building(C.x - 75, C.z - 40, 26, 12, 7, Math.PI / 2, redM, 'Spielzeugwerkstatt');
    building(C.x + 75, C.z - 40, 26, 12, 7, -Math.PI / 2, greenM, 'Malerei & Holz');
    const wrap = building(C.x - 85, C.z + 25, 22, 12, 6, Math.PI / 2, redM, 'Geschenkverpackung');
    const post = building(C.x - 40, C.z + 70, 12, 9, 6, Math.PI, pbr(plaster(0xe8d8b0, 'post')), 'Wichtelpost', 3);
    // Rentierstall mit Koppel
    const st = building(C.x + 80, C.z + 22, 20, 10, 5, -Math.PI / 2, logM, 'Rentierstall', 3);
    const pen = V3(C.x + 55, Y, C.z + 22);
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; B.box(0.15, 1.2, 0.15, logM, pen.x + Math.cos(a) * 14, Y + 0.6, pen.z + Math.sin(a) * 10); }
    const names = ['Komet', 'Funkel', 'Flocke', 'Zimt', 'Nordlicht', 'Tanne'];
    names.forEach((n, i) => { const r = new Reindeer(n, [0x6e4a30, 0x7a5a3a, 0x5a3a24, 0x8a6a4a, 0x6a4a3a, 0x4a3020][i]); r.root.position.set(pen.x - 8 + (i % 3) * 7, Y, pen.z - 4 + Math.floor(i / 3) * 7); r.root.rotation.y = hashf(i, 1, 1) * 6; ctx.group.add(r.root); this.deer.push(r); });
    // Hangar für Papierflieger (Tonnendach, offen nach Süden) und Landebahn
    {
      const hx = PAD.x, hz = PAD.z - 25;
      const arch = new THREE.CylinderGeometry(9, 9, 18, 24, 1, true, -Math.PI / 2, Math.PI); arch.rotateX(-Math.PI / 2);
      B.add(arch, new THREE.MeshStandardMaterial({ color: 0x8a96a8, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }), new THREE.Matrix4().makeTranslation(hx, Y, hz));
      B.box(18, 9, 0.4, logM, hx, Y + 4.5, hz - 9, 0, 3);
      ctx.col.addBox(new THREE.Box3(V3(hx - 9.5, Y - 1, hz - 9.5), V3(hx + 9.5, Y + 9.5, hz - 7)));
      for (const s of [-1, 1]) ctx.col.addBox(new THREE.Box3(V3(hx + s * 9 - 0.6, Y - 1, hz - 9), V3(hx + s * 9 + 0.6, Y + 6, hz + 9)));
      const hangSign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.6), new THREE.MeshStandardMaterial({ map: canvasText(['   Papierflieger-Hangar'], 640, 100, '#1a2440', '#ffe6a0', 'bold 50px Georgia'), emissive: 0x222222 }));
      hangSign.position.set(hx, Y + 10.2, hz + 9); ctx.group.add(hangSign);
      // ausgestellte Flieger im Hangar
      for (let i = 0; i < 4; i++) ctx.glows.add(V3(hx - 6 + i * 4, Y + 7.5, hz), 0xfff0d0, 3);
      // Landebahn
      B.box(10, 0.12, 90, new THREE.MeshStandardMaterial({ color: 0xdfe6ef, roughness: 0.7 }), PAD.x, Y + 0.06, PAD.z + 30);
      for (let i = 0; i < 16; i++) for (const s of [-1, 1]) ctx.glows.add(V3(PAD.x + s * 5.4, Y + 0.3, PAD.z - 12 + i * 6), i % 2 ? 0x80c0ff : 0xffe080, 1.4);
    }
    // großer Weihnachtsbaum auf dem Dorfplatz
    {
      const t = new THREE.Group(); const tm = pbr(knit(0x1a4a2a, 'vtree'), { roughness: 1 });
      for (let i = 0; i < 7; i++) { const cn = new THREE.Mesh(new THREE.ConeGeometry(9 - i * 1.2, 6, 14), tm); cn.position.y = 3.5 + i * 3.6; cn.castShadow = true; t.add(cn); }
      t.position.set(C.x, Y, C.z); ctx.group.add(t);
      for (let i = 0; i < 180; i++) { const a = i * 2.39, y = 1.5 + (i / 180) * 26, r = (1 - (y - 1) / 29) * 9.2; ctx.glows.add(V3(C.x + Math.cos(a) * r, Y + y, C.z + Math.sin(a) * r), [0xff3030, 0xffd050, 0x4090ff, 0xffffff, 0x50ff80][i % 5], 1.4); }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), new THREE.MeshStandardMaterial({ color: 0xffe080, emissive: 0xffd060, emissiveIntensity: 3 }));
      star.position.set(C.x, Y + 30, C.z); ctx.group.add(star); this.treeTop.copy(star.position);
      ctx.col.addCyl(C.x, C.z, 9.5, Y - 1, Y + 31);
      const pl = new THREE.PointLight(0xffc070, 22, 60, 1.6); pl.position.set(C.x, Y + 12, C.z + 12); ctx.group.add(pl);
    }
    // Marktstände rund um den Platz
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2; const x = C.x + Math.cos(a) * 34, z = C.z + Math.sin(a) * 34; const ry = -a - Math.PI / 2;
      B.box(4.5, 2.8, 2.8, i % 2 ? redM : greenM, x, Y + 1.4, z, ry, 2);
      B.add(gableRoof(4.5, 2.8, 1.3, 0.4), roofM, new THREE.Matrix4().compose(V3(x, Y + 2.8, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1)));
      for (let k = 0; k < 6; k++) ctx.glows.add(V3(x - Math.sin(a) * (k - 2.5) * 0.8, Y + 2.7, z + Math.cos(a) * (k - 2.5) * 0.8), 0xffd27a, 0.8);
      ctx.col.addCyl(x, z, 3, Y, Y + 4.2);
    }
    // Lichterketten quer über den Platz
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI * 2, A = V3(C.x + Math.cos(a0) * 40, Y + 6, C.z + Math.sin(a0) * 40);
      for (let i = 0; i < 30; i++) { const t = i / 30; const p = A.clone().lerp(V3(C.x, Y + 22, C.z), t * 0.75); p.y -= Math.sin(t * Math.PI) * 2.5; ctx.glows.add(p, [0xffd060, 0xff5050, 0x60b0ff][i % 3], 0.9); }
    }
    // Laternen entlang der Wege
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const x = C.x + Math.cos(a) * 52, z = C.z + Math.sin(a) * 52; B.box(0.2, 3.6, 0.2, new THREE.MeshStandardMaterial({ color: 0x1a1a1a }), x, Y + 1.8, z); ctx.glows.add(V3(x, Y + 3.8, z), 0xffcf80, 2.6); }
    B.build(ctx.group);
    // Weihnachtsmann vor seinem Haus
    this.santa.root.position.copy(santaDoor); this.santa.root.rotation.y = 0; ctx.group.add(this.santa.root);
    // Werkstattwichtel
    const cols = [0x2a7a3a, 0xa81c1c, 0x2a4a8a, 0xc88a20];
    for (let i = 0; i < 14; i++) {
      const m = workshopElf(cols[i % 4]); ctx.group.add(m.root);
      const work = i >= 10;
      const c = work ? ws.clone().add(V3(2 + (i - 10) * 1.5, 0, (i % 2) * 2)) : V3(C.x, Y, C.z);
      this.elves.push({ m, c, r: work ? 0 : 16 + (i % 5) * 4, a: i * 0.9, sp: (0.12 + (i % 3) * 0.04) * (i % 2 ? 1 : -1), work });
    }
    // Rauch aus dem Schornstein
    this.smoke.push(makeSmoke(chimney, ctx.group));
    this.spots = { santa: santaDoor, workshop: ws, wrapping: wrap, stable: st, hangar: V3(PAD.x, Y, PAD.z - 20), tree: V3(C.x, Y, C.z), post, pad: PAD.clone() };
  }
  update(dt: number, t: number) {
    this.santa.update(dt, 'wave');
    this.deer.forEach((d, i) => d.update(dt, i % 3 === 0 ? 'eat' : 'stand'));
    for (const e of this.elves) {
      if (e.work) { e.m.root.position.copy(e.c); e.m.animate(Rig.work(t + e.a), dt, t, 0); continue; }
      const prev = e.m.root.position.clone();
      e.a += e.sp * dt; e.m.root.position.set(e.c.x + Math.cos(e.a) * e.r, e.c.y, e.c.z + Math.sin(e.a) * e.r);
      const d = prev.distanceTo(e.m.root.position);
      e.m.root.rotation.y = Math.atan2(-Math.sin(e.a) * Math.sign(e.sp), Math.cos(e.a) * Math.sign(e.sp));
      e.m.rig.advance(d / 0.42, 0.45);
      e.m.animate(e.m.rig.walk(1, false), dt, t, 1);
    }
    for (const s of this.smoke) updateSmoke(s, dt);
  }
}

export function makeSmoke(at: THREE.Vector3, parent: THREE.Object3D, n = 40) {
  const g = new THREE.BufferGeometry(); const p = new Float32Array(n * 3); const life = new Float32Array(n);
  for (let i = 0; i < n; i++) { life[i] = Math.random(); p.set([at.x, at.y + life[i] * 12, at.z], i * 3); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(200,205,215,0.55)'); gr.addColorStop(1, 'rgba(200,205,215,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 4, transparent: true, depthWrite: false, opacity: 0.6 }));
  (pts as any).base = at.clone(); (pts as any).life = life; parent.add(pts); return pts;
}
export function updateSmoke(s: THREE.Points, dt: number) {
  const a = s.geometry.attributes.position as THREE.BufferAttribute; const life = (s as any).life as Float32Array; const b = (s as any).base as THREE.Vector3;
  for (let i = 0; i < life.length; i++) { life[i] += dt * 0.12; if (life[i] > 1) life[i] = 0; const l = life[i]; a.setXYZ(i, b.x + l * l * 8 + Math.sin(i + l * 6) * l, b.y + l * 12, b.z + Math.cos(i * 1.3) * l * 1.5); }
  a.needsUpdate = true;
}
