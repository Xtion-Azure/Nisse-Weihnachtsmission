// Renderer mit Grafikprofilen, dynamischer Auflösungsskalierung, Bloom, Tone Mapping und
// optionaler Tiefenunschärfe für Zwischensequenzen.
// Smart-TV-Browser bieten kein WebGPU; deshalb ist WebGL 2 hier der primäre Renderer.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type ProfileName = 'kompat' | 'standard' | 'hoch' | 'ultra';
export interface Profile {
  label: string; targetH: number; fps: number; shadows: boolean; shadowSize: number; softShadows: boolean;
  bloom: boolean; dof: boolean; texSize: number; aniso: number; drawDist: number; treeDensity: number; snowCount: number; antialias: boolean;
}
export const PROFILES: Record<ProfileName, Profile> = {
  kompat: { label: 'Kompatibilität (720p, 30 FPS)', targetH: 720, fps: 30, shadows: true, shadowSize: 512, softShadows: false, bloom: false, dof: false, texSize: 256, aniso: 1, drawDist: 650, treeDensity: 0.45, snowCount: 1500, antialias: false },
  standard: { label: 'Standard (1080p, 30–60 FPS)', targetH: 1080, fps: 45, shadows: true, shadowSize: 1024, softShadows: false, bloom: true, dof: false, texSize: 512, aniso: 4, drawDist: 900, treeDensity: 0.7, snowCount: 3000, antialias: false },
  hoch: { label: 'Hoch (1440p, 60 FPS)', targetH: 1440, fps: 60, shadows: true, shadowSize: 2048, softShadows: true, bloom: true, dof: true, texSize: 1024, aniso: 8, drawDist: 1300, treeDensity: 1, snowCount: 6000, antialias: true },
  ultra: { label: 'Ultra (bis 4K)', targetH: 2160, fps: 60, shadows: true, shadowSize: 4096, softShadows: true, bloom: true, dof: true, texSize: 1024, aniso: 16, drawDist: 1800, treeDensity: 1.3, snowCount: 10000, antialias: true },
};

export function isSmartTV() {
  return /SMART-TV|SmartTV|Tizen|Web0S|webOS|NetCast|BRAVIA|AFT[A-Z]|Android TV|GoogleTV|HbbTV|VIDAA|Philips|CrKey/i.test(navigator.userAgent);
}

export class Renderer {
  r: THREE.WebGLRenderer;
  composer!: EffectComposer;
  renderPass!: RenderPass;
  bloom?: UnrealBloomPass;
  bokeh?: BokehPass;
  output!: OutputPass;
  profile!: Profile;
  profileName!: ProfileName;
  scale = 1;            // dynamische Auflösungsskalierung 0.5..1
  dynamicRes = true;
  envMap: THREE.Texture;
  private ftAcc = 0; private ftN = 0; private adaptT = 0;
  fps = 0;
  stats = { calls: 0, tris: 0 };
  cinematic = false;

  constructor(public canvasHost: HTMLElement, profile: ProfileName) {
    const canvas = document.createElement('canvas');
    canvasHost.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { antialias: PROFILES[profile].antialias, powerPreference: 'high-performance', alpha: false, stencil: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL 2 wird von diesem Browser nicht unterstützt.');
    this.r = new THREE.WebGLRenderer({ canvas, context: gl as any, antialias: PROFILES[profile].antialias });
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1;
    this.r.shadowMap.enabled = true;
    const pm = new THREE.PMREMGenerator(this.r);
    this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.setProfile(profile);
    addEventListener('resize', () => this.resize());
  }

  setProfile(name: ProfileName) {
    this.profileName = name;
    this.profile = PROFILES[name];
    this.r.shadowMap.enabled = this.profile.shadows;
    this.r.shadowMap.type = this.profile.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.r.shadowMap.needsUpdate = true;
    this.scale = 1;
    this.buildComposer();
    this.resize();
  }

  private buildComposer() {
    this.composer?.dispose();
    const scene = this.renderPass?.scene ?? new THREE.Scene();
    const cam = this.renderPass?.camera ?? new THREE.PerspectiveCamera();
    this.composer = new EffectComposer(this.r);
    this.renderPass = new RenderPass(scene, cam);
    this.composer.addPass(this.renderPass);
    this.bloom = undefined; this.bokeh = undefined;
    if (this.profile.dof) {
      this.bokeh = new BokehPass(scene, cam as THREE.PerspectiveCamera, { focus: 10, aperture: 0.002, maxblur: 0.008 });
      this.bokeh.enabled = false;
      this.composer.addPass(this.bokeh);
    }
    if (this.profile.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82);
      this.composer.addPass(this.bloom);
    }
    this.output = new OutputPass();
    this.composer.addPass(this.output);
  }

  pixelRatio() {
    const h = Math.max(1, innerHeight);
    const base = Math.min(this.profile.targetH / h, (devicePixelRatio || 1) * 1.0, 2);
    return Math.max(0.35, base * this.scale);
  }

  resize() {
    const pr = this.pixelRatio();
    this.r.setPixelRatio(pr);
    this.r.setSize(innerWidth, innerHeight, false);
    this.r.domElement.style.width = '100%'; this.r.domElement.style.height = '100%';
    this.composer.setPixelRatio(pr);
    this.composer.setSize(innerWidth, innerHeight);
    if (this.bloom) this.bloom.resolution.set(innerWidth * pr * 0.5, innerHeight * pr * 0.5);
  }

  setDOF(on: boolean, focus = 10, aperture = 0.002) {
    if (!this.bokeh) return;
    this.bokeh.enabled = on;
    (this.bokeh.uniforms as any).focus.value = focus;
    (this.bokeh.uniforms as any).aperture.value = aperture;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, dt: number) {
    this.renderPass.scene = scene; this.renderPass.camera = camera;
    if (this.bokeh) { (this.bokeh as any).scene = scene; (this.bokeh as any).camera = camera; }
    this.composer.render(dt);
    this.stats.calls = this.r.info.render.calls; this.stats.tris = this.r.info.render.triangles;
    this.adapt(dt);
  }

  /** Dynamische Auflösungsskalierung anhand gemessener Bildzeiten */
  private adapt(dt: number) {
    if (dt <= 0 || dt > 0.5) return;
    this.ftAcc += dt; this.ftN++;
    this.adaptT += dt;
    if (this.adaptT < 1) return;
    const avg = this.ftAcc / this.ftN; this.fps = 1 / avg;
    this.ftAcc = 0; this.ftN = 0; this.adaptT = 0;
    if (!this.dynamicRes) return;
    const budget = 1 / this.profile.fps;
    let s = this.scale;
    if (avg > budget * 1.15) s = Math.max(0.5, s - 0.08);
    else if (avg < budget * 0.75) s = Math.min(1, s + 0.05);
    if (Math.abs(s - this.scale) > 0.001) { this.scale = s; this.resize(); }
  }

  configureShadowLight(l: THREE.DirectionalLight | THREE.SpotLight | THREE.PointLight, size?: number) {
    l.castShadow = this.profile.shadows;
    const s = size ?? this.profile.shadowSize;
    l.shadow.mapSize.set(s, s);
    l.shadow.bias = -0.0004;
    (l.shadow as any).normalBias = 0.02;
  }

  /** Bildschirmfoto für das Weihnachtsalbum */
  snapshot(scene: THREE.Scene, cam: THREE.Camera, w = 480, h = 270): string {
    this.render(scene, cam, 0);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    try { g.drawImage(this.r.domElement, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.75); } catch { return ''; }
  }
}
