// Spielmodus "Familienhaus": eine Nacht mit Wichtelstreich, schlafender Familie, Schleichen,
// Verstecken, Physik-Rätseln und der morgendlichen Familienreaktion als In-Engine-Zwischensequenz.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { Game } from '../main';
import { House, ELF, HideSpot } from '../world/familyHouse/house';
import { Physics, G_STATIC } from '../engine/physics/physics';
import { Player } from '../gameplay/player';
import { Member, AIEnv } from '../characters/family/familyAI';
import type { MemberId } from '../characters/family/humanModel';
import { Prop, spawnProp, removeProp, PROPS } from '../world/familyHouse/props';
import { MissionRun, Anchor, ActionPt } from '../missions/runtime';
import { Obj, Line, RECIPES } from '../missions/data';
import { esc } from '../ui/ui';
import { leather, pbr, canvasText } from '../engine/rendering/textures';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const MEMBERS: MemberId[] = ['mama', 'papa', 'tochter', 'sohn'];
interface Inter { label: string; pos: THREE.Vector3; hold?: number; run: () => void; key: string }

export class HouseMode {
  scene = new THREE.Scene();
  cam: THREE.PerspectiveCamera;
  phys = new Physics();
  house: House;
  player: Player;
  members: Member[] = [];
  props: Prop[] = [];
  anchors: Anchor[] = [];
  actions: ActionPt[] = [];
  layer = new THREE.Group();
  layerBodies: CANNON.Body[] = [];
  run!: MissionRun;
  clock = 0;
  state: 'play' | 'cutscene' | 'transition' | 'off' = 'off';
  inter: Inter | null = null;
  holdT = 0;
  fog = 0;
  enteredHide: HideSpot | null = null;
  spawnPos = new Map<number, THREE.Vector3>();
  private hudT = 0;
  private t = 0;
  private particles: { m: THREE.Points; t: number; v: Float32Array }[] = [];
  private ambF?: { stop(): void };
  private warned = false;
  private sparkleTex: THREE.Texture;
  free = false;
  zoneMarkers: { obj: number; bonus: boolean; m: THREE.Sprite }[] = [];

  constructor(public g: Game) {
    this.cam = new THREE.PerspectiveCamera(g.settings.fov, innerWidth / innerHeight, 0.04, 900);
    this.scene.background = new THREE.Color(0x060a16);
    this.house = new House(this.phys, g.R);
    this.scene.add(this.house.group, this.layer);
    this.defineMissionSpots();
    this.player = new Player(this.phys, this.scene, this.cam, g.input, g.audio);
    g.R.configureShadowLight(this.player.model.flash, Math.min(1024, g.R.profile.shadowSize));
    this.player.model.flash.shadow.camera.near = 0.2; this.player.model.flash.shadow.camera.far = 70;
    this.player.onNoise = (p, l) => this.noise(p, l);
    this.phys.onImpact = (p, loud, info, mass, v) => { this.g.audio.impact(mass, v, info.mat, p); this.noise(p, loud); };
    const env: AIEnv = {
      difficulty: g.diff(),
      player: () => (this.state === 'play' && !this.inElf() ? { pos: this.player.pos.add(V(0, 0.7, 0)), vis: this.player.vis, hidden: !!this.player.hiddenIn } : null),
      suspicious: () => this.props.filter((p) => !p.carried && !this.inElf(p.mesh.position) && (this.spawnPos.get(p.id)?.distanceTo(p.mesh.position) ?? 0) > 4).map((p) => p.mesh.position.clone()),
      say: (who, text) => this.g.ui.subtitle(this.g.save.names[who], text.replace('{nisse}', this.g.save.names.nisse)),
      caught: (m) => this.caught(m),
      audio: g.audio,
    };
    for (const id of MEMBERS) this.members.push(new Member(id, this.house, this.phys, env, g.save.names[id], g.save.memory[id] ?? 0));
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.3, 'rgba(255,210,120,.6)'); gr.addColorStop(1, 'rgba(255,200,100,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); this.sparkleTex = new THREE.CanvasTexture(c);
  }

  private defineMissionSpots() {
    const H = this.house;
    const z = (id: string, a: number[], b: number[]) => H.zones.set(id, { id, box: new THREE.Box3(V(a[0], a[1], a[2]), V(b[0], b[1], b[2])), label: id });
    z('hall_shoes', [40, 0, 61], [50, 3, 64]); z('boots_area', [19, 0, 47.5], [39, 7, 53]); z('parents_floor', [22, 27, 10], [38, 30, 40]);
    const s = (id: string, x: number, y: number, zz: number) => H.spots.set(id, { pos: V(x, y, zz), rotY: 0 });
    for (let i = 0; i < 4; i++) { s('bootdeco_' + (i + 1), 22 + i * 4, 4.7, 50.9); s('bootin_' + (i + 1), 22 + i * 4, 3.2, 49.6); }
    s('rope_table', 15, 4.75, 22); s('clue_1', 66, 7.95, 20); s('clue_2', 45, 4.05, 68); s('clue_3', 6, 5.05, 41.4);
    s('mem_1', 41, 0.1, 17.5); s('mem_2', 2.8, 12.85, 24); s('mem_3', 72, 7.95, 24); s('mem_4', 60, 27.1, 30); s('mem_5', 92, 27.1, 30);
    s('thanks_1', 63, 34.55, 6.5); s('thanks_2', 78, 32.05, 39); s('thanks_3', 74, 7.95, 21);
    s('hall_view', 26, 1, 47); s('parade_c', 24, 1, 7); s('bath_view', 10, 37, 67); s('boots', 28, 3, 50); s('rug_c', 20, 1, 18);
    s('dau_party_c', 60, 28, 31); s('tree', 42, 6, 12); s('son_c', 82, 29, 26); s('magic', 2, 1, 38); s('elfdoor', 1, 1, 38);
    const rs = H.spots.get('rope_shelf')!.pos, rt = H.spots.get('rope_table')!.pos;
    s('gondola', (rs.x + rt.x) / 2, (rs.y + rt.y) / 2 - 1.6, (rs.z + rt.z) / 2);
  }

  inElf(p = this.player.pos) { return p.y < -10; }

