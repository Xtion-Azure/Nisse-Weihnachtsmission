// Nisse als spielbarer Charakter (Maßstab 1 Einheit = 10 cm, Körpergröße 1,2).
// Physikkörper: zwei Kugeln (beim Kriechen nur die untere). Klettern an markierten Flächen,
// automatisches Hochziehen an Kanten, Tragen leichter Gegenstände, Schieben schwerer Gegenstände.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { NisseModel } from '../characters/nisse/nisseModel';
import { Rig, Pose } from '../characters/rig';
import { Physics, G_PLAYER, G_STATIC, G_DYNAMIC, G_HUMAN, MatName, MATS } from '../engine/physics/physics';
import type { Input } from '../engine/input/input';
import type { Audio } from '../engine/audio/audio';
import type { Prop } from '../world/familyHouse/props';
import { lerpAngle } from '../characters/family/familyAI';

export type Gait = 'idle' | 'walk' | 'run' | 'sneak' | 'crawl' | 'climb' | 'air' | 'mantle' | 'hidden';
const R = 0.3;

export class Player {
  model = new NisseModel();
  body: CANNON.Body;
  upper: CANNON.Sphere;
  yaw = 0;               // Blickrichtung der Figur
  camYaw = Math.PI; camPitch = 0.25; camDist = 3.4;
  firstPerson = false;
  crawling = false;
  sneaking = false;
  climbing: { n: THREE.Vector3 } | null = null;
  mantle: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  grounded = false;
  groundSurf: MatName = 'wood';
  coyote = 0;
  carried: Prop | null = null;
  flash = false;
  gait: Gait = 'idle';
  speed = 0;
  vis = 0;              // Sichtbarkeit 0..1
  noise = 0;            // zuletzt erzeugte Lautstärke (für HUD)
  hiddenIn: string | null = null;
  frozen = false;
  private lastPhaseStep = 0;
  private fallV = 0;
  private t = 0;
  onNoise?: (pos: THREE.Vector3, loud: number) => void;
  carryCapacity = 1.3;

  constructor(public phys: Physics, public scene: THREE.Object3D, public cam: THREE.PerspectiveCamera, public input: Input, public audio: Audio) {
    scene.add(this.model.root);
    this.body = new CANNON.Body({ mass: 1, material: phys.mats.get('nisse'), fixedRotation: true, collisionFilterGroup: G_PLAYER, collisionFilterMask: G_STATIC | G_DYNAMIC | G_HUMAN });
    this.body.addShape(new CANNON.Sphere(R), new CANNON.Vec3(0, R, 0));
    this.upper = new CANNON.Sphere(R);
    this.body.addShape(this.upper, new CANNON.Vec3(0, R + 0.5, 0));
    this.body.linearDamping = 0; this.body.allowSleep = false;
    (this.body as any).info = { mat: 'nisse' };
    phys.world.addBody(this.body);
  }

  get pos() { return new THREE.Vector3(this.body.position.x, this.body.position.y, this.body.position.z); }
  teleport(p: THREE.Vector3, yaw?: number) {
    this.body.type = CANNON.Body.DYNAMIC; this.climbing = null; this.mantle = null;
    this.body.position.set(p.x, p.y + 0.02, p.z); this.body.velocity.set(0, 0, 0);
    if (yaw !== undefined) { this.yaw = yaw; this.camYaw = yaw + Math.PI; }
    this.model.root.position.copy(p);
  }
  setCrawl(on: boolean) {
    if (!on && this.crawling) {
      // Kopffreiheit prüfen
      const p = this.pos; const hit = this.phys.raycast(new THREE.Vector3(p.x, p.y + 0.55, p.z), new THREE.Vector3(p.x, p.y + 1.2, p.z), G_STATIC);
      if (hit) return;
    }
    this.crawling = on; this.upper.collisionResponse = !on;
  }
  setFlash(on: boolean) { this.flash = on; this.model.setFlash(on); }

