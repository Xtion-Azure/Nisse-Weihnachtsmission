// Winterlandschaft: Gelände mit Schnee, zugefrorener Fluss, Wälder (instanziert, in Kacheln
// gestreamt), Hütten, Strommasten, Brücken, Rehe und Sammelobjekte (Wunschzettel).
import * as THREE from 'three';
import { snow, bark, wood, pbr, stone, metal } from '../../engine/rendering/textures';
import { terrainH, riverX, RIVER_Y, WORLD, VILLAGE, TOWN, Colliders, Batcher, V3, gableRoof } from '../outdoorCommon';

export interface Ctx { group: THREE.Group; col: Colliders; glows: Glows; density: number; drawDist: number }

/** Leuchtpunkte (Fenster, Laternen, Lichterketten) als ein einziger Draw Call */
export class Glows {
  pos: number[] = []; col: number[] = []; size: number[] = [];
  add(p: THREE.Vector3, color: number, size = 1) { const c = new THREE.Color(color); this.pos.push(p.x, p.y, p.z); this.col.push(c.r, c.g, c.b); this.size.push(size); }
  build(group: THREE.Object3D) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.Float32BufferAttribute(this.size, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: innerHeight } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; varying float vF; uniform float uTime; uniform float uScale;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.); float tw=0.85+0.15*sin(uTime*2.+position.x*1.7+position.z);
        gl_PointSize=clamp(size*uScale*0.9/max(1.,-mv.z)*tw,1.5,90.); vF=clamp(1.-(-mv.z)/1400.,0.,1.); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; varying float vF; void main(){ vec2 d=gl_PointCoord-.5; float a=smoothstep(.5,0.,length(d)); a=a*a; gl_FragColor=vec4(vC*a*1.6*vF,a*vF); }`,
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 2; group.add(p);
    return m;
  }
}

export function buildTerrain(ctx: Ctx) {
  const seg = ctx.density >= 1 ? 220 : ctx.density > 0.6 ? 170 : 128;
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i); const h = terrainH(x, z); pos.setY(i, h);
    // leichte Färbung: Felsen an steilen Stellen, Ufer bläulich
    const s = Math.abs(terrainH(x + 4, z) - h) + Math.abs(terrainH(x, z + 4) - h);
    const rock = Math.min(1, Math.max(0, (s - 2.5) / 4));
    const shore = Math.max(0, 1 - Math.abs(x - riverX(z)) / 40);
    colors[i * 3] = 1 - rock * 0.55 - shore * 0.1; colors[i * 3 + 1] = 1 - rock * 0.55 - shore * 0.05; colors[i * 3 + 2] = 1 - rock * 0.5;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const uv = geo.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * WORLD / 12, uv.getY(i) * WORLD / 12);
  const mat = pbr(snow(), { vertexColors: true, roughness: 0.85, envMapIntensity: 0.4 });
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; ctx.group.add(m);
  // zugefrorener Fluss
  const pts: THREE.Vector3[] = []; for (let z = -WORLD / 2; z <= WORLD / 2; z += 20) pts.push(V3(riverX(z), RIVER_Y, z));
  const rg = new THREE.BufferGeometry(); const rp: number[] = []; const ruv: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]; const w = 26;
    rp.push(a.x - w, a.y, a.z, b.x - w, b.y, b.z, b.x + w, b.y, b.z, a.x - w, a.y, a.z, b.x + w, b.y, b.z, a.x + w, a.y, a.z);
    ruv.push(0, a.z / 30, 0, b.z / 30, 2, b.z / 30, 0, a.z / 30, 2, b.z / 30, 2, a.z / 30);
  }
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2)); rg.computeVertexNormals();
  const ice = new THREE.MeshPhysicalMaterial({ color: 0x9fc4e0, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, normalMap: stone().normal, normalScale: new THREE.Vector2(0.15, 0.15), side: THREE.DoubleSide });
  const river = new THREE.Mesh(rg, ice); river.receiveShadow = true; ctx.group.add(river);
}

/** Wälder: instanzierte Bäume in Kacheln; ferne Kacheln werden ausgeblendet (Streaming) */
export class Forest {
  chunks: { mesh: THREE.InstancedMesh[]; c: THREE.Vector3 }[] = [];
  constructor(ctx: Ctx) {
    const trunkG = new THREE.CylinderGeometry(0.25, 0.4, 3, 6); trunkG.translate(0, 1.5, 0);
    const parts: THREE.BufferGeometry[] = [];
    const lay = [[3.6, 5, 2.2], [2.8, 4.4, 4.6], [1.9, 3.8, 6.8], [1.0, 2.6, 8.8]];
    for (const [r, h, y] of lay) { const c = new THREE.ConeGeometry(r, h, 8, 1); c.translate(0, y + h / 2 - 0.8, 0); parts.push(c.toNonIndexed()); }
    // Schneekappen als hellere Vertexfarbe oben
    const crown = mergeAll(parts);
    const cp = crown.attributes.position as THREE.BufferAttribute; const cc = new Float32Array(cp.count * 3);
    for (let i = 0; i < cp.count; i++) { const y = cp.getY(i); const top = (y % 2.3) / 2.3; const s = Math.max(0, Math.min(1, (y > 0 ? (Math.sin(y * 1.9) * 0.5 + 0.5) : 0) * 0.7)); cc[i * 3] = 0.12 + s * 0.8; cc[i * 3 + 1] = 0.26 + s * 0.68 + top * 0.04; cc[i * 3 + 2] = 0.16 + s * 0.8; }
    crown.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const crownM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    const trunkM = pbr(bark(), { roughness: 1 });
    const CH = 170; const n = Math.ceil(WORLD / CH);
    const step = 11 / Math.sqrt(Math.max(0.2, ctx.density));
    for (let cx = 0; cx < n; cx++) for (let cz = 0; cz < n; cz++) {
      const x0 = -WORLD / 2 + cx * CH, z0 = -WORLD / 2 + cz * CH;
      const ms: THREE.Matrix4[] = [];
      for (let x = x0; x < x0 + CH; x += step) for (let z = z0; z < z0 + CH; z += step) {
        const jx = x + (hashf(x, z, 1) - 0.5) * step * 0.9, jz = z + (hashf(x, z, 2) - 0.5) * step * 0.9;
        const forest = Math.sin(jx * 0.006 + 1.3) * Math.cos(jz * 0.005 - 0.4) + (hashf(jx, jz, 9) - 0.5) * 0.6;
        if (forest < 0.05) continue;
        if (Math.hypot(jx - VILLAGE.x, jz - VILLAGE.z) < 200 || Math.hypot(jx - TOWN.x, jz - TOWN.z) < 250) continue;
        if (Math.abs(jx - riverX(jz)) < 45) continue;
        if (roadDist(jx, jz) < 14) continue;
        const h = terrainH(jx, jz); if (h > 120) continue;
        const s = 0.7 + hashf(jx, jz, 3) * 0.8;
        ms.push(new THREE.Matrix4().compose(V3(jx, h - 0.3, jz), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), hashf(jx, jz, 4) * 6.3), V3(s, s * (0.9 + hashf(jx, jz, 5) * 0.4), s)));
        ctx.col.addCyl(jx, jz, 3.2 * s, h, h + 11.5 * s);
      }
      if (!ms.length) continue;
      const t = new THREE.InstancedMesh(trunkG, trunkM, ms.length), c = new THREE.InstancedMesh(crown, crownM, ms.length);
      ms.forEach((m, i) => { t.setMatrixAt(i, m); c.setMatrixAt(i, m); });
      for (const im of [t, c]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); ctx.group.add(im); }
      this.chunks.push({ mesh: [t, c], c: V3(x0 + CH / 2, 0, z0 + CH / 2) });
    }
  }
  update(cam: THREE.Vector3, drawDist: number) {
    for (const ch of this.chunks) { const d = Math.hypot(ch.c.x - cam.x, ch.c.z - cam.z); const v = d < drawDist + 120; for (const m of ch.mesh) m.visible = v; }
  }
}
function mergeAll(gs: THREE.BufferGeometry[]) {
  const total = gs.reduce((a, g) => a + g.attributes.position.count, 0);
  const p = new Float32Array(total * 3), nn = new Float32Array(total * 3); let o = 0;
  for (const g of gs) { g.computeVertexNormals(); p.set(g.attributes.position.array as Float32Array, o * 3); nn.set(g.attributes.normal.array as Float32Array, o * 3); o += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); return r;
}
export function hashf(x: number, z: number, s: number) { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); }

// Landstraße vom Dorf in die Stadt
export const ROAD = [V3(-430, 0, -300), V3(-330, 0, -150), V3(-150, 0, -40), V3(0, 0, 60), V3(160, 0, 160), V3(300, 0, 260)];
export function roadDist(x: number, z: number) {
  let best = 1e9;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const a = ROAD[i], b = ROAD[i + 1]; const abx = b.x - a.x, abz = b.z - a.z; const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
    best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)));
  }
  return best;
}

export function buildCountryside(ctx: Ctx) {
  const B = new Batcher();
  const woodM = pbr(wood(0x6b4428, 'hut'), { roughness: 0.9 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0xe9eef5, roughness: 0.9, side: THREE.DoubleSide });
  const steelM = pbr(metal(0x6d737a), { metalness: 0.7, roughness: 0.5 });
  const stoneM = pbr(stone(), { roughness: 0.95 });
  // Straße (leicht über dem Gelände)
  const rp: number[] = [];
  for (let i = 0; i < ROAD.length - 1; i++) {
    const a = ROAD[i], b = ROAD[i + 1]; const len = a.distanceTo(b); const nseg = Math.ceil(len / 8);
    const dir = b.clone().sub(a).normalize(); const nx = -dir.z * 4, nz = dir.x * 4;
    for (let k = 0; k < nseg; k++) {
      const p = a.clone().lerp(b, k / nseg), q = a.clone().lerp(b, (k + 1) / nseg);
      const hy = (x: number, z: number) => Math.max(terrainH(x, z), RIVER_Y + 3.2) + 0.12;
      const A = [p.x - nx, hy(p.x - nx, p.z - nz), p.z - nz], Bq = [q.x - nx, hy(q.x - nx, q.z - nz), q.z - nz], C = [q.x + nx, hy(q.x + nx, q.z + nz), q.z + nz], D = [p.x + nx, hy(p.x + nx, p.z + nz), p.z + nz];
      rp.push(...A, ...C, ...Bq, ...A, ...D, ...C);
    }
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.computeVertexNormals();
  const road = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.95 })); road.receiveShadow = true; ctx.group.add(road);
  // Brücken über den Fluss
  for (let i = 0; i < ROAD.length - 1; i++) {
    const a = ROAD[i], b = ROAD[i + 1];
    for (let k = 0; k <= 40; k++) {
      const p = a.clone().lerp(b, k / 40);
      if (Math.abs(p.x - riverX(p.z)) < 3) {
        const ry = Math.atan2(b.x - a.x, b.z - a.z); const y = RIVER_Y + 3.2;
        B.box(9, 0.8, 60, stoneM, p.x, y - 0.3, p.z, ry, 4);
        for (const s of [-1, 1]) { const o = V3(Math.cos(ry) * 4.4 * s, 0, -Math.sin(ry) * 4.4 * s); B.box(0.4, 1.1, 60, stoneM, p.x + o.x, y + 0.6, p.z + o.z, ry, 2); }
        for (const s of [-1, 1]) { const o = V3(Math.sin(ry) * 14 * s, 0, Math.cos(ry) * 14 * s); B.box(3, 6, 3, stoneM, p.x + o.x, y - 3, p.z + o.z, ry, 3); }
        ctx.col.addBox(new THREE.Box3(V3(p.x - 9, y - 6, p.z - 9), V3(p.x + 9, y + 1, p.z + 9)));
        break;
      }
    }
  }
  // Fußgängerbrücke weiter nördlich
  { const z = -250, x = riverX(z); B.box(60, 0.5, 3, woodM, x, RIVER_Y + 4, z, 0, 3); ctx.col.addBox(new THREE.Box3(V3(x - 30, RIVER_Y + 3.6, z - 1.6), V3(x + 30, RIVER_Y + 4.4, z + 1.6))); }
  // Hütten mit warmem Licht
  const huts = [[-200, -260], [-90, 210], [120, -120], [230, -300], [-300, 120], [60, 330], [-520, 80], [500, -60]];
  for (const [x, z] of huts) {
    const y = terrainH(x, z); const ry = hashf(x, z, 1) * 6.28;
    B.box(7, 4, 5.5, woodM, x, y + 2, z, ry, 2.5);
    const rm = new THREE.Matrix4().compose(V3(x, y + 4, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1));
    B.add(gableRoof(7, 5.5, 2.6, 0.6), roofM, rm);
    B.box(0.8, 3, 0.8, stoneM, x + Math.cos(ry) * 2, y + 6, z - Math.sin(ry) * 2, ry, 1);
    ctx.col.addBox(new THREE.Box3(V3(x - 4.5, y - 1, z - 4.5), V3(x + 4.5, y + 7.5, z + 4.5)));
    for (const s of [-1, 1]) ctx.glows.add(V3(x + Math.sin(ry) * 2.8 + Math.cos(ry) * s * 1.6, y + 2.2, z + Math.cos(ry) * 2.8 - Math.sin(ry) * s * 1.6), 0xffb45a, 2.2);
  }
  // Strommasten entlang der Straße mit Leitungen
  const wires: number[] = []; let prev: THREE.Vector3 | null = null;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const a = ROAD[i], b = ROAD[i + 1]; const n = Math.floor(a.distanceTo(b) / 55);
    for (let k = 0; k < n; k++) {
      const p = a.clone().lerp(b, k / n); const dir = b.clone().sub(a).normalize(); p.x += -dir.z * 12; p.z += dir.x * 12;
      if (Math.abs(p.x - riverX(p.z)) < 30 || Math.hypot(p.x - TOWN.x, p.z - TOWN.z) < 200) { prev = null; continue; }
      const y = terrainH(p.x, p.z);
      B.box(0.5, 14, 0.5, woodM, p.x, y + 7, p.z, 0, 2); B.box(4, 0.3, 0.3, woodM, p.x, y + 13.2, p.z, Math.atan2(dir.x, dir.z) + Math.PI / 2, 2);
      ctx.col.addCyl(p.x, p.z, 0.9, y, y + 14);
      const top = V3(p.x, y + 13.4, p.z);
      if (prev) for (let w = 0; w < 12; w++) { const t0 = w / 12, t1 = (w + 1) / 12; const s0 = Math.sin(t0 * Math.PI) * 1.6, s1 = Math.sin(t1 * Math.PI) * 1.6; const A = prev.clone().lerp(top, t0), Bq = prev.clone().lerp(top, t1); wires.push(A.x, A.y - s0, A.z, Bq.x, Bq.y - s1, Bq.z); }
      prev = top;
    }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  ctx.group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x20242a })));
  // Felsen
  for (let i = 0; i < 70; i++) {
    const x = (hashf(i, 1, 7) - 0.5) * WORLD * 0.9, z = (hashf(i, 2, 7) - 0.5) * WORLD * 0.9;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < 260 || Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 220 || Math.abs(x - riverX(z)) < 30) continue;
    const s = 1.5 + hashf(i, 3, 7) * 4; const g = new THREE.DodecahedronGeometry(s, 0); const y = terrainH(x, z);
    B.add(g, stoneM, new THREE.Matrix4().compose(V3(x, y + s * 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, 0)), V3(1, 0.7, 1.2)));
    ctx.col.addCyl(x, z, s * 1.1, y - 2, y + s);
  }
  B.build(ctx.group);
}

/** Rehe, die über die Lichtungen ziehen */
export class Deer {
  herd: { m: THREE.Group; c: THREE.Vector3; a: number; r: number; sp: number; legs: THREE.Object3D[] }[] = [];
  constructor(ctx: Ctx) {
    const fur = new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: 1 });
    const pale = new THREE.MeshStandardMaterial({ color: 0xd8c4a8, roughness: 1 });
    const spots = [[-180, -180], [40, -260], [-260, 260], [180, 40], [-60, 120]];
    for (const [x, z] of spots) for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 4, 8), fur); body.rotation.z = Math.PI / 2; body.rotation.y = Math.PI / 2; body.position.y = 1.0; g.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.7, 6), fur); neck.position.set(0, 1.4, 0.55); neck.rotation.x = 0.5; g.add(neck);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), fur); head.position.set(0, 1.75, 0.8); head.rotation.x = Math.PI / 2 + 0.3; g.add(head);
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), pale); tail.position.set(0, 1.1, -0.7); g.add(tail);
      const legs: THREE.Object3D[] = [];
      for (const [lx, lz] of [[-0.18, 0.45], [0.18, 0.45], [-0.18, -0.45], [0.18, -0.45]]) { const l = new THREE.Group(); l.position.set(lx, 0.9, lz); const lm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.9, 5), fur); lm.position.y = -0.45; l.add(lm); g.add(l); legs.push(l); }
      g.traverse((o) => (o.castShadow = true));
      ctx.group.add(g);
      this.herd.push({ m: g, c: V3(x, 0, z), a: i * 0.4, r: 18 + i * 3, sp: 0.06 + i * 0.01, legs });
    }
  }
  update(dt: number, t: number) {
    for (const d of this.herd) {
      d.a += d.sp * dt; const x = d.c.x + Math.cos(d.a) * d.r, z = d.c.z + Math.sin(d.a) * d.r;
      d.m.position.set(x, terrainH(x, z), z); d.m.rotation.y = -d.a;
      d.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 4 + i * Math.PI * 0.5) * 0.35));
    }
  }
}
