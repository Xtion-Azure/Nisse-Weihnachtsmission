// Papierflieger-Flugmodus: vereinfachtes, aber physikalisch motiviertes Flugmodell (Energie aus
// Höhe ↔ Geschwindigkeit, Strömungsabriss, koordinierte Kurven, Wind & Turbulenz), Ringe,
// Wunschzettel, Landung, Absturz mit Neustart am Kontrollpunkt und das Schlittenfinale.
import * as THREE from 'three';
import type { Game } from '../main';
import { OutdoorWorld } from '../world/outdoor';
import { V3, VILLAGE, PAD, GARDEN, FAMILY, terrainH, TOWN } from '../world/outdoorCommon';
import { paperPlaneMesh } from '../world/familyHouse/props';
import { NisseModel } from '../characters/nisse/nisseModel';
import { Rig } from '../characters/rig';
import { Sleigh } from '../characters/santa/santa';
import { paper, wrapping, pbr } from '../engine/rendering/textures';
import { B } from '../engine/input/input';
import { esc } from '../ui/ui';
import { lerpAngle } from '../characters/family/familyAI';

export type FlightKind = 'training' | 'toHouse' | 'toVillage' | 'free' | 'sleigh';
export interface FlightResult { done: boolean; rings: number; ringsTotal: number; crashes: number; delivered: number; deliveries: number; seen: number }
interface Ring { m: THREE.Mesh; pos: THREE.Vector3; n: THREE.Vector3; r: number; passed: boolean; wish?: number; prevSide?: number; required: boolean }
const GIFTS = [{ icon: '🧸', name: 'Teddy' }, { icon: '📚', name: 'Buch' }, { icon: '🚂', name: 'Holzzug' }, { icon: '🎨', name: 'Malkasten' }];
export const WISH_SPOTS = [[-250, -200], [-120, -320], [40, -180], [-60, 60], [120, 90], [200, -40], [-300, 30], [260, 120], [-180, 200], [60, 250], [-380, -250], [300, -200]];

export class FlightMode {
  cam: THREE.PerspectiveCamera;
  plane = new THREE.Group();
  nisse = new NisseModel();
  pos = new THREE.Vector3(); yaw = 0; pitch = 0; roll = 0; v = 14; energy = 1;
  private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3();
  rings: Ring[] = [];
  extra = new THREE.Group();
  kind: FlightKind = 'free';
  target: THREE.Vector3 | null = null;
  checkpoint = { pos: new THREE.Vector3(), yaw: 0 };
  res: FlightResult = { done: false, rings: 0, ringsTotal: 0, crashes: 0, delivered: 0, deliveries: 0, seen: 0 };
  state: 'fly' | 'crash' | 'landing' | 'off' | 'cine' = 'off';
  private t = 0; private stateT = 0;
  private resolve?: (r: FlightResult) => void;
  private light: THREE.PointLight;
  private lightsOn = false;
  sleigh?: Sleigh;
  private sleighCurve?: THREE.CatmullRomCurve3; private sleighU = 0;
  private gift = 0;
  private cones: { pos: THREE.Vector3; dir: THREE.Vector3; m: THREE.Mesh }[] = [];
  private wishes: { id: string; pos: THREE.Vector3; m: THREE.Object3D }[] = [];
  private trail: THREE.Points;
  private trailI = 0;
  private hudT = 0;
  private stallWarn = 0;
  private dpadPrev = [false, false];

