// Prozedurales Sounddesign und adaptive Musik mit der Web Audio API.
// Alle Klänge und die Musik werden zur Laufzeit synthetisiert (keine fremden Aufnahmen →
// keine Lizenzfragen). Räumliche Geräusche laufen über HRTF-Panner.
import * as THREE from 'three';

export type Mood = 'none' | 'village' | 'flight' | 'sneak' | 'tension' | 'morning' | 'farewell' | 'menu';

export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode; sfx!: GainNode; music!: GainNode; amb!: GainNode;
  private noiseBuf!: AudioBuffer;
  private brownBuf!: AudioBuffer;
  volumes = { master: 0.8, music: 0.55, sfx: 0.9 };
  mood: Mood = 'none';
  private nextNote = 0; private seqStep = 0; private bar = 0;
  private loops: { stop(): void }[] = [];
  private tension = 0;
  private reverb!: ConvolverNode;
  unitScale = 0.1; // Spielwelt-Einheiten → Meter

  /** muss aus einer Nutzeraktion heraus aufgerufen werden (Autoplay-Regeln) */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = (window.AudioContext || (window as any).webkitAudioContext);
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.sfx = c.createGain(); this.music = c.createGain(); this.amb = c.createGain();
    this.reverb = c.createConvolver(); this.reverb.buffer = this.impulse(2.4);
    const rv = c.createGain(); rv.gain.value = 0.35; this.reverb.connect(rv); rv.connect(this.master);
    this.sfx.connect(this.master); this.music.connect(this.master); this.amb.connect(this.master);
    this.music.connect(this.reverb);
    this.applyVolumes();
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brownBuf = c.createBuffer(1, len, c.sampleRate);
    const b = this.brownBuf.getChannelData(0); let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.nextNote = c.currentTime + 0.1;
  }
  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master; this.music.gain.value = this.volumes.music; this.sfx.gain.value = this.volumes.sfx; this.amb.gain.value = this.volumes.sfx * 0.7;
  }
  private impulse(sec: number) {
    const c = this.ctx!; const len = c.sampleRate * sec; const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    return buf;
  }

  // ------------------------------------------------------------ Hörer & Raum
  setListener(pos: THREE.Vector3, fwd: THREE.Vector3, scale = this.unitScale) {
    const c = this.ctx; if (!c) return;
    const l = c.listener as any;
    const x = pos.x * scale, y = pos.y * scale, z = pos.z * scale;
    if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    else { l.setPosition(x, y, z); l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }
  private out(pos?: THREE.Vector3, scale = this.unitScale): AudioNode {
    const c = this.ctx!;
    if (!pos) return this.sfx;
    const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 0.6; p.rolloffFactor = 1.3; p.maxDistance = 60;
    const x = pos.x * scale, y = pos.y * scale, z = pos.z * scale;
    if ((p as any).positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else (p as any).setPosition(x, y, z);
    p.connect(this.sfx);
    return p;
  }
  private noise(dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, dest: AudioNode, t0 = 0, brown = false, attack = 0.005) {
    const c = this.ctx!; const t = c.currentTime + t0;
    const s = c.createBufferSource(); s.buffer = brown ? this.brownBuf : this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return { f, g };
  }
  private tone(freq: number, dur: number, type: OscillatorType, gain: number, dest: AudioNode, t0 = 0, glideTo?: number, attack = 0.005) {
    const c = this.ctx!; const t = c.currentTime + t0;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------ Effekte
  step(surface: 'wood' | 'carpet' | 'tile' | 'snow' | 'fabric', loud: number, pos?: THREE.Vector3) {
    if (!this.ctx) return; const o = this.out(pos);
    const f = { wood: 1800, carpet: 700, tile: 3200, snow: 1100, fabric: 500 }[surface];
    this.noise(surface === 'snow' ? 0.12 : 0.05, 'bandpass', f * (0.8 + Math.random() * 0.4), 1.2, 0.25 * loud, o);
    if (surface === 'wood' && loud > 0.5 && Math.random() < 0.15) this.creak(pos);
  }
  creak(pos?: THREE.Vector3) {
    if (!this.ctx) return; const o = this.out(pos);
    const f0 = 180 + Math.random() * 120;
    this.tone(f0, 0.45, 'sawtooth', 0.04, o, 0, f0 * 1.4, 0.08);
  }
  impact(mass: number, vel: number, material: string, pos?: THREE.Vector3) {
    if (!this.ctx) return; const o = this.out(pos);
    const loud = Math.min(1, vel * Math.sqrt(mass) * 0.08);
    if (material === 'ceramic' || material === 'metal') { this.tone(1200 + Math.random() * 1500, 0.35, 'sine', 0.2 * loud, o); this.tone(3100 + Math.random() * 800, 0.2, 'sine', 0.08 * loud, o); }
    else if (material === 'paper') this.noise(0.08, 'highpass', 2500, 0.5, 0.25 * loud, o);
    else { this.tone(140 + 400 / (1 + mass), 0.12, 'sine', 0.5 * loud, o, 0, 60); this.noise(0.06, 'lowpass', 1200, 0.7, 0.3 * loud, o); }
  }
  rustle(pos?: THREE.Vector3, dur = 0.35) {
    if (!this.ctx) return; const o = this.out(pos);
    for (let i = 0; i < 4; i++) this.noise(0.05 + Math.random() * 0.08, 'highpass', 3000 + Math.random() * 3000, 0.4, 0.12, o, Math.random() * dur);
  }
  pickup() { if (!this.ctx) return; this.tone(660, 0.12, 'triangle', 0.12, this.sfx); this.tone(990, 0.15, 'triangle', 0.08, this.sfx, 0.06); }
  drop() { if (!this.ctx) return; this.tone(500, 0.12, 'triangle', 0.1, this.sfx, 0, 300); }
  ui(kind: 'move' | 'ok' | 'back' | 'error' = 'move') {
    if (!this.ctx) return;
    if (kind === 'move') this.tone(1568, 0.08, 'sine', 0.06, this.sfx);
    if (kind === 'ok') { this.tone(1046, 0.18, 'sine', 0.1, this.sfx); this.tone(1568, 0.25, 'sine', 0.08, this.sfx, 0.07); }
    if (kind === 'back') this.tone(784, 0.15, 'sine', 0.08, this.sfx, 0, 520);
    if (kind === 'error') this.tone(220, 0.2, 'square', 0.05, this.sfx);
  }
  chime() {
    if (!this.ctx) return;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => { this.tone(f, 1.2, 'sine', 0.1, this.sfx, i * 0.09); this.tone(f * 2.76, 0.5, 'sine', 0.02, this.sfx, i * 0.09); });
  }
  sparkle() { if (!this.ctx) return; for (let i = 0; i < 6; i++) this.tone(2000 + Math.random() * 2500, 0.3, 'sine', 0.04, this.sfx, i * 0.05); }
  fog() { if (!this.ctx) return; this.noise(1.2, 'bandpass', 900, 0.6, 0.3, this.sfx, 0, false, 0.15); this.sparkle(); }
  whoosh(int = 1) { if (!this.ctx) return; const n = this.noise(0.6, 'bandpass', 600, 0.8, 0.25 * int, this.sfx, 0, false, 0.15); n.f.frequency.exponentialRampToValueAtTime(2400, this.ctx.currentTime + 0.5); }
  crash() { if (!this.ctx) return; this.noise(0.7, 'lowpass', 900, 0.5, 0.6, this.sfx, 0, false, 0.01); this.tone(90, 0.4, 'sine', 0.4, this.sfx, 0, 40); }
  bells(pos?: THREE.Vector3, scale?: number) {
    if (!this.ctx) return; const o = this.out(pos, scale);
    for (let i = 0; i < 8; i++) { const f = [2637, 3136, 2349][i % 3]; this.tone(f, 0.25, 'triangle', 0.05, o, i * 0.11); this.tone(f * 1.5, 0.12, 'sine', 0.03, o, i * 0.11); }
  }
  churchBell() { if (!this.ctx) return; for (let i = 0; i < 3; i++) { this.tone(196, 3.5, 'sine', 0.06, this.amb, i * 1.8); this.tone(196 * 2.4, 2.5, 'sine', 0.025, this.amb, i * 1.8); } }
  voice(kind: 'hm' | 'yawn' | 'laugh' | 'gasp', pos?: THREE.Vector3, pitch = 1) {
    if (!this.ctx) return; const o = this.out(pos);
    const f = 140 * pitch;
    if (kind === 'hm') { this.tone(f, 0.5, 'sawtooth', 0.05, o, 0, f * 1.15, 0.05); }
    if (kind === 'yawn') { this.tone(f * 1.3, 1.2, 'sawtooth', 0.04, o, 0, f * 0.8, 0.3); }
    if (kind === 'gasp') { this.noise(0.3, 'bandpass', 1500 * pitch, 2, 0.15, o, 0, false, 0.03); }
    if (kind === 'laugh') for (let i = 0; i < 4; i++) this.tone(f * 1.6, 0.13, 'sawtooth', 0.05, o, i * 0.17, f * 1.3, 0.02);
  }
  snore(pos: THREE.Vector3, pitch = 1) {
    if (!this.ctx) return; const o = this.out(pos);
    const n = this.noise(1.4, 'lowpass', 300 * pitch, 3, 0.11, o, 0, true, 0.6);
    n.f.frequency.linearRampToValueAtTime(500 * pitch, this.ctx.currentTime + 1.0);
  }
  tick(pos?: THREE.Vector3) { if (!this.ctx) return; this.noise(0.015, 'highpass', 5000, 1, 0.12, this.out(pos)); }
  /** zeitlich begrenzte Dauerschleifen (Kamin, Wind) */
  ambience(kind: 'fire' | 'wind' | 'workshop', pos?: THREE.Vector3): { stop(): void; set(v: number): void } {
    if (!this.ctx) return { stop() {}, set() {} };
    const c = this.ctx; const o = pos ? this.out(pos) : this.amb;
    const g = c.createGain(); g.gain.value = 0; g.connect(o);
    const s = c.createBufferSource(); s.buffer = kind === 'wind' ? this.noiseBuf : this.brownBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = kind === 'wind' ? 'bandpass' : 'lowpass'; f.frequency.value = kind === 'wind' ? 400 : 700; f.Q.value = kind === 'wind' ? 0.7 : 0.5;
    s.connect(f); f.connect(g); s.start();
    g.gain.linearRampToValueAtTime(kind === 'wind' ? 0.2 : 0.15, c.currentTime + 1.5);
    let alive = true;
    const iv = setInterval(() => {
      if (!alive) return;
      if (kind === 'fire' && Math.random() < 0.7) this.noise(0.02 + Math.random() * 0.03, 'highpass', 2500, 1, 0.1 + Math.random() * 0.2, o);
      if (kind === 'wind') f.frequency.linearRampToValueAtTime(250 + Math.random() * 500, c.currentTime + 1.2);
      if (kind === 'workshop' && Math.random() < 0.5) { this.tone(900 + Math.random() * 600, 0.06, 'square', 0.03, o); }
    }, 220);
    const h = { stop: () => { alive = false; clearInterval(iv); g.gain.linearRampToValueAtTime(0, c.currentTime + 0.5); setTimeout(() => { try { s.stop(); } catch { /* */ } }, 700); }, set: (v: number) => g.gain.setTargetAtTime(v, c.currentTime, 0.3) };
    this.loops.push(h);
    return h;
  }
  stopAmbience() { this.loops.forEach((l) => l.stop()); this.loops = []; }

  // ------------------------------------------------------------ Adaptive Musik
  setMood(m: Mood) { if (m !== this.mood) { this.mood = m; this.bar = 0; } }
  setTension(t: number) { this.tension = Math.max(0, Math.min(1, t)); }
  stinger(kind: 'success' | 'fail' | 'discover') {
    if (!this.ctx) return; const m = this.music;
    if (kind === 'success') [523, 659, 784, 1046, 1318].forEach((f, i) => { this.piano(f, 0.9, m, i * 0.1, 0.12); this.glock(f * 2, m, i * 0.1 + 0.05); });
    if (kind === 'fail') [392, 370, 349, 330].forEach((f, i) => this.piano(f, 0.6, m, i * 0.22, 0.12));
    if (kind === 'discover') { this.strings([294, 311, 370], 1.4, m, 0, 0.06); }
  }
  private piano(f: number, dur: number, dest: AudioNode, t0: number, vol = 0.08) {
    this.tone(f, dur, 'triangle', vol, dest, t0, undefined, 0.004);
    this.tone(f * 2, dur * 0.6, 'sine', vol * 0.35, dest, t0, undefined, 0.004);
    this.tone(f * 3.01, dur * 0.3, 'sine', vol * 0.12, dest, t0, undefined, 0.004);
  }
  private glock(f: number, dest: AudioNode, t0: number, vol = 0.05) { this.tone(f, 0.9, 'sine', vol, dest, t0); this.tone(f * 2.76, 0.3, 'sine', vol * 0.4, dest, t0); }
  private strings(fs: number[], dur: number, dest: AudioNode, t0: number, vol = 0.03) {
    const c = this.ctx!;
    for (const f of fs) for (const det of [-4, 4]) {
      const t = c.currentTime + t0;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  private choir(fs: number[], dur: number, dest: AudioNode, t0: number) {
    const c = this.ctx!;
    for (const f of fs) {
      const t = c.currentTime + t0;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const vib = c.createOscillator(); vib.frequency.value = 5; const vg = c.createGain(); vg.gain.value = 3; vib.connect(vg); vg.connect(o.frequency);
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 700; f1.Q.value = 6;
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1100; f2.Q.value = 8;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(dest);
      o.start(t); vib.start(t); o.stop(t + dur + 0.1); vib.stop(t + dur + 0.1);
    }
  }

  /** Sequenzer mit Vorausplanung – pro Frame aufrufen */
  update() {
    const c = this.ctx; if (!c || this.mood === 'none') return;
    const cfg = MOODS[this.mood];
    const spb = 60 / cfg.bpm / 2; // Achtel
    while (this.nextNote < c.currentTime + 0.25) {
      const t0 = this.nextNote - c.currentTime;
      const chord = cfg.prog[this.bar % cfg.prog.length].map((n) => midi(n + cfg.key));
      const s = this.seqStep % 8;
      const m = this.music;
      if (s === 0) {
        this.strings(chord.map((f) => f / 2), spb * 8, m, t0, cfg.pad * (1 + this.tension * 0.8));
        this.piano(chord[0] / 2, spb * 6, m, t0, 0.07);
        if (cfg.choir && this.bar % 4 === 2) this.choir(chord, spb * 8, m, t0);
      }
      const pat = cfg.pattern[s];
      if (pat >= 0) {
        const f = chord[pat % chord.length] * (pat >= 3 ? 2 : 1);
        if (cfg.glock && (s % 4 === 2 || Math.random() < cfg.glock)) this.glock(f * 2, m, t0, 0.035);
        else this.piano(f, spb * 2.5, m, t0, 0.055);
      }
      if (cfg.perc && (s % 2 === 0)) this.noise(0.04, 'highpass', 7000, 0.7, s % 4 === 0 ? 0.05 : 0.025, m, t0);
      if (cfg.perc && s === 0) this.tone(70, 0.25, 'sine', 0.15, m, t0, 45);
      if (this.tension > 0.3 && s % 2 === 1) this.tone(chord[0] / 2, spb * 0.8, 'triangle', 0.03 * this.tension, m, t0);
      this.nextNote += spb; this.seqStep++;
      if (this.seqStep % 8 === 0) this.bar++;
    }
  }
}
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// Akkorde als MIDI-Noten relativ zur Tonart
const MOODS: Record<Exclude<Mood, 'none'>, { bpm: number; key: number; prog: number[][]; pattern: number[]; pad: number; glock?: number; perc?: boolean; choir?: boolean }> = {
  menu: { bpm: 76, key: 0, prog: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], pattern: [0, -1, 1, 2, 3, -1, 2, 1], pad: 0.02, glock: 0.15, choir: true },
  village: { bpm: 92, key: 5, prog: [[60, 64, 67], [53, 57, 60], [55, 59, 62], [60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62], [55, 59, 65]], pattern: [0, 2, 1, 2, 3, 2, 1, 2], pad: 0.018, glock: 0.3 },
  flight: { bpm: 120, key: 2, prog: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], pattern: [0, 1, 2, 3, 2, 1, 3, 2], pad: 0.022, perc: true, glock: 0.2, choir: true },
  sneak: { bpm: 70, key: -3, prog: [[57, 60, 64], [53, 57, 60], [57, 60, 64], [52, 56, 59]], pattern: [0, -1, -1, 2, -1, -1, 1, -1], pad: 0.012 },
  tension: { bpm: 84, key: -3, prog: [[57, 60, 64], [58, 62, 65], [57, 60, 64], [56, 59, 62]], pattern: [0, -1, 0, -1, 1, -1, 0, -1], pad: 0.03 },
  morning: { bpm: 96, key: 7, prog: [[60, 64, 67], [65, 69, 72], [62, 65, 69], [67, 71, 74]], pattern: [0, 2, 3, 2, 1, 2, 3, 4], pad: 0.016, glock: 0.5 },
  farewell: { bpm: 64, key: 0, prog: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], pattern: [0, -1, 2, -1, 3, -1, 1, -1], pad: 0.025, choir: true },
};
