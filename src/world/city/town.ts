// Stadt: Wohnhäuser mit erleuchteten Fenstern, Kirchturm, Schule, Geschäfte, Marktplatz,
// Straßenbeleuchtung, parkende Autos, Park – und das Haus der Familie mit Garten.
import * as THREE from 'three';
import { facade, roof, pbr, stone, wood, brick, canvasText, plaster } from '../../engine/rendering/textures';
import { TOWN, FAMILY, GARDEN, Batcher, V3, gableRoof, terrainH } from '../outdoorCommon';
import { Ctx, hashf } from '../winterLandscape/landscape';

export interface TownInfo { chimneys: THREE.Vector3[]; windows: { p: THREE.Vector3; n: THREE.Vector3 }[]; church: THREE.Vector3; familyTree: THREE.Vector3 }

export function buildTown(ctx: Ctx): TownInfo {
  const B = new Batcher();
  const facades = [0xd9c9a8, 0xb8604a, 0x8aa0b0, 0xe6dccb, 0x9a7a5a, 0x6f8a6a].map((c, i) => { const f = facade(c, 40 + i); return pbr(f, { emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.85 }); });
  const roofM = pbr(roof(), { side: THREE.DoubleSide, roughness: 0.9 });
  const stoneM = pbr(stone(), { roughness: 0.95 });
  const brickM = pbr(brick(), { roughness: 0.9 });
  const woodM = pbr(wood(0x5a3a22, 'fence'), { roughness: 0.9 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.4 });
  const streetM = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.9 });
  const info: TownInfo = { chimneys: [], windows: [], church: V3(0, 0, 0), familyTree: V3(0, 0, 0) };
  const Y = TOWN.y;
  // Straßennetz
  const S = 44; const x0 = TOWN.x - 176, z0 = TOWN.z - 176;
  for (let i = 0; i <= 8; i++) { B.box(352, 0.1, 9, streetM, TOWN.x, Y + 0.05, z0 + i * S); B.box(9, 0.1, 352, streetM, x0 + i * S, Y + 0.06, TOWN.z); }
  const reserved = (x: number, z: number, r: number) => Math.hypot(x - FAMILY.x, z - (FAMILY.z + 8)) < 30 + r || Math.hypot(x - TOWN.x, z - TOWN.z) < 30 + r || Math.hypot(x - (TOWN.x - 60), z - (TOWN.z - 40)) < 26 + r || Math.hypot(x - (TOWN.x + 100), z - (TOWN.z - 90)) < 26 + r || Math.hypot(x - (TOWN.x - 100), z - (TOWN.z + 110)) < 30 + r;
  const house = (x: number, z: number, w: number, d: number, floors: number, ry: number, mat: THREE.Material, seed: number) => {
    const h = floors * 4;
    B.box(w, h, d, mat, x, Y + h / 2, z, ry, 8);
    const rh = 2.5 + hashf(seed, 1, 3) * 2.5;
    B.add(gableRoof(w, d, rh, 0.6), roofM, new THREE.Matrix4().compose(V3(x, Y + h, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1)));
    const cx = x + Math.cos(ry) * w * 0.25, cz = z - Math.sin(ry) * w * 0.25;
    B.box(0.9, 3, 0.9, brickM, cx, Y + h + rh * 0.6, cz, ry, 1);
    info.chimneys.push(V3(cx, Y + h + rh * 0.6 + 1.6, cz));
    const ext = Math.max(w, d) / 2 + 0.6;
    ctx.col.addBox(new THREE.Box3(V3(x - ext, Y - 1, z - ext), V3(x + ext, Y + h + rh, z + ext)));
    // Fenster mit Licht (für die Finale-Sichtkegel)
    if (hashf(seed, 2, 2) > 0.65) { const n = V3(Math.sin(ry), 0, Math.cos(ry)); info.windows.push({ p: V3(x, Y + 3, z).addScaledVector(n, d / 2 + 0.1), n }); }
  };
  // Häuserblöcke
  let seed = 0;
  for (let bx = 0; bx < 8; bx++) for (let bz = 0; bz < 8; bz++) {
    const cx = x0 + bx * S + S / 2, cz = z0 + bz * S + S / 2;
    for (const [ox, oz, ry] of [[-10, -10, Math.PI], [10, -10, Math.PI], [-10, 10, 0], [10, 10, 0]] as const) {
      const x = cx + ox, z = cz + oz; seed++;
      if (reserved(x, z, 6)) continue;
      if (hashf(x, z, 11) < 0.12) continue;
      const w = 10 + hashf(x, z, 1) * 5, d = 9 + hashf(x, z, 2) * 3, fl = 1 + Math.floor(hashf(x, z, 3) * 2.6);
      house(x, z, w, d, fl, ry, facades[seed % facades.length], seed);
    }
  }
  // Kirche am Marktplatz
  {
    const cx = TOWN.x - 60, cz = TOWN.z - 40; const cm = pbr(plaster(0xe8e0d0, 'church'), { roughness: 0.9 });
    B.box(14, 12, 28, cm, cx, Y + 6, cz, 0, 6);
    B.add(gableRoof(14, 28, 7, 0.4), roofM, new THREE.Matrix4().compose(V3(cx, Y + 12, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), V3(1, 1, 1)));
    B.box(7, 30, 7, cm, cx, Y + 15, cz + 16, 0, 6);
    const spire = new THREE.ConeGeometry(5.2, 16, 4); spire.rotateY(Math.PI / 4);
    B.add(spire, darkM, new THREE.Matrix4().makeTranslation(cx, Y + 38, cz + 16));
    ctx.col.addBox(new THREE.Box3(V3(cx - 7.5, Y - 1, cz - 14.5), V3(cx + 7.5, Y + 19, cz + 14.5)));
    ctx.col.addBox(new THREE.Box3(V3(cx - 4, Y - 1, cz + 12), V3(cx + 4, Y + 46, cz + 20)));
    const clock = new THREE.Mesh(new THREE.CircleGeometry(2, 24), new THREE.MeshStandardMaterial({ map: clockTex(), emissive: 0xffe9b0, emissiveMap: clockTex(), emissiveIntensity: 0.6 }));
    clock.position.set(cx, Y + 25, cz + 19.55); ctx.group.add(clock);
    info.church = V3(cx, Y + 30, cz + 16);
    for (let i = 0; i < 6; i++) ctx.glows.add(V3(cx + 7.2, Y + 4 + (i % 2) * 4, cz - 10 + Math.floor(i / 2) * 9), 0xffc070, 2.6);
  }
  // Schule
  {
    const cx = TOWN.x + 100, cz = TOWN.z - 90;
    B.box(36, 9, 14, brickM, cx, Y + 4.5, cz, 0, 4);
    B.add(gableRoof(36, 14, 4, 0.5), roofM, new THREE.Matrix4().makeTranslation(cx, Y + 9, cz));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.6), new THREE.MeshStandardMaterial({ map: canvasText(['  Grundschule'], 512, 100, '#1d3b2a', '#f4e8c8', 'bold 56px Georgia'), roughness: 0.8 }));
    sign.position.set(cx, Y + 7, cz + 7.05); ctx.group.add(sign);
    ctx.col.addBox(new THREE.Box3(V3(cx - 18.5, Y - 1, cz - 7.5), V3(cx + 18.5, Y + 13, cz + 7.5)));
    for (let i = 0; i < 8; i++) ctx.glows.add(V3(cx - 15 + i * 4.3, Y + 6, cz + 7.2), 0xffd9a0, 1.6);
  }
  // Marktplatz mit Weihnachtsbaum und Buden
  {
    const c = TOWN;
    B.box(56, 0.15, 56, pbr(stone(), { roughness: 0.9, rep: [8, 8] }), c.x, Y + 0.08, c.z);
    const t = new THREE.Group();
    for (let i = 0; i < 5; i++) { const cn = new THREE.Mesh(new THREE.ConeGeometry(6 - i * 1.1, 5, 12), new THREE.MeshStandardMaterial({ color: 0x1f4a2c, roughness: 0.9 })); cn.position.y = 3 + i * 3.2; cn.castShadow = true; t.add(cn); }
    t.position.set(c.x, Y, c.z); ctx.group.add(t);
    for (let i = 0; i < 90; i++) { const a = i * 2.4, y = 1.5 + (i / 90) * 16, r = (1 - (y - 1) / 18) * 6.2; ctx.glows.add(V3(c.x + Math.cos(a) * r, Y + y, c.z + Math.sin(a) * r), [0xff4040, 0xffd060, 0x60a0ff, 0xffffff][i % 4], 1.1); }
    ctx.glows.add(V3(c.x, Y + 19.5, c.z), 0xffe080, 6);
    ctx.col.addCyl(c.x, c.z, 6.5, Y, Y + 20);
    const stallM = pbr(wood(0x8a5a30, 'stall'), { roughness: 0.9 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2; const x = c.x + Math.cos(a) * 21, z = c.z + Math.sin(a) * 21;
      B.box(4, 2.6, 2.6, stallM, x, Y + 1.3, z, -a + Math.PI / 2, 2);
      B.add(gableRoof(4, 2.6, 1.2, 0.3), roofM, new THREE.Matrix4().compose(V3(x, Y + 2.6, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0)), V3(1, 1, 1)));
      for (let k = 0; k < 5; k++) ctx.glows.add(V3(x + Math.sin(a) * (k - 2) * 0.9, Y + 2.5, z - Math.cos(a) * (k - 2) * 0.9), 0xffd27a, 0.7);
    }
  }
  // Geschäfte an der Hauptstraße (Schaufenster leuchten)
  const shops = ['Bäckerei', 'Spielwaren', 'Buchladen', 'Blumen', 'Café'];
  shops.forEach((name, i) => {
    const x = TOWN.x - 88 + i * 44, z = TOWN.z + 31;
    if (reserved(x, z, 0)) return;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshStandardMaterial({ map: canvasText(['  ' + name], 512, 100, '#7a1b1b', '#ffe9b8', 'bold 56px Georgia'), emissive: 0x401010, roughness: 0.7 }));
    sign.position.set(x, Y + 4.6, z - 4.6); sign.rotation.y = Math.PI; ctx.group.add(sign);
    for (let k = 0; k < 3; k++) ctx.glows.add(V3(x - 2 + k * 2, Y + 1.8, z - 4.7), 0xffe0b0, 2);
  });
  // Straßenlaternen
  const lampM = darkM;
  for (let i = 0; i <= 8; i++) for (let k = 0; k < 8; k++) {
    const x = x0 + i * S + 6, z = z0 + k * S + S / 2;
    if (reserved(x, z, -20)) continue;
    B.box(0.25, 5, 0.25, lampM, x, Y + 2.5, z);
    ctx.glows.add(V3(x, Y + 5.2, z), 0xffd8a0, 3.2);
    ctx.col.addCyl(x, z, 0.5, Y, Y + 5.5);
  }
  // Parkende Autos
  const carCols = [0xa02020, 0x203a80, 0xe0e0e0, 0x2a2a2a, 0x2e6b3a, 0xc8a030].map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, metalness: 0.6, clearcoat: 1 }));
  const glassM = new THREE.MeshStandardMaterial({ color: 0x18202a, roughness: 0.1, metalness: 0.8 });
  for (let i = 0; i < 42; i++) {
    const street = i % 8; const along = hashf(i, 3, 3) * 330 - 165;
    const x = x0 + street * S + 3.2, z = TOWN.z + along; if (reserved(x, z, 0)) continue;
    const cm = carCols[i % carCols.length];
    B.box(1.8, 0.8, 4.2, cm, x, Y + 0.7, z); B.box(1.6, 0.6, 2.2, glassM, x, Y + 1.35, z - 0.2);
    B.box(1.82, 0.12, 4.0, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), x, Y + 1.7, z - 0.2);
    ctx.col.addBox(new THREE.Box3(V3(x - 1, Y - 1, z - 2.2), V3(x + 1, Y + 1.8, z + 2.2)));
  }
  // Park mit Bäumen und Teich
  {
    const cx = TOWN.x - 100, cz = TOWN.z + 110;
    const pond = new THREE.Mesh(new THREE.CircleGeometry(10, 32), new THREE.MeshPhysicalMaterial({ color: 0xa8c8e0, roughness: 0.05, clearcoat: 1 }));
    pond.rotation.x = -Math.PI / 2; pond.position.set(cx, Y + 0.12, cz); ctx.group.add(pond);
    const tm = new THREE.MeshStandardMaterial({ color: 0x1d3d26, roughness: 1, flatShading: true });
    for (let i = 0; i < 18; i++) {
      const a = i * 1.7, r = 14 + hashf(i, 1, 2) * 10; const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; const s = 0.8 + hashf(i, 2, 2) * 0.6;
      const cg = new THREE.ConeGeometry(2.6 * s, 7 * s, 8); B.add(cg, tm, new THREE.Matrix4().makeTranslation(x, Y + 4.2 * s, z));
      B.box(0.4, 1.5, 0.4, woodM, x, Y + 0.75, z);
      ctx.col.addCyl(x, z, 2.6 * s, Y, Y + 8 * s);
    }
    for (let i = 0; i < 4; i++) B.box(2, 0.5, 0.6, woodM, cx + Math.cos(i * 1.57) * 12, Y + 0.5, cz + Math.sin(i * 1.57) * 12, i * 1.57);
  }
  // Haus der Familie: zwei Stockwerke, Garten mit Zaun, beleuchteter Baum im Wohnzimmerfenster
  {
    const fx = FAMILY.x, fz = FAMILY.z, w = 13, d = 10, h = 7.4;
    const famM = pbr(plaster(0xf0e6d2, 'fam'), { roughness: 0.9 });
    B.box(w, h, d, famM, fx, Y + h / 2, fz, 0, 4);
    B.add(gableRoof(w, d, 4.2, 0.7), roofM, new THREE.Matrix4().makeTranslation(fx, Y + h, fz));
    B.box(1, 3.4, 1, brickM, fx - 3.5, Y + h + 2.6, fz, 0, 1);
    info.chimneys.push(V3(fx - 3.5, Y + h + 4.5, fz));
    ctx.col.addBox(new THREE.Box3(V3(fx - 7, Y - 1, fz - 5.6), V3(fx + 7, Y + h + 4.4, fz + 5.6)));
    // Fenster (warm) & Tür
    const winM = new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0xffb868, emissiveIntensity: 1.5 });
    for (const [x, y] of [[-4, 1.8], [-1.2, 1.8], [3.8, 1.8], [-4, 5.4], [0, 5.4], [3.8, 5.4]]) B.box(1.6, 1.5, 0.1, winM, fx + x, Y + y, fz + d / 2 + 0.03);
    B.box(1.2, 2.3, 0.12, pbr(wood(0x7a2020, 'door')), fx + 1.4, Y + 1.15, fz + d / 2 + 0.05);
    info.familyTree = V3(fx - 4, Y + 1.8, fz + d / 2 + 0.2);
    for (let i = 0; i < 10; i++) ctx.glows.add(V3(fx - 4.6 + (i % 5) * 0.3, Y + 1.3 + Math.floor(i / 5) * 0.6, fz + d / 2 + 0.25), [0xff5050, 0xffe070, 0x60b0ff][i % 3], 0.6);
    // Lichterkette an der Dachrinne
    for (let i = 0; i < 26; i++) ctx.glows.add(V3(fx - w / 2 + i * 0.52, Y + h - 0.1 - Math.sin(i * 0.6) * 0.1, fz + d / 2 + 0.6), [0xffe0a0, 0xff7060][i % 2], 0.7);
    // Garten mit Zaun
    for (let i = 0; i <= 24; i++) { B.box(0.12, 1, 0.12, woodM, fx - 12 + i, Y + 0.5, fz + 28); }
    for (const z of [fz + 6, fz + 28]) for (const s of [-12, 12]) B.box(0.12, 1, z === fz + 6 ? 0.12 : 0.12, woodM, fx + s, Y + 0.5, z);
    for (let i = 0; i <= 22; i++) { B.box(0.12, 1, 0.12, woodM, fx - 12, Y + 0.5, fz + 6 + i); B.box(0.12, 1, 0.12, woodM, fx + 12, Y + 0.5, fz + 6 + i); }
    B.box(24, 0.1, 0.08, woodM, fx, Y + 0.8, fz + 28); B.box(0.08, 0.1, 22, woodM, fx - 12, Y + 0.8, fz + 17); B.box(0.08, 0.1, 22, woodM, fx + 12, Y + 0.8, fz + 17);
    // Schneemann im Garten
    const snowM = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.9 });
    for (const [r, y] of [[0.8, 0.7], [0.6, 1.8], [0.42, 2.6]]) B.add(new THREE.SphereGeometry(r, 14, 10), snowM, new THREE.Matrix4().makeTranslation(fx + 7, Y + y, fz + 14));
    ctx.col.addCyl(fx + 7, fz + 14, 1, Y, Y + 3.1);
    // Landefeld-Markierung im Garten (Laternen)
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.glows.add(V3(GARDEN.x + Math.cos(a) * 3.2, Y + 0.3, GARDEN.z + Math.sin(a) * 3.2), 0x9fe0a8, 1.2); }
  }
  B.build(ctx.group);
  void terrainH;
  return info;
}

function clockTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#f6efd8'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = '#2a2a2a'; g.lineWidth = 4; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); g.stroke(); }
  g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 20); g.stroke(); g.lineWidth = 7; g.beginPath(); g.moveTo(64, 64); g.lineTo(95, 64); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
