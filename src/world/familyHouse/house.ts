// Das Familienhaus (Maßstab 1 Einheit = 10 cm, 10 m × 7 m Grundfläche, zwei Geschosse).
// EG: Wohnzimmer, Küche mit Essbereich, Flur mit Treppe, Gäste-WC, Türen zu Hauswirtschaftsraum
// und Garage. OG: Elternschlafzimmer, Zimmer der Tochter, Zimmer des Sohnes, Bad, Flur.
// Außen: Terrasse, Garten, Gartenhaus, Bäume, Vogelhaus, verschneite Schaukel.
// Unter dem Wohnzimmer liegt (magisch) das begehbare Wichtelhaus.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Physics, MatName } from '../../engine/physics/physics';
import * as T from '../../engine/rendering/textures';
import type { Renderer } from '../../engine/rendering/renderer';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export interface Zone { id: string; box: THREE.Box3; label: string }
export interface Spot { pos: THREE.Vector3; rotY: number }
export interface HideSpot { id: string; box: THREE.Box3; label: string; crawl?: boolean; enter?: boolean }
export interface LightSrc { light: THREE.PointLight | THREE.SpotLight; pos: THREE.Vector3; range: number; room: string; base: number; kind: 'lamp' | 'tree' | 'fire' | 'night' | 'elf' }
export interface Room { id: string; name: string; box: THREE.Box3; floor: number; lamp?: LightSrc }
export interface NavNode { id: string; pos: THREE.Vector3; links: string[] }
export interface Bed { member: string; head: THREE.Vector3; dir: THREE.Vector3; rotY: number; top: number }

export const ELF = { door: V(0.6, 0, 38), inside: V(-30, -30, 37.5), interior: new THREE.Box3(V(-39, -30.5, 31), V(-21, -25, 44)) };

export class House {
  group = new THREE.Group();
  zones = new Map<string, Zone>();
  spots = new Map<string, Spot>();
  hides: HideSpot[] = [];
  lights: LightSrc[] = [];
  rooms: Room[] = [];
  nav = new Map<string, NavNode>();
  beds: Bed[] = [];
  moon!: THREE.DirectionalLight;
  hemi!: THREE.HemisphereLight;
  treeBulbs!: THREE.InstancedMesh;
  elfDoor!: THREE.Group;
  elfHouse!: THREE.Group;
  elfDeco = new Map<string, THREE.Object3D>();
  fire: THREE.Mesh[] = [];
  hatches: { id: string; label: string; pos: THREE.Vector3 }[] = [];
  occluders: THREE.Box3[] = [];   // für Sichtlinien der Familie
  windowsGlow: THREE.Mesh[] = [];
  clock = V(49, 14, 44.4);
  private mats: Record<string, THREE.Material> = {};
  private treeColors: THREE.Color[] = [];

