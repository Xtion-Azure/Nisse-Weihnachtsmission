// Katalog der physikalischen Requisiten (Maßstab: 1 Einheit = 10 cm).
// Jede Requisite besitzt Modell, Kollisionskörper, Masse, Material (Reibung, Elastizität,
// Geräuschverhalten) und Tags, über die Missionen sie ansprechen.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Physics, MatName } from '../../engine/physics/physics';
import { wood, fabric, knit, paper, wrapping, metal, leather, pbr, canvasText } from '../../engine/rendering/textures';

export interface PropDef { label: string; mass: number; mat: MatName; tags: string[]; build: () => { mesh: THREE.Object3D; shape: CANNON.Shape; offset?: CANNON.Vec3 }; pushOnly?: boolean; holdY?: number }
export interface Prop { id: number; kind: string; def: PropDef; mesh: THREE.Object3D; body: CANNON.Body; carried: boolean; snapped?: string }

const M: Record<string, THREE.Material> = {};
const mat = (k: string, f: () => THREE.Material) => (M[k] ??= f());
const std = (color: number, rough = 0.6, metal = 0) => mat('s' + color + rough + metal, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
const box = (w: number, h: number, d: number) => new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2));
function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; }
function grp(...c: THREE.Object3D[]) { const g = new THREE.Group(); c.forEach((x) => g.add(x)); return g; }

const TOY_COLORS = [0xc8342b, 0x2f6bb0, 0xf2c14e, 0x2f8b57, 0x8a4fb0];