  constructor(public g: Game, public world: OutdoorWorld) {
    this.cam = new THREE.PerspectiveCamera(g.settings.fov, innerWidth / innerHeight, 0.05, 4000);
    this.world.scene.add(this.plane, this.extra);
    this.light = new THREE.PointLight(0xffe0a0, 0, 20, 2); this.plane.add(this.light); this.light.position.set(0, 0.2, 0.3);
    // Nisse sitzt auf dem Flieger
    this.nisse.root.scale.setScalar(0.17); this.nisse.root.position.set(0, 0.03, -0.12); this.nisse.flash.visible = false;
    this.plane.add(this.nisse.root);
    // magische Funkenspur
    const n = 160; const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3));
    this.trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: sparkTex(), color: 0xffe0a0, size: 0.18, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.trail.frustumCulled = false; this.world.scene.add(this.trail);
  }

  private buildPlane() {
    while (this.plane.children.length > 2) this.plane.remove(this.plane.children[2]);
    const d = this.g.save.planeDesign;
    const set = d === 'design_rot' ? wrapping(0xb01e1e, 0xf2c14e, 'star') : d === 'design_karo' ? wrapping(0x2f6b4f, 0xc8342b, 'stripe') : d === 'design_gold' ? wrapping(0xd4af37, 0xfff0b0, 'dots') : paper(0xf6f1e4, false, 'planepaper');
    const mat = pbr(set, { side: THREE.DoubleSide, roughness: d === 'design_gold' ? 0.35 : 0.85, metalness: d === 'design_gold' ? 0.6 : 0 });
    const m = paperPlaneMesh(1.1, mat); m.castShadow = true; this.plane.add(m);
    if (this.g.save.upgrades.includes('lichter')) {
      for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), new THREE.MeshBasicMaterial({ color: [0xff4040, 0xffd060, 0x60a0ff][i % 3] })); b.position.set((i - 2.5) * 0.06, 0.03, -0.28); this.plane.add(b); }
    }
  }

  start(kind: FlightKind, opts: { from?: 'village' | 'house' } = {}): Promise<FlightResult> {
    const g = this.g; this.kind = kind;
    this.res = { done: false, rings: 0, ringsTotal: 0, crashes: 0, delivered: 0, deliveries: 0, seen: 0 };
    this.clearExtras(); this.buildPlane();
    const from = opts.from ?? (kind === 'toVillage' ? 'house' : 'village');
    if (from === 'village') { this.pos.copy(PAD).add(V3(0, 2.5, -8)); this.yaw = 0; }
    else { this.pos.copy(GARDEN).add(V3(0, 2.2, 2)); this.yaw = 0; }
    this.pitch = 0.25; this.roll = 0; this.v = 13; this.energy = 1;
    this.checkpoint = { pos: this.pos.clone().add(V3(0, 4, 0)), yaw: this.yaw };
    this.camPos.copy(this.pos).add(V3(0, 1.5, -4)); this.camLook.copy(this.pos);
    this.lightsOn = false; this.light.intensity = 0;
    if (kind === 'training') this.trainingCourse();
    if (kind === 'toHouse') { this.target = GARDEN.clone(); this.routeRings(this.pos, GARDEN); this.placeWishes(); }
    if (kind === 'toVillage') { this.target = PAD.clone(); this.routeRings(this.pos, PAD); this.placeWishes(); }
    if (kind === 'free') { this.target = null; this.placeWishes(); }
    if (kind === 'sleigh') this.setupSleigh();
    this.state = 'fly'; this.stateT = 0;
    g.audio.unitScale = 1; g.audio.setMood(kind === 'sleigh' ? 'village' : 'flight');
    g.input.gameplayKeys = true;
    this.buildHud();
    if (g.settings.simpleFlight === null) g.settings.simpleFlight = g.save.difficulty === 'gemuetlich';
    return new Promise((res) => (this.resolve = res));
  }
  stop(done: boolean) {
    if (this.state === 'off') return;
    this.state = 'off'; this.res.done = done;
    this.g.ui.hud.classList.add('hidden'); this.g.ui.setPrompt(null); this.g.input.gameplayKeys = false;
    this.clearExtras();
    this.resolve?.(this.res);
  }
  private clearExtras() { this.extra.clear(); this.rings = []; this.cones = []; this.wishes = []; if (this.sleigh) { this.world.scene.remove(this.sleigh.root); this.sleigh = undefined; } }

  // ------------------------------------------------------------------ Strecken
  private ring(pos: THREE.Vector3, yaw: number, r = 4, required = true, color = 0xf2c14e) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.22, 10, 40), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.5 }));
    m.position.copy(pos); m.rotation.y = yaw; this.extra.add(m);
    const ring: Ring = { m, pos: pos.clone(), n: V3(Math.sin(yaw), 0, Math.cos(yaw)), r, passed: false, required };
    this.rings.push(ring); this.res.ringsTotal++;
    return ring;
  }
  private trainingCourse() {
    const C = VILLAGE; const Y = C.y;
    const pts = [V3(PAD.x, Y + 8, PAD.z + 45), V3(C.x + 60, Y + 14, C.z + 40), V3(C.x + 70, Y + 20, C.z - 20), V3(C.x + 30, Y + 26, C.z - 60), V3(C.x - 20, Y + 40, C.z - 30), V3(C.x - 70, Y + 22, C.z - 10), V3(C.x - 60, Y + 14, C.z + 50), V3(PAD.x, Y + 9, PAD.z + 95), V3(PAD.x, Y + 5, PAD.z + 40)];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)]; const dir = i < pts.length - 1 ? b.clone().sub(a) : a.clone().sub(pts[i - 1]); this.ring(a, Math.atan2(dir.x, dir.z), 4.5); }
    // letzter Ring: anschließend auf der Landebahn landen
    this.target = PAD.clone().add(V3(0, 0, 15));
  }
  private routeRings(from: THREE.Vector3, to: THREE.Vector3) {
    const d = from.distanceTo(to); const n = Math.floor(d / 140);
    for (let i = 1; i < n; i++) {
      const p = from.clone().lerp(to, i / n); p.x += Math.sin(i * 1.7) * 25; p.z += Math.cos(i * 1.3) * 25;
      p.y = Math.max(terrainH(p.x, p.z) + 26, 34 + Math.sin(i) * 8);
      const q = from.clone().lerp(to, (i + 1) / n);
      this.ring(p, Math.atan2(q.x - p.x, q.z - p.z), 6, false, 0x9fd8ff);
    }
  }
  private placeWishes() {
    WISH_SPOTS.forEach(([x, z], i) => {
      const id = 'w' + i; if (this.g.save.wishes.includes(id)) return;
      const y = terrainH(x, z) + 14 + (i % 3) * 6;
      const env = new THREE.Group();
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffe0a0, emissiveIntensity: 0.8, side: THREE.DoubleSide }));
      const seal = new THREE.Mesh(new THREE.CircleGeometry(0.15, 12), new THREE.MeshBasicMaterial({ color: 0xb01e1e })); seal.position.z = 0.01; env.add(p, seal);
      env.position.set(x, y, z); this.extra.add(env);
      this.wishes.push({ id, pos: V3(x, y, z), m: env });
    });
  }
  private setupSleigh() {
    const s = (this.sleigh = new Sleigh()); this.world.scene.add(s.root);
    // Route: Dorf → über den Fluss → Stadt (Lieferungen an Schornsteinen) → Garten der Familie
    const chim = this.world.town.chimneys.filter((c) => c.distanceTo(FAMILY) > 40).sort((a, b) => (a.x + a.z) - (b.x + b.z));
    const picks: THREE.Vector3[] = []; for (const c of chim) if (picks.every((p) => p.distanceTo(c) > 45) && picks.length < 7) picks.push(c);
    picks.sort((a, b) => a.distanceTo(TOWN.clone().add(V3(-200, 0, -200))) - b.distanceTo(TOWN.clone().add(V3(-200, 0, -200))));
    const pts = [PAD.clone().add(V3(0, 6, 10)), V3(-300, 90, -200), V3(-60, 80, 0), V3(150, 60, 140)];
    for (const c of picks) pts.push(c.clone().add(V3(0, 14, 0)));
    pts.push(FAMILY.clone().add(V3(0, 22, -20)), GARDEN.clone().add(V3(0, 8, 0)));
    this.sleighCurve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3); this.sleighU = 0;
    picks.forEach((c, i) => { const nx = i + 1 < picks.length ? picks[i + 1] : FAMILY; const r = this.ring(c.clone().add(V3(0, 13, 0)), Math.atan2(nx.x - c.x, nx.z - c.z), 4, false, 0xff7b5b); r.wish = i % GIFTS.length; this.res.deliveries++; const lab = emojiSprite(GIFTS[r.wish].icon); lab.position.copy(r.pos).add(V3(0, 3.2, 0)); this.extra.add(lab); });
    this.res.ringsTotal = 0;
    // Sichtkegel: Fenster, hinter denen noch jemand wach ist
    const coneM = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const w of this.world.town.windows.slice(0, 18)) {
      const geo = new THREE.ConeGeometry(12, 30, 20, 1, true); geo.translate(0, -15, 0); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, coneM); m.position.copy(w.p); m.lookAt(w.p.clone().add(w.n).add(V3(0, 0.6, 0))); m.rotateY(Math.PI);
      this.extra.add(m); this.cones.push({ pos: w.p.clone(), dir: w.n.clone().add(V3(0, 0.6, 0)).normalize(), m });
    }
    this.target = GARDEN.clone();
    this.pos.copy(PAD).add(V3(0, 2.5, -14));
  }

  // ------------------------------------------------------------------ Update
  update(dt: number) {
    if (this.state === 'off') return;
    const g = this.g, inp = g.input; this.t += dt; this.stateT += dt;
    this.world.update(dt, this.t, this.cam);
    if (this.state === 'fly') {
      if (inp.pressed('pause')) { g.openFlightPause(this); return; }
      this.fly(dt);
    } else if (this.state === 'crash') {
      if (this.stateT > 1.6) {
        this.state = 'fly'; this.stateT = 0;
        this.pos.copy(this.checkpoint.pos); this.yaw = this.checkpoint.yaw; this.pitch = 0.1; this.roll = 0; this.v = 13; this.plane.visible = true;
        g.ui.fade(0, 0.4);
      }
    } else if (this.state === 'landing') {
      const ground = terrainH(this.pos.x, this.pos.z) + 0.08;
      this.v = Math.max(0, this.v - dt * 9); this.pitch += (0 - this.pitch) * dt * 4; this.roll += (0 - this.roll) * dt * 5;
      this.pos.addScaledVector(V3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), this.v * dt);
      this.pos.y += (ground - this.pos.y) * Math.min(1, dt * 3);
      if (this.stateT > 2.2) this.stop(true);
    }
    // Modell
    this.plane.position.copy(this.pos);
    this.plane.rotation.set(0, 0, 0, 'YXZ'); this.plane.rotation.order = 'YXZ'; this.plane.rotation.y = this.yaw; this.plane.rotation.x = -this.pitch; this.plane.rotation.z = this.roll;
    this.nisse.animate({ ...Rig.sit(), lSh: [-0.5, 0, 0.6 + this.roll * 0.3], rSh: [-0.5, 0, -0.6 + this.roll * 0.3], neck: [0, -this.roll * 0.3, 0] }, dt, this.t, this.v * 0.05);
    // Kamera hinter dem Flieger
    const back = V3(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch) * 0.4, -Math.cos(this.yaw) * Math.cos(this.pitch));
    const dist = 2.1 + this.v * 0.035;
    const want = this.pos.clone().addScaledVector(back, dist).add(V3(0, 0.55, 0));
    const gy = terrainH(want.x, want.z) + 0.5; if (want.y < gy) want.y = gy;
    this.camPos.lerp(want, 1 - Math.exp(-dt * 6));
    this.camLook.lerp(this.pos.clone().add(V3(0, 0.25, 0)).addScaledVector(back, -3), 1 - Math.exp(-dt * 10));
    if (this.state === 'crash') this.camLook.lerp(this.pos, 0.1);
    this.cam.position.copy(this.camPos); this.cam.lookAt(this.camLook);
    this.cam.fov = this.g.settings.fov + Math.min(18, Math.max(0, this.v - 12) * 0.6); this.cam.updateProjectionMatrix();
    // Funkenspur
    if (this.state === 'fly') {
      const a = this.trail.geometry.attributes.position as THREE.BufferAttribute; const tail = this.pos.clone().addScaledVector(back, 0.35);
      a.setXYZ(this.trailI, tail.x + (Math.random() - 0.5) * 0.08, tail.y + (Math.random() - 0.5) * 0.08, tail.z + (Math.random() - 0.5) * 0.08); this.trailI = (this.trailI + 1) % a.count; a.needsUpdate = true;
    }
    // Schlitten
    if (this.sleigh && this.sleighCurve) {
      const dToPlayer = this.sleigh.root.position.distanceTo(this.pos);
      const sp = dToPlayer > 80 ? 2 : dToPlayer < 25 ? 18 : 13;
      this.sleighU = Math.min(1, this.sleighU + (sp * dt) / this.sleighCurve.getLength());
      const p = this.sleighCurve.getPointAt(this.sleighU), tng = this.sleighCurve.getTangentAt(this.sleighU);
      this.sleigh.root.position.copy(p); this.sleigh.root.rotation.y = Math.atan2(tng.x, tng.z);
      this.sleigh.update(dt, this.sleighU < 1);
      if (Math.random() < dt * 0.6) g.audio.bells(p, 1);
    }
    const fwd = new THREE.Vector3(); this.cam.getWorldDirection(fwd); g.audio.setListener(this.cam.position, fwd, 1);
    this.hudT -= dt; if (this.hudT < 0) { this.hudT = 0.12; this.updateHud(); }
  }
  render(dt: number) { this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix(); this.g.R.render(this.world.scene, this.cam, dt); }

  private fly(dt: number) {
    const g = this.g, inp = g.input, up = g.save.upgrades;
    const simple = !!g.settings.simpleFlight;
    const turnK = up.includes('steuerung') ? 1.3 : 1;
    const sx = inp.move.x, sy = inp.move.y * (g.settings.input.invertY ? -1 : 1);
    // Steuerung: Stick ↔ Querruder/Höhenruder; LB/RB Seitenruder
    if (simple) {
      const tr = sx * 0.75; this.roll += (tr - this.roll) * Math.min(1, dt * 3 * turnK);
      const tp = Math.max(-0.5, Math.min(0.55, -sy * 0.55)); this.pitch += (tp - this.pitch) * Math.min(1, dt * 2.2 * turnK);
    } else {
      this.roll += sx * 2.2 * turnK * dt; this.roll *= 1 - Math.min(1, dt * 0.25);
      this.roll = Math.max(-1.3, Math.min(1.3, this.roll));
      this.pitch += -sy * 1.4 * turnK * dt;
      this.pitch = Math.max(-1.2, Math.min(1.1, this.pitch));
    }
    const rud = (inp.down('yawR') ? 1 : 0) - (inp.down('yawL') ? 1 : 0);
    this.yaw -= (Math.sin(this.roll) * 0.9 * turnK + rud * 0.45) * dt * (simple ? 1.2 : 1);
    // Antrieb & Energie
    const throttle = inp.analog('throttle'), brake = inp.analog('brake');
    const boost = inp.down('boost') && this.energy > 0.02;
    const maxE = up.includes('turbo') ? 1.6 : 1;
    if (boost) { this.energy -= dt * 0.28 / maxE; if (Math.random() < dt * 10) this.g.input.rumble(0.1, 0.3, 50); }
    else this.energy = Math.min(1, this.energy + dt * 0.04);
    const thrust = 3.5 + throttle * 9 + (boost ? 16 : 0) - brake * 8;
    const drag = 0.012 + brake * 0.03;
    this.v += (thrust - drag * this.v * this.v - 9.81 * Math.sin(this.pitch)) * dt;
    this.v = Math.max(simple ? 8 : 2.5, Math.min(45, this.v));
    // Strömungsabriss: Nase sackt ab
    const stall = !simple && this.v < 6.5;
    if (stall) { this.pitch -= (7 - this.v) * 0.35 * dt; this.stallWarn += dt; } else this.stallWarn = 0;
    // Bewegung
    const dir = V3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    this.pos.addScaledVector(dir, this.v * dt);
    const sink = Math.max(0, 9 - this.v) * 0.45 + (simple ? 0 : Math.abs(Math.sin(this.roll)) * 0.6);
    this.pos.y -= sink * dt;
    // Wind & Turbulenz (Upgrades dämpfen)
    const w = this.world; const ws = up.includes('windschutz') ? 0.35 : 1; const tb = up.includes('fluegel') ? 0.4 : 1;
    this.pos.addScaledVector(w.windDir, w.wind * 1.6 * ws * dt);
    this.roll += (Math.sin(this.t * 2.3) * Math.sin(this.t * 0.9)) * 0.25 * w.wind * tb * dt;
    this.pitch += Math.sin(this.t * 1.7 + 1) * 0.12 * w.wind * tb * dt;
    // Bodennähe im einfachen Modus: automatisch abfangen
    const gh = terrainH(this.pos.x, this.pos.z);
    if (simple && this.pos.y - gh < 4 && !this.nearTarget(14)) this.pitch += dt * 0.8;
    // Licht
    if (inp.pressed('planeLight')) { this.lightsOn = !this.lightsOn; this.light.intensity = this.lightsOn ? 3 : 0; g.audio.ui('ok'); }
    // Kollision
    const hit = w.col.hit(this.pos, 0.25);
    if (hit) {
      if (this.target && this.nearTarget(12) && this.v < 16 && Math.abs(this.roll) < 0.5) { this.land(); return; }
      this.crash(hit); return;
    }
    // Landung per Taste
    if (inp.pressed('land') && this.target) {
      if (this.nearTarget(14) && this.pos.y - gh < 6) { this.land(); return; }
      g.ui.toast(this.nearTarget(60) ? 'Tiefer und langsamer anfliegen, dann landen!' : 'Hier kann ich nicht landen – folge dem Kompass.');
    }
    if (this.pos.y > 320) this.pitch = Math.min(this.pitch, -0.05);
    if (Math.abs(this.pos.x) > 800 || Math.abs(this.pos.z) > 800) { this.yaw = lerpAngle(this.yaw, Math.atan2(-this.pos.x, -this.pos.z), dt * 1.5); if (Math.random() < dt) g.ui.toast('Zu weit draußen – der Wind treibt dich zurück.'); }
    // Ringe
    for (const r of this.rings) {
      if (r.passed) continue;
      const rel = this.pos.clone().sub(r.pos); const side = Math.sign(rel.dot(r.n));
      if (r.prevSide !== undefined && side !== r.prevSide && rel.length() < r.r + 0.4) {
        r.passed = true; (r.m.material as THREE.MeshStandardMaterial).emissive.set(0x40ff80); (r.m.material as THREE.MeshStandardMaterial).color.set(0x40ff80);
        if (r.wish !== undefined) {
          const ok = r.wish === this.gift; this.res.delivered += ok ? 1 : 0;
          g.ui.toast(ok ? `${GIFTS[r.wish].name} geliefert! 🎁` : `Falsches Geschenk – gewünscht war: ${GIFTS[r.wish].name}`);
          if (ok) g.audio.chime(); else g.audio.ui('error');
        } else { this.res.rings++; this.energy = Math.min(1, this.energy + 0.35); g.audio.chime(); this.checkpoint = { pos: r.pos.clone(), yaw: this.yaw }; }
        g.input.rumble(0.2, 0.5, 90);
        setTimeout(() => (r.m.visible = false), 700);
      }
      r.prevSide = side;
    }
    // Trainingsende: alle Ringe → Landebahn
    // Wunschzettel
    for (const wsh of this.wishes) {
      if (!wsh.m.visible) continue; wsh.m.rotation.y += dt * 1.5;
      if (wsh.pos.distanceTo(this.pos) < 3) { wsh.m.visible = false; if (!g.save.wishes.includes(wsh.id)) g.save.wishes.push(wsh.id); g.audio.sparkle(); g.ui.toast(`Wunschzettel gefunden! (${g.save.wishes.length}/${WISH_SPOTS.length})`); }
    }
    // Geschenkwahl im Finale (Steuerkreuz links/rechts, Tasten Z/C)
    if (this.sleigh) {
      const pb = g.input.pad?.buttons ?? []; const l = (pb[B.LEFT] ?? 0) > 0.5 || g.input.keys.has('KeyZ'), rr = (pb[B.RIGHT] ?? 0) > 0.5 || g.input.keys.has('KeyC');
      if (l && !this.dpadPrev[0]) { this.gift = (this.gift + GIFTS.length - 1) % GIFTS.length; g.audio.ui('move'); }
      if (rr && !this.dpadPrev[1]) { this.gift = (this.gift + 1) % GIFTS.length; g.audio.ui('move'); }
      this.dpadPrev = [l, rr];
      for (const c of this.cones) { const rel = this.pos.clone().sub(c.pos); const d = rel.length(); if (d < 30 && rel.normalize().dot(c.dir) > 0.82) { this.res.seen += dt; if (Math.random() < dt * 2) g.ui.toast('Vorsicht – hinter dem Fenster ist jemand wach!'); } }
    }
    // Ziel erreicht im Training ohne Landung? Ringe müssen alle passiert sein
    if (this.kind === 'training' && this.rings.every((r) => r.passed) && !this.target) this.target = PAD.clone();
  }
  private nearTarget(r: number) { return !!this.target && Math.hypot(this.pos.x - this.target.x, this.pos.z - this.target.z) < r; }
  private land() {
    const g = this.g;
    if (this.kind === 'training' && this.rings.some((r) => r.required && !r.passed)) { g.ui.toast('Erst durch alle goldenen Ringe fliegen!'); this.pos.y += 3; this.pitch = 0.4; return; }
    if (this.kind === 'sleigh' && this.sleighU < 0.97) { g.ui.toast('Folge erst dem Schlitten bis zum Ende!'); this.pos.y += 3; this.pitch = 0.4; return; }
    this.state = 'landing'; this.stateT = 0; g.audio.whoosh(0.6); g.audio.stinger('success'); g.input.rumble(0.3, 0.3, 150);
    g.save.stats.flights++;
    if (this.res.ringsTotal && this.res.rings === this.res.ringsTotal && this.res.crashes === 0 && !g.save.achievements.includes('pilot')) g.unlock('pilot');
  }
  private crash(what: string) {
    const g = this.g; this.state = 'crash'; this.stateT = 0; this.res.crashes++; g.save.stats.crashes++;
    g.audio.crash(); g.input.rumble(1, 1, 400); this.plane.visible = false;
    g.ui.toast(`Bruchlandung (${what})! Zurück zum letzten Kontrollpunkt …`);
    setTimeout(() => g.ui.fade(1, 0.4), 900);
  }

  // ------------------------------------------------------------------ HUD
  private buildHud() {
    const u = this.g.ui;
    u.hud.innerHTML = `<div class="tl"><div class="date" id="f-title"></div><div class="mission" id="f-mis"></div></div>
      <div class="compass" id="f-comp"></div><div class="flight" id="f-inst"></div><div class="br" id="f-help"></div><div class="awake hidden" id="f-warn"></div>`;
    u.hud.classList.remove('hidden');
  }
  private updateHud() {
    const $ = (id: string) => document.getElementById(id)!; const inp = this.g.input; const u = this.g.ui;
    const titles: Record<FlightKind, string> = { training: 'Flugtraining', toHouse: 'Flug zur Familie', toVillage: 'Flug ins Weihnachtsdorf', free: 'Freier Flug', sleigh: 'Heiligabend' };
    $('f-title').textContent = titles[this.kind];
    const lines: string[] = [];
    if (this.kind === 'training') lines.push(`Goldene Ringe: ${this.rings.filter((r) => r.passed).length}/${this.rings.length}`, this.rings.every((r) => r.passed) ? 'Jetzt auf der Landebahn landen!' : 'Fliege durch alle Ringe');
    else if (this.kind === 'sleigh') lines.push('Folge dem Schlitten des Weihnachtsmanns', `Geschenke richtig geliefert: ${this.res.delivered}/${this.res.deliveries}`, `Gewähltes Geschenk: <b>${GIFTS[this.gift].icon} ${GIFTS[this.gift].name}</b> (${inp.lastDevice === 'pad' ? '◀ ▶' : 'Z / C'})`, 'Meide die Lichtkegel wacher Fenster!');
    else if (this.target) lines.push(this.kind === 'toHouse' ? 'Lande im Garten der Familie (grüne Lichter)' : 'Lande auf der Landebahn im Weihnachtsdorf', `Blaue Ringe (Energie): ${this.res.rings}/${this.res.ringsTotal}`);
    else lines.push('Erkunde die Winterwelt. Pause-Menü zum Beenden.');
    const wishes = this.wishes.length ? `<br>Wunschzettel: ${this.g.save.wishes.length}/${WISH_SPOTS.length}` : '';
    $('f-mis').innerHTML = lines.map((l) => `<div>${l}</div>`).join('') + wishes;
    if (this.target) {
      const d = Math.hypot(this.target.x - this.pos.x, this.target.z - this.pos.z);
      const bearing = Math.atan2(this.target.x - this.pos.x, this.target.z - this.pos.z);
      let rel = bearing - this.yaw; while (rel > Math.PI) rel -= Math.PI * 2; while (rel < -Math.PI) rel += Math.PI * 2;
      const arrows = ['⬆', '⬈', '➡', '⬊', '⬇', '⬋', '⬅', '⬉']; const idx = ((Math.round(-rel / (Math.PI / 4)) % 8) + 8) % 8;
      $('f-comp').innerHTML = `${arrows[idx]} Ziel: <b>${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'}</b>`;
    } else $('f-comp').textContent = `Kurs ${Math.round(((((-this.yaw * 180) / Math.PI) % 360) + 360) % 360)}°`;
    const alt = this.pos.y - terrainH(this.pos.x, this.pos.z);
    $('f-inst').innerHTML = `Tempo <b>${Math.round(this.v * 3.6)} km/h</b> · Höhe <b>${Math.max(0, Math.round(alt))} m</b> · Zauberenergie <b>${Math.round(this.energy * 100)}%</b>${this.g.settings.simpleFlight ? ' · Einfache Steuerung' : ''}`;
    $('f-help').innerHTML = this.g.diff().hints === 'minimal' ? '' : [`${u.key(inp.glyph('move'))} Steuern`, `${u.key(inp.glyph('throttle'))} Schub · ${u.key(inp.glyph('brake'))} Bremse`, `${u.key(inp.glyph('yawL'))}/${u.key(inp.glyph('yawR'))} Seitenruder`, `${u.key(inp.glyph('boost'))} Zauberantrieb`, `${u.key(inp.glyph('land'))} Landen · ${u.key(inp.glyph('planeLight'))} Licht`].join('<br>');
    const warn = $('f-warn');
    if (this.stallWarn > 0.3) { warn.classList.remove('hidden'); warn.textContent = 'Strömungsabriss! Nase runter und Schub geben!'; }
    else if (this.target && this.nearTarget(30) && this.state === 'fly') { warn.classList.remove('hidden'); warn.innerHTML = `Landeanflug: langsam und tief, dann ${esc(inp.glyph('land'))} drücken`; }
    else warn.classList.add('hidden');
  }

  /** Abschlusssequenz: Rückkehr ins Weihnachtsdorf */
  async endingCinematic() {
    const g = this.g; this.state = 'cine';
    g.ui.hud.classList.add('hidden'); g.ui.root.classList.add('letterbox');
    g.audio.setMood('farewell');
    const C = VILLAGE; const tree = this.world.village.treeTop;
    this.plane.position.copy(this.world.village.spots.santa).add(V3(1.2, 0.9, 0.5)); this.plane.rotation.set(0, Math.PI, 0);
    let t = 0;
    await g.ui.fade(0, 1);
    await new Promise<void>((res) => {
      const step = () => {
        const dt = Math.min(0.05, g.frameDt); t += dt;
        this.world.update(dt, this.t + t, this.cam);
        const a = t * 0.07 + 0.6; const r = 70 - t * 1.2;
        this.cam.position.set(C.x + Math.sin(a) * r, C.y + 18 + t * 0.8, C.z + Math.cos(a) * r); this.cam.lookAt(tree.x, tree.y - 10, tree.z);
        this.g.R.render(this.world.scene, this.cam, dt);
        if (t > 4 && t - dt <= 4) g.ui.subtitle('Weihnachtsmann', `Willkommen daheim, ${g.save.names.nisse}. Du hast eine ganze Familie glücklich gemacht.`, 5);
        if (t > 9.5 && t - dt <= 9.5) g.ui.subtitle(g.save.names.nisse, 'Ich werde sie vermissen …', 4);
        if (t > 14 && t - dt <= 14) g.ui.subtitle('Weihnachtsmann', 'Nächsten Advent wartet sie wieder auf dich. Ho ho ho!', 4.5);
        if (t > 19) return res();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    g.ui.root.classList.remove('letterbox');
  }
}

function emojiSprite(e: string) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(20,20,40,0.7)'; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill(); x.font = '80px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, 64, 70);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false })); s.scale.setScalar(2.6); return s;
}

function sparkTex() {
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(1, 'rgba(255,200,100,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
