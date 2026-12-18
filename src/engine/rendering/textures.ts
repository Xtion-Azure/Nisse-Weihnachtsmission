// Prozedural erzeugte, kachelbare PBR-Texturen (Albedo + Normal Map).
// Es werden keine externen Bilddateien benötigt: alle Oberflächen entstehen beim Laden
// aus deterministischen Rauschfunktionen. Die Auflösung richtet sich nach dem Grafikprofil
// (256 px auf schwachen TV-Chips, bis 1024 px auf PCs).
import * as THREE from 'three';

let SIZE = 512;
let anisotropy = 1;
export function configureTextures(size: number, aniso: number) { SIZE = size; anisotropy = aniso; cache.clear(); }
export function textureSize() { return SIZE; }

const cache = new Map<string, TexSet>();
export interface TexSet { map: THREE.Texture; normal?: THREE.Texture; rough?: THREE.Texture; }

export function hash(x: number, y: number, s: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const sm = (t: number) => t * t * (3 - 2 * t);
export function vnoise(x: number, y: number, p: number, s: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = sm(x - ix), fy = sm(y - iy);
  const x0 = ((ix % p) + p) % p, y0 = ((iy % p) + p) % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** kachelbares fBm im Bereich 0..1, u/v in [0,1) */
export function fbm(u: number, v: number, base: number, oct: number, s: number) {
  let sum = 0, amp = 0.5, norm = 0, p = base;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(u * p, v * p, p, s + o * 17); norm += amp; amp *= 0.5; p *= 2; }
  return sum / norm;
}
/** nicht kachelndes Rauschen für Weltkoordinaten (Terrain) */
export function noise2(x: number, y: number, s = 0) { return vnoise(x, y, 1 << 20, s); }
export function fbm2(x: number, y: number, oct: number, s = 0) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) { sum += amp * noise2(x * f, y * f, s + o * 31); norm += amp; amp *= 0.5; f *= 2.03; }
  return sum / norm;
}

type Px = (u: number, v: number) => [number, number, number, number]; // r,g,b (0..1), height (0..1)

function build(name: string, fn: Px, opt: { normal?: number; repeat?: [number, number]; size?: number; srgb?: boolean } = {}): TexSet {
  const key = name;
  const hit = cache.get(key);
  if (hit) return hit;
  const W = opt.size ?? SIZE;
  const c = document.createElement('canvas'); c.width = c.height = W;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, W);
  const hgt = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const [r, g, b, h] = fn(x / W, y / W);
    const i = (y * W + x);
    img.data[i * 4] = Math.max(0, Math.min(255, r * 255));
    img.data[i * 4 + 1] = Math.max(0, Math.min(255, g * 255));
    img.data[i * 4 + 2] = Math.max(0, Math.min(255, b * 255));
    img.data[i * 4 + 3] = 255;
    hgt[i] = h;
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = opt.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;
  if (opt.repeat) map.repeat.set(opt.repeat[0], opt.repeat[1]);
  const set: TexSet = { map };
  if (opt.normal) {
    const nc = document.createElement('canvas'); nc.width = nc.height = W;
    const nctx = nc.getContext('2d')!;
    const nimg = nctx.createImageData(W, W);
    const k = opt.normal * W / 256;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const l = hgt[y * W + ((x - 1 + W) % W)], r = hgt[y * W + ((x + 1) % W)];
      const u = hgt[((y - 1 + W) % W) * W + x], d = hgt[((y + 1) % W) * W + x];
      let nx = (l - r) * k, ny = (u - d) * k, nz = 1;
      const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
      const i = (y * W + x) * 4;
      nimg.data[i] = (nx * 0.5 + 0.5) * 255; nimg.data[i + 1] = (ny * 0.5 + 0.5) * 255; nimg.data[i + 2] = (nz * 0.5 + 0.5) * 255; nimg.data[i + 3] = 255;
    }
    nctx.putImageData(nimg, 0, 0);
    const n = new THREE.CanvasTexture(nc);
    n.wrapS = n.wrapT = THREE.RepeatWrapping; n.anisotropy = anisotropy;
    if (opt.repeat) n.repeat.set(opt.repeat[0], opt.repeat[1]);
    set.normal = n;
  }
  cache.set(key, set);
  return set;
}