  constructor(public phys: Physics, public R: Renderer) {
    this.buildMaterials();
    this.buildShell();
    this.buildLiving();
    this.buildKitchen();
    this.buildHall();
    this.buildUpstairs();
    this.buildElfHouse();
    this.buildGarden();
    this.buildLights();
    this.buildNav();
    this.buildHides();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.receiveShadow === false && !(m.material as any)?.transparent) m.receiveShadow = true; });
  }

  // ------------------------------------------------------------------ Hilfen
  private buildMaterials() {
    const env = this.R.envMap;
    const m = this.mats;
    m.floor = T.pbr(T.woodFloor(), { roughness: 0.55, envMap: env, envMapIntensity: 0.4 });
    m.wpLiving = T.pbr(T.wallpaper(0xd8c7a8, 0xb59a70, 'wpl'), { roughness: 0.9 });
    m.wpKids = T.pbr(T.wallpaper(0xcfe0e8, 0xa8c4d4, 'wpk'), { roughness: 0.9 });
    m.wpDau = T.pbr(T.wallpaper(0xf0d6dc, 0xd8a8b4, 'wpd'), { roughness: 0.9 });
    m.plaster = T.pbr(T.plaster(0xe9e2d6), { roughness: 0.95 });
    m.plasterWarm = T.pbr(T.plaster(0xe6d2b8, 'plw'), { roughness: 0.95 });
    m.ceiling = T.pbr(T.plaster(0xf1ede6, 'ceil'), { roughness: 1 });
    m.tile = T.pbr(T.tiles(0xdad6cc, 6), { roughness: 0.35, envMap: env, envMapIntensity: 0.5 });
    m.tileBlue = T.pbr(T.tiles(0x9cc1cc, 10, 'tb'), { roughness: 0.3, envMap: env, envMapIntensity: 0.5 });
    m.oak = T.pbr(T.wood(0x9a6a3c), { roughness: 0.5, envMap: env, envMapIntensity: 0.4 });
    m.walnut = T.pbr(T.wood(0x5a3a22, 'wal'), { roughness: 0.45, envMap: env, envMapIntensity: 0.4 });
    m.white = T.pbr(T.wood(0xf0ece4, 'wht'), { roughness: 0.4, envMap: env, envMapIntensity: 0.4 });
    m.sofa = new THREE.MeshPhysicalMaterial({ map: T.fabric(0x7a2e2e, 60, 'sofa').map, normalMap: T.fabric(0x7a2e2e, 60, 'sofa').normal, roughness: 0.95, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xd08080) });
    m.linen = T.pbr(T.fabric(0xece6da, 80, 'lin'), { roughness: 0.95 });
    m.blanketP = T.pbr(T.plaid(0x8a2b2b, 0x5a1a1a, 0xe8d8b8), { roughness: 1 });
    m.blanketD = T.pbr(T.knit(0xe58fa6, 'bd'), { roughness: 1 });
    m.blanketS = T.pbr(T.plaid(0x2f5f8a, 0x1f3f5a, 0xf2c14e), { roughness: 1 });
    m.rug = T.pbr(T.rug(), { roughness: 1 });
    m.brick = T.pbr(T.brick(), { roughness: 0.9 });
    m.stone = T.pbr(T.stone(), { roughness: 0.8 });
    m.curtain = T.pbr(T.fabric(0x2f4f3a, 30, 'cur'), { roughness: 1, side: THREE.DoubleSide });
    m.glass = new THREE.MeshStandardMaterial({ color: 0x9fb8d8, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, envMap: env, envMapIntensity: 1 });
    m.metal = new THREE.MeshStandardMaterial({ color: 0xc8c8cc, metalness: 1, roughness: 0.25, envMap: env });
    m.steel = T.pbr(T.metal(0xb8bcc0), { metalness: 0.9, roughness: 0.3, envMap: env });
    m.porcelain = new THREE.MeshStandardMaterial({ color: 0xf8f8f6, roughness: 0.15, envMap: env, envMapIntensity: 0.8 });
    m.snow = T.pbr(T.snow(), { roughness: 0.9 });
    m.bark = T.pbr(T.bark(), { roughness: 1 });
    m.needles = new THREE.MeshStandardMaterial({ color: 0x1d4a2c, roughness: 0.85, map: T.fabric(0x2a6a3a, 90, 'ndl').map, normalMap: T.fabric(0x2a6a3a, 90, 'ndl').normal, flatShading: false });
    m.counter = T.pbr(T.stone(), { roughness: 0.3, color: 0xdedad2, envMap: env, envMapIntensity: 0.6 });
    m.cabinet = T.pbr(T.wood(0x3f5a4c, 'cab'), { roughness: 0.5 });
    m.toy = new THREE.MeshStandardMaterial({ color: 0xc8342b, roughness: 0.4 });
  }
  /** Quader mit maßstabsgerechten UVs (keine gestreckten Texturen) und optionalem Kollisionskörper */
  box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, col: MatName | null = 'wood', extra: any = {}, tile = 10, rotY = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile); }
    const mm = new THREE.Mesh(g, mat); mm.position.set(x, y + h / 2, z); mm.rotation.y = rotY; mm.castShadow = true; mm.receiveShadow = true;
    this.group.add(mm);
    if (col) this.phys.addStaticBox(V(x, y + h / 2, z), V(w / 2, h / 2, d / 2), col, extra, rotY);
    return mm;
  }
  rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, col: MatName | null = 'fabric', extra: any = {}) {
    const mm = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat); mm.position.set(x, y + h / 2, z); mm.castShadow = true; mm.receiveShadow = true; this.group.add(mm);
    if (col) this.phys.addStaticBox(V(x, y + h / 2, z), V(w / 2, h / 2, d / 2), col, extra);
    return mm;
  }
  zone(id: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, label = '') { this.zones.set(id, { id, box: new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1)), label }); }
  spot(id: string, x: number, y: number, z: number, rotY = 0) { this.spots.set(id, { pos: V(x, y, z), rotY }); }
  occ(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { this.occluders.push(new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1))); }

  /** Wand entlang X (bei z) oder Z (bei x) mit Öffnungen [a0,a1,y0,y1] */
  wall(axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, h: number, mat: THREE.Material, openings: [number, number, number, number][] = [], t = 1) {
    const segs: [number, number, number, number][] = [];
    let cur = a0;
    openings.sort((p, q) => p[0] - q[0]);
    for (const [o0, o1, oy0, oy1] of openings) {
      if (o0 > cur) segs.push([cur, o0, y0, y0 + h]);
      if (oy0 > y0) segs.push([o0, o1, y0, oy0]);
      if (oy1 < y0 + h) segs.push([o0, o1, oy1, y0 + h]);
      cur = o1;
    }
    if (cur < a1) segs.push([cur, a1, y0, y0 + h]);
    for (const [s0, s1, sy0, sy1] of segs) {
      const L = s1 - s0, H = sy1 - sy0, c = (s0 + s1) / 2;
      if (axis === 'x') { this.box(L, H, t, mat, c, sy0, at, 'wood', { surface: 'wood' }, 12); this.occ(s0, sy0, at - t / 2, s1, sy1, at + t / 2); }
      else { this.box(t, H, L, mat, at, sy0, c, 'wood', { surface: 'wood' }, 12); this.occ(at - t / 2, sy0, s0, at + t / 2, sy1, s1); }
    }
  }
  private windowPane(axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number) {
    const w = a1 - a0, h = y1 - y0, c = (a0 + a1) / 2;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mats.glass);
    glass.position.set(axis === 'x' ? c : at, y0 + h / 2, axis === 'x' ? at : c); if (axis === 'z') glass.rotation.y = Math.PI / 2;
    this.group.add(glass);
    const fr = this.mats.white;
    const f = (fw: number, fh: number, x: number, y: number, z: number) => this.box(axis === 'x' ? fw : 1.3, fh, axis === 'x' ? 1.3 : fw, fr, x, y, z, null);
    if (axis === 'x') { f(w, 0.5, c, y0 - 0.25, at); f(w, 0.5, c, y1 - 0.25, at); f(0.4, h, a0, y0, at); f(0.4, h, a1, y0, at); f(0.35, h, c, y0, at); f(w, 0.35, c, y0 + h * 0.62, at); }
    else { f(w, 0.5, at, y0 - 0.25, c); f(w, 0.5, at, y1 - 0.25, c); f(0.4, h, at, y0, a0); f(0.4, h, at, y0, a1); f(0.35, h, at, y0, c); f(w, 0.35, at, y0 + h * 0.62, c); }
  }
  private door(axis: 'x' | 'z', at: number, a0: number, a1: number, y: number, open: number, mat = this.mats.white) {
    // Türblatt halb geöffnet (Menschen und Nisse passen durch); Zarge
    const w = a1 - a0;
    const leaf = new THREE.Group();
    const p = this.box(w - 0.3, 20.5, 0.4, mat, (w - 0.3) / 2, 0, 0, null); leaf.add(p); p.position.set((w - 0.3) / 2, 10.25, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), this.mats.metal); knob.position.set(w - 1.2, 10, 0.4); leaf.add(knob);
    if (axis === 'x') { leaf.position.set(a0 + 0.15, y, at); leaf.rotation.y = -open; } else { leaf.position.set(at, y, a0 + 0.15); leaf.rotation.y = Math.PI / 2 + open; }
    this.group.add(leaf);
    return leaf;
  }

  // ------------------------------------------------------------------ Rohbau
  private buildShell() {
    const m = this.mats;
    // Böden EG
    this.box(50, 1, 45, m.floor, 25, -1, 22.5, 'wood', { surface: 'wood' }, 20);
    this.box(50, 1, 45, m.tile, 75, -1, 22.5, 'tile', { surface: 'tile' }, 12);
    this.box(100, 1, 25, m.floor, 50, -1, 57.5, 'wood', { surface: 'wood' }, 20);
    // Decke EG / Boden OG (mit Treppenloch x 58–95, z 61–70)
    const slab = (x0: number, z0: number, x1: number, z1: number, mat: THREE.Material, surf: MatName) => {
      this.box(x1 - x0, 1, z1 - z0, mat, (x0 + x1) / 2, 26, (z0 + z1) / 2, surf, { surface: surf }, 20);
      const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m.ceiling); c.rotation.x = Math.PI / 2; c.position.set((x0 + x1) / 2, 25.98, (z0 + z1) / 2); this.group.add(c);
    };
    slab(0, 0, 100, 45, m.floor, 'wood'); slab(0, 45, 30, 70, m.tileBlue, 'tile'); slab(30, 45, 100, 61, m.floor, 'wood'); slab(30, 61, 58, 70, m.floor, 'wood'); slab(95, 61, 100, 70, m.floor, 'wood');
    // Dach-Decke OG
    const top = new THREE.Mesh(new THREE.PlaneGeometry(100, 70), m.ceiling); top.rotation.x = Math.PI / 2; top.position.set(50, 53, 35); this.group.add(top);
    this.phys.addStaticBox(V(50, 53.5, 35), V(50, 0.5, 35), 'wood');
    // Außenwände EG (Fenster & Türen)
    const ext = m.plasterWarm;
    this.wall('x', 0, 0, 100, 0, 26, m.wpLiving, [[6, 15, 0, 21], [22, 32, 8, 21], [70, 85, 11, 21]]);
    this.windowPane('x', 0, 22, 32, 8, 21); this.windowPane('x', 0, 70, 85, 11, 21); this.windowPane('x', 0, 6, 15, 0.5, 21);
    this.wall('z', 0, 0, 70, 0, 26, m.wpLiving, [[6, 16, 9, 20]]); this.windowPane('z', 0, 6, 16, 9, 20);
    this.wall('z', 100, 0, 70, 0, 26, ext, [[20, 32, 9, 21], [50, 58, 0, 21]]); this.windowPane('z', 100, 20, 32, 9, 21);
    this.wall('x', 70, 0, 100, 0, 26, ext, [[30, 39, 0, 21], [45, 52, 9, 21]]); this.windowPane('x', 70, 45, 52, 9, 21);
    // Innenwände EG
    this.wall('x', 45, 0, 100, 0, 26, m.plaster, [[20, 29, 0, 21.5], [62, 71, 0, 21.5]]);
    this.wall('z', 50, 0, 45, 0, 26, m.plaster, [[12, 36, 0, 22]]);
    this.wall('z', 15, 45, 70, 0, 26, m.plaster, [[52, 60, 0, 21.5]]);
    this.door('x', 45, 20, 29, 0, 1.4); this.door('x', 45, 62, 71, 0, -1.3);
    this.box(8, 21, 0.4, m.white, 15.2, 0, 56, 'wood', {}, 10, Math.PI / 2); // WC-Tür geschlossen
    this.box(0.4, 21, 8, m.white, 99.6, 0, 54, 'wood'); // Tür zur Garage (geschlossen)
    this.label('Garage', V(99.3, 18, 54), -Math.PI / 2); this.label('Gäste-WC', V(15.5, 18, 56), Math.PI / 2);
    this.box(9, 21, 0.6, m.walnut, 34.5, 0, 69.6, 'wood'); // Haustür
    // Außenwände OG
    this.wall('x', 0, 0, 100, 27, 26, m.plaster, [[25, 35, 36, 47], [52, 62, 36, 47], [80, 90, 36, 47]]);
    this.windowPane('x', 0, 25, 35, 36, 47); this.windowPane('x', 0, 52, 62, 36, 47); this.windowPane('x', 0, 80, 90, 36, 47);
    this.wall('z', 0, 0, 70, 27, 26, m.plaster, [[52, 60, 38, 47]]); this.windowPane('z', 0, 52, 60, 38, 47);
    this.wall('z', 100, 0, 70, 27, 26, m.plaster, [[15, 25, 36, 47]]); this.windowPane('z', 100, 15, 25, 36, 47);
    this.wall('x', 70, 0, 100, 27, 26, m.plaster, [[40, 50, 38, 47]]); this.windowPane('x', 70, 40, 50, 38, 47);
    // Innenwände OG
    this.wall('x', 45, 0, 100, 27, 26, m.plaster, [[31, 39, 27, 48.5], [44, 52, 27, 48.5], [84, 92, 27, 48.5]]);
    this.wall('z', 40, 0, 45, 27, 26, m.plaster); this.wall('z', 70, 0, 45, 27, 26, m.plaster);
    this.wall('z', 30, 45, 70, 27, 26, m.plaster, [[47, 55, 27, 48.5]]);
    this.door('x', 45, 31, 39, 27, 1.2); this.door('x', 45, 44, 52, 27, 1.0); this.door('x', 45, 84, 92, 27, -1.1); this.door('z', 30, 47, 55, 27, 1.3);
    // Treppe: 14 Stufen von x=58 (EG) bis x=95 (OG), z 61–69
    const n = 14, rise = 27 / n, run = 37 / n;
    for (let i = 0; i < n; i++) {
      const x = 58 + run * i + run / 2;
      this.box(run, rise * (i + 1), 8, i % 2 ? m.oak : m.oak, x, 0, 65, 'wood', { climbable: true, surface: 'wood' }, 10);
    }
    this.zone('stairs', 58, 0, 61, 95, 28, 69);
    // Geländer OG
    for (let x = 58; x <= 95; x += 2.5) this.box(0.4, 9, 0.4, m.white, x, 27, 61, null);
    this.box(38, 0.8, 0.8, m.walnut, 76.5, 36, 61, 'wood'); this.phys.addStaticBox(V(76.5, 31.5, 61), V(19, 4.5, 0.3), 'wood');
    this.box(0.8, 0.8, 9, m.walnut, 58, 36, 65.5, 'wood'); this.phys.addStaticBox(V(58, 31.5, 65.5), V(0.3, 4.5, 4.5), 'wood');
    this.spot('rail_1', 66, 36.8, 61); this.spot('rail_2', 76, 36.8, 61); this.spot('rail_3', 86, 36.8, 61);
    // Räume
    const room = (id: string, name: string, x0: number, z0: number, x1: number, z1: number, floor: number) => this.rooms.push({ id, name, floor, box: new THREE.Box3(V(x0, floor * 27 - 1, z0), V(x1, floor * 27 + 26, z1)) });
    room('living', 'Wohnzimmer', 0, 0, 50, 45, 0); room('kitchen', 'Küche', 50, 0, 100, 45, 0); room('hall', 'Flur', 15, 45, 100, 70, 0); room('wc', 'Gäste-WC', 0, 45, 15, 70, 0);
    room('parents', 'Elternschlafzimmer', 0, 0, 40, 45, 1); room('daughter', 'Zimmer der Tochter', 40, 0, 70, 45, 1); room('son', 'Zimmer des Sohnes', 70, 0, 100, 45, 1);
    room('bath', 'Badezimmer', 0, 45, 30, 70, 1); room('uhall', 'Flur oben', 30, 45, 100, 70, 1);
    room('elf', 'Wichtelhaus', -40, 31, -20, 44, -1);
    this.rooms[this.rooms.length - 1].box.min.y = -31; this.rooms[this.rooms.length - 1].box.max.y = -24;
  }
  label(text: string, pos: THREE.Vector3, rotY: number) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = '#e8e2d6'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#3a2a1a'; g.font = 'bold 34px Georgia'; g.textAlign = 'center'; g.fillText(text, 128, 44);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })); p.position.copy(pos); p.rotation.y = rotY; this.group.add(p);
  }

  // ------------------------------------------------------------------ Wohnzimmer
  private buildLiving() {
    const m = this.mats;
    // Teppich
    const rug = new THREE.Mesh(new THREE.BoxGeometry(26, 0.12, 28), m.rug); rug.position.set(21, 0.06, 26); rug.receiveShadow = true; this.group.add(rug);
    this.phys.addStaticBox(V(21, 0.06, 26), V(13, 0.06, 14), 'carpet', { surface: 'carpet' });
    // Sofa (Sitzhöhe 4,5; darunter 1,0 Freiraum zum Verstecken)
    const sx = 34, sz = 26;
    this.rbox(7, 2.6, 20, 0.6, m.sofa, sx, 1.0, sz, 'fabric', { climbable: true, surface: 'fabric' });
    this.rbox(6.2, 1.4, 9.4, 0.6, m.sofa, sx - 0.5, 3.4, sz - 4.9, 'fabric', { surface: 'fabric' });
    this.rbox(6.2, 1.4, 9.4, 0.6, m.sofa, sx - 0.5, 3.4, sz + 4.9, 'fabric', { surface: 'fabric' });
    this.rbox(2.2, 7, 21, 0.8, m.sofa, sx + 3.4, 1.0, sz, 'fabric', { climbable: true, surface: 'fabric' });
    this.rbox(7.5, 5, 2, 0.8, m.sofa, sx, 1.0, sz - 10.5, 'fabric', { climbable: true, surface: 'fabric' });
    this.rbox(7.5, 5, 2, 0.8, m.sofa, sx, 1.0, sz + 10.5, 'fabric', { climbable: true, surface: 'fabric' });
    for (const dz of [-10.5, 10.5]) for (const dx of [-3, 3]) this.box(0.6, 1, 0.6, m.walnut, sx + dx, 0, sz + dz, 'wood');
    const cushion = this.rbox(1.6, 4.5, 4.5, 0.7, T.pbr(T.knit(0xe8c46a, 'cus')), sx + 2, 4.4, sz + 5, null); cushion.rotation.z = 0.25;
    const throwB = this.rbox(5, 0.4, 6, 0.2, m.blanketP, sx - 0.5, 4.8, sz - 5, null); throwB.rotation.z = 0.06;
    this.occ(sx - 3.5, 1, sz - 11.5, sx + 4.5, 7, sz + 11.5);
    this.zone('sofa_seat', sx - 3.2, 4.5, sz - 9.5, sx + 2.4, 7.5, sz + 9.5, 'Sofa');
    // Couchtisch
    this.box(8, 0.6, 10, m.walnut, 18, 4.1, 26, 'wood', { surface: 'wood' }, 8);
    for (const dx of [-3.4, 3.4]) for (const dz of [-4.4, 4.4]) this.box(0.6, 4.1, 0.6, m.walnut, 18 + dx, 0, 26 + dz, 'wood', { climbable: true });
    this.box(7, 0.3, 9, m.walnut, 18, 1.2, 26, 'wood', { surface: 'wood' }, 8);
    this.zone('coffee_table', 14.2, 4.6, 21.2, 21.8, 9, 30.8, 'Couchtisch');
    this.spot('coffee_center', 18, 4.75, 26);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.2, 16), new THREE.MeshStandardMaterial({ color: 0xc8342b, roughness: 0.6 })); candle.position.set(20.5, 5.8, 29); this.group.add(candle);
    this.phys.addStaticBox(V(20.5, 5.8, 29), V(0.6, 1.1, 0.6), 'wood');
    // Kamin an der Westwand (offene Feuerstelle mit Funkenschutzgitter)
    this.box(4, 12, 3, m.brick, 2, 0, 21.5, 'ceramic', {}, 6); this.box(4, 12, 3, m.brick, 2, 0, 32.5, 'ceramic', {}, 6);
    this.box(4, 4, 8, m.brick, 2, 8, 27, 'ceramic', {}, 6);
    this.box(1, 8, 8, new THREE.MeshStandardMaterial({ color: 0x140c08, roughness: 1 }), 0.6, 0, 27, 'ceramic');
    this.box(5.5, 0.8, 16, m.stone, 2.75, 12, 27, 'ceramic', { surface: 'tile' }, 8);
    this.box(4.5, 14, 10, m.brick, 2.25, 12.8, 27, 'ceramic', {}, 6);
    this.box(6, 0.4, 16, m.stone, 6.5, 0, 27, 'ceramic', { surface: 'tile' }, 8);
    for (let i = 0; i < 9; i++) { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), m.steel); bar.position.set(4.6, 3.4, 23.4 + i * 0.9); this.group.add(bar); }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 8), m.steel); rail.position.set(4.6, 6.4, 27); this.group.add(rail);
    this.phys.addStaticBox(V(4.6, 3.2, 27), V(0.2, 3.2, 4), 'metal');
    for (let i = 0; i < 3; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5, 8), m.bark); lg.rotation.z = Math.PI / 2; lg.rotation.y = (i - 1) * 0.4; lg.position.set(2.6, 1.0 + (i === 1 ? 0.8 : 0), 25 + i * 2); this.group.add(lg); }
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.6, 8, 1, true), flameMat); f.position.set(2.5, 2.5, 24.6 + i * 1.2); this.group.add(f); this.fire.push(f); }
    this.zone('mantel', 0, 12.8, 19.5, 5.5, 16, 34.5, 'Kaminsims'); this.spot('mantel', 3, 12.8, 27);
    // Strümpfe am Kaminsims
    ['Mama', 'Papa', 'Tochter', 'Sohn'].forEach((_, i) => { const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.9, 2.2, 4, 10), T.pbr(T.knit([0xc8342b, 0x2f6b4f, 0xe8e2d4, 0x2f5f8a][i], 'stk'))); s.position.set(5.4, 10.2, 21 + i * 4); this.group.add(s); });
    // Familienfotos und Uhr auf dem Sideboard
    this.box(14, 8, 3.5, m.walnut, 41, 0, 43.2, 'wood', { climbable: true, surface: 'wood' }, 8);
    this.zone('sideboard', 34.2, 8, 41.6, 47.8, 11, 44.8, 'Sideboard');
    for (let i = 0; i < 3; i++) this.photoFrame(V(36 + i * 4, 8, 43.8), i);
    this.box(2.4, 4, 1.4, m.walnut, 46.5, 8, 44, 'wood');
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshStandardMaterial({ color: 0xf6f0e0, roughness: 0.5 })); face.position.set(46.5, 10.6, 43.25); face.rotation.y = Math.PI; this.group.add(face);
    this.clock.set(46.5, 10.6, 43.3);
    // Blumentopf (Versteck)
    this.box(3, 3.5, 3, m.brick, 47, 0, 39, 'ceramic', { climbable: true }, 4);
    for (let i = 0; i < 9; i++) { const lf = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.8 })); lf.scale.set(0.4, 1.2, 1); lf.position.set(47 + Math.cos(i) * 1.2, 5 + i * 0.5, 39 + Math.sin(i * 1.7) * 1.2); lf.rotation.set(i, i * 2, 0.5); this.group.add(lf); }
    // Bücherregal: begehbare Regalböden, kletterbare Seitenwangen, Bücherreihen als Versteck
    this.box(12, 20.5, 0.5, m.oak, 9, 0, 44.55, 'wood', {}, 8);
    this.box(0.6, 20.5, 4.4, m.oak, 3.3, 0, 42.6, 'wood', { climbable: true }, 8); this.box(0.6, 20.5, 4.4, m.oak, 14.7, 0, 42.6, 'wood', { climbable: true }, 8);
    for (let s2 = 0; s2 < 5; s2++) this.box(11.4, 0.5, 4.4, m.oak, 9, s2 * 4.5, 42.6, 'wood', { surface: 'wood' }, 8);
    this.box(12, 0.5, 4.6, m.oak, 9, 20.5, 42.6, 'wood', { surface: 'wood' }, 8);
    this.books(V(9, 0.5, 43.4), 11, 4);
    for (let r = 0; r < 4; r++) this.phys.addStaticBox(V(9, 0.5 + r * 4.5 + 1.4, 43.5), V(5.5, 1.4, 0.85), 'paper');
    this.zone('shelf_top', 3, 21, 40.4, 15, 24, 44.8, 'Regal oben'); this.spot('rope_shelf', 13.5, 21, 42.2);
    // Fenstervorhänge (Versteck)
    for (const x of [21, 33]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(4, 22, 12, 1), m.curtain); const p = c.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 3) * 0.35); c.geometry.computeVertexNormals(); c.position.set(x, 11, 1.6); this.group.add(c); this.phys.addStaticBox(V(x, 11, 1.6), V(2, 11, 0.3), 'fabric', { climbable: true, surface: 'fabric' }); }
    // Sessel
    this.rbox(7, 3.5, 7, 0.8, m.sofa, 42, 1.2, 33, 'fabric', { climbable: true });
    this.rbox(1.8, 6, 7, 0.8, m.sofa, 45.2, 1.2, 33, 'fabric', { climbable: true });
    // Weihnachtsbaum in der Ecke
    this.christmasTree(V(43, 0, 8));
    // Wichteltür-Position (entsteht am 30. November)
    this.zone('magic_spot', 0, 0, 34, 6, 4, 42, 'Magischer Wichtelzugang');
    this.zone('living_floor', 1, 0, 1, 49, 3, 44, 'Wohnzimmerboden');
    this.zone('parade', 14, 0, 2, 34, 3, 12, 'vor dem Weihnachtsbaum');
    this.zone('rug_battle', 9, 0, 13, 33, 3, 39, 'auf dem Teppich');
    this.zone('under_tree', 33, 0, 1, 50, 4, 18, 'unter dem Weihnachtsbaum');
    this.zone('under_sofa', 30.5, 0, 16.5, 37.5, 1.5, 35.5, 'unter dem Sofa');
    // Weihnachtsbaum-Anker (ungewöhnliche Dekoration)
    [[38.5, 5, 8], [43, 6, 3.2], [47.4, 5, 10], [41, 8, 11.8], [45.6, 9, 6], [40.2, 11, 6]].forEach(([x, y, z], i) => this.spot('tree_' + (i + 1), x, y, z));
    for (let i = 0; i < 4; i++) this.spot('gift_' + (i + 1), 35 + i * 3, 0, 16);
    this.spot('cat_flap', 10.5, 0, 2.5, 0);
    // Katzenklappe in der Terrassentür
    const flap = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 0.3), new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.4 })); flap.position.set(10.5, 1.8, 0.3); this.group.add(flap);
    this.phys.addStaticBox(V(10.5, 10.5, 0), V(4.5, 10.5, 0.4), 'wood');
  }
  private books(origin: THREE.Vector3, width: number, rows: number) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, map: T.paper(0xffffff, false, 'bk').map });
    const count = rows * 28;
    const im = new THREE.InstancedMesh(geo, mat, count);
    const d = new THREE.Object3D(); const col = new THREE.Color(); let k = 0;
    for (let r = 0; r < rows; r++) {
      let x = origin.x - width / 2 + 0.3;
      while (x < origin.x + width / 2 - 0.6 && k < count) {
        const w = 0.3 + Math.random() * 0.35, h = 2.4 + Math.random() * 1.3;
        d.position.set(x + w / 2, origin.y + r * 4.5 + h / 2, origin.z); d.scale.set(w, h, 2 + Math.random() * 0.4); d.rotation.set(0, 0, Math.random() < 0.08 ? 0.2 : 0); d.updateMatrix();
        im.setMatrixAt(k, d.matrix); im.setColorAt(k, col.setHSL(Math.random(), 0.45, 0.25 + Math.random() * 0.2)); k++; x += w + 0.04;
        if (Math.random() < 0.05) x += 1.5;
      }
    }
    im.count = k; im.castShadow = true; im.receiveShadow = true; this.group.add(im);
  }
  private photoFrame(pos: THREE.Vector3, i: number) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 160); grd.addColorStop(0, ['#8fb8d8', '#d8a878', '#a8c8a0'][i]); grd.addColorStop(1, '#f0e8d8'); g.fillStyle = grd; g.fillRect(0, 0, 128, 160);
    const ppl = i === 0 ? 4 : i === 1 ? 2 : 3;
    for (let p = 0; p < ppl; p++) { const x = 20 + p * (90 / ppl) + 10; const h = p < 2 ? 70 : 50; g.fillStyle = ['#7d3f6a', '#24405e', '#e58fa6', '#3f7d5a'][p % 4]; g.fillRect(x - 9, 150 - h, 18, h - 15); g.fillStyle = '#f1c7a8'; g.beginPath(); g.arc(x, 150 - h - 2, 10, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const fr = new THREE.Group();
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 0.3), this.mats.walnut); fr.add(back);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.7), new THREE.MeshStandardMaterial({ map: t, roughness: 0.3 })); pic.position.z = -0.16; pic.rotation.y = Math.PI; fr.add(pic);
    fr.position.set(pos.x, pos.y + 1.6, pos.z); fr.rotation.x = 0.12; this.group.add(fr);
  }
  private christmasTree(base: THREE.Vector3) {
    const m = this.mats;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 22, 10), m.bark); trunk.position.set(base.x, 11, base.z); trunk.castShadow = true; this.group.add(trunk);
    this.phys.addStaticBox(V(base.x, 11, base.z), V(0.5, 11, 0.5), 'wood', { climbable: true, surface: 'wood' });
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 2, 16), new THREE.MeshStandardMaterial({ color: 0x8a1f1f, roughness: 0.5, metalness: 0.3 })); stand.position.set(base.x, 1, base.z); this.group.add(stand);
    this.phys.addStaticBox(V(base.x, 1, base.z), V(2, 1, 2), 'metal');
    const tiers = 9;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers; const r = 6.6 * (1 - t) + 0.7; const h = 4.6 - t * 1.6; const y = 3 + t * 17.5;
      const g = new THREE.ConeGeometry(r, h, 30, 3, true);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), z = p.getZ(k), yy = p.getY(k);
        const a = Math.atan2(z, x); const tip = (yy < -h / 2 + 0.01) ? 1 : 0;
        const j = 1 + (Math.sin(a * 15 + i) * 0.12 + (T.hash(k, i, 5) - 0.5) * 0.25) * (0.4 + tip);
        p.setXYZ(k, x * j, yy - tip * (T.hash(k, i, 7) * 0.8), z * j);
      }
      g.computeVertexNormals();
      const c = new THREE.Mesh(g, m.needles); c.position.set(base.x, y, base.z); c.rotation.y = i * 0.7; c.castShadow = true; this.group.add(c);
    }
    // Kugeln (Klarlack, metallisch)
    const ornGeo = new THREE.SphereGeometry(0.45, 14, 10);
    const ornMat = new THREE.MeshPhysicalMaterial({ roughness: 0.15, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.1, envMap: this.R.envMap, envMapIntensity: 1.2 });
    const N = 46; const orn = new THREE.InstancedMesh(ornGeo, ornMat, N);
    const d = new THREE.Object3D(); const col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const t = 0.08 + (i / N) * 0.85; const r = (6.6 * (1 - t) + 0.7) * 0.85; const a = i * 2.4;
      d.position.set(base.x + Math.cos(a) * r, 2.5 + t * 18, base.z + Math.sin(a) * r); d.scale.setScalar(0.8 + T.hash(i, 1, 9) * 0.5); d.updateMatrix();
      orn.setMatrixAt(i, d.matrix); orn.setColorAt(i, col.set([0xb3201b, 0xd4af37, 0xc0c0c8, 0x1f5a8a][i % 4]));
    }
    orn.castShadow = true; this.group.add(orn);
    // Lichterkette als Spirale (selbstleuchtend → Bloom)
    const NB = 90; const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), NB);
    for (let i = 0; i < NB; i++) {
      const t = i / NB; const r = (6.6 * (1 - t) + 0.7) * 0.92; const a = t * Math.PI * 2 * 7;
      d.position.set(base.x + Math.cos(a) * r, 2.2 + t * 18.5, base.z + Math.sin(a) * r); d.scale.setScalar(1); d.updateMatrix();
      bulbs.setMatrixAt(i, d.matrix); const c = new THREE.Color(0xffc070).multiplyScalar(2.5); bulbs.setColorAt(i, c); this.treeColors.push(c);
    }
    this.treeBulbs = bulbs; this.group.add(bulbs);
    // Stern
    const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.6 : 1.4; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xffd35a, emissive: 0xffb020, emissiveIntensity: 1.6, metalness: 0.5, roughness: 0.3 }));
    star.position.set(base.x, 23.2, base.z); this.group.add(star);
    // Geschenke unter dem Baum (Verstecke)
    const kinds = ['stripe', 'star', 'dots'] as const;
    [[37, 3.5, 3, 3, 0xc8342b], [47.5, 4, 3.5, 3, 0x2f6b4f], [40, 13.5, 3.5, 2.5, 0x2f5f8a], [47, 13, 3, 4, 0xd4af37], [36.5, 9, 2.5, 2, 0x8a4fb0]].forEach(([x, z, w, hh, c], i) => {
      const mat = T.pbr(T.wrapping(c, 0xf6efe2, kinds[i % 3]), { roughness: 0.6 });
      this.box(w, hh, w * 0.9, mat, x, 0, z, 'paper', { climbable: true }, w);
      this.box(w + 0.05, 0.3, 0.4, new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.4, roughness: 0.4 }), x, hh - 0.15, z, null);
    });
  }

  // ------------------------------------------------------------------ Küche & Essbereich
  private buildKitchen() {
    const m = this.mats;
    // Esstisch mit Tischdecke (Tischdecke ist kletterbar)
    this.box(16, 0.6, 9, m.oak, 70, 7.2, 22, 'wood', { surface: 'wood' }, 8);
    for (const dx of [-7, 7]) for (const dz of [-3.8, 3.8]) this.box(0.7, 7.2, 0.7, m.oak, 70 + dx, 0, 22 + dz, 'wood');
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(17, 0.1, 10), T.pbr(T.plaid(0xe8e2d4, 0xc8342b, 0x2f6b4f), { roughness: 1 })); cloth.position.set(70, 7.85, 22); cloth.receiveShadow = true; this.group.add(cloth);
    for (const s of [-1, 1]) { const flap = new THREE.Mesh(new THREE.PlaneGeometry(17, 2.5), cloth.material as THREE.Material); flap.position.set(70, 6.6, 22 + s * 5); if (s < 0) flap.rotation.y = Math.PI; this.group.add(flap); this.phys.addStaticBox(V(70, 6.6, 22 + s * 5.05), V(8.5, 1.25, 0.1), 'fabric', { climbable: true }); }
    for (const s of [-1, 1]) this.phys.addStaticBox(V(70 + s * 8.4, 3.9, 22), V(0.1, 3.9, 4.5), 'fabric', { climbable: true });
    // "Tischdecken-Bahn" bis zum Boden an einer Seite (zum Hochklettern)
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(3, 7.8), cloth.material as THREE.Material); runner.position.set(64, 3.95, 27.1); this.group.add(runner);
    this.phys.addStaticBox(V(64, 3.95, 27.15), V(1.5, 3.95, 0.1), 'fabric', { climbable: true });
    this.zone('dining_table', 62.2, 7.8, 17.8, 77.8, 11, 26.2, 'Esstisch');
    this.spot('dining_center', 70, 7.9, 22);
    for (const [x, z, r] of [[64, 15, 0], [76, 15, 0], [64, 29, Math.PI], [76, 29, Math.PI]] as const) this.chair(x, z, r);
    // Küchenzeile an der Ostwand + Südwand
    this.box(6, 8.6, 32, m.cabinet, 97, 0, 18, 'wood', { climbable: true }, 6);
    this.box(6.4, 0.5, 32.4, m.counter, 96.8, 8.6, 18, 'ceramic', { surface: 'tile' }, 8);
    this.box(22, 8.6, 6, m.cabinet, 83, 0, 3, 'wood', { climbable: true }, 6);
    this.box(22.4, 0.5, 6.4, m.counter, 83, 8.6, 3.2, 'ceramic', { surface: 'tile' }, 8);
    this.box(4, 7, 15, m.cabinet, 98, 17, 11, 'wood', {}, 6);
    const sink = new THREE.Mesh(new THREE.BoxGeometry(4, 0.6, 5), m.steel); sink.position.set(96.8, 9.1, 10); this.group.add(sink);
    const tap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.15, 6, 12, Math.PI), m.metal); tap.position.set(98.6, 10, 10); tap.rotation.y = Math.PI / 2; this.group.add(tap);
    this.zone('counter', 93.8, 9.1, 3, 99.8, 12, 33.5, 'Arbeitsplatte');
    this.spot('counter_mid', 96.5, 9.1, 24);
    // Kühlschrank
    this.box(7, 19, 6.5, m.white, 96.5, 0, 39, 'metal', {}, 8);
    // Herd mit Backofen-Front
    const oven = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1, metalness: 0.5, envMap: this.R.envMap })); oven.position.set(93.95, 3.6, 26); oven.rotation.y = -Math.PI / 2; this.group.add(oven);
    // Brotkorb & Obstschale
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.porcelain); bowl.position.set(96.5, 10.9, 30); bowl.rotation.x = Math.PI; this.group.add(bowl);
    this.zone('kitchen_floor', 52, 0, 31, 92, 12, 44, 'Küchenboden');
    this.spot('pyramid', 72, 0, 37);
  }
  private chair(x: number, z: number, r: number) {
    const m = this.mats; const s = r ? -1 : 1;
    this.box(4.4, 0.5, 4.4, m.oak, x, 4.3, z, 'wood', { surface: 'wood' }, 6);
    for (const dx of [-1.9, 1.9]) for (const dz of [-1.9, 1.9]) this.box(0.4, 4.3, 0.4, m.oak, x + dx, 0, z + dz, 'wood', { climbable: true });
    this.box(4.4, 5.5, 0.4, m.oak, x, 4.8, z - s * 2, 'wood', { climbable: true }, 6);
  }

  // ------------------------------------------------------------------ Flur
  private buildHall() {
    const m = this.mats;
    const mat = new THREE.Mesh(new THREE.BoxGeometry(10, 0.15, 5), T.pbr(T.fabric(0x6a4a2a, 30, 'mat'))); mat.position.set(34.5, 0.07, 66); this.group.add(mat);
    this.phys.addStaticBox(V(34.5, 0.07, 66), V(5, 0.07, 2.5), 'carpet', { surface: 'carpet' });
    // Schuhregal + Garderobe
    this.box(9, 4, 3, m.oak, 45, 0, 68, 'wood', { climbable: true, surface: 'wood' }, 6);
    this.zone('shoe_rack', 40.5, 4, 66.5, 49.5, 7, 69.5, 'Schuhregal');
    for (let i = 0; i < 4; i++) { const hk = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), m.metal); hk.position.set(42 + i * 2.2, 18, 69.4); this.group.add(hk); }
    const coat = new THREE.Mesh(new THREE.CapsuleGeometry(2, 7, 4, 10), T.pbr(T.fabric(0x3a3a4a, 40, 'coat'))); coat.position.set(44, 13.5, 68.4); coat.scale.z = 0.5; this.group.add(coat);
    // Schuhkarton (Versteck)
    this.box(4, 2.2, 2.6, T.pbr(T.paper(0xc9a06a, false, 'sbox')), 22, 0, 67.5, 'paper', { climbable: true }, 4);
    // Nikolausstiefel-Plätze und Fußspuren
    for (let i = 0; i < 4; i++) this.spot('boot_' + (i + 1), 22 + i * 4, 0, 50);
    this.zone('hall_line', 18, 0, 47, 57, 4, 60, 'Flur');
    ['fp_1', 'fp_2', 'fp_3', 'fp_4'].forEach((id, i) => this.spot(id, 30 + i * 6, 0.02, 52 + (i % 2) * 2));
    this.zone('hall_floor', 16, 0, 46, 99, 4, 69, 'Flurboden');
    // Wichtelgang-Klappen (spezielle Wichtelwege)
    this.hatch('h_living', 'Wohnzimmer', V(1.2, 0, 42.8));
    this.hatch('h_kitchen', 'Küche', V(92.6, 0, 7.5));
    this.hatch('h_uhall', 'Flur oben', V(31.2, 27, 68.6));
    this.hatch('h_son', 'Zimmer des Sohnes', V(98.6, 27, 41));
    this.hatch('h_daughter', 'Zimmer der Tochter', V(41.2, 27, 41));
    this.hatch('h_bath', 'Badezimmer', V(28.6, 27, 68));
  }
  private hatch(id: string, label: string, pos: THREE.Vector3) {
    const g = new THREE.Group();
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.75, 16, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.7, map: T.wood(0x6a4426, 'hat').map }));
    const fr = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 6, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.3 }));
    g.add(d, fr); g.position.copy(pos);
    // an die nächste Wand drehen
    const fx = pos.x % 1 > 0.5 ? 1 : 0;
    if (pos.x < 2 || pos.x > 98 || Math.abs(pos.x - 30) < 2 || Math.abs(pos.x - 70) < 2 || Math.abs(pos.x - 40) < 2) g.rotation.y = pos.x > 50 ? -Math.PI / 2 : Math.PI / 2;
    void fx;
    g.position.y += 0.02;
    this.group.add(g);
    this.hatches.push({ id, label, pos: pos.clone() });
  }

  // ------------------------------------------------------------------ Obergeschoss
  private buildUpstairs() {
    const m = this.mats;
    const F = 27;
    // Elternschlafzimmer
    this.bed(1, 12, 21, 18, F, m.blanketP, 'x', ['papa', 'mama']);
    this.box(4, 5, 3.5, m.walnut, 3, F, 8.5, 'wood', { climbable: true }); this.box(4, 5, 3.5, m.walnut, 3, F, 33.5, 'wood', { climbable: true });
    this.lampShade(V(3, F + 5, 8.5)); this.lampShade(V(3, F + 5, 33.5));
    this.box(14, 20, 6, m.white, 30, F, 4, 'wood', {}, 8);
    const rugP = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, 22), T.pbr(T.fabric(0xb8a890, 20, 'rp'))); rugP.position.set(20, F + 0.05, 21); this.group.add(rugP);
    this.phys.addStaticBox(V(20, F + 0.05, 21), V(7, 0.05, 11), 'carpet', { surface: 'carpet' });
    // Zimmer der Tochter
    this.bed(43, 2, 10, 20, F, m.blanketD, 'z', ['tochter']);
    this.box(11, 7.5, 6, m.white, 63.5, F, 6, 'wood', { climbable: true }, 8);
    this.box(10, 14, 3.5, m.white, 63, F, 42.8, 'wood', { climbable: true }, 8);
    this.zone('dau_party', 50, F, 22, 69, F + 4, 40, 'Zimmer der Tochter');
    this.zone('dau_desk', 58.2, F + 7.5, 3.2, 68.8, F + 10, 8.8, 'Schreibtisch');
    this.dollhouse(V(66, F, 30));
    // Zimmer des Sohnes
    this.bed(87, 2, 11, 20, F, m.blanketS, 'z', ['sohn']);
    const toybox = this.box(8, 5, 6, T.pbr(T.wood(0x2f5f8a, 'tb')), 78, F, 39, 'wood', { climbable: true }, 6);
    toybox.name = 'toybox';
    this.box(8, 12, 3, m.white, 74.5, F, 3, 'wood', { climbable: true }, 8);
    this.zone('son_floor', 71, F, 24, 99, F + 4, 44, 'Zimmer des Sohnes');
    this.zone('son_park', 71, F, 12, 86, F + 10, 34, 'Kletterpark-Bereich');
    this.spot('park_ladder1', 85.6, F, 12, Math.PI / 2); this.spot('park_ladder2', 78, F + 0.02, 35.5, 0);
    this.spot('park_rope_a', 88.5, F + 5.7, 18); this.spot('park_rope_b', 75, F + 12.1, 3);
    this.trainSet(V(84, F, 34));
    // Badezimmer
    this.box(12, 8.5, 4, m.white, 8, F, 67.5, 'wood', { climbable: true }, 6);
    this.box(12.4, 0.5, 4.4, m.counter, 8, F + 8.5, 67.3, 'ceramic', { surface: 'tile' }, 8);
    const basin = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.porcelain); basin.position.set(5, F + 9.3, 67.3); basin.rotation.x = Math.PI; this.group.add(basin);
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.02, envMap: this.R.envMap })); mirror.position.set(8, F + 15, 69.4); mirror.rotation.y = Math.PI; this.group.add(mirror);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.6, 1.8, 16), m.porcelain); cup.position.set(10, F + 9.9, 67.5); this.group.add(cup);
    this.phys.addStaticBox(V(10, F + 9.9, 67.5), V(0.7, 0.9, 0.7), 'ceramic');
    const brushCols = [0x7d3f6a, 0x24405e, 0xe58fa6, 0x3f7d5a];
    brushCols.forEach((c, i) => { const a = i * Math.PI / 2 + 0.4; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.4, 6), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 })); b.position.set(10 + Math.cos(a) * 0.35, F + 11.2, 67.5 + Math.sin(a) * 0.35); b.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2); this.group.add(b); this.spot('brush_' + (i + 1), 10 + Math.cos(a) * 0.7, F + 12.9, 67.5 + Math.sin(a) * 0.7); });
    this.box(7, 1, 16, m.porcelain, 3.5, F, 55, 'ceramic', {}, 6);
    this.box(0.6, 5.5, 16, m.porcelain, 0.3, F, 55, 'ceramic', {}, 6); this.box(0.6, 5.5, 16, m.porcelain, 6.7, F, 55, 'ceramic', { climbable: true }, 6);
    this.box(7, 5.5, 0.6, m.porcelain, 3.5, F, 47.3, 'ceramic', { climbable: true }, 6); this.box(7, 5.5, 0.6, m.porcelain, 3.5, F, 62.7, 'ceramic', {}, 6);
    this.zone('bathtub', 0.8, F + 1, 47.8, 6.2, F + 5, 62.2, 'Badewanne');
    this.box(4, 4, 5, m.porcelain, 25, F, 64, 'ceramic', {}, 4);
    // Flur oben
    const runner = new THREE.Mesh(new THREE.BoxGeometry(50, 0.1, 6), m.rug); runner.position.set(64, F + 0.05, 52); this.group.add(runner);
    this.phys.addStaticBox(V(64, F + 0.05, 52), V(25, 0.05, 3), 'carpet', { surface: 'carpet' });
  }
  private bed(x0: number, z0: number, w: number, len: number, F: number, blanket: THREE.Material, axis: 'x' | 'z', members: string[]) {
    // axis: Richtung Kopf→Fuß. 'x' → Kopf bei x0 (Westwand), 'z' → Kopf bei z0 (Südwand)
    const m = this.mats;
    const cx = axis === 'x' ? x0 + len / 2 : x0 + w / 2, cz = axis === 'x' ? z0 + w / 2 : z0 + len / 2;
    const W = axis === 'x' ? len : w, D = axis === 'x' ? w : len;
    this.box(W, 3, D, m.walnut, cx, F + 1, cz, 'wood', { climbable: true }, 8);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) this.box(0.8, 1, 0.8, m.walnut, cx + dx * (W / 2 - 0.5), F, cz + dz * (D / 2 - 0.5), 'wood');
    this.rbox(W - 0.6, 1.6, D - 0.6, 0.5, m.linen, cx, F + 4, cz, 'fabric', { surface: 'fabric' });
    const bl = new THREE.Mesh(new RoundedBoxGeometry(axis === 'x' ? W * 0.7 : W + 0.8, 0.6, axis === 'x' ? D + 0.8 : D * 0.7, 2, 0.3), blanket);
    bl.position.set(axis === 'x' ? cx + W * 0.15 : cx, F + 5.7, axis === 'x' ? cz : cz + D * 0.15); bl.castShadow = true; bl.receiveShadow = true; this.group.add(bl);
    // herabhängende Decke = kletterbar
    if (axis === 'x') this.phys.addStaticBox(V(cx + W * 0.15, F + 3, z0 - 0.4), V(W * 0.35, 3, 0.1), 'fabric', { climbable: true });
    else this.phys.addStaticBox(V(x0 - 0.4, F + 3, cz + D * 0.15), V(0.1, 3, D * 0.35), 'fabric', { climbable: true });
    const hb = axis === 'x' ? this.box(1, 10, D, m.walnut, x0 + 0.5, F, cz, 'wood') : this.box(W, 10, 1, m.walnut, cx, F, z0 + 0.5, 'wood');
    void hb;
    this.occ(cx - W / 2, F, cz - D / 2, cx + W / 2, F + 5.5, cz + D / 2);
    members.forEach((mem, i) => {
      const off = members.length === 1 ? 0 : (i === 0 ? -D / 4 : D / 4);
      const pil = new THREE.Mesh(new RoundedBoxGeometry(axis === 'x' ? 2.5 : 6, 1.2, axis === 'x' ? 6 : 2.5, 2, 0.5), m.linen);
      pil.position.set(axis === 'x' ? x0 + 2.4 : cx + off, F + 6, axis === 'x' ? cz + off : z0 + 2.4); this.group.add(pil);
      // Kopfposition (Kissen) und Richtung Kopf→Fuß; die KI legt die Figur passend zur Körpergröße hinein
      const head = axis === 'x' ? V(x0 + 2.4, F + 5.6, cz + off) : V(cx + off, F + 5.6, z0 + 2.4);
      const dir = axis === 'x' ? V(1, 0, 0) : V(0, 0, 1);
      this.beds.push({ member: mem, head, dir, rotY: axis === 'x' ? Math.PI / 2 : 0, top: F + 5.6 });
    });
    // unter dem Bett verstecken
    this.hides.push({ id: 'underbed_' + members[0], box: new THREE.Box3(V(cx - W / 2 + 0.6, F, cz - D / 2 + 0.6), V(cx + W / 2 - 0.6, F + 1, cz + D / 2 - 0.6)), label: 'Unter dem Bett', crawl: true });
  }
  private lampShade(pos: THREE.Vector3) {
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 1.8, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xf0e0c0, roughness: 0.9, side: THREE.DoubleSide })); sh.position.set(pos.x, pos.y + 2.5, pos.z); this.group.add(sh);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.5, 2, 8), this.mats.metal); st.position.set(pos.x, pos.y + 1, pos.z); this.group.add(st);
  }
  private dollhouse(p: THREE.Vector3) {
    const m = this.mats;
    this.box(6, 6, 4, T.pbr(T.wallpaper(0xf0d6dc, 0xc8342b, 'dh')), p.x, p.y, p.z, 'wood', { climbable: true }, 4);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 3, 4), m.toy); roof.rotation.y = Math.PI / 4; roof.position.set(p.x, p.y + 7.5, p.z); roof.scale.z = 0.7; this.group.add(roof);
  }
  private trainSet(c: THREE.Vector3) {
    const r = 6;
    const track = new THREE.Mesh(new THREE.TorusGeometry(r, 0.25, 4, 48), this.mats.oak); track.rotation.x = Math.PI / 2; track.position.set(c.x, c.y + 0.12, c.z - 6); track.scale.set(1, 0.6, 1); this.group.add(track);
    const loco = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xc8342b, roughness: 0.4 }); const blk = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 2.2), red); b.position.y = 0.8; loco.add(b);
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.6, 12), blk); boiler.rotation.x = Math.PI / 2; boiler.position.set(0, 1.0, 1.4); loco.add(boiler);
    const chim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.7, 8), blk); chim.position.set(0, 1.7, 1.8); loco.add(chim);
    loco.position.set(c.x + r, c.y, c.z - 6); this.group.add(loco);
    this.phys.addStaticBox(V(c.x + r, c.y + 0.9, c.z - 5), V(0.6, 0.9, 1.6), 'wood');
    this.spot('train_loco', c.x + r, c.y + 1.9, c.z - 6.5);
    for (let i = 0; i < 3; i++) {
      const a = -0.55 * (i + 1); const x = c.x + Math.cos(a) * r, z = c.z - 6 + Math.sin(a) * r * 0.6;
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 1.9), new THREE.MeshStandardMaterial({ color: [0x2f6bb0, 0xf2c14e, 0x2f8b57][i], roughness: 0.5 })); w.position.set(x, c.y + 0.6, z); w.rotation.y = -a; this.group.add(w);
      this.phys.addStaticBox(V(x, c.y + 0.6, z), V(0.65, 0.4, 0.95), 'wood');
      this.spot('wagon_' + (i + 1), x, c.y + 1.0, z, -a);
    }
  }

  // ------------------------------------------------------------------ Wichtelhaus (magisch unter dem Wohnzimmer)
  private buildElfHouse() {
    const g = (this.elfHouse = new THREE.Group());
    const prevGroup = this.group; this.group = g as any;
    const m = this.mats;
    const B = ELF.interior; const y = -30;
    const cx = (B.min.x + B.max.x) / 2, cz = (B.min.z + B.max.z) / 2, W = B.max.x - B.min.x, D = B.max.z - B.min.z, H = 4.8;
    this.box(W, 0.5, D, T.pbr(T.woodFloor(), { roughness: 0.6 }), cx, y - 0.5, cz, 'wood', { surface: 'wood' }, 4);
    const wallM = T.pbr(T.plaster(0xe8d4b0, 'elfw'), { roughness: 1 });
    this.box(W, H, 0.5, wallM, cx, y, B.min.z - 0.25, 'wood', {}, 3); this.box(W, H, 0.5, wallM, cx, y, B.max.z + 0.25, 'wood', {}, 3);
    this.box(0.5, H, D, wallM, B.min.x - 0.25, y, cz, 'wood', {}, 3); this.box(0.5, H, D, wallM, B.max.x + 0.25, y, cz, 'wood', {}, 3);
    this.box(W, 0.5, D, T.pbr(T.wood(0x6a4426, 'beam')), cx, y + H, cz, 'wood', {}, 3);
    for (let i = 0; i < 5; i++) this.box(0.4, 0.4, D, m.walnut, B.min.x + 2 + i * 4, y + H - 0.4, cz, null);
    // Eingangstür (Innenseite)
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2), new THREE.MeshStandardMaterial({ color: 0x8a1f1f, roughness: 0.6, map: T.wood(0x8a1f1f, 'edoor').map })); door.position.set(B.max.x - 0.01, y + 1, cz); door.rotation.y = -Math.PI / 2; g.add(door);
    this.spot('elf_door_in', B.max.x - 1.5, y, cz, -Math.PI / 2);
    // Bett
    this.box(2.2, 0.6, 3.6, m.walnut, B.min.x + 1.8, y, B.min.z + 2.4, 'wood'); this.rbox(2, 0.4, 3.4, 0.15, T.pbr(T.plaid(0xc8342b, 0x7a1a1a, 0xf2c14e)), B.min.x + 1.8, y + 0.6, B.min.z + 2.4, 'fabric');
    this.spot('elf_bed', B.min.x + 1.8, y, B.min.z + 4.8);
    // Werkbank mit Werkzeug
    this.box(4, 1.0, 1.6, T.pbr(T.wood(0xa87545, 'wb')), cx - 2, y, B.min.z + 1, 'wood');
    for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.05), m.steel); t.position.set(cx - 3.4 + i * 0.5, y + 2, B.min.z + 0.3); g.add(t); }
    this.spot('elf_bench', cx - 2, y, B.min.z + 2.4);
    this.box(3, 3, 0.8, m.oak, cx + 2.2, y, B.min.z + 0.5, 'wood'); // Werkzeugregal
    // Kleiner Kamin
    this.box(2, 2.2, 1.2, m.brick, B.max.x - 2, y, B.min.z + 0.6, 'ceramic', {}, 1);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.8), new THREE.MeshBasicMaterial({ color: 0xff7a2a })); glow.position.set(B.max.x - 2, y + 0.6, B.min.z + 1.22); g.add(glow);
    // Küche
    this.box(2.4, 1, 1, m.white, B.max.x - 1.4, y, B.max.z - 4, 'wood');
    // Bücherregal
    this.box(0.8, 3, 3, m.oak, B.min.x + 0.4, y, cz + 1.5, 'wood');
    // Briefkasten (Geheimnisvoller Briefkasten des Weihnachtsmanns)
    const mb = new THREE.Mesh(new RoundedBoxGeometry(0.8, 1.2, 0.6, 2, 0.15), new THREE.MeshStandardMaterial({ color: 0xc8342b, roughness: 0.4, metalness: 0.3 })); mb.position.set(B.max.x - 0.6, y + 1.4, B.max.z - 1.8); g.add(mb);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.4), new THREE.MeshBasicMaterial({ color: 0xf2c14e })); slot.position.set(B.max.x - 1.0, y + 1.7, B.max.z - 1.8); g.add(slot);
    this.spot('elf_mailbox', B.max.x - 1.6, y, B.max.z - 1.8);
    // Flugzeuggarage
    this.spot('elf_garage', cx + 3.5, y, B.max.z - 2);
    this.zone('elf_storage', cx - 1, y, cz - 1.5, cx + 3, y + 3, cz + 2.5, 'Materiallager');
    this.zone('elf_pack', cx + 2, y, B.max.z - 4, cx + 5, y + 3, B.max.z - 0.4, 'Flugzeuggarage');
    this.spot('elf_storage', cx + 1, y + 0.2, cz + 0.5);
    this.spot('elf_desk', B.min.x + 1.2, y, cz + 3.8);
    this.box(1.6, 0.9, 1.0, m.walnut, B.min.x + 1.2, y, cz + 5, 'wood');
    // Dekorations-Slots (werden über Werkbank/Fortschritt sichtbar)
    const decos: [string, THREE.Object3D][] = [];
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.6, 8), new THREE.MeshStandardMaterial({ color: 0xffd080, emissive: 0xffa040, emissiveIntensity: 1.5 })); lantern.position.set(cx, y + 3.8, cz); decos.push(['laterne', lantern]);
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), T.pbr(T.rug())); rug.rotation.x = -Math.PI / 2; rug.position.set(cx, y + 0.02, cz + 1); decos.push(['teppich', rug]);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshStandardMaterial({ map: T.canvasText(['  ♥ Familie'], 256, 192, '#d8e8f0', '#7a1515', 'bold 40px Georgia') })); pic.position.set(cx + 1, y + 2.6, B.max.z - 0.01); pic.rotation.y = Math.PI; decos.push(['bild', pic]);
    const garland = new THREE.Mesh(new THREE.TorusGeometry(3, 0.12, 6, 32, Math.PI), m.needles); garland.position.set(cx, y + 4.3, B.min.z + 0.05); garland.rotation.z = Math.PI; decos.push(['girlande', garland]);
    const plant = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 8), m.needles); plant.position.set(B.min.x + 0.8, y + 0.7, B.max.z - 0.8); decos.push(['tanne', plant]);
    const stock = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 8), T.pbr(T.knit(0xc8342b, 'est'))); stock.position.set(B.max.x - 2, y + 1.9, B.min.z + 1.25); decos.push(['strumpf', stock]);
    for (const [k, o] of decos) { o.visible = false; g.add(o); this.elfDeco.set(k, o); }
    this.group = prevGroup;
    this.group.add(g);
    // Wichteltür an der Wohnzimmerwand (sichtbar ab 30.11.)
    const ed = (this.elfDoor = new THREE.Group());
    const arch = new THREE.Shape(); arch.moveTo(-0.7, 0); arch.lineTo(-0.7, 1.4); arch.absarc(0, 1.4, 0.7, Math.PI, 0, true); arch.lineTo(0.7, 0); arch.lineTo(-0.7, 0);
    const dg = new THREE.ExtrudeGeometry(arch, { depth: 0.15, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
    const dm = T.pbr(T.wood(0x8a1f1f, 'edoor'), { roughness: 0.5 });
    ed.add(new THREE.Mesh(dg, dm));
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 6, 20, Math.PI), m.white); frame.position.y = 1.4; frame.position.z = 0.1; ed.add(frame);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.3 })); knob.position.set(0.45, 0.9, 0.22); ed.add(knob);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 14), m.needles); wreath.position.set(0, 1.45, 0.22); ed.add(wreath);
    const bow = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshStandardMaterial({ color: 0xc8342b })); bow.position.set(0, 1.25, 0.28); ed.add(bow);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.15, 0.6), m.white); step.position.set(0, 0.07, 0.3); ed.add(step);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd080 })); lamp.position.set(-0.85, 1.9, 0.2); ed.add(lamp);
    ed.position.set(0.5, 0, 38); ed.rotation.y = Math.PI / 2; ed.traverse((o) => (o.castShadow = true));
    ed.visible = false;
    this.group.add(ed);
  }

  // ------------------------------------------------------------------ Garten (durch die Fenster sichtbar)
  private buildGarden() {
    const m = this.mats;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600, 64, 64), T.pbr(T.snow(), { rep: [40, 40], roughness: 0.85 }));
    const p = ground.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const d = Math.max(Math.abs(x), Math.abs(y)); if (d > 60) p.setZ(i, T.fbm2(x * 0.02, y * 0.02, 3) * 6); }
    ground.geometry.computeVertexNormals();
    ground.rotation.x = -Math.PI / 2; ground.position.set(50, -0.3, 35); ground.receiveShadow = true; this.group.add(ground);
    this.phys.addStaticBox(V(50, -1.3, -60), V(300, 1, 60), 'snow', { surface: 'snow' });
    // Terrasse
    this.box(40, 0.5, 14, m.stone, 22, -0.5, -7, 'ceramic', { surface: 'tile' }, 6);
    // Bäume, Gartenhaus, Vogelhaus, Schaukel, Nachbarhäuser
    const tree = (x: number, z: number, s: number) => {
      const t = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(1.2 * s, 1.8 * s, 20 * s, 8), m.bark); tr.position.y = 10 * s; t.add(tr);
      for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry((16 - i * 3) * s, 16 * s, 12), i % 2 ? m.needles : m.needles); c.position.y = (18 + i * 10) * s; t.add(c); const sn = new THREE.Mesh(new THREE.ConeGeometry((14 - i * 3) * s, 6 * s, 12), m.snow); sn.position.y = (24 + i * 10) * s; t.add(sn); }
      t.position.set(x, 0, z); this.group.add(t);
    };
    tree(-30, -50, 1.2); tree(90, -70, 1.0); tree(130, -20, 1.4); tree(-60, 20, 1.1); tree(40, -110, 1.3);
    this.box(24, 20, 18, T.pbr(T.wood(0x7a3a2a, 'shed')), 85, 0, -45, null, {}, 10);
    const sroof = new THREE.Mesh(new THREE.ConeGeometry(19, 10, 4), T.pbr(T.roof())); sroof.rotation.y = Math.PI / 4; sroof.position.set(85, 25, -45); this.group.add(sroof);
    const bh = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 16, 6), m.oak); pole.position.y = 8; bh.add(pole);
    const house = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), m.oak); house.position.y = 18; bh.add(house); const r = new THREE.Mesh(new THREE.ConeGeometry(3.4, 2.5, 4), m.snow); r.rotation.y = Math.PI / 4; r.position.y = 21.2; bh.add(r);
    bh.position.set(30, 0, -35); this.group.add(bh);
    const sw = new THREE.Group(); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 26, 6), m.white); l.position.set(s * 10, 12, 0); l.rotation.z = s * 0.15; sw.add(l); }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 24, 6), m.white); top.rotation.z = Math.PI / 2; top.position.y = 24; sw.add(top);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(5, 0.6, 2), m.oak); seat.position.y = 6; sw.add(seat); const sn = new THREE.Mesh(new THREE.BoxGeometry(5, 0.6, 2), m.snow); sn.position.y = 6.6; sw.add(sn);
    sw.position.set(-20, 0, -70); this.group.add(sw);
    for (let i = 0; i < 6; i++) {
      const f = T.facade([0xd8c8a8, 0xb84a3a, 0xe8e0d0, 0x8a9ab0][i % 4], 300 + i);
      const nb = new THREE.Mesh(new THREE.BoxGeometry(90, 55, 70), new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.8 }));
      nb.position.set(-200 + i * 110, 27, i % 2 ? -240 : 230); this.group.add(nb); this.windowsGlow.push(nb);
    }
  }

  // ------------------------------------------------------------------ Licht
  private buildLights() {
    const R = this.R;
    this.hemi = new THREE.HemisphereLight(0x5a6e9a, 0x241a14, 0.55);
    this.group.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0xa8bce8, 1.1);
    this.moon.position.set(60, 140, -160); this.moon.target.position.set(40, 0, 30);
    this.group.add(this.moon, this.moon.target);
    if (R.profileName !== 'kompat') { R.configureShadowLight(this.moon); const c = this.moon.shadow.camera as THREE.OrthographicCamera; c.left = -70; c.right = 70; c.top = 60; c.bottom = -60; c.near = 10; c.far = 400; }
    const add = (kind: LightSrc['kind'], color: number, intensity: number, range: number, pos: THREE.Vector3, room: string, decay = 1.6) => {
      const l = new THREE.PointLight(color, intensity, range, decay); l.position.copy(pos); this.group.add(l);
      const s: LightSrc = { light: l, pos, range, room, base: intensity, kind }; this.lights.push(s); return s;
    };
    add('tree', 0xffb060, 140, 34, V(43, 10, 8), 'living');
    add('fire', 0xff6a20, 120, 30, V(6, 3, 27), 'living');
    const budget = R.profileName === 'kompat';
    if (!budget) { add('night', 0xff9ac8, 40, 18, V(68, 28, 3), 'daughter'); add('night', 0x7ab8ff, 40, 18, V(98, 28, 30), 'son'); }
    add('elf', 0xffa050, 18, 16, V(-25, -28, 33), 'elf', 1.4);
    // Deckenlampen (Familie schaltet sie beim Nachsehen ein)
    const lamp = (room: string, pos: THREE.Vector3) => { const s = add('lamp', 0xffe2b0, 0, 70, pos, room, 1.3); s.base = 260; const r = this.rooms.find((x) => x.id === room)!; r.lamp = s; const sh = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf6efe2, emissive: 0x000000 })); sh.position.set(pos.x, 25.9 + (pos.y > 30 ? 27 : 0), pos.z); sh.rotation.x = Math.PI; this.group.add(sh); (s as any).shade = sh; };
    lamp('living', V(25, 22, 25)); lamp('kitchen', V(70, 22, 22));
    if (!budget) { lamp('hall', V(50, 22, 57)); lamp('uhall', V(60, 49, 55)); }
  }
  setLamp(room: string, on: boolean) {
    const r = this.rooms.find((x) => x.id === room); if (!r?.lamp) return false;
    r.lamp.light.intensity = on ? r.lamp.base : 0;
    ((r.lamp as any).shade.material as THREE.MeshStandardMaterial).emissive.set(on ? 0xffe2b0 : 0x000000);
    return true;
  }
  /** Lichtstärke (0..1) an einer Position – Grundlage der Sichtbarkeit */
  lightAt(p: THREE.Vector3, morning = false): number {
    if (morning) return 1;
    let L = 0.06;
    for (const s of this.lights) {
      if (s.light.intensity <= 0) continue;
      const d = s.pos.distanceTo(p); if (d > s.range) continue;
      if (Math.abs(s.pos.y - p.y) > 26 && s.kind !== 'elf') continue;
      const k = 1 - d / s.range; L += k * k * (s.light.intensity / (s.kind === 'lamp' ? 260 : 160)) * 0.9;
    }
    // Mondlicht fällt durch die Südfenster auf den Boden
    if (p.y < 26 && p.z < 16 && p.x > 18 && p.x < 36) L += 0.22 * (1 - p.z / 16);
    return Math.min(1, L);
  }
  roomAt(p: THREE.Vector3) { return this.rooms.find((r) => r.box.containsPoint(p)); }

  // ------------------------------------------------------------------ Navigation (Wegpunktgraph für die Familie)
  private buildNav() {
    const n = (id: string, x: number, y: number, z: number, ...links: string[]) => {
      const node = this.nav.get(id) ?? { id, pos: V(x, y, z), links: [] }; node.pos.set(x, y, z); this.nav.set(id, node);
      for (const l of links) { node.links.push(l); const o = this.nav.get(l); if (o) o.links.push(id); else this.nav.set(l, { id: l, pos: V(0, 0, 0), links: [id] }); }
    };
    n('l_door', 24.5, 0, 40); n('l_c', 26, 0, 26, 'l_door'); n('l_front', 26, 0, 10, 'l_c'); n('l_tree', 32, 0, 6, 'l_front');
    n('l_fire', 11.5, 0, 36, 'l_door'); n('l_fire2', 11.5, 0, 17, 'l_fire', 'l_front');
    n('k_door', 66.5, 0, 40); n('k_center', 58, 0, 34, 'k_door'); n('k_mid', 85, 0, 34, 'k_center', 'k_door'); n('k_counter', 88, 0, 20, 'k_mid');
    n('h_living', 24.5, 0, 52, 'l_door'); n('h_center', 45, 0, 56, 'h_living'); n('h_kitchen', 66.5, 0, 52, 'k_door', 'h_center');
    n('h_front', 34, 0, 64, 'h_center'); n('st_b', 55, 0, 65, 'h_center'); n('st_t', 97, 27, 65, 'st_b'); n('u_land', 97, 27, 55, 'st_t');
    n('u_son', 88, 27, 51, 'u_land'); n('son_door', 88, 27, 41, 'u_son'); n('son_bed', 84, 27, 14, 'son_door');
    n('u_mid', 62, 27, 52, 'u_land'); n('u_dau', 48, 27, 51, 'u_mid'); n('dau_door', 48, 27, 41, 'u_dau'); n('dau_bed', 57, 27, 14, 'dau_door');
    n('u_par', 35, 27, 51, 'u_dau'); n('par_door', 35, 27, 41, 'u_par'); n('par_mid', 28, 27, 22, 'par_door'); n('par_papa', 14, 27, 8.5, 'par_mid'); n('par_mama', 14, 27, 34.5, 'par_mid');
    n('bath_door', 33, 27, 51, 'u_par'); n('bath_in', 20, 27, 56, 'bath_door');
    this.spot('wake_papa', 14, 27, 8.5); this.spot('wake_mama', 14, 27, 34.5); this.spot('wake_tochter', 57, 27, 14); this.spot('wake_sohn', 84, 27, 14);
  }
  nearestNode(p: THREE.Vector3) {
    let best: NavNode | null = null, bd = Infinity;
    for (const n of this.nav.values()) { const d = n.pos.distanceToSquared(p) + Math.abs(n.pos.y - p.y) * 400; if (d < bd) { bd = d; best = n; } }
    return best!;
  }
  path(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const a = this.nearestNode(from), b = this.nearestNode(to);
    // A* über den kleinen Graphen
    const open = new Set([a.id]); const g = new Map([[a.id, 0]]); const came = new Map<string, string>();
    const f = (id: string) => (g.get(id) ?? Infinity) + this.nav.get(id)!.pos.distanceTo(b.pos);
    while (open.size) {
      let cur = ''; let bf = Infinity; for (const id of open) { const v = f(id); if (v < bf) { bf = v; cur = id; } }
      if (cur === b.id) break;
      open.delete(cur);
      const cn = this.nav.get(cur)!;
      for (const l of cn.links) { const t = (g.get(cur) ?? 0) + cn.pos.distanceTo(this.nav.get(l)!.pos); if (t < (g.get(l) ?? Infinity)) { g.set(l, t); came.set(l, cur); open.add(l); } }
    }
    const out: THREE.Vector3[] = []; let c: string | undefined = b.id;
    while (c) { out.unshift(this.nav.get(c)!.pos.clone()); if (c === a.id) break; c = came.get(c); }
    out.push(to.clone());
    return out;
  }

  private buildHides() {
    const H = (id: string, label: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, crawl = false, enter = false) => this.hides.push({ id, label, box: new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1)), crawl, enter });
    H('sofa', 'Unter dem Sofa', 30.8, 0, 16.6, 37.4, 1.2, 35.4, true);
    H('armchair', 'Hinter dem Sessel', 46, 0, 28, 50, 4, 38);
    H('curtain', 'Hinter dem Vorhang', 18, 0, 0.5, 36, 22, 2.2);
    H('gifts', 'Zwischen den Geschenken', 33, 0, 1, 50, 3, 17);
    H('tree', 'Im Weihnachtsbaum', 39.5, 2.5, 4.5, 46.5, 22, 11.5);
    H('books', 'Hinter den Büchern', 3.6, 4.4, 40.4, 14.4, 21, 42.7);
    H('plant', 'Hinter dem Blumentopf', 45, 0, 40.5, 50, 4, 45);
    H('shoebox', 'In der Schuhschachtel', 20, 0, 66.2, 24, 2.4, 68.8, false, true);
    H('toybox', 'In der Spielzeugkiste', 74, 27, 36, 82, 32, 42, false, true);
    H('table', 'Unter dem Esstisch (Tischdecke)', 63, 0, 18, 77, 7, 26);
    H('elf', 'Im Wichtelhaus', -40, -31, 30, -20, -24, 45);
  }

  // ------------------------------------------------------------------ Laufzeit
  private tw = 0;
  update(dt: number, t: number) {
    // flackerndes Kaminfeuer
    for (let i = 0; i < this.fire.length; i++) { const f = this.fire[i]; f.scale.set(1, 0.7 + Math.sin(t * (9 + i) + i * 2) * 0.25 + Math.random() * 0.1, 1); }
    const fl = this.lights.find((l) => l.kind === 'fire'); if (fl && fl.light.intensity > 0) fl.light.intensity = fl.base * (0.8 + Math.sin(t * 13) * 0.08 + Math.random() * 0.12);
    // funkelnde Baumbeleuchtung
    this.tw += dt;
    if (this.tw > 0.15 && this.treeBulbs.visible) {
      this.tw = 0;
      const c = new THREE.Color();
      for (let i = 0; i < this.treeColors.length; i++) { const k = 0.65 + 0.35 * Math.sin(t * 2.2 + i * 1.7); this.treeBulbs.setColorAt(i, c.copy(this.treeColors[i]).multiplyScalar(k)); }
      this.treeBulbs.instanceColor!.needsUpdate = true;
    }
  }
  setTreeLights(on: boolean) { this.treeBulbs.visible = on; const l = this.lights.find((x) => x.kind === 'tree')!; l.light.intensity = on ? l.base : 0; }

  /** Morgenlicht für die Zwischensequenzen */
  setMorning(on: boolean) {
    if (on) {
      this.moon.color.set(0xfff0d8); this.moon.intensity = 3.2; this.moon.position.set(-120, 90, -150);
      this.hemi.color.set(0xdfe8ff); this.hemi.groundColor.set(0x8a7a6a); this.hemi.intensity = 1.6;
      for (const l of this.lights) if (l.kind === 'night') l.light.intensity = 0;
      for (const w of this.windowsGlow) (w.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.1;
    } else {
      this.moon.color.set(0xa8bce8); this.moon.intensity = 1.1; this.moon.position.set(60, 140, -160);
      this.hemi.color.set(0x5a6e9a); this.hemi.groundColor.set(0x241a14); this.hemi.intensity = 0.55;
      for (const l of this.lights) if (l.kind === 'night') l.light.intensity = l.base;
      for (const w of this.windowsGlow) (w.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2;
    }
  }
}