  /** Eingaben & Bewegung (vor dem Physikschritt) */
  update(dt: number, allowInput = true) {
    this.t += dt;
    const inp = this.input;
    const p = this.pos;
    // Kamera drehen
    if (allowInput) {
      this.camYaw -= inp.look.x; this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.look.y, -0.9, 1.25);
      if (inp.pressed('camera')) this.firstPerson = !this.firstPerson;
      if (inp.pressed('crawl')) this.setCrawl(!this.crawling);
      if (inp.pressed('flashlight')) { this.setFlash(!this.flash); this.audio.tick(); }
    }
    this.sneaking = allowInput && inp.down('sneak') && !this.crawling;
    const run = allowInput && inp.down('sprint') && !this.crawling && !this.sneaking && (!this.carried || this.carried.def.mass < 0.6);
    // Bodenprüfung
    const g = this.phys.raycast(new THREE.Vector3(p.x, p.y + 0.35, p.z), new THREE.Vector3(p.x, p.y - 0.12, p.z), G_STATIC | G_DYNAMIC);
    const wasGrounded = this.grounded;
    this.grounded = !!g && this.body.velocity.y < 6;
    if (g) { const info = (g.body as any).info; this.groundSurf = (info?.surface ?? info?.mat ?? 'wood') as MatName; }
    if (this.grounded) this.coyote = 0.12; else this.coyote -= dt;
    // Landung → Geräusch
    if (this.grounded && !wasGrounded && this.fallV < -16) {
      const loud = Math.min(1.2, (-this.fallV - 16) / 25) * surfNoise(this.groundSurf);
      this.emit(p, loud); this.audio.step(stepSurf(this.groundSurf), 1, p);
    }
    this.fallV = this.body.velocity.y;
    // Eingabe relativ zur Kamera
    let mx = allowInput && !this.frozen ? inp.move.x : 0, my = allowInput && !this.frozen ? inp.move.y : 0;
    const camF = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    const camR = new THREE.Vector3(-camF.z, 0, camF.x);
    const want = new THREE.Vector3().addScaledVector(camR, mx).addScaledVector(camF, -my);
    const amt = Math.min(1, want.length());
    if (amt > 0.01) want.normalize();