const hex = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mix = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: number[], k: number): [number, number, number] => [a[0] * k, a[1] * k, a[2] * k];

// ---------------------------------------------------------------- Holz
export function woodFloor() {
  const A = hex(0x8a5a33), B = hex(0x5e3a1e), C = hex(0xa87545);
  return build('woodFloor', (u, v) => {
    const rows = 6; const row = Math.floor(v * rows); const rv = v * rows - row;
    const off = hash(row, 1, 3) * 0.7; const plankLen = 0.5;
    const pu = (u + off) / plankLen; const plank = Math.floor(pu); const pv = pu - plank;
    const tint = hash(plank, row, 9);
    const grain = Math.sin((rv * 18 + fbm(u, v, 4, 4, row) * 6) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm(u * 1, v * 6, 16, 3, 5);
    let col = mix(mix(A, C, tint), B, grain * 0.35 + fine * 0.25);
    const gap = (rv < 0.025 || rv > 0.975 || pv < 0.004 || pv > 0.996) ? 1 : 0;
    if (gap) col = mul(col, 0.35);
    return [...col, gap ? 0 : 0.6 + grain * 0.15 + fine * 0.1] as any;
  }, { normal: 2.5 });
}
export function wood(color: number, name = 'wood') {
  const A = hex(color); const B = mul(A, 0.62);
  return build(name + color, (u, v) => {
    const w = fbm(u, v, 3, 3, 7);
    const g = Math.sin((u * 22 + w * 9) * Math.PI * 2) * 0.5 + 0.5;
    const f = fbm(u, v * 0.25, 32, 2, 2);
    return [...mix(A, B, g * 0.45 + f * 0.3), g * 0.5 + f * 0.3] as any;
  }, { normal: 1.2 });
}
export function bark() {
  return build('bark', (u, v) => {
    const r = fbm(u * 4, v, 6, 5, 11); const ridge = Math.abs(Math.sin((u * 14 + r * 3) * Math.PI));
    const c = mix(hex(0x2e2016), hex(0x6b5442), ridge * 0.7 + r * 0.3);
    return [...c, ridge] as any;
  }, { normal: 4 });
}

// ---------------------------------------------------------------- Stoffe
export function fabric(color: number, scale = 48, name = 'fab') {
  const A = hex(color);
  return build(name + color + scale, (u, v) => {
    const wx = Math.sin(u * scale * Math.PI * 2) * 0.5 + 0.5, wy = Math.sin(v * scale * Math.PI * 2) * 0.5 + 0.5;
    const weave = ((Math.floor(u * scale) + Math.floor(v * scale)) & 1) ? wx : wy;
    const n = fbm(u, v, 8, 4, 21);
    const c = mul(A, 0.78 + weave * 0.18 + (n - 0.5) * 0.25);
    return [...c, weave * 0.7 + n * 0.3] as any;
  }, { normal: 1.6 });
}
export function knit(color: number, name = 'knit') {
  const A = hex(color);
  return build(name + color, (u, v) => {
    const cols = 24, rows = 32;
    const cu = u * cols, cv = v * rows; const fu = cu - Math.floor(cu), fv = cv - Math.floor(cv);
    const side = fu < 0.5 ? fu * 2 : (1 - fu) * 2; // V-Masche
    const d = Math.abs(fv - side * 0.6 - 0.2);
    const loop = Math.max(0, 1 - d * 3.2);
    const n = fbm(u, v, 16, 3, 31);
    return [...mul(A, 0.55 + loop * 0.5 + (n - 0.5) * 0.2), loop] as any;
  }, { normal: 3 });
}
export function plaid(c1: number, c2: number, c3: number) {
  const A = hex(c1), B = hex(c2), C = hex(c3);
  return build('plaid' + c1 + c2, (u, v) => {
    const s = (x: number) => (Math.floor(x * 8) % 4 === 0 ? 1 : 0);
    const t = (x: number) => (Math.floor(x * 32) % 8 === 3 ? 1 : 0);
    let c = A; if (s(u) || s(v)) c = mix(A, B, 0.6); if (s(u) && s(v)) c = B; if (t(u) || t(v)) c = mix(c, C, 0.7);
    const n = fbm(u, v, 64, 2, 4);
    return [...mul(c, 0.85 + n * 0.25), n] as any;
  }, { normal: 1 });
}
export function rug() {
  const R = hex(0x7a1f1f), D = hex(0x2a1a3a), G = hex(0xc49a4a), Cr = hex(0xe8d8b8);
  return build('rug', (u, v) => {
    const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2; const m = Math.max(x, y);
    let c = R;
    if (m > 0.9) c = D; else if (m > 0.86) c = G; else if (m > 0.78) c = mix(D, R, (Math.sin((u + v) * 120) > 0) ? 0.2 : 0.8);
    else if (m > 0.75) c = G;
    const dia = x + y;
    if (m < 0.75 && dia < 0.55 && dia > 0.45) c = G;
    if (m < 0.75 && dia < 0.38) c = mix(D, Cr, (Math.sin(dia * 60) > 0.6) ? 0.8 : 0.1);
    if (m < 0.75 && dia >= 0.55 && Math.sin(u * 60) * Math.sin(v * 60) > 0.75) c = Cr;
    const pile = fbm(u, v, 128, 2, 41); const wear = fbm(u, v, 4, 3, 42);
    return [...mul(c, 0.7 + pile * 0.35 - wear * 0.1), pile] as any;
  }, { normal: 1.5 });
}

// ---------------------------------------------------------------- Wände, Stein, Fliesen
export function wallpaper(base: number, motif: number, name = 'wp') {
  const A = hex(base), M = hex(motif);
  return build(name + base, (u, v) => {
    const stripe = Math.sin(u * 16 * Math.PI * 2) > 0.92 ? 1 : 0;
    const cu = (u * 8) % 1 - 0.5, cv = (v * 8) % 1 - 0.5;
    const flower = Math.max(0, 1 - Math.hypot(cu * 1.4, cv) * 4 + Math.sin(Math.atan2(cv, cu) * 5) * 0.25);
    const n = fbm(u, v, 16, 3, 51);
    const c = mix(A, M, Math.min(1, stripe * 0.35 + flower * 0.4));
    return [...mul(c, 0.94 + n * 0.08), n * 0.3 + flower * 0.2] as any;
  }, { normal: 0.6 });
}
export function plaster(color: number, name = 'pl') {
  const A = hex(color);
  return build(name + color, (u, v) => {
    const n = fbm(u, v, 8, 5, 61);
    return [...mul(A, 0.9 + n * 0.15), n] as any;
  }, { normal: 0.8 });
}
export function brick() {
  return build('brick', (u, v) => {
    const rows = 12; const r = Math.floor(v * rows); const fv = v * rows - r;
    const off = (r & 1) * 0.5; const bu = u * 6 + off; const b = Math.floor(bu); const fu = bu - b;
    const mortar = fv < 0.08 || fu < 0.04;
    const t = hash(b, r, 71); const n = fbm(u, v, 32, 3, 72);
    const c = mortar ? mul(hex(0xb8ad9c), 0.7 + n * 0.3) : mul(mix(hex(0x8a3a24), hex(0x5a2418), t), 0.8 + n * 0.4);
    return [...c, mortar ? 0.1 : 0.7 + n * 0.3] as any;
  }, { normal: 3 });
}
export function tiles(color: number, grid = 8, name = 'tile') {
  const A = hex(color);
  return build(name + color + grid, (u, v) => {
    const fu = (u * grid) % 1, fv = (v * grid) % 1;
    const grout = fu < 0.035 || fv < 0.035;
    const n = fbm(u, v, 16, 2, 81); const t = hash(Math.floor(u * grid), Math.floor(v * grid), 82);
    const c = grout ? hex(0x9a9690) : mul(A, 0.92 + t * 0.08 + n * 0.04);
    return [...c, grout ? 0 : 1] as any;
  }, { normal: 1.5 });
}
export function stone() {
  return build('stone', (u, v) => {
    const n = fbm(u, v, 6, 5, 91); const cr = Math.abs(fbm(u, v, 4, 3, 92) - 0.5) < 0.02 ? 0.5 : 1;
    return [...mul(hex(0x7a7570), (0.7 + n * 0.5) * cr), n * cr] as any;
  }, { normal: 3 });
}

// ---------------------------------------------------------------- Schnee, Papier, Metall
export function snow() {
  return build('snow', (u, v) => {
    const n = fbm(u, v, 8, 5, 101); const sp = hash(Math.floor(u * 512), Math.floor(v * 512), 102) > 0.996 ? 0.15 : 0;
    const c = mix(hex(0xc9d6e8), hex(0xffffff), n);
    return [c[0] + sp, c[1] + sp, c[2] + sp, n] as any;
  }, { normal: 2 });
}
export function paper(color = 0xf3ecdc, lines = false, name = 'paper') {
  const A = hex(color);
  return build(name + color + lines, (u, v) => {
    const fib = fbm(u * 2, v, 64, 2, 111);
    let c = mul(A, 0.93 + fib * 0.08);
    if (lines) {
      const lv = (v * 14) % 1; const row = Math.floor(v * 14);
      if (row > 1 && row < 13 && lv > 0.55 && lv < 0.62) {
        const len = 0.75 + hash(row, 0, 113) * 0.15;
        const sw = Math.sin(u * 140 + row) * 0.5 + 0.5;
        if (u > 0.1 && u < len && sw > 0.35) c = mix(c, hex(0x8a1b1b), 0.85);
      }
    }
    return [...c, fib] as any;
  }, { normal: 0.5 });
}
export function wrapping(c1: number, c2: number, kind: 'stripe' | 'star' | 'dots') {
  const A = hex(c1), B = hex(c2);
  return build('wrap' + c1 + c2 + kind, (u, v) => {
    let t = 0;
    if (kind === 'stripe') t = (Math.sin((u + v) * 40) > 0.3) ? 1 : 0;
    else if (kind === 'dots') { const x = (u * 10) % 1 - 0.5, y = (v * 10) % 1 - 0.5; t = Math.hypot(x, y) < 0.18 ? 1 : 0; }
    else { const x = (u * 6) % 1 - 0.5, y = (v * 6) % 1 - 0.5; const a = Math.atan2(y, x); const r = Math.hypot(x, y); t = r < 0.12 + 0.1 * Math.abs(Math.cos(a * 2.5)) ? 1 : 0; }
    const n = fbm(u, v, 32, 2, 121);
    return [...mul(mix(A, B, t), 0.92 + n * 0.1), n * 0.3] as any;
  }, { normal: 0.4 });
}
export function metal(color: number) {
  const A = hex(color);
  return build('metal' + color, (u, v) => {
    const s = fbm(u * 0.02, v * 4, 64, 2, 131);
    return [...mul(A, 0.85 + s * 0.2), s] as any;
  }, { normal: 0.3 });
}
export function leather(color: number) {
  const A = hex(color);
  return build('leather' + color, (u, v) => {
    const n = fbm(u, v, 24, 4, 141); const cr = Math.abs(fbm(u, v, 12, 2, 142) - 0.5) < 0.03 ? 0.7 : 1;
    return [...mul(A, (0.8 + n * 0.3) * cr), n * cr] as any;
  }, { normal: 2 });
}
export function skin(color: number) {
  const A = hex(color);
  return build('skin' + color, (u, v) => {
    const n = fbm(u, v, 16, 3, 151); const blush = fbm(u, v, 3, 2, 152);
    return [...mix(mul(A, 0.95 + n * 0.08), hex(0xd88a7a), blush * 0.15), n] as any;
  }, { normal: 0.3, size: Math.min(SIZE, 256) });
}
/** Fassade mit beleuchteten Fenstern: map + emissive (gleiche UV) */
export function facade(wall: number, seed: number) {
  const A = hex(wall);
  const lit = (u: number, v: number) => {
    const cx = Math.floor(u * 4), cy = Math.floor(v * 2); const fu = u * 4 - cx, fv = v * 2 - cy;
    const win = fu > 0.25 && fu < 0.75 && fv > 0.25 && fv < 0.75;
    const frame = win && (Math.abs(fu - 0.5) < 0.02 || Math.abs(fv - 0.5) < 0.02);
    return { win, frame, on: hash(cx, cy, seed) > 0.45, warm: hash(cx, cy, seed + 1) };
  };
  const base = build('fac' + wall + seed, (u, v) => {
    const w = lit(u, v); const n = fbm(u, v, 8, 3, seed);
    if (w.win) return [...(w.frame ? hex(0xeeeeee) : (w.on ? hex(0xffc87a) : hex(0x1a2230))), 0.2] as any;
    const plank = Math.sin(v * 60) > 0.9 ? 0.85 : 1;
    return [...mul(A, (0.85 + n * 0.2) * plank), 0.6] as any;
  }, { size: Math.min(SIZE, 256), normal: 0.8 });
  const em = build('facE' + wall + seed, (u, v) => {
    const w = lit(u, v);
    if (w.win && !w.frame && w.on) return [...mix(hex(0xffb050), hex(0xffe0a0), w.warm), 0] as any;
    return [0, 0, 0, 0];
  }, { size: Math.min(SIZE, 256) });
  return { ...base, emissive: em.map };
}
export function roof() {
  return build('roof', (u, v) => {
    const rows = 10; const r = Math.floor(v * rows); const fv = v * rows - r;
    const off = (r & 1) * 0.5; const bu = u * 8 + off; const b = Math.floor(bu);
    const t = hash(b, r, 161); const n = fbm(u, v, 16, 2, 162);
    const snowy = fv < 0.55 + n * 0.3;
    const c = snowy ? mix(hex(0xdfe8f4), hex(0xffffff), n) : mul(mix(hex(0x5a2a1e), hex(0x3a1a14), t), 0.8 + n * 0.3);
    return [...c, snowy ? 0.9 : fv] as any;
  }, { normal: 2 });
}
export function canvasText(text: string[], w = 512, h = 256, bg = '#f3ecdc', fg = '#7a1515', font = 'italic 34px Georgia, serif') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(120,100,60,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.fillStyle = fg; g.font = font; g.textBaseline = 'top';
  text.forEach((t, i) => g.fillText(t, 24, 20 + i * (h / Math.max(4, text.length + 1))));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

/** Hilfsfunktion: Standard-PBR-Material aus einem Texturset */
export function pbr(set: TexSet, o: Partial<THREE.MeshStandardMaterialParameters> & { rep?: [number, number]; normalScale?: number } = {}) {
  const { rep, normalScale, ...rest } = o;
  let map = set.map, normal = set.normal;
  if (rep) {
    map = set.map.clone(); map.repeat.set(rep[0], rep[1]); map.needsUpdate = true;
    if (normal) { normal = normal.clone(); normal.repeat.set(rep[0], rep[1]); normal.needsUpdate = true; }
  }
  const m = new THREE.MeshStandardMaterial({ map, normalMap: normal, roughness: 0.8, metalness: 0, ...rest });
  if (normal && normalScale !== undefined) m.normalScale.set(normalScale, normalScale);
  return m;
}
