// Physik mit cannon-es (reines JavaScript, kein WebAssembly → läuft auch in älteren TV-Browsern).
// Maßstab im Haus: 1 Einheit = 10 cm, Schwerkraft 98,1 Einheiten/s².
// Fester Zeitschritt (1/60 s) sorgt für reproduzierbares Verhalten innerhalb einer Mission.
import * as CANNON from 'cannon-es';
import * as THREE from 'three';

export const G_STATIC = 1, G_DYNAMIC = 2, G_PLAYER = 4, G_HUMAN = 8;
export type MatName = 'wood' | 'fabric' | 'paper' | 'plastic' | 'ceramic' | 'metal' | 'nisse' | 'carpet' | 'tile' | 'snow';
export interface MatInfo { friction: number; restitution: number; noise: number }
export const MATS: Record<MatName, MatInfo> = {
  wood: { friction: 0.5, restitution: 0.25, noise: 1 }, fabric: { friction: 0.8, restitution: 0.05, noise: 0.2 }, paper: { friction: 0.6, restitution: 0.05, noise: 0.3 },
  plastic: { friction: 0.4, restitution: 0.45, noise: 0.8 }, ceramic: { friction: 0.35, restitution: 0.2, noise: 1.5 }, metal: { friction: 0.3, restitution: 0.3, noise: 1.3 },
  nisse: { friction: 0, restitution: 0, noise: 0 }, carpet: { friction: 0.9, restitution: 0.02, noise: 0.25 }, tile: { friction: 0.4, restitution: 0.3, noise: 1.4 }, snow: { friction: 0.9, restitution: 0, noise: 0.1 },
};

export interface BodyInfo { mesh?: THREE.Object3D; mat: MatName; climbable?: boolean; surface?: MatName; prop?: any; hideSpot?: boolean }
export type ImpactCb = (pos: THREE.Vector3, loudness: number, info: BodyInfo, mass: number, v: number) => void;

export class Physics {
  world: CANNON.World;
  mats = new Map<MatName, CANNON.Material>();
  synced: CANNON.Body[] = [];
  onImpact?: ImpactCb;
  private lastImpact = new WeakMap<CANNON.Body, number>();
  time = 0;

  constructor(gravity = -98.1) {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, gravity, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    (this.world.solver as any).iterations = 14;
    this.world.defaultContactMaterial.contactEquationStiffness = 1e7;
    this.world.defaultContactMaterial.contactEquationRelaxation = 4;
    for (const k of Object.keys(MATS) as MatName[]) this.mats.set(k, new CANNON.Material(k));
    for (const a of Object.keys(MATS) as MatName[]) for (const b of Object.keys(MATS) as MatName[]) {
      if (a > b) continue;
      const fa = MATS[a], fb = MATS[b];
      const fr = a === 'nisse' || b === 'nisse' ? 0 : Math.sqrt(fa.friction * fb.friction);
      this.world.addContactMaterial(new CANNON.ContactMaterial(this.mats.get(a)!, this.mats.get(b)!, { friction: fr, restitution: Math.min(fa.restitution, fb.restitution) + 0.02 }));
    }
  }

  info(b: CANNON.Body): BodyInfo { return (b as any).info; }

  addStaticBox(center: THREE.Vector3, half: THREE.Vector3, mat: MatName, extra: Partial<BodyInfo> = {}, rotY = 0) {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.mats.get(mat), collisionFilterGroup: G_STATIC });
    b.addShape(new CANNON.Box(new CANNON.Vec3(half.x, half.y, half.z)));
    b.position.set(center.x, center.y, center.z);
    if (rotY) b.quaternion.setFromEuler(0, rotY, 0);
    (b as any).info = { mat, surface: mat, ...extra } as BodyInfo;
    this.world.addBody(b);
    return b;
  }

  addDynamic(mesh: THREE.Object3D, shape: CANNON.Shape, mass: number, mat: MatName, extra: Partial<BodyInfo> = {}, offset?: CANNON.Vec3) {
    const b = new CANNON.Body({ mass, material: this.mats.get(mat), collisionFilterGroup: G_DYNAMIC, collisionFilterMask: G_STATIC | G_DYNAMIC | G_PLAYER | G_HUMAN });
    b.addShape(shape, offset);
    b.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
    b.quaternion.set(mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w);
    b.linearDamping = 0.05; b.angularDamping = 0.2;
    b.sleepSpeedLimit = 0.6; b.sleepTimeLimit = 0.6;
    (b as any).info = { mesh, mat, ...extra } as BodyInfo;
    b.addEventListener('collide', (e: any) => this.handleCollide(b, e));
    this.world.addBody(b);
    this.synced.push(b);
    return b;
  }

  private handleCollide(b: CANNON.Body, e: any) {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v < 4) return;
    const last = this.lastImpact.get(b) ?? -1;
    if (this.time - last < 0.15) return;
    this.lastImpact.set(b, this.time);
    const info = this.info(b);
    const other: CANNON.Body = e.body;
    const oi = this.info(other);
    const surfNoise = oi ? MATS[oi.surface ?? oi.mat]?.noise ?? 1 : 1;
    const loud = Math.min(1.5, (v / 30) * Math.sqrt(b.mass * 10) * MATS[info.mat].noise * surfNoise);
    this.onImpact?.(new THREE.Vector3(b.position.x, b.position.y, b.position.z), loud, info, b.mass, v);
  }

  remove(b: CANNON.Body) {
    this.world.removeBody(b);
    const i = this.synced.indexOf(b); if (i >= 0) this.synced.splice(i, 1);
  }

  step(dt: number) {
    this.time += dt;
    this.world.step(1 / 60, Math.min(dt, 0.1), 4);
    for (const b of this.synced) {
      const m = this.info(b).mesh; if (!m || b.type === CANNON.Body.KINEMATIC && (b as any).carried) continue;
      m.position.set(b.position.x, b.position.y, b.position.z);
      m.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
  }

  raycast(from: THREE.Vector3, to: THREE.Vector3, mask = G_STATIC | G_DYNAMIC) {
    const res = new CANNON.RaycastResult();
    const hit = this.world.raycastClosest(new CANNON.Vec3(from.x, from.y, from.z), new CANNON.Vec3(to.x, to.y, to.z), { collisionFilterMask: mask, skipBackfaces: true }, res);
    return hit ? res : null;
  }

  clear() {
    for (const b of [...this.world.bodies]) this.world.removeBody(b);
    this.synced = [];
  }
}
