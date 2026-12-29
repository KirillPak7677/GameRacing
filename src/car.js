// Машина: физика с заносом (модель «велосипед» с шинами) и 3D-вид
import * as THREE from 'three';
import { makeCarObject } from './assets.js';
import { setCarPlates } from './plates.js';
import { softSprite } from './materials.js';

export const SPEED_SCALE = 1; // скорость на спидометре = настоящая скорость машины
const G = 9.81;

let poolTex = null;
function lightPoolTexture() {
  if (poolTex) return poolTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,240,200,0.9)'); gr.addColorStop(0.5, 'rgba(255,230,180,0.35)'); gr.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  poolTex = new THREE.CanvasTexture(c);
  return poolTex;
}
let shadowTex = null;
function blobShadow() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 64, 4, 32, 64, 60);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

// кривая шины: боковая сила от угла увода (до пика растёт, потом немного падает)
function tireCurve(x) {
  const ax = Math.abs(x);
  const f = Math.tanh(1.5 * ax) * (ax > 1 ? Math.max(0.78, 1 - 0.09 * (ax - 1)) : 1);
  return Math.sign(x) * f;
}

export class Car {
  constructor({ cfg, stats, proto, color, isPlayer, name, plate }) {
    this.cfg = cfg; this.stats = stats; this.isPlayer = !!isPlayer; this.name = name || cfg.name;
    this.color = color;
    const obj = makeCarObject(proto, color);
    this.obj = obj;
    setCarPlates(obj, proto, plate, cfg.plateShift);
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.tilt.add(obj.root);
    this.root.add(this.tilt);
    this.length = Math.max(3.8, obj.size.z);
    this.width = Math.max(1.7, obj.size.x);
    this.radius = this.width * 0.55;
    // мягкая тень под машиной
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(this.width * 1.35, this.length * 1.25).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.85 }));
    sh.position.y = 0.04; sh.renderOrder = 1;
    this.root.add(sh);
    // пламя нитро из выхлопа
    const fl = new THREE.MeshBasicMaterial({ map: softSprite(), color: '#5fa8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.flames = [];
    for (const s of [-1, 1]) for (const rot of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 1.5).rotateX(-Math.PI / 2).rotateZ(rot), fl);
      m.position.set(s * this.width * 0.25, 0.42, -this.length / 2 - 0.7);
      m.visible = false; this.root.add(m); this.flames.push(m);
    }

    // геометрия шасси
    const wz = obj.wheels.map(w => w.pivot.position.z);
    this.wheelbase = wz.length ? Math.max(1.8, Math.max(...wz) - Math.min(...wz)) : 2.7;
    this.a = this.wheelbase / 2; this.b = this.wheelbase / 2;
    this.rearZ = wz.length ? Math.min(...wz) : -1.35;
    this.track = this.width * 0.84;
    this.inertiaK = this.a * this.b * 1.1;

    this.vmax = stats.topSpeed / 3.6 * SPEED_SCALE;
    this.accel = stats.accel * 0.95;
    this.brakeDecel = 9 + stats.braking * 1.1;
    this.mu = 1.45 + stats.handling * 0.07;           // сцепление шин
    this.aLat = this.mu * G * 0.92;                     // для ботов: предел в повороте
    this.mass = stats.mass;
    this.nitroPower = 0.6 + stats.nitro * 0.06;
    this.nitroDuration = 2.4 + stats.nitro * 0.12;
    this.nitroRechargeTime = 9 * stats.nitroRecharge;

    this.x = 0; this.z = 0; this.h = 0; this.vx = 0; this.vz = 0; this.w = 0;
    this.steer = 0; this.delta = 0; this.fwd = 0; this.lat = 0; this.ax = 0;
    this.slipR = 0; this.slipF = 0; this.spin = 0; this.drifting = false;
    this.nitro = { level: 1, state: 'ready', t: 0 };
    this.idx = 0; this.progress = 0; this.finished = false; this.finishTime = 0;
    this.input = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };
    this.wallHit = 0;
    this.gripMul = 1;
    this.tc = !isPlayer; // у ботов «антипробуксовка»
    this._lightPool = null;
  }

  place(track, idx, lat) {
    const p = track.pointAt(idx, lat);
    const t = track.tang[track.wrap(idx)];
    this.x = p.x; this.z = p.z; this.h = Math.atan2(t.x, t.z);
    this.vx = this.vz = 0; this.fwd = 0; this.w = 0;
    this.idx = track.wrap(idx);
  }

  setLights(on, nightLevel) {
    for (const m of this.obj.head) { m.emissive = m.emissive || new THREE.Color(); m.emissive.set(on ? '#fff6dd' : '#000'); m.emissiveIntensity = on ? 4 : 0; }
    for (const m of this.obj.tail) { m.emissive = m.emissive || new THREE.Color(); m.emissive.set(on ? '#ff2010' : '#000'); m.emissiveIntensity = on ? 3 : 0; }
    if (on && !this._lightPool) {
      const mat = new THREE.MeshBasicMaterial({ map: lightPoolTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: nightLevel });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 16).rotateX(-Math.PI / 2), mat);
      m.position.set(0, 0.07, this.length / 2 + 7);
      m.renderOrder = 2;
      this.root.add(m);
      this._lightPool = m;
    }
    if (this._lightPool) { this._lightPool.visible = on; this._lightPool.material.opacity = nightLevel; }
  }

  speedKmh() { return Math.hypot(this.vx, this.vz) / SPEED_SCALE * 3.6; }

  // мировые позиции задних колёс (для дыма и следов)
  rearWheels(out) {
    const fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -fz, rz = fx;
    const z = this.rearZ, s = this.track / 2;
    out[0] = this.x + fx * z + rx * s; out[1] = this.z + fz * z + rz * s;
    out[2] = this.x + fx * z - rx * s; out[3] = this.z + fz * z - rz * s;
    return out;
  }

  update(dt, track, weather) {
    const inp = this.input;
    const wet = 1 - 0.2 * (weather.wet ?? (weather.rain ? 1 : 0));

    // --- нитро ---
    const n = this.nitro;
    let boosting = false;
    if (n.state === 'ready' && inp.nitro) n.state = 'active';
    if (n.state === 'active') {
      if (inp.nitro && n.level > 0) { boosting = true; n.level -= dt / this.nitroDuration; }
      if (!inp.nitro || n.level <= 0) { n.level = Math.max(0, n.level); n.state = 'recharge'; }
    } else if (n.state === 'recharge') {
      n.level += dt / this.nitroRechargeTime;
      if (n.level >= 1) { n.level = 1; n.state = 'ready'; }
    }
    this.boosting = boosting;

    // --- оси машины ---
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const rx = -fz, rz = fx; // вправо
    const u = this.vx * fx + this.vz * fz;       // вперёд
    const vl = this.vx * rx + this.vz * rz;      // вправо
    const spd = Math.abs(u);

    // --- руль: чем быстрее, тем меньше угол ---
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * (this.isPlayer ? 8 : 6));
    const dmax = Math.max(0.07, 0.6 / (1 + spd / 13));
    this.delta = this.steer * dmax;

    // --- продольные силы ---
    const m = this.mass;
    const vmax = this.vmax * (boosting ? 1.2 : 1);
    let drive = 0, brakeF = 0, reverse = 0;
    if (inp.throttle > 0) {
      if (u < -0.5) brakeF = this.brakeDecel * m;
      else {
        const ratio = Math.max(0, u) / vmax;
        drive = m * this.accel * inp.throttle * Math.max(0, 1 - ratio * ratio);
        if (u > vmax) drive = -(u - vmax) * 0.8 * m;
      }
    }
    if (inp.brake > 0) {
      if (u > 0.5) brakeF = this.brakeDecel * inp.brake * m * wet;
      else if (u > -9) reverse = -this.accel * 0.55 * m;
    }
    if (boosting) drive += m * this.accel * this.nitroPower * Math.max(0, 1 - Math.max(0, u) / (vmax * 1.05));
    const rolling = (!inp.throttle && !inp.brake) ? (u * 0.12 + Math.sign(u) * 0.6) * m : Math.sign(u) * 0.25 * m;

    // --- нагрузка на оси (перенос веса при разгоне и торможении) ---
    const L = this.a + this.b, hcg = 0.5;
    const Nf = Math.max(0.2 * m * G, m * G * this.b / L - m * this.ax * hcg / L);
    const Nr = Math.max(0.2 * m * G, m * G * this.a / L + m * this.ax * hcg / L);
    const mu = this.mu * wet * this.gripMul;

    // задний привод; тормоза 65/35
    let FxR = drive + reverse - brakeF * 0.35 * Math.sign(u || 1);
    const FxF = -brakeF * 0.65 * Math.sign(u || 1);
    if (inp.handbrake) FxR -= Math.sign(u) * Math.min(spd * m * 4, 0.5 * mu * Nr);
    const capR0 = mu * Nr;
    if (this.tc && Math.abs(this.slipR) > 0.06 && drive > 0) FxR *= 0.35;
    FxR = THREE.MathUtils.clamp(FxR, -capR0 * 0.95, capR0 * 0.9);

    // --- боковые силы шин ---
    const uu = Math.max(Math.abs(u), 1.5);
    const alphaF = Math.atan2(vl - this.a * this.w, uu) - this.delta * Math.sign(u || 1);
    const alphaR = Math.atan2(vl + this.b * this.w, uu);
    this.slipF = alphaF; this.slipR = alphaR;
    const ap = 0.12;
    // «круг трения»: чем сильнее газ или тормоз, тем меньше боковое сцепление
    const kr = Math.min(1, Math.abs(FxR) / capR0);
    const coupling = FxR > 0 ? 0.5 : 0.2; // газ «срывает» зад сильнее, чем тормоз
    let capR = capR0 * 1.12 * Math.max(0.2, 1 - coupling * kr * kr);
    if (inp.handbrake) capR *= 0.3;
    const capF = mu * Nf * Math.max(0.3, 1 - 0.4 * (Math.abs(FxF) / (mu * Nf)) ** 2);
    const FyF = -capF * tireCurve(alphaF / ap);
    const FyR = -capR * tireCurve(alphaR / ap);

    // --- ускорения ---
    const cd = Math.cos(this.delta), sd = Math.sin(this.delta);
    const Fx = FxR + FxF * cd - FyF * sd - rolling;
    const Fy = FyF * cd + FxF * sd + FyR;
    const axl = Fx / m, ayl = Fy / m;
    const I = m * this.inertiaK;
    const wdot = (-this.a * (FyF * cd + FxF * sd) + this.b * FyR) / I;
    this.ax += (axl - this.ax) * Math.min(1, dt * 8);

    this.vx += (fx * axl + rx * ayl) * dt;
    this.vz += (fz * axl + rz * ayl) * dt;
    this.w += wdot * dt;

    // на малой скорости и задним ходом — простая «кинематика», без заносов
    const k = u < -0.5 ? 1 : (spd < 5 ? (5 - spd) / 5 : 0);
    if (k > 0) {
      const wk = -u * Math.tan(this.delta) / L;
      this.w += (wk - this.w) * k;
      const nu = this.vx * fx + this.vz * fz, nvl = this.vx * rx + this.vz * rz;
      const damp = nvl * (1 - Math.exp(-12 * k * dt));
      this.vx -= rx * damp; this.vz -= rz * damp;
      if (!inp.throttle && !inp.brake && Math.abs(nu) < 0.4) { this.vx = this.vz = 0; this.w = 0; }
    }
    this.w *= Math.exp(-1.4 * dt);
    // у ботов «система стабилизации»: гасит занос, чтобы они реже улетали в стенку
    if (!this.isPlayer && Math.abs(this.slipR) > 0.07 && spd > 8) this.w *= Math.exp(-4 * Math.min(1, (Math.abs(this.slipR) - 0.07) * 8) * dt);
    this.h += this.w * dt;
    this.x += this.vx * dt; this.z += this.vz * dt;

    const nfx = Math.sin(this.h), nfz = Math.cos(this.h);
    this.fwd = this.vx * nfx + this.vz * nfz;
    this.lat = this.vx * -nfz + this.vz * nfx;
    this.drifting = spd > 10 && Math.abs(alphaR) > 0.16;
    this.spin = (drive > capR0 * 0.75 && spd < 12) ? 1 : 0;

    // --- трасса и бортики ---
    const prevIdx = this.idx;
    this.idx = track.nearestLocal(this.x, this.z, this.idx);
    let d = this.idx - prevIdx;
    if (d > track.n / 2) d -= track.n; else if (d < -track.n / 2) d += track.n;
    this.progress += d;
    const latPos = track.lateral(this.x, this.z, this.idx);
    this.trackLat = latPos;
    const limit = track.wallHalf - this.width * 0.5;
    this.wallHit = 0;
    if (Math.abs(latPos) > limit) {
      const s = Math.sign(latPos), nm = track.normals[this.idx];
      const pen = Math.abs(latPos) - limit;
      this.x -= nm.x * s * pen; this.z -= nm.z * s * pen;
      const vn = (this.vx * nm.x + this.vz * nm.z) * s;
      if (vn > 0) {
        this.vx -= nm.x * s * vn * 1.3; this.vz -= nm.z * s * vn * 1.3;
        this.vx *= 0.985; this.vz *= 0.985;
        this.wallHit = vn;
        this.w *= 0.5;
        const t = track.tang[this.idx];
        const along = Math.atan2(t.x, t.z);
        let dh = along - this.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
        if (Math.abs(dh) < Math.PI / 2) this.h += dh * Math.min(1, vn * 0.02);
      }
    }
  }

  updateVisual(dt) {
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.h;
    // крен от бокового ускорения и клевок при торможении — «подвеска»
    const latAcc = this.fwd * this.w;
    const roll = THREE.MathUtils.clamp(latAcc * 0.0045, -0.07, 0.07);
    this.tilt.rotation.z += (roll - this.tilt.rotation.z) * Math.min(1, dt * 6);
    const pitch = THREE.MathUtils.clamp(-this.ax * 0.0035, -0.05, 0.05);
    this.tilt.rotation.x += (pitch - this.tilt.rotation.x) * Math.min(1, dt * 6);
    for (const w of this.obj.wheels) {
      w.spin.rotation.x += (this.fwd + (this.spin && !w.front ? 25 : 0)) * dt / w.radius;
      if (w.front) w.pivot.rotation.y = -this.delta;
    }
    for (const f of this.flames) { f.visible = !!this.boosting; if (f.visible) f.scale.set(1, 0.8 + Math.random() * 0.6, 1); }
  }
}