export const PROPS: Record<string, PropDef> = {
  letter: { label: 'Wichtelbrief', mass: 0.1, mat: 'paper', tags: ['letter'], build: () => {
    const tex = canvasText(['Liebe Familie,', 'ich bin Nisse und', 'wohne jetzt bei euch!', 'Euer Wichtel ♥'], 512, 360);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    const g = grp(mesh(new THREE.BoxGeometry(1.2, 0.04, 0.85), [paperM(), paperM(), m, paperM(), paperM(), paperM()] as any), mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12), std(0x9e1b1b, 0.4), 0.4, 0.04, 0.3));
    return { mesh: g, shape: box(1.2, 0.08, 0.85) };
  } },
  shoe: { label: 'Schuh', mass: 3, mat: 'fabric', tags: ['shoe'], pushOnly: true, build: () => {
    const l = pbr(leather(0x2c3e66)); const sole = std(0xeeeeee, 0.8);
    const body = new THREE.SphereGeometry(1, 18, 12); body.scale(0.5, 0.42, 1.35);
    const g = grp(mesh(body, l, 0, 0.42, 0), mesh(new THREE.BoxGeometry(1.0, 0.18, 2.75), sole, 0, 0.09, 0), mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.4, 14), l, 0, 0.75, -0.6));
    return { mesh: g, shape: box(1.0, 0.95, 2.75), offset: new CANNON.Vec3(0, 0.47, 0) };
  } },
  soldier: { label: 'Spielzeugsoldat', mass: 0.3, mat: 'wood', tags: ['toy', 'parade'], build: () => {
    const red = std(0xb3201b, 0.45), blk = std(0x111111, 0.4), skinM = std(0xf0c8a8, 0.5);
    const g = grp(mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.6, 12), red, 0, 0.55, 0), mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.35, 8), blk, -0.1, 0.17, 0), mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.35, 8), blk, 0.1, 0.17, 0),
      mesh(new THREE.SphereGeometry(0.17, 12, 10), skinM, 0, 0.98, 0), mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.42, 12), blk, 0, 1.3, 0));
    return { mesh: g, shape: box(0.5, 1.5, 0.45), offset: new CANNON.Vec3(0, 0.75, 0) };
  } },
  car: { label: 'Spielzeugauto', mass: 0.4, mat: 'plastic', tags: ['toy', 'parade'], build: () => {
    const c = std(TOY_COLORS[(Math.random() * 5) | 0], 0.25), t = std(0x111111, 0.9), gl = std(0x9ec8ff, 0.1, 0.2);
    const g = grp(mesh(new THREE.BoxGeometry(0.7, 0.3, 1.3), c, 0, 0.3, 0), mesh(new THREE.BoxGeometry(0.6, 0.25, 0.7), gl, 0, 0.55, -0.05));
    for (const x of [-0.36, 0.36]) for (const z of [-0.4, 0.4]) { const w = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 12), t, x, 0.15, z); w.rotation.z = Math.PI / 2; g.add(w); }
    return { mesh: g, shape: box(0.8, 0.7, 1.3), offset: new CANNON.Vec3(0, 0.35, 0) };
  } },
  horse: { label: 'Holzpferd', mass: 0.4, mat: 'wood', tags: ['toy', 'parade'], build: () => {
    const w = pbr(wood(0xc08850, 'horse'));
    const g = grp(mesh(new THREE.CapsuleGeometry(0.22, 0.6, 4, 10), w, 0, 0.75, 0), mesh(new THREE.CapsuleGeometry(0.12, 0.35, 4, 8), w, 0, 1.1, 0.45), mesh(new THREE.BoxGeometry(0.9, 0.08, 1.2), std(0xb3201b, 0.5), 0, 0.04, 0));
    g.children[0].rotation.x = Math.PI / 2; g.children[1].rotation.x = 0.5;
    for (const x of [-0.15, 0.15]) for (const z of [-0.3, 0.3]) g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), w, x, 0.33, z));
    return { mesh: g, shape: box(0.9, 1.35, 1.2), offset: new CANNON.Vec3(0, 0.67, 0) };
  } },
  robot: { label: 'Spielzeugroboter', mass: 0.4, mat: 'metal', tags: ['toy', 'parade', 'robot'], build: () => {
    const m = pbr(metal(0x9aa7b4), { metalness: 0.8, roughness: 0.35 });
    const g = grp(mesh(new THREE.BoxGeometry(0.6, 0.6, 0.4), m, 0, 0.65, 0), mesh(new THREE.BoxGeometry(0.42, 0.36, 0.36), m, 0, 1.15, 0), mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4040 }), 0, 1.45, 0),
      mesh(new THREE.BoxGeometry(0.18, 0.35, 0.2), m, -0.15, 0.18, 0), mesh(new THREE.BoxGeometry(0.18, 0.35, 0.2), m, 0.15, 0.18, 0));
    return { mesh: g, shape: box(0.6, 1.4, 0.42), offset: new CANNON.Vec3(0, 0.7, 0) };
  } },
  duck: { label: 'Quietscheente', mass: 0.2, mat: 'plastic', tags: ['toy', 'parade', 'odd'], build: () => {
    const y = std(0xffd23a, 0.3);
    const g = grp(mesh(new THREE.SphereGeometry(0.35, 14, 10), y, 0, 0.32, 0), mesh(new THREE.SphereGeometry(0.22, 12, 10), y, 0, 0.72, 0.18), mesh(new THREE.ConeGeometry(0.08, 0.2, 8), std(0xff7b1a, 0.4), 0, 0.7, 0.45));
    g.children[0].scale.set(1, 0.8, 1.25); g.children[2].rotation.x = Math.PI / 2;
    return { mesh: g, shape: box(0.7, 0.95, 0.9), offset: new CANNON.Vec3(0, 0.47, 0) };
  } },
  block: { label: 'Bauklotz', mass: 0.25, mat: 'wood', tags: ['toy', 'block'], build: () => {
    const c = TOY_COLORS[(Math.random() * 5) | 0];
    return { mesh: mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), pbr(wood(c, 'blk'))), shape: box(0.6, 0.6, 0.6) };
  } },
  ball: { label: 'Tischtennisball', mass: 0.05, mat: 'plastic', tags: ['ball', 'toy'], build: () => ({ mesh: mesh(new THREE.SphereGeometry(0.2, 16, 12), std(0xfff6e8, 0.35)), shape: new CANNON.Sphere(0.2) }) },
  cup: { label: 'Pappbecher', mass: 0.12, mat: 'paper', tags: ['cup'], build: () => {
    const m = mat('cup', () => new THREE.MeshStandardMaterial({ map: wrapping(0xf6f0e6, 0xc8342b, 'stripe').map, roughness: 0.85, side: THREE.DoubleSide }));
    const g = new THREE.CylinderGeometry(0.36, 0.27, 0.9, 16, 1, true);
    const cup = grp(mesh(g, m, 0, 0.45, 0), mesh(new THREE.CircleGeometry(0.27, 16), m, 0, 0.01, 0), mesh(new THREE.TorusGeometry(0.36, 0.02, 4, 16), m, 0, 0.9, 0));
    cup.children[1].rotation.x = -Math.PI / 2; cup.children[2].rotation.x = Math.PI / 2;
    return { mesh: cup, shape: box(0.62, 0.9, 0.62), offset: new CANNON.Vec3(0, 0.45, 0) };
  } },
  minihat: { label: 'Mini-Mütze', mass: 0.05, mat: 'fabric', tags: ['minihat', 'deco'], build: () => {
    const g = grp(mesh(new THREE.ConeGeometry(0.16, 0.4, 12), pbr(fabric(0xc8342b, 40, 'mh')), 0, 0.2, 0), mesh(new THREE.SphereGeometry(0.06, 8, 6), std(0xffffff, 1), 0, 0.42, 0));
    return { mesh: g, shape: box(0.32, 0.45, 0.32), offset: new CANNON.Vec3(0, 0.22, 0) };
  } },
  bow: { label: 'Schleife', mass: 0.05, mat: 'fabric', tags: ['bow', 'deco'], build: () => {
    const r = std(0xf2c14e, 0.4, 0.3);
    const g = grp(mesh(new THREE.TorusGeometry(0.12, 0.04, 6, 12), r, -0.12, 0.12, 0), mesh(new THREE.TorusGeometry(0.12, 0.04, 6, 12), r, 0.12, 0.12, 0), mesh(new THREE.SphereGeometry(0.06, 8, 6), r, 0, 0.12, 0));
    return { mesh: g, shape: box(0.5, 0.25, 0.12), offset: new CANNON.Vec3(0, 0.12, 0) };
  } },
  mandarin: { label: 'Mandarine', mass: 0.3, mat: 'fabric', tags: ['treat', 'nikolaus'], build: () => {
    const m = mesh(new THREE.SphereGeometry(0.33, 16, 12), std(0xf28a1a, 0.7)); m.scale.y = 0.85;
    return { mesh: grp(m, mesh(new THREE.SphereGeometry(0.05, 6, 4), std(0x3a6b2a), 0, 0.28, 0)), shape: new CANNON.Sphere(0.31) };
  } },
  walnut: { label: 'Walnuss', mass: 0.1, mat: 'wood', tags: ['treat', 'nikolaus'], build: () => ({ mesh: mesh(new THREE.DodecahedronGeometry(0.17, 1), pbr(wood(0x8a6a44, 'nut'), { roughness: 1 })), shape: new CANNON.Sphere(0.17) }) },
  chocsanta: { label: 'Schoko-Nikolaus', mass: 0.2, mat: 'paper', tags: ['treat', 'nikolaus'], build: () => {
    const f = std(0xc8342b, 0.25, 0.7), gold = std(0xd4af37, 0.25, 1);
    const g = grp(mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.55, 12), f, 0, 0.27, 0), mesh(new THREE.SphereGeometry(0.15, 10, 8), gold, 0, 0.62, 0), mesh(new THREE.ConeGeometry(0.15, 0.3, 10), f, 0, 0.85, 0));
    return { mesh: g, shape: box(0.45, 1.0, 0.45), offset: new CANNON.Vec3(0, 0.5, 0) };
  } },
  minigift: { label: 'Mini-Geschenk', mass: 0.15, mat: 'paper', tags: ['gift', 'cargo', 'nikolaus'], build: () => {
    const kinds = ['stripe', 'star', 'dots'] as const; const k = kinds[(Math.random() * 3) | 0];
    const w = pbr(wrapping(TOY_COLORS[(Math.random() * 5) | 0], 0xf6efe2, k));
    const g = grp(mesh(new THREE.BoxGeometry(0.45, 0.4, 0.45), w, 0, 0.2, 0), mesh(new THREE.BoxGeometry(0.47, 0.42, 0.08), std(0xf2c14e, 0.4, 0.3), 0, 0.2, 0), mesh(new THREE.BoxGeometry(0.08, 0.42, 0.47), std(0xf2c14e, 0.4, 0.3), 0, 0.2, 0));
    return { mesh: g, shape: box(0.45, 0.42, 0.45), offset: new CANNON.Vec3(0, 0.21, 0) };
  } },
  cotton: { label: 'Wattebausch', mass: 0.03, mat: 'fabric', tags: ['cotton', 'snow'], build: () => {
    const m = mesh(new THREE.IcosahedronGeometry(0.22, 2), mat('cotton', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: knit(0xffffff, 'cot').map })));
    return { mesh: m, shape: new CANNON.Sphere(0.21) };
  } },
  teddy: { label: 'Teddybär', mass: 1.2, mat: 'fabric', tags: ['plush'], holdY: 1.2, build: () => plushBuild(0x9a6a3a) },
  bunny: { label: 'Kuschelhase', mass: 1.0, mat: 'fabric', tags: ['plush'], holdY: 1.2, build: () => plushBuild(0xe8e0d6, true) },
  partyhat: { label: 'Partyhütchen', mass: 0.05, mat: 'paper', tags: ['partyhat', 'deco'], build: () => {
    const m = pbr(wrapping(0x2f6bb0, 0xf2c14e, 'dots'));
    return { mesh: grp(mesh(new THREE.ConeGeometry(0.18, 0.45, 12), m, 0, 0.22, 0)), shape: box(0.36, 0.45, 0.36), offset: new CANNON.Vec3(0, 0.22, 0) };
  } },
  sock: { label: 'Socke', mass: 0.08, mat: 'fabric', tags: ['odd', 'deco'], build: () => {
    const k = pbr(knit(0x2f8b57, 'sock'));
    const g = grp(mesh(new THREE.CapsuleGeometry(0.15, 0.6, 4, 8), k, 0, 0.5, 0), mesh(new THREE.CapsuleGeometry(0.15, 0.3, 4, 8), k, 0, 0.15, 0.15));
    g.children[1].rotation.x = Math.PI / 2;
    return { mesh: g, shape: box(0.32, 0.95, 0.5), offset: new CANNON.Vec3(0, 0.47, 0.05) };
  } },
  spoon: { label: 'Löffel', mass: 0.15, mat: 'metal', tags: ['odd', 'deco'], build: () => {
    const m = std(0xd8d8d8, 0.2, 1);
    const g = grp(mesh(new THREE.BoxGeometry(0.06, 1.2, 0.03), m, 0, 0.6, 0), mesh(new THREE.SphereGeometry(0.16, 12, 8), m, 0, 1.25, 0)); g.children[1].scale.set(1, 1.4, 0.3);
    return { mesh: g, shape: box(0.3, 1.45, 0.1), offset: new CANNON.Vec3(0, 0.72, 0) };
  } },
  paperplane: { label: 'Papierflieger', mass: 0.05, mat: 'paper', tags: ['paperplane'], build: () => ({ mesh: paperPlaneMesh(0.9, paperM()), shape: box(0.6, 0.2, 0.9) }) },
  clue: { label: 'Hinweiskarte', mass: 0.05, mat: 'paper', tags: ['clue'], build: () => {
    const m = new THREE.MeshStandardMaterial({ map: canvasText(['Hinweis:', 'Schau dort, wo', 'es warm ist …'], 256, 180, '#fff7da', '#1a3a7a', 'bold 26px Georgia'), roughness: 0.9 });
    return { mesh: mesh(new THREE.BoxGeometry(0.7, 0.03, 0.5), [paperM(), paperM(), m, paperM(), paperM(), paperM()] as any), shape: box(0.7, 0.06, 0.5) };
  } },
  rope: { label: 'Seilrolle', mass: 0.2, mat: 'fabric', tags: ['rope'], build: () => {
    const m = mesh(new THREE.TorusGeometry(0.22, 0.11, 8, 16), pbr(knit(0xc9a66b, 'rope'))); m.rotation.x = Math.PI / 2;
    return { mesh: grp(m), shape: box(0.66, 0.22, 0.66) };
  } },
  ladder: { label: 'Wichtelleiter', mass: 0.4, mat: 'wood', tags: ['ladder'], build: () => {
    const w = pbr(wood(0xb07a45, 'lad'));
    const g = grp(mesh(new THREE.BoxGeometry(0.08, 3, 0.08), w, -0.35, 1.5, 0), mesh(new THREE.BoxGeometry(0.08, 3, 0.08), w, 0.35, 1.5, 0));
    for (let i = 0; i < 7; i++) g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), w, 0, 0.3 + i * 0.4, 0)), (g.children[g.children.length - 1].rotation.z = Math.PI / 2);
    return { mesh: g, shape: box(0.8, 3, 0.15), offset: new CANNON.Vec3(0, 1.5, 0) };
  } },
  hurdle: { label: 'Mini-Hürde', mass: 0.2, mat: 'wood', tags: ['hurdle'], build: () => {
    const w = pbr(wood(0xe0d0b0, 'hur')); const r = std(0xc8342b, 0.5);
    const g = grp(mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), w, -0.4, 0.3, 0), mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), w, 0.4, 0.3, 0), mesh(new THREE.BoxGeometry(0.9, 0.08, 0.08), r, 0, 0.55, 0));
    return { mesh: g, shape: box(0.9, 0.6, 0.15), offset: new CANNON.Vec3(0, 0.3, 0) };
  } },
  minihouse: { label: 'Mini-Haus', mass: 0.35, mat: 'paper', tags: ['wonder'], build: () => {
    const w = std([0xc8342b, 0xf2c14e, 0x2f6bb0][(Math.random() * 3) | 0], 0.8), r = std(0xffffff, 1);
    const roofG = new THREE.ConeGeometry(0.55, 0.4, 4); roofG.rotateY(Math.PI / 4);
    const g = grp(mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), w, 0, 0.25, 0), mesh(roofG, r, 0, 0.7, 0), mesh(new THREE.PlaneGeometry(0.15, 0.15), new THREE.MeshBasicMaterial({ color: 0xffd080 }), 0, 0.3, 0.351));
    return { mesh: g, shape: box(0.7, 0.9, 0.7), offset: new CANNON.Vec3(0, 0.45, 0) };
  } },
  minitree: { label: 'Mini-Tanne', mass: 0.25, mat: 'wood', tags: ['wonder'], build: () => {
    const gr = std(0x1f5a3a, 0.8), sn = std(0xffffff, 1);
    const g = grp(mesh(new THREE.ConeGeometry(0.35, 0.6, 10), gr, 0, 0.45, 0), mesh(new THREE.ConeGeometry(0.25, 0.45, 10), gr, 0, 0.8, 0), mesh(new THREE.ConeGeometry(0.12, 0.2, 10), sn, 0, 1.05, 0), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), std(0x5a3a20), 0, 0.1, 0));
    return { mesh: g, shape: box(0.6, 1.15, 0.6), offset: new CANNON.Vec3(0, 0.57, 0) };
  } },
  screen: { label: 'Mini-Leinwand', mass: 0.35, mat: 'wood', tags: ['screen'], build: () => {
    const w = pbr(wood(0x6b4426, 'scr'));
    const sc = new THREE.MeshStandardMaterial({ map: canvasText(['  ★ WICHTELKINO ★', '', '  Heute: Nisse', '  fliegt zum Mond'], 512, 320, '#f8f8f0', '#7a1515', 'bold 34px Georgia'), roughness: 0.9, emissive: 0x222222 });
    const g = grp(mesh(new THREE.BoxGeometry(1.8, 1.2, 0.05), sc, 0, 1.3, 0), mesh(new THREE.BoxGeometry(0.08, 1.9, 0.08), w, -0.92, 0.95, 0), mesh(new THREE.BoxGeometry(0.08, 1.9, 0.08), w, 0.92, 0.95, 0), mesh(new THREE.BoxGeometry(2, 0.08, 0.5), w, 0, 0.04, 0));
    return { mesh: g, shape: box(2, 1.9, 0.5), offset: new CANNON.Vec3(0, 0.95, 0) };
  } },
  popcorn: { label: 'Popcorn', mass: 0.1, mat: 'paper', tags: ['popcorn'], build: () => {
    const g = grp(mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.5, 12, 1, true), pbr(wrapping(0xc8342b, 0xffffff, 'stripe')), 0, 0.25, 0));
    for (let i = 0; i < 8; i++) g.add(mesh(new THREE.IcosahedronGeometry(0.07, 0), std(0xfff0c0, 1), (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.1, (Math.random() - 0.5) * 0.3));
    return { mesh: g, shape: box(0.5, 0.6, 0.5), offset: new CANNON.Vec3(0, 0.3, 0) };
  } },
  map: { label: 'Schatzkarte', mass: 0.05, mat: 'paper', tags: ['map'], build: () => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
    g.fillStyle = '#e8d2a0'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#7a4a1a'; g.lineWidth = 3; g.setLineDash([8, 8]); g.beginPath(); g.moveTo(30, 220); g.bezierCurveTo(90, 120, 180, 220, 210, 60); g.stroke();
    g.setLineDash([]); g.strokeStyle = '#b3201b'; g.lineWidth = 8; g.beginPath(); g.moveTo(195, 45); g.lineTo(225, 75); g.moveTo(225, 45); g.lineTo(195, 75); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return { mesh: mesh(new THREE.BoxGeometry(0.9, 0.03, 0.9), [paperM(), paperM(), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), paperM(), paperM(), paperM()] as any), shape: box(0.9, 0.06, 0.9) };
  } },
  treasure: { label: 'Schatzbeutel', mass: 0.3, mat: 'fabric', tags: ['treasure'], build: () => {
    const s = mesh(new THREE.SphereGeometry(0.3, 12, 10), pbr(fabric(0x8a6a3a, 30, 'sack')), 0, 0.28, 0); s.scale.y = 0.9;
    const g = grp(s, mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.15, 10), std(0xd4af37, 0.3, 1), 0, 0.6, 0));
    return { mesh: g, shape: box(0.6, 0.7, 0.6), offset: new CANNON.Vec3(0, 0.35, 0) };
  } },
  cookie: { label: 'Mini-Plätzchen', mass: 0.05, mat: 'wood', tags: ['cookie'], build: () => {
    const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.12 : 0.25; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }); g.rotateX(-Math.PI / 2);
    return { mesh: grp(mesh(g, std(0xd9a35a, 0.8)), mesh(new THREE.SphereGeometry(0.04, 6, 4), std(0xc8342b, 0.3), 0, 0.1, 0)), shape: box(0.5, 0.1, 0.5) };
  } },
  material: { label: 'Bastelmaterial', mass: 0.3, mat: 'wood', tags: ['material'], build: () => {
    const w = pbr(wood(0xc9a06a, 'mat'));
    const g = grp(mesh(new THREE.BoxGeometry(1.4, 0.12, 0.3), w, 0, 0.06, 0), mesh(new THREE.BoxGeometry(1.4, 0.12, 0.3), w, 0, 0.18, 0.05), mesh(new THREE.TorusGeometry(0.15, 0.05, 6, 12), pbr(knit(0xc8342b, 'yarn')), 0.4, 0.3, 0));
    return { mesh: g, shape: box(1.4, 0.36, 0.4), offset: new CANNON.Vec3(0, 0.18, 0) };
  } },
  lights: { label: 'Lichterkette', mass: 0.2, mat: 'plastic', tags: ['lights'], build: () => {
    const g = grp(mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 14), std(0x1f3a1f, 0.6)));
    (g.children[0] as THREE.Mesh).rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: [0xff5040, 0xffd040, 0x40a0ff][i % 3] }), Math.cos(a) * 0.25, 0.04, Math.sin(a) * 0.25)); }
    return { mesh: g, shape: box(0.6, 0.12, 0.6) };
  } },
  personal: { label: 'Nisses Habseligkeit', mass: 0.2, mat: 'fabric', tags: ['personal'], build: () => {
    const g = grp(mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.35, 12), std(0x2f6bb0, 0.4), 0, 0.18, 0), mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 10), std(0x2f6bb0, 0.4), 0.2, 0.2, 0));
    return { mesh: g, shape: box(0.45, 0.36, 0.4), offset: new CANNON.Vec3(0, 0.18, 0) };
  } },
};