  // ------------------------------------------------------------------ Nacht starten
  enter(run: MissionRun, opts: { fromFlight?: boolean; free?: boolean } = {}) {
    const g = this.g; this.free = !!opts.free;
    const sameRun = this.run === run && this.state !== 'off';
    this.run = run;
    if (!sameRun) this.resetNight();
    if (opts.fromFlight && !run.spawnedAfterFlight) {
      run.spawnedAfterFlight = true;
      for (const sp of run.def.spawns.filter((x) => x.afterFlight)) for (let i = 0; i < sp.count; i++) this.spawn(sp.prop, sp.at, i);
    }
    const startOutside = opts.fromFlight || !this.house.elfDoor.visible;
    const sp = startOutside ? this.house.spots.get('cat_flap')! : this.house.spots.get('elf_bed')!;
    this.player.teleport(sp.pos.clone().add(V(0, 0.1, startOutside ? 1.5 : 0)), startOutside ? 0 : Math.PI / 2);
    this.player.setFlash(false); this.player.firstPerson = g.settings.firstPerson; this.player.model.root.visible = true;
    g.ui.root.classList.remove('letterbox'); g.R.setDOF(false);
    this.state = 'play';
    g.input.gameplayKeys = true;
    g.audio.unitScale = 0.1;
    g.audio.setMood(run.def.mood === 'farewell' ? 'farewell' : 'sneak');
    this.ambF?.stop(); this.ambF = g.audio.ambience('fire', V(6, 3, 27));
    this.buildHud();
    if (!sameRun && !opts.fromFlight) { g.ui.toast(`${run.def.date}: ${run.def.title}`); }
  }
  exit() {
    this.state = 'off'; this.ambF?.stop(); this.g.ui.hud.classList.add('hidden'); this.g.ui.setPrompt(null); this.g.input.gameplayKeys = false;
    this.g.ui.root.classList.remove('letterbox'); this.g.R.setDOF(false);
  }

