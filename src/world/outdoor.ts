// Außenwelt: setzt Landschaft, Stadt und Weihnachtsdorf zusammen; Nachthimmel mit Sternen,
// Mond und Nordlicht, Schneefall um die Kamera, Mondlicht mit mitwanderndem Schattenbereich.
import * as THREE from 'three';
import type { Renderer } from '../engine/rendering/renderer';
import { Colliders, V3, VILLAGE } from './outdoorCommon';
import { buildTerrain, buildCountryside, Forest, Deer, Glows, Ctx } from './winterLandscape/landscape';
import { buildTown, TownInfo } from './city/town';
import { Village, makeSmoke, updateSmoke } from './christmasVillage/village';

export class OutdoorWorld {
  scene = new THREE.Scene();
  group = new THREE.Group();
  col = new Colliders();
  forest: Forest;
  deer: Deer;
  village: Village;
  town: TownInfo;
  moon: THREE.DirectionalLight;
  glowMat: THREE.ShaderMaterial;
  sky: THREE.Mesh;
  snow: THREE.Points;
  private snowVel: Float32Array;
  private smokes: THREE.Points[] = [];
  aurora: THREE.Mesh;
  windDir = new THREE.Vector3(1, 0, 0.3).normalize();
  wind = 0;

  constructor(public R: Renderer, onProgress?: (k: number, msg: string) => void) {
    const P = R.profile;
    this.scene.add(this.group);
    this.scene.fog = new THREE.FogExp2(0x0b1630, 0.0016 * (900 / P.drawDist));
    this.scene.background = new THREE.Color(0x050a18);
    const glows = new Glows();
    const ctx: Ctx = { group: this.group, col: this.col, glows, density: P.treeDensity, drawDist: P.drawDist };
    onProgress?.(0.1, 'Gelände wird modelliert …'); buildTerrain(ctx);
    onProgress?.(0.3, 'Wälder werden gepflanzt …'); this.forest = new Forest(ctx);
    onProgress?.(0.5, 'Straßen, Brücken und Hütten …'); buildCountryside(ctx); this.deer = new Deer(ctx);
    onProgress?.(0.65, 'Die Stadt erwacht …'); this.town = buildTown(ctx);
    onProgress?.(0.8, 'Das Weihnachtsdorf leuchtet …'); this.village = new Village(ctx);
    this.glowMat = glows.build(this.group);
    for (const c of this.town.chimneys.filter((_, i) => i % 4 === 0).slice(0, 30)) this.smokes.push(makeSmoke(c, this.group, 14));
    // Licht: Mond (Schatten), Himmel, Umgebung
    this.moon = new THREE.DirectionalLight(0xb8c8ff, 1.15);
    this.moon.position.set(-200, 300, -100);
    R.configureShadowLight(this.moon, P.shadowSize);
    const sc = this.moon.shadow.camera as THREE.OrthographicCamera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 10; sc.far = 800; this.moon.shadow.bias = -0.0008; this.moon.shadow.normalBias = 0.04;
    this.scene.add(this.moon, this.moon.target);
    this.scene.add(new THREE.HemisphereLight(0x5070b0, 0x1a2030, 0.55));
    this.scene.environment = R.envMap; this.scene.environmentIntensity = 0.25;
    // Himmel
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vP; void main(){ vP=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }`,
      fragmentShader: `varying vec3 vP; uniform float uTime;
        float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
        void main(){ float y=max(vP.y,0.); vec3 c=mix(vec3(0.05,0.09,0.2),vec3(0.008,0.015,0.05),pow(y,0.5));
          vec3 q=floor(vP*420.); float s=h(q); float st=step(0.9975,s)*smoothstep(0.,0.15,y)*(0.6+0.4*sin(uTime*3.+s*80.)); c+=vec3(st);
          c+=vec3(0.03,0.05,0.1)*exp(-y*10.); gl_FragColor=vec4(c,1.); }`,
    }));
    this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
    // Mond
    const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: 0xf2f0e0, fog: false }));
    moonDisc.position.copy(this.moon.position.clone().normalize().multiplyScalar(2500)); moonDisc.lookAt(0, 0, 0); this.sky.add(moonDisc);
    // Nordlicht über dem Weihnachtsdorf
    this.aurora = new THREE.Mesh(new THREE.PlaneGeometry(1800, 260, 64, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; uniform float uTime; void main(){ vUv=uv; vec3 p=position; p.z+=sin(p.x*0.006+uTime*0.2)*120.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ float b=sin(vUv.x*30.+uTime*0.7)*0.5+0.5; b*=sin(vUv.x*7.-uTime*0.3)*0.5+0.5; float a=smoothstep(0.,0.3,vUv.y)*smoothstep(1.,0.4,vUv.y)*(0.35+0.65*b);
        vec3 c=mix(vec3(0.1,1.,0.5),vec3(0.5,0.2,1.),vUv.y); gl_FragColor=vec4(c*a*0.45,a*0.45); }`,
    }));
    this.aurora.position.set(VILLAGE.x + 100, 420, VILLAGE.z - 700); this.scene.add(this.aurora);
    // Schneefall
    const n = P.snowCount; const sp = new Float32Array(n * 3); this.snowVel = new Float32Array(n);
    for (let i = 0; i < n; i++) { sp.set([(Math.random() - 0.5) * 120, Math.random() * 60, (Math.random() - 0.5) * 120], i * 3); this.snowVel[i] = 1 + Math.random() * 1.5; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!; const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.35, transparent: true, depthWrite: false, opacity: 0.85 }));
    this.snow.frustumCulled = false; this.scene.add(this.snow);
    onProgress?.(1, 'Fertig');
  }
  update(dt: number, t: number, cam: THREE.Camera) {
    const cp = cam.position;
    this.forest.update(cp, this.R.profile.drawDist);
    this.deer.update(dt, t);
    if (cp.distanceTo(VILLAGE) < 600) this.village.update(dt, t);
    (this.sky.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    (this.aurora.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    this.glowMat.uniforms.uTime.value = t; this.glowMat.uniforms.uScale.value = innerHeight * this.R.pixelRatio();
    this.sky.position.copy(cp);
    this.moon.position.copy(cp).add(V3(-200, 300, -100)); this.moon.target.position.copy(cp);
    for (const s of this.smokes) if (s.position.distanceTo(cp) < 2000) updateSmoke(s, dt);
    // Wind: langsam wechselnde Böen
    this.wind = (Math.sin(t * 0.13) * 0.5 + 0.5) * (0.6 + Math.sin(t * 0.71) * 0.4);
    this.windDir.set(Math.cos(t * 0.02), 0, Math.sin(t * 0.02));
    const a = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      let x = a.getX(i) + this.windDir.x * this.wind * 3 * dt, y = a.getY(i) - this.snowVel[i] * dt, z = a.getZ(i) + this.windDir.z * this.wind * 3 * dt;
      // um die Kamera herum einwickeln
      const rx = x - cp.x, rz = z - cp.z, ry = y - cp.y;
      if (rx > 60) x -= 120; else if (rx < -60) x += 120;
      if (rz > 60) z -= 120; else if (rz < -60) z += 120;
      if (ry < -30) y += 60; else if (ry > 30) y -= 60;
      a.setXYZ(i, x, y, z);
    }
    a.needsUpdate = true;
  }
}