let paperMat: THREE.Material | null = null;
function paperM() { return (paperMat ??= pbr(paper())); }
function plushBuild(color: number, ears = false) {
  const f = new THREE.MeshPhysicalMaterial({ color, roughness: 1, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.8, map: knit(color, 'pl').map });
  const g = grp(mesh(new THREE.SphereGeometry(0.75, 16, 12), f, 0, 0.75, 0), mesh(new THREE.SphereGeometry(0.55, 16, 12), f, 0, 1.75, 0.05));
  (g.children[0] as THREE.Mesh).scale.set(1, 1.1, 0.9);
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.28, 10, 8), f, s * 0.5, 0.28, 0.35));
    g.add(mesh(new THREE.SphereGeometry(0.22, 10, 8), f, s * 0.72, 1.0, 0.1));
    if (ears) { const e = mesh(new THREE.CapsuleGeometry(0.12, 0.6, 4, 8), f, s * 0.22, 2.45, 0); e.rotation.z = -s * 0.2; g.add(e); }
    else g.add(mesh(new THREE.SphereGeometry(0.17, 10, 8), f, s * 0.38, 2.2, 0));
    g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), std(0x111111, 0.2), s * 0.18, 1.85, 0.5));
  }
  g.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), std(0x2a1a10, 0.4), 0, 1.68, 0.58));
  return { mesh: g, shape: box(1.5, 2.3, 1.3), offset: new CANNON.Vec3(0, 1.15, 0) };
}
export function paperPlaneMesh(len: number, m: THREE.Material) {
  const g = new THREE.BufferGeometry();
  const L = len, W = len * 0.55, Hh = len * 0.12;
  const v = [0, 0, L / 2, -W / 2, Hh * 0.4, -L / 2, 0, 0, -L / 2, 0, 0, L / 2, 0, 0, -L / 2, W / 2, Hh * 0.4, -L / 2, 0, 0, L / 2, 0, -Hh, -L / 2, 0, 0, -L / 2];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 1, 0, 0, 0.5, 0, 0.5, 1, 0.5, 0, 1, 0, 0.5, 1, 0.5, 0, 0.5, 0], 2));
  g.computeVertexNormals();
  const mm = (m as THREE.MeshStandardMaterial).clone(); mm.side = THREE.DoubleSide;
  const o = new THREE.Mesh(g, mm); o.castShadow = true; return o;
}

let nextId = 1;
export function spawnProp(phys: Physics, scene: THREE.Object3D, kind: string, pos: THREE.Vector3, rotY = 0): Prop {
  const def = PROPS[kind];
  const { mesh: m, shape, offset } = def.build();
  const holder = new THREE.Group(); holder.add(m);
  holder.position.copy(pos); holder.rotation.y = rotY;
  scene.add(holder);
  const body = phys.addDynamic(holder, shape, def.mass, def.mat, {}, offset);
  const prop: Prop = { id: nextId++, kind, def, mesh: holder, body, carried: false };
  (body as any).info.prop = prop;
  holder.userData.prop = prop;
  return prop;
}
export function removeProp(phys: Physics, p: Prop) { phys.remove(p.body); p.mesh.parent?.remove(p.mesh); }
