// Звук: мотор синтезируется прямо в браузере, музыка — из файла (если задан)
export class Audio {
  constructor() {
    this.ctx = null; this.vol = 0.7; this.musicVol = 0.5;
    this.music = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.vol;
    this.master.connect(this.ctx.destination);
    // шум для удара и нитро
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  setMusicVolume(v) { this.musicVol = v; if (this.music) this.music.volume = v; }
  playMusic(path) {
    if (!path) return;
    if (!this.music) { this.music = new window.Audio(path); this.music.loop = true; }
    this.music.volume = this.musicVol;
    this.music.play().catch(() => {});
  }
  engineStart() {
    if (!this.ensure() || this.eng) return;
    const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = c.createGain(); g.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.35;
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    // шипение нитро
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2500; nf.Q.value = 0.7;
    const ng = c.createGain(); ng.gain.value = 0;
    ns.connect(nf); nf.connect(ng); ng.connect(this.master); ns.start();
    // шум дождя
    const rs = c.createBufferSource(); rs.buffer = this.noise; rs.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 3000;
    const rg = c.createGain(); rg.gain.value = 0;
    rs.connect(rf); rf.connect(rg); rg.connect(this.master); rs.start();
    this.eng = { o1, o2, f, g, ng, rg, nodes: [o1, o2, ns, rs] };
  }
  engineUpdate(speedRatio, throttle, boosting, rain) {
    if (!this.eng) return;
    const t = this.ctx.currentTime;
    // имитация передач
    const gears = 6, s = Math.max(0, Math.min(1, speedRatio));
    const gear = Math.min(gears - 1, Math.floor(s * gears));
    const within = s * gears - gear;
    const rpm = 0.25 + within * 0.7 + (gear === 0 ? 0 : 0.05);
    const base = 40 + rpm * 120 + gear * 6;
    this.eng.o1.frequency.setTargetAtTime(base, t, 0.05);
    this.eng.o2.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    this.eng.f.frequency.setTargetAtTime(500 + rpm * 1800 * (throttle ? 1 : 0.6), t, 0.05);
    this.eng.g.gain.setTargetAtTime(0.06 + (throttle ? 0.09 : 0.03), t, 0.08);
    this.eng.ng.gain.setTargetAtTime(boosting ? 0.12 : 0, t, 0.08);
    this.eng.rg.gain.setTargetAtTime(rain ? 0.05 : 0, t, 0.3);
  }
  engineStop() {
    if (!this.eng) return;
    for (const n of this.eng.nodes) { try { n.stop(); } catch (e) {} }
    this.eng.g.disconnect(); this.eng.ng.disconnect(); this.eng.rg.disconnect();
    this.eng = null;
  }
  impact(strength) {
    if (!this.ctx || strength < 1) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = c.createGain(); g.gain.setValueAtTime(Math.min(0.5, strength * 0.04), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 0.5, 0.3);
  }
  beep(high) {
    if (!this.ensure()) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = high ? 880 : 440;
    const g = c.createGain(); g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + (high ? 0.6 : 0.25));
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.7);
  }
}
