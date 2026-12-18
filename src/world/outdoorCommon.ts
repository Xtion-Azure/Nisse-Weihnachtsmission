// Gemeinsame Grundlagen der Außenwelt (1 Einheit = 1 Meter): Höhenfunktion, Flusslauf,
// Ortslagen und eine einfache Kollisionswelt für den Papierflieger.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2 } from '../engine/rendering/textures';

export const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const WORLD = 1700;                          // Kantenlänge der Karte
export const VILLAGE = V3(-430, 26, -400);          // Weihnachtsdorf (Plateau im Norden)
export const TOWN = V3(360, 4, 320);                // Stadt
export const FAMILY = V3(398, 4, 372);              // Haus der Familie
export const GARDEN = V3(398, 4, 394);              // Landeplatz im Garten
export const PAD = V3(-430, 26, -330);              // Landebahn im Dorf
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function riverX(z: number) { return -30 + Math.sin(z * 0.0047) * 95 + Math.sin(z * 0.013 + 1) * 22; }

export function terrainH(x: number, z: number) {
  let h = fbm2(x * 0.0032 + 11.3, z * 0.0032 + 7.1, 5, 3) * 70 - 22;
  h += Math.pow(fbm2(x * 0.0011, z * 0.0011, 3, 9), 2) * 60;
  const r = Math.max(Math.abs(x), Math.abs(z));
  h += smooth(560, 850, r) * 160 * (0.6 + fbm2(x * 0.01, z * 0.01, 3, 5) * 0.8);
  const flat = (c: THREE.Vector3, r0: number, r1: number) => { const d = Math.hypot(x - c.x, z - c.z); const k = 1 - smooth(r0, r1, d); h = h + (c.y - h) * k; };
  flat(VILLAGE, 170, 260); flat(TOWN, 230, 320);
  const d = Math.abs(x - riverX(z));
  h = h + (-3.5 - h) * (1 - smooth(13, 42, d));
  return h;
}
export const RIVER_Y = -2.2;

/** Kollisionswelt: Quader (Gebäude) und Zylinder (Bäume, Masten) in einem Raster */
export class Colliders {
  boxes: THREE.Box3[] = [];
  cyl = new Map<string, { x: number; z: number; r: number; y0: number; y1: number }[]>();
  addBox(b: THREE.Box3) { this.boxes.push(b); }
  addCyl(x: number, z: number, r: number, y0: number, y1: number) {
    const k = `${Math.floor(x / 25)},${Math.floor(z / 25)}`;
    let a = this.cyl.get(k); if (!a) this.cyl.set(k, (a = [])); a.push({ x, z, r, y0, y1 });
  }
  /** liefert true, wenn der Punkt (mit Radius) etwas trifft */
  hit(p: THREE.Vector3, rad = 0.3): string | null {
    if (p.y < terrainH(p.x, p.z) + rad * 0.5) return 'Boden';
    if (p.y < RIVER_Y + 0.1 && Math.abs(p.x - riverX(p.z)) < 20) return 'Eis';
    for (const b of this.boxes) if (p.x > b.min.x - rad && p.x < b.max.x + rad && p.y > b.min.y - rad && p.y < b.max.y + rad && p.z > b.min.z - rad && p.z < b.max.z + rad) return 'Gebäude';
    const cx = Math.floor(p.x / 25), cz = Math.floor(p.z / 25);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.cyl.get(`${cx + i},${cz + j}`); if (!a) continue;
      for (const c of a) if (p.y > c.y0 && p.y < c.y1) { const dx = p.x - c.x, dz = p.z - c.z; const rr = c.r * Math.min(1, 0.25 + (c.y1 - p.y) / (c.y1 - c.y0)) + rad; if (dx * dx + dz * dz < rr * rr) return 'Baum'; }
    }
    return null;
  }
}

/** sammelt Geometrien pro Material und fügt sie zu wenigen Draw Calls zusammen */
export class Batcher {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m?: THREE.Matrix4) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    let a = this.parts.get(mat); if (!a) this.parts.set(mat, (a = [])); a.push(g);
  }
  box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0, uvScale = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (uvScale) boxUV(g, w, h, d, uvScale);
    this.add(g, mat, new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1)));
  }
  build(group: THREE.Object3D, shadows = true) {
    for (const [mat, gs] of this.parts) {
      const merged = mergeGeometries(gs, false); if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = shadows; mesh.receiveShadow = true; group.add(mesh);
    }
    this.parts.clear();
  }
}
/** Quader-UVs in Weltmaßen (Texturkachel = uvScale Meter) */
export function boxUV(g: THREE.BoxGeometry, w: number, h: number, d: number, s: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / s, uv.getY(k) * dims[f][1] / s); }
  uv.needsUpdate = true;
}
/** Satteldach als Prisma */
export function gableRoof(w: number, d: number, h: number, over = 0.5) {
  const W = w / 2 + over, D = d / 2 + over;
  const p = [
    -W, 0, -D, W, 0, -D, W, h, 0, -W, 0, -D, W, h, 0, -W, h, 0,
    -W, 0, D, -W, h, 0, W, h, 0, -W, 0, D, W, h, 0, W, 0, D,
    -W, 0, -D, -W, h, 0, -W, 0, D, W, 0, -D, W, 0, D, W, h, 0,
  ];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const sl = Math.hypot(h, D) / 4, ww = (2 * W) / 4;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, ww, 0, ww, sl, 0, 0, ww, sl, 0, sl, 0, 0, 0, sl, ww, sl, 0, 0, ww, sl, ww, 0, 0, 0, 0.5, 1, 1, 0, 0, 0, 1, 0, 0.5, 1], 2));
  g.computeVertexNormals(); return g;
}