  resetNight() {
    const g = this.g;
    for (const p of this.props) removeProp(this.phys, p);
    this.props = []; this.spawnPos.clear();
    for (const b of this.layerBodies) this.phys.world.removeBody(b);
    this.layerBodies = [];
    this.layer.clear();
    this.anchors = []; this.actions = [];
    this.clock = 0; this.warned = false;
    this.fog = g.diff().fog;
    this.house.setMorning(false); this.house.setTreeLights(true);
    for (const r of this.house.rooms) this.house.setLamp(r.id, false);
    for (const m of this.members) { m.alertness = g.save.memory[m.id] ?? 0; m.name = g.save.names[m.id]; m.toBed(); }
    const def = this.run.def;
    const idx = this.run.index;
    // Wichteltür & Wichtelhaus-Deko
    this.house.elfDoor.visible = def.elfDoor;
    for (const [k, o] of this.house.elfDeco) o.visible = g.save.decorations.includes(k);
    // Nikolausstiefel (5./6. Dezember)
    if (def.id === 'd05' || def.id === 'd06') this.placeBoots();
    // Geschenkeberg ab Heiligabend
    if (idx >= 26) this.extraGifts();
    // Spawns
    for (const sp of def.spawns) if (!sp.afterFlight) for (let i = 0; i < sp.count; i++) this.spawn(sp.prop, sp.at, i);
    // Anker & Aktionen
    const mk = (objs: Obj[] | undefined, bonus: boolean) => (objs ?? []).forEach((o, i) => {
      if (o.kind === 'snap') for (const id of o.anchors) {
        if (this.anchors.some((a) => a.id === id)) continue;
        const s = this.house.spots.get(id); if (!s) continue;
        const a: Anchor = { id, pos: s.pos.clone(), rotY: s.rotY, tags: o.tags, obj: i, bonus, prop: null, active: id !== 'gondola' };
        a.marker = this.marker(a.pos, 0x9fe0a8); a.marker.visible = a.active; this.anchors.push(a);
      }
      if (o.kind === 'action') o.spots.forEach((sp, k) => {
        const pos = typeof sp === 'string' ? this.house.spots.get(sp)?.pos.clone() : V(sp[0], sp[1], sp[2]);
        if (!pos) return;
        const ap: ActionPt = { key: `${bonus ? 'b' : 'o'}${i}_${k}`, pos, obj: o, objIndex: i, bonus, done: false };
        ap.marker = this.marker(pos, o.effect === 'memory' ? 0xffd080 : 0xf2c14e, o.effect === 'memory' ? 1.6 : 1); if (o.needsFlash) ap.marker.visible = false;
        this.actions.push(ap);
      });
    });
    mk(def.objectives, false); mk(def.bonus, true);
    // Zielbereiche (Ablegen, Stapeln) mit schwebender Markierung kennzeichnen
    this.zoneMarkers = [];
    const zm = (objs: Obj[] | undefined, bonus: boolean) => (objs ?? []).forEach((o, i) => {
      if (o.kind !== 'zone' && o.kind !== 'stack') return;
      const z = this.house.zones.get(o.zone); if (!z) return;
      const c = z.box.getCenter(new THREE.Vector3()); c.y = z.box.min.y + 1.6;
      const m = this.marker(c, bonus ? 0xffd080 : 0x9fe0a8, 1.8); this.zoneMarkers.push({ obj: i, bonus, m });
    });
    zm(def.objectives, false); zm(def.bonus, true);
    this.run.evaluate(this.props, this.anchors, this.actions, this.house);
  }
  private spawn(kind: string, at: string, i: number) {
    const H = this.house;
    let pos: THREE.Vector3;
    const spot = H.spots.get(at); const zone = H.zones.get(at);
    if (spot) pos = spot.pos.clone().add(V((i % 3 - 1) * 1.4, 0.3 + Math.floor(i / 3) * 1.2, ((i / 3) | 0) * 0.8));
    else if (zone) { const b = zone.box; pos = V(b.min.x + 1 + Math.random() * Math.max(0.1, b.max.x - b.min.x - 2), b.min.y + 0.35, b.min.z + 1 + Math.random() * Math.max(0.1, b.max.z - b.min.z - 2)); }
    else pos = V(25, 1, 25);
    if (at === 'elf_storage') pos = V(-31 + (i % 4) * 1.3, -29.6 + Math.floor(i / 4) * 1.2, 36.5 + (i % 2) * 1.5);
    const p = spawnProp(this.phys, this.scene, kind, pos, Math.random() * Math.PI * 2);
    this.props.push(p); this.spawnPos.set(p.id, pos.clone());
    return p;
  }
  private marker(pos: THREE.Vector3, color: number, scale = 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkleTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.copy(pos).add(V(0, 0.5, 0)); sp.scale.setScalar(1.1 * scale); this.layer.add(sp);
    return sp;
  }
  private placeBoots() {
    const lm = pbr(leather(0x3a2414));
    for (let i = 0; i < 4; i++) {
      const s = this.house.spots.get('boot_' + (i + 1))!.pos;
      const k = i < 2 ? 1.15 : 0.85;
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * k, 1.2 * k, 4.2 * k, 16, 1, true), lm); shaft.position.y = 2.6 * k; g.add(shaft);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), lm); foot.scale.set(1.15 * k, 0.75 * k, 2 * k); foot.position.set(0, 0.7 * k, 0.9 * k); g.add(foot);
      const fur = new THREE.Mesh(new THREE.TorusGeometry(1.15 * k, 0.25 * k, 8, 16), new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 1 })); fur.rotation.x = Math.PI / 2; fur.position.y = 4.6 * k; g.add(fur);
      g.position.copy(s); g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; }); this.layer.add(g);
      const b = this.phys.addStaticBox(V(s.x, 1.2 * k, s.z + 0.5), V(1.2 * k, 1.2 * k, 1.8 * k), 'fabric', { climbable: true });
      this.layerBodies.push(b);
      this.house.spots.get('bootdeco_' + (i + 1))!.pos.set(s.x, 4.75 * k + 0.15, s.z + 1.15 * k);
      this.house.spots.get('bootin_' + (i + 1))!.pos.set(s.x, 3.6 * k, s.z);
    }
  }
  private extraGifts() {
    const cols = [0xc8342b, 0x2f6b4f, 0xd4af37, 0x2f5f8a, 0x8a4fb0];
    for (let i = 0; i < 7; i++) {
      const w = 2 + Math.random() * 2.5;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, w * 0.7, w), new THREE.MeshStandardMaterial({ color: cols[i % 5], roughness: 0.5 }));
      m.position.set(30 + i * 2.6, w * 0.35, 18 + (i % 2) * 3); m.rotation.y = Math.random(); m.castShadow = true; this.layer.add(m);
    }
  }

  // ------------------------------------------------------------------ Lärm & Entdeckung
  noise(p: THREE.Vector3, loud: number) {
    if (this.state !== 'play' || this.inElf(p)) return;
    for (const m of this.members) m.hear(p, loud);
  }
  private caught(m: Member) {
    if (this.state !== 'play') return;
    const g = this.g;
    if (this.fog > 0) { this.useFog(true); return; }
    this.run.caught++;
    g.save.stats.discovered++;
    g.audio.stinger('discover');
    g.ui.toast(`${g.save.names[m.id]} hat dich entdeckt! Zurück zum Kontrollpunkt …`);
    this.state = 'transition';
    g.ui.fade(1, 0.5).then(() => {
      for (const mm of this.members) { mm.alertness += 0.3; mm.toBed(); }
      this.dropCarried();
      const sp = this.house.elfDoor.visible ? this.house.spots.get('elf_bed')! : this.house.spots.get('cat_flap')!;
      this.player.teleport(sp.pos.clone().add(V(0, 0.1, 1.5)));
      this.state = 'play'; g.ui.fade(0, 0.6);
    });
  }
  useFog(auto = false) {
    if (this.fog <= 0 && !auto) { this.g.ui.toast('Kein Wichtelnebel mehr übrig.'); return; }
    this.fog = Math.max(0, this.fog - 1); this.run.fogUsed++;
    const p = this.player.pos;
    this.puff(p.clone().add(V(0, 0.6, 0)), 0xddeeff, 90);
    this.g.audio.fog();
    for (const m of this.members) if (m.awake && m.pos.distanceTo(p) < 50) m.confuse();
    // in Sicherheit bringen: nächster Wichtelgang auf diesem Stockwerk
    const floorY = p.y > 26 ? 27 : 0;
    const hs = this.house.hatches.filter((h) => Math.abs(h.pos.y - floorY) < 2).sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p));
    const tgt = this.house.elfDoor.visible && floorY === 0 && (!hs[0] || V(2, 0, 38).distanceTo(p) < hs[0].pos.distanceTo(p)) ? V(-30, -29.9, 38) : hs[0]?.pos.clone().add(V(0, 0.1, 0)) ?? p;
    this.player.teleport(tgt);
    this.g.ui.toast(auto ? 'Fast entdeckt – Wichtelnebel! Puff!' : 'Puff! Wichtelnebel.');
  }
  private puff(pos: THREE.Vector3, color: number, n = 60) {
    const g = new THREE.BufferGeometry(); const a = new Float32Array(n * 3); const v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a.set([pos.x, pos.y, pos.z], i * 3); v.set([(Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ map: this.sparkleTex, color, size: 0.9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(m); this.particles.push({ m, t: 0, v });
  }

  // ------------------------------------------------------------------ Tragen & Anbringen
  pickup(p: Prop) {
    if (p.def.mass > this.player.carryCapacity + (this.g.save.upgrades.includes('fracht') ? 0.8 : 0)) { this.g.ui.toast('Zu schwer zum Tragen – aber schieben geht!'); return; }
    if (p.snapped) { const a = this.anchors.find((x) => x.prop === p); if (a) { a.prop = null; a.marker!.visible = a.active; } p.snapped = undefined; }
    this.player.carried = p; p.carried = true;
    p.body.type = CANNON.Body.KINEMATIC; (p.body as any).carried = true;
    for (const s of p.body.shapes) s.collisionResponse = false;
    p.body.velocity.set(0, 0, 0); p.body.angularVelocity.set(0, 0, 0);
    this.g.audio.pickup(); if (p.def.mat === 'paper') this.g.audio.rustle(p.mesh.position);
    this.player.emit(p.mesh.position, 0.04);
  }
  dropCarried(snapTo?: Anchor) {
    const p = this.player.carried; if (!p) return;
    this.player.carried = null; p.carried = false; (p.body as any).carried = false;
    for (const s of p.body.shapes) s.collisionResponse = true;
    if (snapTo) {
      p.snapped = snapTo.id; snapTo.prop = p; snapTo.marker!.visible = false;
      p.body.type = CANNON.Body.KINEMATIC; p.body.velocity.set(0, 0, 0);
      const q = new CANNON.Quaternion(); q.setFromEuler(0, snapTo.rotY, 0);
      p.body.position.set(snapTo.pos.x, snapTo.pos.y, snapTo.pos.z); p.body.quaternion.copy(q);
      p.mesh.position.copy(snapTo.pos); p.mesh.rotation.set(0, snapTo.rotY, 0);
      if (p.def.tags.includes('ladder')) { p.body.type = CANNON.Body.STATIC; (p.body as any).info.climbable = true; p.body.collisionFilterGroup = G_STATIC; }
      if (p.def.tags.includes('rope')) this.checkRopes();
      this.g.audio.chime(); this.player.emit(snapTo.pos, 0.05);
      this.puff(snapTo.pos.clone().add(V(0, 0.4, 0)), 0xffe8a0, 24);
    } else {
      const y = this.player.yaw; const pp = this.player.pos;
      const pos = V(pp.x + Math.sin(y) * 0.9, pp.y + 0.9, pp.z + Math.cos(y) * 0.9);
      // nicht in Wände legen
      const hit = this.phys.raycast(V(pp.x, pp.y + 0.9, pp.z), pos, G_STATIC);
      if (hit) pos.set(pp.x, pp.y + 1.4, pp.z);
      p.body.type = CANNON.Body.DYNAMIC; p.body.wakeUp();
      p.body.position.set(pos.x, pos.y, pos.z);
      p.body.velocity.set(this.player.body.velocity.x * 0.5, 0, this.player.body.velocity.z * 0.5);
      this.g.audio.drop();
    }
  }
  private checkRopes() {
    const pairs = [['rope_shelf', 'rope_table'], ['park_rope_a', 'park_rope_b']];
    for (const [a, b] of pairs) {
      const A = this.anchors.find((x) => x.id === a), Bn = this.anchors.find((x) => x.id === b);
      if (!A?.prop || !Bn?.prop || (A as any).roped) continue;
      (A as any).roped = true;
      const mid = A.pos.clone().lerp(Bn.pos, 0.5); mid.y -= 1.6;
      const curve = new THREE.QuadraticBezierCurve3(A.pos.clone().add(V(0, 0.3, 0)), mid, Bn.pos.clone().add(V(0, 0.3, 0)));
      const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 6), new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.9 }));
      rope.castShadow = true; this.layer.add(rope); (A as any).curve = curve;
      const gon = this.anchors.find((x) => x.id === 'gondola');
      if (gon && a === 'rope_shelf') { gon.pos.copy(curve.getPoint(0.5)).add(V(0, -0.95, 0)); gon.active = true; gon.marker!.position.copy(gon.pos).add(V(0, 0.5, 0)); gon.marker!.visible = true; }
      this.g.ui.toast('Das Seil ist gespannt!');
    }
  }

  // ------------------------------------------------------------------ Interaktionen
  private gather(): Inter[] {
    const out: Inter[] = [];
    const p = this.player.pos; const R = this.run; const H = this.house;
    const near = (q: THREE.Vector3, r: number) => q.distanceTo(p) < r;
    const act = new Set(R.active());
    const carried = this.player.carried;
    if (carried) for (const a of this.anchors) {
      if (!a.active || a.prop || !a.tags.some((t) => carried.def.tags.includes(t))) continue;
      if (!a.bonus && !act.has(a.obj)) continue;
      if (Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < 1.9 && Math.abs(a.pos.y - (p.y + 0.6)) < 2.6) out.push({ key: 'a' + a.id, label: `${carried.def.label} anbringen`, pos: a.pos, run: () => this.dropCarried(a) });
    }
    for (const a of this.actions) {
      if (a.done || (!a.bonus && !act.has(a.objIndex))) continue;
      if (a.obj.needsFlash && !this.player.flash) continue;
      if (near(a.pos, a.obj.needsFlash ? 2.6 : 1.9)) out.push({ key: a.key, label: a.obj.verb, pos: a.pos, hold: a.obj.hold, run: () => this.doAction(a) });
    }
    if (H.elfDoor.visible && near(V(1.6, 0, 38), 2.3)) out.push({ key: 'elfin', label: 'Wichtelhaus betreten', pos: V(1, 0, 38), run: () => this.elfTransit(true) });
    if (this.inElf()) {
      const sp = (id: string) => H.spots.get(id)!.pos;
      if (near(sp('elf_door_in'), 2)) out.push({ key: 'elfout', label: 'Hinaus ins Haus', pos: sp('elf_door_in'), run: () => this.elfTransit(false) });
      if (near(sp('elf_bed'), 2.2)) out.push({ key: 'bed', label: this.free ? 'Freies Spiel beenden' : R.allDone() ? 'Schlafen gehen – Nacht beenden' : 'Ausruhen & Spiel speichern', pos: sp('elf_bed'), run: () => this.bed() });
      if (near(sp('elf_bench'), 2.2)) out.push({ key: 'bench', label: 'Werkbank: Basteln', pos: sp('elf_bench'), run: () => this.g.openWorkbench((r) => this.crafted(r)) });
      if (near(sp('elf_mailbox'), 2)) out.push({ key: 'mail', label: 'Briefkasten des Weihnachtsmanns', pos: sp('elf_mailbox'), run: () => this.g.showMissionLetter(R) });
      if (near(sp('elf_garage'), 2.2) && !R.pendingFlight()) out.push({ key: 'garage', label: 'Mit dem Papierflieger ins Weihnachtsdorf', pos: sp('elf_garage'), run: () => this.g.sideTrip(R) });
    }
    for (const h of H.hatches) if (near(h.pos, 1.8)) out.push({ key: 'h' + h.id, label: 'Wichtelgang benutzen', pos: h.pos, run: () => this.hatchMenu(h.id) });
    for (const hs of H.hides) if (hs.enter && near(hs.box.getCenter(new THREE.Vector3()), 3.2)) out.push({ key: 'hide' + hs.id, label: `Verstecken: ${hs.label}`, pos: hs.box.getCenter(new THREE.Vector3()), run: () => this.enterHide(hs) });
    const cf = H.spots.get('cat_flap')!.pos;
    if (near(cf, 2.8)) {
      const f = R.pendingFlight();
      if (f) out.push({ key: 'flap', label: f.to === 'village' ? 'Durch die Katzenklappe – Losfliegen!' : 'Losfliegen', pos: cf, run: () => this.g.flightFromHouse(R) });
    }
    if (!carried) {
      const fwd = V(Math.sin(this.player.yaw), 0, Math.cos(this.player.yaw));
      let best: Prop | null = null, bs = 99;
      for (const pr of this.props) {
        if (pr.carried) continue;
        const d = pr.mesh.position.clone().sub(p); const dist = Math.hypot(d.x, d.z);
        if (dist > 2.0 || d.y < -1.2 || d.y > 2.2) continue;
        const s = dist - (d.x * fwd.x + d.z * fwd.z) / Math.max(0.01, dist) * 0.6;
        if (s < bs) { bs = s; best = pr; }
      }
      if (best && !best.def.pushOnly) { const b = best; out.push({ key: 'p' + b.id, label: `${b.def.label} aufheben`, pos: b.mesh.position, run: () => this.pickup(b) }); }
      else if (best?.def.pushOnly) out.push({ key: 'push', label: `${best.def.label}: zu schwer – einfach dagegen laufen und schieben`, pos: best.mesh.position, run: () => {} });
    }
    return out;
  }
  private doAction(a: ActionPt) {
    const g = this.g; a.done = true; a.marker!.visible = false;
    const e = a.obj.effect;
    this.player.emit(a.pos, e === 'door' ? 0.3 : e === 'dismantle' || e === 'removeDoor' ? 0.12 : 0.03);
    if (e === 'footprint') {
      for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.CircleGeometry(0.12, 8), new THREE.MeshStandardMaterial({ color: 0xf6f2ea, roughness: 1, transparent: true, opacity: 0.9 })); f.rotation.x = -Math.PI / 2; f.scale.y = 1.7; f.position.set(a.pos.x - 1.5 + i * 0.55, a.pos.y + 0.03, a.pos.z + (i % 2 ? 0.2 : -0.2)); this.layer.add(f); }
      g.audio.rustle(a.pos, 0.2);
    } else if (e === 'door') {
      this.house.elfDoor.visible = true;
      for (const p of [...this.props]) if (p.def.tags.includes('material') && this.house.zones.get('magic_spot')!.box.containsPoint(p.mesh.position)) { removeProp(this.phys, p); this.props.splice(this.props.indexOf(p), 1); }
      this.puff(V(1.5, 1, 38), 0xffd080, 120); g.audio.chime(); g.ui.toast('Die Wichteltür ist fertig! Gehe hinein und richte dich ein.');
    } else if (e === 'removeDoor') {
      this.house.elfDoor.visible = false; this.puff(V(1.5, 1, 38), 0xddeeff, 100); g.audio.fog();
    } else if (e === 'mailbox' || e === 'letter') {
      const p = this.spawn('letter', 'elf_storage', 0); p.body.position.set(a.pos.x, a.pos.y + 1.2, a.pos.z);
      g.audio.rustle(a.pos); g.ui.toast(e === 'mailbox' ? 'Ein Brief mit goldenem Siegel!' : 'Dein Brief ist fertig.');
    } else if (e === 'find') {
      this.puff(a.pos, 0xffe0a0, 120); g.audio.chime();
    } else if (e === 'note') {
      const n = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshStandardMaterial({ map: canvasText(['Danke!', ' ♥ ' + g.save.names.nisse], 256, 192, '#fff6d8', '#9e1b1b', 'bold 40px Georgia'), side: THREE.DoubleSide }));
      n.rotation.x = -Math.PI / 2; n.position.copy(a.pos).add(V(0, 0.05, 0)); this.layer.add(n); g.audio.rustle(a.pos);
    } else if (e === 'memory') {
      this.puff(a.pos, 0xfff0c0, 50); g.audio.sparkle();
      const id = a.key; if (!g.save.memoriesFound.includes(id)) g.save.memoriesFound.push(id);
    } else if (e === 'dismantle') { this.puff(a.pos.clone().add(V(0, 1, 0)), 0xffffff, 40); for (const [, o] of this.house.elfDeco) o.visible = false; g.audio.drop(); }
    else { this.puff(a.pos.clone().add(V(0, 0.6, 0)), 0xfff0a0, 40); g.audio.sparkle(); }
    this.run.evaluate(this.props, this.anchors, this.actions, this.house);
    if (this.run.def.id === 'n29' && this.run.allDone()) this.finishNight();
  }
  private elfTransit(inside: boolean) {
    this.state = 'transition';
    this.g.ui.fade(1, 0.35).then(() => {
      if (inside) this.player.teleport(this.house.spots.get('elf_door_in')!.pos.clone().add(V(0, 0.1, 0)), -Math.PI / 2);
      else this.player.teleport(V(3, 0.1, 38), Math.PI / 2);
      this.g.audio.creak(); this.state = 'play'; this.g.ui.fade(0, 0.35);
    });
  }
  private hatchMenu(from: string) {
    const g = this.g;
    const { el, body } = g.ui.panel('Wichtelgang', 'Wohin soll es durch die geheimen Gänge gehen?', '');
    for (const h of this.house.hatches) if (h.id !== from) body.appendChild(g.ui.button(h.label, () => { g.ui.pop(); this.state = 'transition'; g.ui.fade(1, 0.3).then(() => { this.player.teleport(h.pos.clone().add(V(0, 0.1, 0))); g.audio.whoosh(0.5); this.state = 'play'; g.ui.fade(0, 0.3); }); }));
    body.appendChild(g.ui.button('Abbrechen', () => g.ui.pop()));
    g.ui.pushPanel(el);
  }
  private enterHide(hs: HideSpot) {
    this.enteredHide = hs; this.player.frozen = true; this.dropCarried();
    const c = hs.box.getCenter(new THREE.Vector3()); this.player.teleport(V(c.x, hs.box.min.y + 0.05, c.z));
    this.g.ui.toast(`Versteckt: ${hs.label}. ${this.g.input.glyph('interact')} zum Verlassen.`);
  }
  private crafted(recipe: string) {
    const r = RECIPES[recipe]; const g = this.g;
    this.run.crafted[recipe] = (this.run.crafted[recipe] ?? 0) + 1;
    if (r.out.prop) for (let i = 0; i < (r.out.count ?? 1); i++) { const p = this.spawn(r.out.prop, 'elf_storage', this.props.length % 8); p.body.position.set(-28 + i, -29, 40); }
    if (r.out.deco) { if (!g.save.decorations.includes(r.out.deco)) g.save.decorations.push(r.out.deco); this.house.elfDeco.get(r.out.deco)!.visible = true; }
    this.run.evaluate(this.props, this.anchors, this.actions, this.house);
  }
  private bed() {
    if (this.free) { this.g.titleMenu(); return; }
    if (this.run.allDone()) this.finishNight();
    else { this.g.persist(); this.g.ui.toast('Spiel gespeichert. Erledige noch die Aufgaben, bevor du schlafen gehst.'); }
  }

  finishNight() {
    if (this.state !== 'play') return;
    this.state = 'transition';
    this.dropCarried();
    this.g.endNight(this.run);
  }

  // ------------------------------------------------------------------ Update
  update(dt: number) {
    this.t += dt;
    const g = this.g;
    if (this.state === 'off') return;
    this.house.update(dt, this.t);
    if (this.state === 'play') {
      const inp = g.input;
      if (inp.pressed('pause')) { g.openPause(); return; }
      if (inp.pressed('map')) { g.openMap(this); return; }
      if (inp.pressed('inventory')) { g.openInventory(this); return; }
      if (this.enteredHide) {
        if (inp.pressed('interact') || inp.pressed('jump')) { const hs = this.enteredHide; this.enteredHide = null; this.player.frozen = false; const c = hs.box.getCenter(new THREE.Vector3()); this.player.teleport(V(c.x, hs.box.max.y + 0.2, c.z + (c.z > 60 ? -2.5 : 2.5))); }
      }
      if (inp.pressed('fog')) this.useFog();
      this.player.update(dt, !this.enteredHide);
      // Interaktion
      const list = this.enteredHide ? [] : this.gather();
      const p = this.player.pos;
      list.sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p));
      const it = list[0] ?? null;
      if (it?.key !== this.inter?.key) this.holdT = 0;
      this.inter = it;
      if (it) {
        if (it.hold) {
          if (inp.down('interact')) { this.holdT += dt; if (Math.random() < dt * 6) this.player.emit(it.pos, 0.015); if (this.holdT >= it.hold) { this.holdT = 0; it.run(); } }
          else this.holdT = Math.max(0, this.holdT - dt * 2);
        } else if (inp.pressed('interact')) it.run();
      }
      if (inp.pressed('drop') && this.player.carried) this.dropCarried();
      else if (inp.pressed('interact') && this.player.carried && (!it || it.key === 'push')) this.dropCarried();
    } else if (this.state !== 'cutscene') this.player.update(dt, false);
    this.phys.step(dt);
    if (this.state !== 'cutscene') this.player.post(dt, (a, b) => { const h = this.phys.raycast(a, b, G_STATIC); return h ? h.distance : null; });
    // Sichtbarkeit
    const pp = this.player.pos;
    this.player.hiddenIn = null;
    if (this.enteredHide) this.player.hiddenIn = this.enteredHide.label;
    else for (const h of this.house.hides) if (h.box.containsPoint(pp.clone().add(V(0, 0.3, 0))) && (!h.crawl || this.player.crawling)) { this.player.hiddenIn = h.label; break; }
    const light = this.house.lightAt(pp.clone().add(V(0, 0.6, 0))) + (this.player.flash ? 0.45 : 0);
    const posture = this.player.crawling ? 0.4 : this.player.sneaking ? 0.62 : 1;
    const motion = this.player.speed > 0.4 ? 1 : 0.55;
    this.player.vis = Math.min(1, light * posture * motion * (this.enteredHide ? 0 : this.player.hiddenIn ? 0.15 : 1));
    // Familie
    for (const m of this.members) m.update(dt);
    // Mission
    if (this.state === 'play') {
      this.run.elapsed += dt;
      this.run.evaluate(this.props, this.anchors, this.actions, this.house);
      // Taschenlampe enthüllt versteckte Hinweise
      for (const a of this.actions) if (a.obj.needsFlash && !a.done) {
        const d = a.pos.distanceTo(pp); const f = this.player.model.flashTarget.getWorldPosition(new THREE.Vector3()).sub(pp).normalize(); const to = a.pos.clone().sub(pp).normalize();
        a.marker!.visible = this.player.flash && d < 16 && f.dot(to) > 0.6;
      }
      for (const a of this.actions) if (a.marker?.visible) (a.marker as THREE.Sprite).material.rotation += dt;
      for (const a of this.anchors) if (a.marker?.visible) a.marker.scale.setScalar(1 + Math.sin(this.t * 4) * 0.15);
      {
        const act = new Set(this.run.active()); const hide = g.diff().hints === 'minimal';
        for (const z of this.zoneMarkers) {
          const o = (z.bonus ? this.run.def.bonus! : this.run.def.objectives)[z.obj];
          const done = z.bonus ? this.run.bonusProg[z.obj] >= this.run.need(o) : this.run.done(z.obj);
          z.m.visible = !hide && !done && (z.bonus || act.has(z.obj)) && !!this.player.carried;
          if (z.m.visible) z.m.position.y += Math.sin(this.t * 2) * 0.004;
        }
      }
      // Nachtuhr
      if (!this.free) {
        this.clock += dt;
        const len = g.diff().nightSec;
        if (len > 0 && this.clock > len * 0.85 && !this.warned) { this.warned = true; g.ui.toast('Bald dämmert es – beeil dich!'); }
        if (len > 0 && this.clock >= len && this.run.def.id !== 'n29') { this.state = 'transition'; this.dropCarried(); g.dawnFail(this.run); }
      }
    }
    // Partikel
    for (const pt of [...this.particles]) {
      pt.t += dt; const a = pt.m.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) { a.setXYZ(i, a.getX(i) + pt.v[i * 3] * dt, a.getY(i) + pt.v[i * 3 + 1] * dt, a.getZ(i) + pt.v[i * 3 + 2] * dt); pt.v[i * 3 + 1] -= dt * 0.6; }
      a.needsUpdate = true; (pt.m.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - pt.t / 1.6);
      if (pt.t > 1.6) { this.scene.remove(pt.m); pt.m.geometry.dispose(); this.particles.splice(this.particles.indexOf(pt), 1); }
    }
    // Spannungsmusik
    const awake = this.members.filter((m) => m.awake);
    const see = Math.max(0, ...this.members.map((m) => m.see));
    g.audio.setMood(this.state === 'cutscene' ? 'morning' : awake.length ? 'tension' : this.run.def.mood === 'farewell' ? 'farewell' : 'sneak');
    g.audio.setTension(see);
    if (see > 0.5 && Math.random() < dt * 3) g.input.rumble(0.2, 0.4, 80);
    if (Math.floor(this.t) !== Math.floor(this.t - dt) && this.state === 'play') g.audio.tick(this.house.clock);
    const fwd = new THREE.Vector3(); this.cam.getWorldDirection(fwd);
    g.audio.setListener(this.cam.position, fwd);
    this.hudT -= dt; if (this.hudT <= 0 && this.state === 'play') { this.hudT = 0.15; this.updateHud(awake.length, see); }
  }
  render(dt: number) { this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix(); this.g.R.render(this.scene, this.cam, dt); }

  // ------------------------------------------------------------------ HUD
  private buildHud() {
    const u = this.g.ui;
    u.hud.innerHTML = `<div class="tl"><div class="date" id="h-date"></div><div class="mission" id="h-mis"></div></div>
      <div class="tr"><div class="clock" id="h-clock"></div><div class="meters"><div class="meter" id="h-noise">Geräusch<i><b></b></i></div><div class="meter eye" id="h-vis">Sichtbar<i><b></b></i></div><div class="meter alert" id="h-alert">Wachheit<i><b></b></i></div></div><div id="h-fog" class="carry"></div></div>
      <div class="bl"><div class="carry" id="h-carry"></div><div class="carry" id="h-hide"></div></div>
      <div class="br" id="h-help"></div><div class="awake hidden" id="h-awake"></div>`;
    u.hud.classList.remove('hidden');
  }
  private updateHud(awake: number, see: number) {
    const u = this.g.ui, inp = this.g.input, R = this.run, $ = (id: string) => document.getElementById(id)!;
    $('h-date').textContent = this.free ? 'Freies Spiel' : R.def.date;
    const act = new Set(R.active());
    const hints = this.g.diff().hints;
    const items = R.def.objectives.map((o, i) => ({ o, i })).filter(({ i }) => act.has(i) || R.done(i)).map(({ o, i }) => `<li class="${R.done(i) ? 'done' : ''}">${esc(o.label)}${o.kind !== 'flight' && R.need(o) > 1 ? ` (${Math.min(R.prog[i], R.need(o))}/${R.need(o)})` : ''}</li>`);
    (R.def.bonus ?? []).forEach((o, i) => items.push(`<li class="${R.bonusProg[i] >= R.need(o) ? 'done' : ''}">${esc(o.label)}${R.need(o) > 1 ? ` (${Math.min(R.bonusProg[i], R.need(o))}/${R.need(o)})` : ''}</li>`));
    if (R.allDone() && R.def.id !== 'n29' && !this.free) items.push(`<li>Zurück ins Wichtelhaus und schlafen gehen</li>`);
    $('h-mis').innerHTML = this.free ? '<h3>Erkunde das Haus</h3>' : `<h3>${esc(R.def.title)}</h3><ul style="margin:0;padding:0">${items.join('')}</ul>`;
    const len = this.g.diff().nightSec;
    const frac = len > 0 ? Math.min(1, this.clock / len) : Math.min(0.97, this.clock / 1500);
    const mins = 22 * 60 + frac * 8 * 60; const hh = Math.floor(mins / 60) % 24, mm = Math.floor(mins % 60);
    $('h-clock').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} Uhr` + (len > 0 ? '' : ' · ohne Zeitdruck');
    $('h-clock').classList.toggle('warn', len > 0 && frac > 0.85);
    ($('h-noise').querySelector('b') as HTMLElement).style.width = Math.min(100, this.player.noise * 160) + '%';
    ($('h-vis').querySelector('b') as HTMLElement).style.width = this.player.vis * 100 + '%';
    const alert = Math.max(see, ...this.members.map((m) => Math.min(1, m.arousal)));
    ($('h-alert').querySelector('b') as HTMLElement).style.width = alert * 100 + '%';
    $('h-fog').textContent = `Wichtelnebel: ${this.fog > 50 ? '∞' : this.fog} (${inp.glyph('fog')})`;
    const c = this.player.carried;
    $('h-carry').textContent = c ? `Trägt: ${c.def.label} · ${inp.glyph('drop')} ablegen` : 'Hände frei';
    $('h-hide').textContent = this.player.hiddenIn ? `Versteckt: ${this.player.hiddenIn}` : this.player.flash ? 'Taschenlampe an' : '';
    $('h-hide').style.display = $('h-hide').textContent ? '' : 'none';
    const aw = $('h-awake');
    const m = this.members.find((x) => x.awake && x.state !== 'getin');
    if (m) { aw.classList.remove('hidden'); aw.textContent = `${this.g.save.names[m.id]} ist wach! ${m.state === 'investigate' ? 'Kommt nachsehen …' : m.state === 'trip' || m.state === 'tripWait' ? 'Nächtlicher Ausflug …' : 'Lauscht …'}`; } else aw.classList.add('hidden');
    $('h-help').innerHTML = hints === 'minimal' ? '' : [`${u.key(inp.glyph('jump'))} Springen`, `${u.key(inp.glyph('crawl'))} Kriechen`, `${u.key(inp.glyph('sneak'))} Schleichen`, `${u.key(inp.glyph('flashlight'))} Lampe`, `${u.key(inp.glyph('map'))} Karte`].join('<br>');
    if (this.inter) {
      const holdPct = this.inter.hold ? ` <b style="color:var(--gold)">${Math.round((this.holdT / this.inter.hold) * 100)}%</b>` : '';
      u.setPrompt(`${u.key(inp.glyph('interact'))}${this.inter.hold ? ' halten: ' : ' '}${esc(this.inter.label)}${holdPct}`);
    } else if (this.player.climbing) u.setPrompt(`Klettern · ${u.key(inp.glyph('jump'))} abspringen`);
    else u.setPrompt(null);
  }

  // ------------------------------------------------------------------ Morgen-Zwischensequenz
  async morning(stars: number): Promise<string> {
    const g = this.g; const R = this.run; const H = this.house;
    this.state = 'cutscene';
    g.ui.setPrompt(null); g.ui.hud.classList.add('hidden');
    this.player.setFlash(false); this.dropCarried();
    for (const r of H.rooms) H.setLamp(r.id, false);
    H.setMorning(true); H.setTreeLights(true);
    g.audio.setMood(R.def.mood === 'farewell' ? 'farewell' : 'morning'); g.audio.setTension(0);
    g.ui.root.classList.add('letterbox');
    // Ziel: Schwerpunkt der Missionsgegenstände, sonst Fokuspunkt
    const used = this.props.filter((p) => !this.inElf(p.mesh.position) && (this.spawnPos.get(p.id)?.distanceTo(p.mesh.position) ?? 0) > 3 && !p.def.tags.includes('personal'));
    let target = H.spots.get(R.def.focus)?.pos.clone() ?? V(25, 3, 25);
    if (used.length && R.def.focus !== 'elfdoor' && R.def.focus !== 'tree') { target = used.reduce((a, p) => a.add(p.mesh.position), V(0, 0, 0)).divideScalar(used.length); target.y += 0.8; }
    if (R.def.id === 'n30' || R.def.id === 'n27') target = V(1.5, 1.5, 38);
    const floorY = target.y > 25 ? 27 : 0;
    // Familie um das Ergebnis herum aufstellen (begehbare Wegpunkte desselben Stockwerks)
    const nodes = [...H.nav.values()].filter((n) => Math.abs(n.pos.y - floorY) < 1 && !n.id.startsWith('st_')).sort((a, b) => a.pos.distanceTo(target) - b.pos.distanceTo(target));
    const chosen: THREE.Vector3[] = [];
    for (const n of nodes) { if (chosen.every((c) => c.distanceTo(n.pos) > 5)) chosen.push(n.pos.clone()); if (chosen.length >= 4) break; }
    while (chosen.length < 4) chosen.push(chosen[0].clone().add(V(chosen.length * 3, 0, 2)));
    this.members.forEach((m, i) => {
      m.state = 'scripted'; m.blanket.visible = false; m.see = 0;
      const p = chosen[i].clone().lerp(V(target.x, floorY, target.z), 0.35); p.y = floorY;
      m.pos.copy(p); m.yaw = Math.atan2(target.x - p.x, target.z - p.z); m.scripted = { pose: 'look' };
    });
    this.player.model.root.visible = false;
    // Kameraposition mit freier Sicht suchen: Strahlen vom Ziel nach außen gegen Wände und Möbel
    let camPos = target.clone().add(V(0, 9, 14)); let best = -1;
    const from = target.clone().add(V(0, 0.6, 0));
    for (let k = 0; k < 24; k++) for (const [r, hgt] of [[17, 9], [13, 6], [17, 13], [10, 5]]) {
      const a = (k / 24) * Math.PI * 2; const c = from.clone().add(V(Math.sin(a) * r, hgt, Math.cos(a) * r));
      const dir = c.clone().sub(from); const len = dir.length(); dir.normalize();
      const hit = this.phys.raycast(from, c, G_STATIC);
      const free = hit ? Math.max(0, hit.distance - 1.2) : len;
      const p = from.clone().addScaledVector(dir, Math.min(free, len));
      const room = H.roomAt(p);
      if (!room || room.floor !== (floorY > 0 ? 1 : 0) || p.y > floorY + 24) continue;
      if (H.occluders.some((bx) => bx.containsPoint(p))) continue;
      const score = Math.min(free, len) + (free >= len ? 3 : 0) - Math.abs(hgt - 8) * 0.1;
      if (score > best) { best = score; camPos = p; }
    }
    const startPos = camPos.clone(); const endPos = camPos.clone().lerp(target, 0.25);
    const lines: Line[] = stars >= 2 ? R.def.great : R.def.ok;
    const extra: Line[] = stars === 3 && R.def.great.length ? [{ who: 'papa', text: 'Und wieder hat ihn niemand gesehen …', pose: 'laugh' }] : [];
    const all = [...lines, ...extra];
    const dur = Math.max(7, all.length * 3.4 + 2.5);
    g.R.setDOF(true, camPos.distanceTo(target) * 0.98, 0.0012);
    await g.ui.fade(0, 0.8);
    let t = 0; let li = -1; let photo = '';
    const gon = this.anchors.find((a) => a.id === 'gondola');
    const curve = (this.anchors.find((a) => a.id === 'rope_shelf') as any)?.curve as THREE.QuadraticBezierCurve3 | undefined;
    await new Promise<void>((res) => {
      const step = () => {
        if (this.state !== 'cutscene') return res();
        const dt = Math.min(0.1, g.frameDt);
        t += dt;
        const k = Math.min(1, t / dur); const e = k * k * (3 - 2 * k);
        this.cam.position.lerpVectors(startPos, endPos, e); this.cam.lookAt(target);
        const idx = Math.floor((t - 1) / 3.4);
        if (idx !== li && idx >= 0 && idx < all.length) {
          li = idx; const l = all[idx];
          const name = l.who === 'alle' ? 'Alle' : g.save.names[l.who];
          g.ui.subtitle(name, l.text.replace(/\{nisse\}/g, g.save.names.nisse), 3.2);
          this.members.forEach((m) => (m.scripted = { pose: l.who === 'alle' || l.who === m.id ? (l.pose ?? 'stand') : 'look' }));
          const sp = this.members.find((m) => m.id === l.who) ?? this.members[0];
          if (l.pose === 'laugh' || l.pose === 'clap') g.audio.voice('laugh', sp.eye(), sp.model.look.voice); else g.audio.voice('hm', sp.eye(), sp.model.look.voice);
        }
        if (gon?.prop && curve) { const u = (Math.sin(t * 0.6) * 0.5 + 0.5) * 0.8 + 0.1; const p = curve.getPoint(u).add(V(0, -0.95, 0)); gon.prop.mesh.position.copy(p); }
        if (!photo && t > dur * 0.55) photo = g.R.snapshot(this.scene, this.cam);
        if (t >= dur) return res();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    g.ui.clearSubs();
    g.R.setDOF(false);
    g.ui.root.classList.remove('letterbox');
    return photo;
  }
  /** Nisse schaut am Weihnachtsmorgen heimlich aus dem Wichtelhaus zu */
  nissePeek() {
    const p = this.player; p.model.root.visible = true; p.teleport(V(1.6, 0.05, 38.8), Math.PI / 2);
    p.model.root.position.copy(p.pos); p.model.root.rotation.y = Math.PI / 2 + 0.4;
    this.cam.position.set(9, 3, 35); this.cam.lookAt(1.5, 1.2, 38.5);
  }
  propsByTag(t: string) { return this.props.filter((p) => p.def.tags.includes(t)); }
  get propDefs() { return PROPS; }
}