    // ---------- Hochziehen
    if (this.mantle) {
      this.mantle.t += dt / 0.5;
      const k = Math.min(1, this.mantle.t);
      const up = Math.min(1, k * 1.8), fw = Math.max(0, (k - 0.4) / 0.6);
      const x = this.mantle.from.x + (this.mantle.to.x - this.mantle.from.x) * fw, z = this.mantle.from.z + (this.mantle.to.z - this.mantle.from.z) * fw;
      const y = this.mantle.from.y + (this.mantle.to.y - this.mantle.from.y) * up;
      this.body.position.set(x, y, z);
      if (k >= 1) { this.mantle = null; this.body.type = CANNON.Body.DYNAMIC; this.body.velocity.set(0, 0, 0); }
      this.gait = 'mantle'; this.speed = 0;
      return;
    }
    // ---------- Klettern
    if (this.climbing) {
      const n = this.climbing.n;
      const fwd = n.clone().negate();
      const vy = -my * 2.6;
      const side = new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(mx * 1.6);
      const head = this.phys.raycast(new THREE.Vector3(p.x, p.y + 1.15, p.z), new THREE.Vector3(p.x + fwd.x * 0.75, p.y + 1.15, p.z + fwd.z * 0.75), G_STATIC | G_DYNAMIC);
      const chest = this.phys.raycast(new THREE.Vector3(p.x, p.y + 0.6, p.z), new THREE.Vector3(p.x + fwd.x * 0.8, p.y + 0.6, p.z + fwd.z * 0.8), G_STATIC | G_DYNAMIC);
      if (!chest && !head) { this.stopClimb(); return; }
      if (!head && vy > 0 && this.tryMantle(p, fwd, 1.6)) { this.climbing = null; return; }
      if (allowInput && inp.pressed('jump')) { this.stopClimb(); this.body.velocity.set(n.x * 4, 9, n.z * 4); return; }
      if (vy < 0 && this.grounded) { this.stopClimb(); return; }
      let ny = p.y + vy * dt; if (this.grounded && vy < 0) ny = p.y;
      // an der Fläche halten
      const hit = chest ?? head!;
      const dist = hit.distance - 0.35;
      this.body.position.set(p.x + side.x * dt + fwd.x * dist * Math.min(1, dt * 8), ny, p.z + side.z * dt + fwd.z * dist * Math.min(1, dt * 8));
      this.yaw = Math.atan2(fwd.x, fwd.z);
      if (Math.abs(vy) + Math.abs(mx) > 0.1) this.model.rig.advance(Math.abs(vy * dt) + Math.abs(mx * dt), 0.25);
      this.gait = 'climb'; this.speed = Math.abs(vy);
      if (Math.abs(vy) > 0.5 && Math.random() < dt * 3) this.audio.rustle(p, 0.1);
      return;
    }
    // ---------- Laufen
    let target = 0;
    if (amt > 0.05) {
      target = this.crawling ? 1.2 : this.sneaking ? 1.7 : run ? 6.2 : 3.3;
      if (this.carried && this.carried.def.mass > 0.6) target *= 0.6;
      target *= amt;
      this.yaw = lerpAngle(this.yaw, Math.atan2(want.x, want.z), Math.min(1, dt * 12));
    }
    const v = this.body.velocity;
    const accel = this.grounded ? 30 : 9;
    const desired = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(target);
    if (amt < 0.05) desired.set(0, 0, 0);
    v.x += THREE.MathUtils.clamp(desired.x - v.x, -accel * dt, accel * dt);
    v.z += THREE.MathUtils.clamp(desired.z - v.z, -accel * dt, accel * dt);
    this.speed = Math.hypot(v.x, v.z);
    // Springen
    if (allowInput && inp.pressed('jump') && !this.crawling) {
      const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      if (!this.tryMantle(p, fwd, 2.3) && this.coyote > 0) { v.y = 15.5; this.coyote = 0; this.audio.step(stepSurf(this.groundSurf), 0.4, p); }
    }
    // Kletterfläche vor Nisse?
    if (amt > 0.5 && !this.crawling && !this.carried) {
      const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const hit = this.phys.raycast(new THREE.Vector3(p.x, p.y + 0.6, p.z), new THREE.Vector3(p.x + fwd.x * 0.7, p.y + 0.6, p.z + fwd.z * 0.7), G_STATIC | G_DYNAMIC);
      if (hit && (hit.body as any).info?.climbable && this.speed < 1.2) {
        const n = new THREE.Vector3(hit.hitNormalWorld.x, 0, hit.hitNormalWorld.z).normalize();
        if (n.lengthSq() > 0.5 && n.dot(fwd) < -0.6) { this.climbing = { n }; this.body.type = CANNON.Body.KINEMATIC; this.body.velocity.set(0, 0, 0); this.gait = 'climb'; return; }
      }
    }
    // Gangart & Schritte (Geräusch an Schrittfrequenz gekoppelt)
    const stride = this.crawling ? 0.22 : this.sneaking ? 0.26 : run ? 0.5 : 0.34;
    if (this.grounded) this.model.rig.advance(this.speed * dt, stride);
    this.gait = !this.grounded && this.coyote <= 0 ? 'air' : this.crawling ? 'crawl' : this.speed < 0.25 ? 'idle' : this.sneaking ? 'sneak' : run ? 'run' : 'walk';
    const step = Math.floor(this.model.rig.phase / Math.PI);
    if (this.grounded && step !== this.lastPhaseStep && this.speed > 0.3) {
      this.lastPhaseStep = step;
      const base = this.gait === 'run' ? 0.5 : this.gait === 'walk' ? 0.14 : this.gait === 'sneak' ? 0.03 : 0.02;
      const loud = base * surfNoise(this.groundSurf) * (this.carried && this.carried.def.mass > 0.6 ? 1.6 : 1);
      this.audio.step(stepSurf(this.groundSurf), Math.min(1, loud * 2 + 0.15), p);
      this.emit(p, loud);
    }
    this.noise = Math.max(0, this.noise - dt * 0.8);
  }
  private stopClimb() { this.climbing = null; this.body.type = CANNON.Body.DYNAMIC; this.body.velocity.set(0, 0, 0); }
  private tryMantle(p: THREE.Vector3, fwd: THREE.Vector3, reach: number) {
    // Wand vor Nisse, oberhalb frei, oben eine Standfläche → hochziehen
    const wall = this.phys.raycast(new THREE.Vector3(p.x, p.y + 0.5, p.z), new THREE.Vector3(p.x + fwd.x * 0.75, p.y + 0.5, p.z + fwd.z * 0.75), G_STATIC | G_DYNAMIC);
    if (!wall) return false;
    const top = p.y + reach + 0.4;
    const over = this.phys.raycast(new THREE.Vector3(p.x, top, p.z), new THREE.Vector3(p.x + fwd.x * 0.9, top, p.z + fwd.z * 0.9), G_STATIC | G_DYNAMIC);
    if (over) return false;
    const down = this.phys.raycast(new THREE.Vector3(p.x + fwd.x * 0.8, top, p.z + fwd.z * 0.8), new THREE.Vector3(p.x + fwd.x * 0.8, p.y + 0.3, p.z + fwd.z * 0.8), G_STATIC | G_DYNAMIC);
    if (!down || down.hitNormalWorld.y < 0.7) return false;
    const ty = down.hitPointWorld.y;
    if (ty - p.y < 0.35 || ty - p.y > reach) return false;
    // Kopffreiheit oben
    const clear = this.phys.raycast(new THREE.Vector3(p.x + fwd.x * 0.8, ty + 0.05, p.z + fwd.z * 0.8), new THREE.Vector3(p.x + fwd.x * 0.8, ty + 1.15, p.z + fwd.z * 0.8), G_STATIC);
    if (clear) return false;
    this.mantle = { from: p.clone(), to: new THREE.Vector3(p.x + fwd.x * 0.85, ty + 0.02, p.z + fwd.z * 0.85), t: 0 };
    this.body.type = CANNON.Body.KINEMATIC; this.body.velocity.set(0, 0, 0);
    this.audio.rustle(p, 0.15);
    return true;
  }
  emit(p: THREE.Vector3, loud: number) { if (loud <= 0.005) return; this.noise = Math.max(this.noise, loud); this.onNoise?.(p, loud); }

  /** Modell, Taschenlampe, getragenes Objekt und Kamera (nach dem Physikschritt) */
  post(dt: number, collide: (from: THREE.Vector3, to: THREE.Vector3) => number | null) {
    const p = this.pos;
    const root = this.model.root;
    root.position.copy(p);
    root.rotation.y = this.yaw;
    let pose: Pose;
    const rig = this.model.rig;
    switch (this.gait) {
      case 'crawl': pose = rig.crawl(Math.min(1, this.speed / 1.2)); break;
      case 'climb': pose = rig.climb(); break;
      case 'air': pose = Rig.air(this.body.velocity.y); break;
      case 'mantle': pose = { ...rig.climb(), spine: [0.5, 0, 0] }; break;
      case 'idle': pose = this.sneaking ? rig.walk(0, false, 1) : Rig.idle(this.t); break;
      default: pose = rig.walk(Math.min(1, this.speed / (this.gait === 'run' ? 6 : 3.3)), this.gait === 'run', this.gait === 'sneak' ? 1 : 0);
    }
    if (this.carried && this.gait !== 'climb') pose = Rig.carry(pose);
    if (this.flash && !this.carried && this.gait !== 'climb' && this.gait !== 'crawl') pose = { ...pose, rSh: [-1.3 - this.camPitch * 0.6, 0, -0.1], rEl: [-0.2, 0, 0] };
    this.model.animate(pose, dt, this.t, this.speed);
    // Taschenlampe folgt der Blickrichtung
    const ft = this.model.flashTarget;
    const relYaw = (this.camYaw + Math.PI) - this.yaw;
    ft.position.set(Math.sin(relYaw) * 6, 0.6 - this.camPitch * 6, Math.cos(relYaw) * 6);
    // getragener Gegenstand
    if (this.carried) {
      const c = this.carried; const hy = c.def.holdY ?? 1.45;
      const hp = new THREE.Vector3(p.x + Math.sin(this.yaw) * 0.25, p.y + hy, p.z + Math.cos(this.yaw) * 0.25);
      c.mesh.position.copy(hp); c.mesh.rotation.set(0, this.yaw, 0);
      c.body.position.set(hp.x, hp.y, hp.z); c.body.quaternion.setFromEuler(0, this.yaw, 0);
    }
    // Kamera
    root.visible = !this.firstPerson;
    const head = new THREE.Vector3(p.x, p.y + (this.crawling ? 0.5 : 1.0), p.z);
    if (this.firstPerson) {
      const eye = new THREE.Vector3(p.x + Math.sin(this.yaw) * 0.12, p.y + (this.crawling ? 0.4 : 1.02), p.z + Math.cos(this.yaw) * 0.12);
      this.cam.position.lerp(eye, Math.min(1, dt * 20));
      const dir = new THREE.Vector3(-Math.sin(this.camYaw) * Math.cos(this.camPitch), -Math.sin(this.camPitch), -Math.cos(this.camYaw) * Math.cos(this.camPitch));
      this.cam.lookAt(eye.clone().add(dir));
      if (this.speed > 0.1 || true) this.yaw = lerpAngle(this.yaw, this.camYaw + Math.PI, Math.min(1, dt * 10));
    } else {
      const dist = this.climbing ? 3.8 : this.crawling ? 2.4 : this.camDist;
      const off = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(this.camYaw) * Math.cos(this.camPitch)).multiplyScalar(dist);
      const want = head.clone().add(off);
      const hitD = collide(head, want);
      if (hitD !== null) want.copy(head).add(off.setLength(Math.max(0.35, hitD - 0.2)));
      this.cam.position.lerp(want, Math.min(1, dt * 14));
      this.cam.lookAt(head.x, head.y + 0.15, head.z);
    }
  }
}
export function surfNoise(s: MatName) { return s === 'carpet' ? 0.35 : s === 'fabric' ? 0.3 : s === 'tile' || s === 'ceramic' ? 1.25 : s === 'snow' ? 0.2 : (MATS[s]?.noise ?? 1); }
export function stepSurf(s: MatName): 'wood' | 'carpet' | 'tile' | 'snow' | 'fabric' { return s === 'carpet' ? 'carpet' : s === 'tile' || s === 'ceramic' ? 'tile' : s === 'snow' ? 'snow' : s === 'fabric' || s === 'paper' ? 'fabric' : 'wood'; }
