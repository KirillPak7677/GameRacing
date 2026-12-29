// Одна гонка: трасса, машины, боты, погода, камера, круги и места
import { randomPlateAnyCountry } from './plates.js';
import * as THREE from 'three';
import { Track, rng } from './track.js';
import { Car } from './car.js';
import { BotBrain } from './ai.js';
import { loadCarProto, loadTexture } from './assets.js';
import { Particles, SkidMarks } from './effects.js';
import { effectiveStats, UPGRADE_KEYS } from './save.js';

const BOT_NAMES = ['Макс', 'Лена', 'Артём', 'Ника', 'Гоша', 'Вера', 'Тимур', 'Соня', 'Олег', 'Даша', 'Рустам', 'Ира',
  'Пётр', 'Алиса', 'Егор', 'Майя', 'Саня', 'Кира', 'Влад', 'Зоя', 'Марат', 'Ульяна', 'Денис', 'Ева', 'Костя', 'Лиза',
  'Фёдор', 'Таня', 'Яша', 'Нина', 'Борис'];
export const CAMERA_MODES = ['first', 'close', 'third'];
export const CAMERA_NAMES = { first: 'От первого лица', close: 'Близкая', third: 'От третьего лица' };

export function rewardFor(trackDef, laps, bots, place) {
  const total = bots + 1;
  const base = trackDef.reward * 1.5 * laps * (1 + (bots - 5) / 25 * 0.6);
  let f;
  if (place === 1) f = 1; else if (place === 2) f = 0.7; else if (place === 3) f = 0.5;
  else f = Math.max(0.08, 0.4 * (1 - (place - 4) / Math.max(1, total - 3)));
  return Math.round(base * f / 10) * 10;
}

export function fmtLap(t) {
  if (t == null) return '—';
  const m = Math.floor(t / 60), sec = (t % 60).toFixed(2).padStart(5, '0');
  return `${m}:${sec}`;
}

export class Race {
  constructor(engine, opts) {
    this.engine = engine; this.opts = opts; // {data, save, trackDef, bots, laps, ui, audio}
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
    this.cars = []; this.brains = [];
    this.time = 0; this.raceTime = 0; this.state = 'loading';
    const s = opts.save.s.settings;
    this.camMode = CAMERA_MODES.includes(s.camera) ? s.camera : 'third';
    const recs = opts.save.s.records || {};
    this.bestLap = recs[opts.trackDef.id] ? recs[opts.trackDef.id].lap : null;
    this.rand = rng((Date.now() & 0xffff) + 7);
    // погода и время суток: случайно на старте, потом сами меняются во время гонки
    this.weather = { night: Math.random() < 0.2, rain: Math.random() < 0.15 };
    if (opts.forceWeather) Object.assign(this.weather, opts.forceWeather);
    if (window.__forceW) Object.assign(this.weather, { night: /night/.test(window.__forceW), rain: /rain/.test(window.__forceW) });
    // плавные значения: nightK 0 = день, 1 = ночь; rainK 0 = сухо, 1 = ливень
    this.wx = { nightK: this.weather.night ? 1 : 0, rainK: this.weather.rain ? 1 : 0, tNight: this.weather.night ? 1 : 0, tRain: this.weather.rain ? 1 : 0,
      next: window.__wxNext ?? (35 + Math.random() * 45) };
    this.weather.wet = this.wx.rainK;
  }

  async init(onProgress) {
    const { data, save, trackDef } = this.opts;
    const loc = data.locations[trackDef.location] || Object.values(data.locations)[0];
    this.loc = loc;
    const quality = save.s.settings.quality;
    this.track = new Track(trackDef, loc);
    await this.track.build(quality, data);
    this.scene.add(this.track.group);
    onProgress && onProgress(0.3);
    await this._environment(quality);

    // --- машина игрока ---
    const pid = save.s.selectedCar;
    const pcfg = data.cars.find(c => c.id === pid) || data.cars[0];
    const pst = save.carState(pcfg.id);
    // --- боты ---
    const botCount = this.opts.bots;
    const playerTier = data.cars.indexOf(pcfg);
    const trackTier = data.tracks.indexOf(trackDef);
    const botCfgs = [];
    for (let i = 0; i < botCount; i++) {
      const center = Math.max(playerTier, Math.round(trackTier * 1.2));
      const lo = Math.max(0, center - 3), hi = Math.min(data.cars.length - 1, center + 2);
      botCfgs.push(data.cars[lo + Math.floor(this.rand() * (hi - lo + 1))]);
    }
    const uniq = [...new Set([pcfg, ...botCfgs])];
    const protos = new Map();
    let done = 0;
    await Promise.all(uniq.map(async c => { protos.set(c.id, await loadCarProto(c)); done++; onProgress && onProgress(0.3 + 0.6 * done / uniq.length); }));

    const player = new Car({ cfg: pcfg, stats: effectiveStats(pcfg, pst.upgrades), proto: protos.get(pcfg.id), color: pst.color, isPlayer: true, name: 'Вы', plate: pst.plate });
    this.player = player;
    const names = BOT_NAMES.slice().sort(() => this.rand() - 0.5);
    const paints = data.paints.colors;
    const bots = botCfgs.map((cfg, i) => {
      const up = {};
      const lvl = Math.min(5, 1 + trackTier * 0.5 + this.rand() * 3);
      for (const k of UPGRADE_KEYS) up[k] = Math.max(0, Math.min(5, Math.round(lvl + (this.rand() - 0.5) * 2)));
      const color = this.rand() < 0.4 ? cfg.color : paints[Math.floor(this.rand() * paints.length)].hex;
      // боты быстрее обычного игрока: мощнее мотор и лучше держат дорогу
      const st = { ...effectiveStats(cfg, up) };
      st.topSpeed *= 1.07; st.accel *= 1.12; st.handling = Math.min(11, st.handling + 0.6);
      const car = new Car({ cfg, stats: st, proto: protos.get(cfg.id), color, name: names[i % names.length], plate: randomPlateAnyCountry() });
      car.upgradeLevel = Object.values(up).reduce((a, b) => a + b, 0);
      return car;
    });

    // --- стартовая решётка: 2 в ряд, игрок в середине ---
    const all = bots.slice();
    const pSlot = Math.min(all.length, Math.floor((all.length + 1) * 0.55));
    all.splice(pSlot, 0, player);
    const hw = this.track.halfWidth;
    all.forEach((car, k) => {
      const row = Math.floor(k / 2), col = k % 2;
      const back = 3 + row * 4.5; // в точках (по 2 м)
      const lat = (col === 0 ? 1 : -1) * hw * 0.4 + (row % 2 ? 0.6 : -0.6) * (col === 0 ? 1 : -1);
      car.place(this.track, this.track.n - back, lat);
      car.progress = -back;
      car.gridPos = k + 1;
      this.scene.add(car.root);
      this.cars.push(car);
    });
    for (const b of bots) this.brains.push(new BotBrain(b, this.track, this.rand));

    this.headlight = new THREE.SpotLight('#fff4dd', 0, 90, 0.5, 0.5, 1.2);
    this.headlight.position.set(0, 1, 1.5);
    this.headlight.target.position.set(0, 0, 25);
    player.root.add(this.headlight, this.headlight.target);
    this._carLights = null;
    this._applyWeather(true);
    this.minimap = this._minimapBase();
    // эффекты
    this.smoke = new Particles(quality === 'low' ? 400 : 1200, { color: '#d8d8d8', size: 1 });
    this.sparks = new Particles(300, { color: '#ffb040', additive: true, size: 0.25 });
    this.skids = new SkidMarks(quality === 'low' ? 1500 : 5000);
    this.scene.add(this.smoke.points, this.sparks.points, this.skids.mesh);
    this.drift = { score: 0, chain: 0, t: 0, total: 0 };
    this._rw = [0, 0, 0, 0];
    this.state = 'countdown';
    this.countdown = 3.999;
    onProgress && onProgress(1);
  }

  async _environment(quality) {
    const loc = this.loc, scene = this.scene;
    this.quality = quality;
    // небо: 4 панорамы (день, ночь, дождь днём, дождь ночью) смешиваются плавно
    const skies = loc.sky || {};
    const files = [skies.day, skies.night, skies.rain || skies.day, skies.rainNight || skies.night];
    const texs = await Promise.all(files.map(async f => {
      if (!f || !f.file) return null;
      const t = loadTexture(f.file, { srgb: true });
      if (!(await t.ready)) return null;
      t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; // без шва на небе
      return t;
    }));
    const fallback = new THREE.DataTexture(new Uint8Array([90, 110, 140, 255]), 1, 1); fallback.needsUpdate = true;
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: {
        tDay: { value: texs[0] || fallback }, tNight: { value: texs[1] || fallback },
        tRain: { value: texs[2] || texs[0] || fallback }, tRainNight: { value: texs[3] || texs[1] || fallback },
        nightK: { value: 0 }, rainK: { value: 0 }, intensity: { value: 1 },
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform sampler2D tDay, tNight, tRain, tRainNight; uniform float nightK, rainK, intensity; varying vec3 vD;
        void main(){ vec3 d = normalize(vD);
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          vec3 day = mix(texture2D(tDay, uv).rgb, texture2D(tRain, uv).rgb, rainK);
          vec3 nig = mix(texture2D(tNight, uv).rgb, texture2D(tRainNight, uv).rgb, rainK);
          gl_FragColor = vec4(mix(day, nig, nightK) * intensity, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 48, 24), this.skyMat);
    this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    scene.add(this.sky);
    // отражения: своя карта окружения для каждой панорамы, берём ближайшую
    this.envMaps = texs.map(t => {
      if (!t) return null;
      t.mapping = THREE.EquirectangularReflectionMapping;
      return this.engine.pmrem.fromEquirectangular(t).texture;
    });
    scene.environment = this.envMaps[0] || this.engine.envMap;
    this.sunDir = new THREE.Vector3(0.5, 0.75, 0.35).normalize();
    if (skies.day && skies.day.sunUV) {
      const [uu, vv] = skies.day.sunUV;
      const el = Math.max(0.35, (0.5 - vv) * Math.PI), az = (uu - 0.5) * Math.PI * 2;
      this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    }
    this.skyDayC = new THREE.Color(loc.skyDay[0]);
    this.hemi = new THREE.HemisphereLight(this.skyDayC.clone(), new THREE.Color(loc.ground), 1.1);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
    sun.position.copy(this.sunDir).multiplyScalar(200);
    if (quality !== 'low') {
      sun.castShadow = true;
      const sz = quality === 'high' ? 2048 : 1024;
      sun.shadow.mapSize.set(sz, sz);
      const S = 70;
      Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 10, far: 500 });
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.05;
    }
    scene.add(sun, sun.target);
    this.sun = sun;

    // фонари: пятна света под ними (видны только ночью)
    const pools = this.track.lampPositions || [];
    if (pools.length) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,220,170,0.8)'); gr.addColorStop(1, 'rgba(255,220,170,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      this.poolMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), this.poolMat, pools.length);
      const d = new THREE.Object3D();
      pools.forEach((p, k) => { d.position.set(p.x, 0.06, p.z); d.updateMatrix(); im.setMatrixAt(k, d.matrix); });
      im.renderOrder = 2;
      this.pools = im;
      scene.add(im);
    }
    // капли дождя (сколько видно — зависит от силы дождя)
    const N = quality === 'low' ? 1500 : 4000;
    this.rainN = N;
    const pos = new Float32Array(N * 6);
    this.rainData = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.rainData[i * 3] = (Math.random() - 0.5) * 80;
      this.rainData[i * 3 + 1] = Math.random() * 30;
      this.rainData[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#cfd8e0', transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false;
    scene.add(this.rain);
  }

  // смена погоды и времени суток прямо во время гонки
  _weatherTick(dt) {
    const wx = this.wx;
    if (this.state === 'racing') {
      wx.next -= dt;
      if (wx.next <= 0) {
        wx.next = 40 + Math.random() * 70;
        const k = Math.random();
        if (k < 0.45) { wx.tRain = wx.tRain ? 0 : (Math.random() < 0.8 ? 1 : 0); }
        else if (k < 0.8) { wx.tNight = wx.tNight ? 0 : 1; }
      }
    }
    const before = [this.weather.night, this.weather.rain];
    const step = (cur, tgt, rate) => cur + Math.max(-rate * dt, Math.min(rate * dt, tgt - cur));
    const n0 = wx.nightK, r0 = wx.rainK;
    wx.nightK = step(wx.nightK, wx.tNight, 1 / 25);   // сумерки ~25 с
    wx.rainK = step(wx.rainK, wx.tRain, 1 / 10);      // дождь начинается ~10 с
    if (wx.nightK !== n0 || wx.rainK !== r0) this._applyWeather(false);
    const ui = this.opts.ui;
    if (ui.weather && this.state === 'racing') {
      if (wx.tRain !== wx._lastTR) { if (wx._lastTR !== undefined) ui.weather(wx.tRain ? 'Начинается дождь' : 'Дождь заканчивается'); wx._lastTR = wx.tRain; }
      if (wx.tNight !== wx._lastTN) { if (wx._lastTN !== undefined) ui.weather(wx.tNight ? 'Наступает ночь' : 'Светает'); wx._lastTN = wx.tNight; }
    }
    return before;
  }

  _applyWeather(first) {
    const n = this.wx.nightK, r = this.wx.rainK, w = this.weather;
    w.night = n > 0.5; w.rain = r > 0.35; w.wet = r;
    const lerp = (a, b, k) => a + (b - a) * k;
    const scene = this.scene;
    // небо
    if (this.skyMat) {
      this.skyMat.uniforms.nightK.value = n; this.skyMat.uniforms.rainK.value = r;
      this.skyMat.uniforms.intensity.value = lerp(lerp(1.0, 0.7, r), 0.12, n);
    }
    // отражения: ближайшая панорама
    if (this.envMaps) {
      const idx = (n > 0.5 ? 1 : 0) + (r > 0.5 ? 2 : 0);
      scene.environment = this.envMaps[idx] || this.envMaps[n > 0.5 ? 1 : 0] || this.envMaps[0] || this.engine.envMap;
    }
    scene.environmentIntensity = lerp(lerp(0.9, 0.6, r), 0.18, n);
    // свет
    if (this.hemi) {
      const grey = new THREE.Color('#7d858c');
      this.hemi.color.copy(this.skyDayC).lerp(grey, r * 0.75).lerp(new THREE.Color('#4a5a80'), n);
      this.hemi.intensity = lerp(lerp(1.1, 0.9, r), 0.45, n);
    }
    if (this.sun) {
      this.sun.color.set('#fff1dc').lerp(new THREE.Color('#8fa6d8'), n);
      this.sun.intensity = lerp(lerp(2.6, 1.0, r), 0.35, n);
    }
    // дорога мокнет, окна и фонари загораются
    this.track.setWet(r);
    this.track.setNight(n);
    if (this.track.lampHeadMat) { this.track.lampHeadMat.emissive.set('#ffd9a0'); this.track.lampHeadMat.emissiveIntensity = 2.5 * n; }
    if (this.poolMat) { this.poolMat.opacity = 0.6 * n; this.pools.visible = n > 0.02; }
    if (this.headlight) this.headlight.intensity = 60 * Math.max(0, (n - 0.2) / 0.8);
    // фары машин
    const lightsOn = n > 0.4 || r > 0.5;
    const key = lightsOn + '|' + (n > 0.5);
    if (key !== this._carLights && this.cars.length) {
      this._carLights = key;
      for (const c of this.cars) c.setLights(lightsOn, n > 0.5 ? 0.55 : 0.18);
    }
    if (this.rain) {
      this.rain.visible = r > 0.01;
      this.rain.geometry.setDrawRange(0, Math.floor(this.rainN * r) * 2);
      this.rain.material.color.set('#cfd8e0').lerp(new THREE.Color('#8899aa'), n);
    }
  }

  _minimapBase() {
    const c = document.createElement('canvas'); c.width = c.height = 200;
    const g = c.getContext('2d');
    const b = this.track.bounds;
    const sx = b.max.x - b.min.x, sz = b.max.z - b.min.z;
    const s = 170 / Math.max(sx, sz);
    const ox = 100 - (b.min.x + sx / 2) * s, oz = 100 - (b.min.z + sz / 2) * s;
    this.mm = { s, ox, oz };
    g.lineWidth = 7; g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineJoin = 'round';
    g.beginPath();
    this.track.pts.forEach((p, i) => { const x = p.x * s + ox, y = p.z * s + oz; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); g.stroke();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.stroke();
    const p0 = this.track.pts[0];
    g.fillStyle = '#fff'; g.fillRect(p0.x * s + ox - 3, p0.z * s + oz - 3, 6, 6);
    return c;
  }

  drawMinimap(ctx) {
    ctx.clearRect(0, 0, 200, 200);
    ctx.drawImage(this.minimap, 0, 0);
    const { s, ox, oz } = this.mm;
    for (const c of this.cars) {
      if (c === this.player) continue;
      ctx.fillStyle = c.color;
      ctx.beginPath(); ctx.arc(c.x * s + ox, c.z * s + oz, 3, 0, Math.PI * 2); ctx.fill();
    }
    const p = this.player;
    ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x * s + ox, p.z * s + oz, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  cycleCamera() {
    const i = CAMERA_MODES.indexOf(this.camMode);
    this.camMode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
    this._camSnap = true;
    return this.camMode;
  }

  standings() {
    return this.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1; if (b.finished) return 1;
      return b.progress - a.progress || (b.fwd - a.fwd);
    });
  }

  _collide() {
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        const dx0 = b.x - a.x, dz0 = b.z - a.z;
        const reach = (a.length + b.length) * 0.5;
        if (dx0 * dx0 + dz0 * dz0 > reach * reach) continue;
        // по два круга на машину (перед и зад)
        let bestPen = 0, nx = 0, nz = 0;
        const ca = circles(a), cb = circles(b);
        for (const p of ca) for (const q of cb) {
          const dx = q[0] - p[0], dz = q[1] - p[1];
          const d = Math.hypot(dx, dz), rr = p[2] + q[2];
          if (d < rr && rr - d > bestPen) { bestPen = rr - d; nx = d > 1e-4 ? dx / d : 1; nz = d > 1e-4 ? dz / d : 0; }
        }
        if (bestPen <= 0) continue;
        const ima = 1 / a.mass, imb = 1 / b.mass, sum = ima + imb;
        a.x -= nx * bestPen * ima / sum; a.z -= nz * bestPen * ima / sum;
        b.x += nx * bestPen * imb / sum; b.z += nz * bestPen * imb / sum;
        const rvx = b.vx - a.vx, rvz = b.vz - a.vz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          const jimp = -(1.35) * vn / sum;
          a.vx -= jimp * ima * nx; a.vz -= jimp * ima * nz;
          b.vx += jimp * imb * nx; b.vz += jimp * imb * nz;
          // лёгкий разворот от удара сбоку
          const twist = (-vn) * 0.004;
          a.w += twist * 6 * Math.sign((nx * Math.cos(a.h) - nz * Math.sin(a.h))) * (imb / sum);
          b.w -= twist * 6 * Math.sign((nx * Math.cos(b.h) - nz * Math.sin(b.h))) * (ima / sum);
          if (-vn > 4) { const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; for (let q = 0; q < 8; q++) this.sparks.emit(mx, 0.6, mz, (Math.random() - 0.5) * 8, 2 + Math.random() * 3, (Math.random() - 0.5) * 8, 0.4 + Math.random() * 0.3, 1, -0.5); }
          if (a.isPlayer || b.isPlayer) this.opts.audio.impact(-vn);
        }
      }
    }
  }

  update(dt) {
    this.time += dt;
    const ui = this.opts.ui;
    if (this.state === 'countdown') {
      const prev = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== prev && now > 0) { ui.countdown(String(now)); this.opts.audio.beep(false); this._lights(4 - now); }
      if (this.countdown <= 0) { this.state = 'racing'; ui.countdown('СТАРТ!'); this.opts.audio.beep(true); this._lights(-1); }
    }
    const started = this.state === 'racing' || this.state === 'finished';
    if (started) this.raceTime += dt;

    // ввод игрока
    const k = this.opts.keys, p = this.player;
    if (started && !p.finished) {
      p.input.throttle = k.w ? 1 : 0; p.input.brake = k.s ? 1 : 0;
      p.input.steer = (k.d ? 1 : 0) - (k.a ? 1 : 0); p.input.nitro = !!k.shift; p.input.handbrake = !!k.space;
    } else if (p.finished) {
      p.input.throttle = 0; p.input.brake = 0.4; p.input.steer = 0; p.input.nitro = false; p.input.handbrake = false;
    } else { p.input.throttle = 0; p.input.brake = 1; p.input.steer = 0; p.input.nitro = false; }

    for (const b of this.brains) b.think(dt, this.time, this.cars, this.weather, started);
    // физика маленькими шагами для устойчивости
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let s = 0; s < steps && started; s++) {
      for (const c of this.cars) c.update(h, this.track, this.weather);
      this._collide();
    }
    if (p.wallHit > 2) this.opts.audio.impact(p.wallHit);

    // круги и финиш
    const laps = this.opts.laps, N = this.track.n;
    // время круга игрока и рекорд трассы
    if (started) {
      if (this._lapIdx === undefined) { this._lapIdx = 0; this._lapStart = 0; }
      const li = Math.floor(p.progress / N);
      if (li > this._lapIdx && li <= laps) {
        const lt = this.raceTime - this._lapStart;
        this._lapIdx = li; this._lapStart = this.raceTime; this.lastLap = lt;
        const recs = this.opts.save.s.records || (this.opts.save.s.records = {});
        const id = this.opts.trackDef.id, old = recs[id] && recs[id].lap;
        if (!old || lt < old) {
          recs[id] = { lap: lt, car: p.cfg.name, date: Date.now() };
          this.opts.save.write();
          this.bestLap = lt; this.newRecord = true;
          if (ui.record) ui.record(old ? `Новый рекорд круга: ${fmtLap(lt)}` : `Рекорд круга: ${fmtLap(lt)}`);
        }
      }
    }
    for (const c of this.cars) {
      if (!c.finished && started && c.progress >= laps * N) {
        c.finished = true; c.finishTime = this.raceTime;
      }
      c.updateVisual(dt);
    }
    this._effects(dt);
    if (p.finished && this.state === 'racing') {
      this.state = 'finished'; this.finishWait = 3.5;
      ui.banner('ФИНИШ!');
    }
    if (this.state === 'finished') {
      this.finishWait -= dt;
      if (this.finishWait <= 0) { this.state = 'done'; this._results(); }
    }

    // неправильное направление
    const t = this.track.tang[p.idx];
    const dot = Math.sin(p.h) * t.x + Math.cos(p.h) * t.z;
    this.wrongT = (dot < -0.3 && Math.abs(p.fwd) > 3) ? (this.wrongT || 0) + dt : 0;

    this._weatherTick(dt);
    this._camera(dt);
    this._rain(dt);
    if (this.sun) {
      this.sun.position.set(p.x + this.sunDir.x * 150, this.sunDir.y * 150, p.z + this.sunDir.z * 150);
      this.sun.target.position.set(p.x, 0, p.z);
    }
    this.sky.position.copy(this.camera.position);

    // HUD
    const st = this.standings();
    const place = st.indexOf(p) + 1;
    const lap = Math.max(1, Math.min(laps, Math.floor(p.progress / N) + 1));
    ui.hud({
      place, total: this.cars.length, speed: p.speedKmh(), lap, laps,
      nitro: p.nitro.level, nitroState: p.nitro.state, time: this.raceTime,
      wrong: this.wrongT > 1.2, camera: this.camMode, drift: this.drift,
      lapTime: started && !p.finished ? this.raceTime - (this._lapStart || 0) : null, bestLap: this.bestLap,
    });
    this.opts.audio.engineUpdate(Math.abs(p.fwd) / p.vmax, p.input.throttle > 0, p.boosting, this.weather.rain);
  }

  _lights(k) {
    const L = this.track.startLights; if (!L) return;
    L.forEach((m, i) => {
      const on = k < 0 ? false : i < Math.round(k / 3 * L.length + 0.4);
      m.emissive.set(k < 0 ? '#000' : on ? '#ff1a10' : '#000'); m.emissiveIntensity = on ? 4 : 0;
      if (k < 0) { m.color.set('#0a3'); m.emissive.set('#20ff40'); m.emissiveIntensity = 3; }
    });
  }

  _effects(dt) {
    const cam = this.camera.position, rw = this._rw, p = this.player;
    for (const c of this.cars) {
      const near = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2 < 160 * 160;
      const slide = Math.abs(c.slipR);
      const smoking = (c.drifting || c.spin || (c.input.handbrake && Math.abs(c.fwd) > 6)) && !this.weather.rain;
      const marking = slide > 0.12 && Math.abs(c.fwd) > 6 || c.spin || (c.input.handbrake && Math.abs(c.fwd) > 4) || (c.input.brake && c.fwd > 25);
      c.rearWheels(rw);
      for (let wI = 0; wI < 2; wI++) {
        const key = c.name + wI;
        if (marking) this.skids.add(key, rw[wI * 2], rw[wI * 2 + 1], 0.13, Math.min(0.7, 0.25 + slide));
        else this.skids.cut(key);
        if (smoking && near && Math.random() < 0.7) {
          const s = Math.min(1, slide * 2 + c.spin * 0.6);
          this.smoke.emit(rw[wI * 2], 0.3, rw[wI * 2 + 1], c.vx * 0.25 + (Math.random() - 0.5) * 1.5, 0.6 + Math.random() * 0.8, c.vz * 0.25 + (Math.random() - 0.5) * 1.5, 1.2 + Math.random() * 1.2, 1.2 + s, 2.2);
        }
        // брызги из-под колёс в дождь
        if (this.weather.rain && near && Math.abs(c.fwd) > 15 && Math.random() < 0.25) {
          this.smoke.emit(rw[wI * 2], 0.2, rw[wI * 2 + 1], c.vx * 0.3 + (Math.random() - 0.5) * 2, 0.5, c.vz * 0.3 + (Math.random() - 0.5) * 2, 0.35, 0.35, 0.8);
        }
      }
      if (c.wallHit > 4 && near) {
        for (let q = 0; q < 6; q++) this.sparks.emit(c.x, 0.5, c.z, (Math.random() - 0.5) * 6 + c.vx * 0.3, 1 + Math.random() * 3, (Math.random() - 0.5) * 6 + c.vz * 0.3, 0.3 + Math.random() * 0.3, 1, -0.3);
      }
    }
    this.smoke.update(dt, -0.3, 1.2);
    this.sparks.update(dt, 9, 0.5);
    this.track.update(dt);
    // очки за дрифт игрока
    const d = this.drift;
    if (p.drifting && Math.abs(p.fwd) > 12 && this.state === 'racing') {
      d.chain += dt * Math.abs(p.fwd) * Math.min(2, Math.abs(p.slipR) * 4) * 2;
      d.t = 1.2;
    } else if (d.t > 0) {
      d.t -= dt;
      if (d.t <= 0) { if (d.chain > 30) d.total += Math.round(d.chain); d.chain = 0; }
    }
    if (p.wallHit > 3 && d.chain > 0) { d.chain = 0; d.t = 0; }
  }

  _camera(dt) {
    const p = this.player, cam = this.camera;
    // камера смотрит между носом машины и направлением движения — видно занос
    const sp = Math.hypot(p.vx, p.vz);
    let ch = p.h;
    if (sp > 5 && p.fwd > 0 && this.camMode !== 'first') {
      const vh = Math.atan2(p.vx, p.vz);
      let dh = vh - p.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      ch = p.h + dh * 0.55;
    }
    this._camH = this._camH === undefined || this._camSnap || this.camMode === 'first' ? ch : this._camH + (((ch - this._camH + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 6);
    const fx = Math.sin(this._camH), fz = Math.cos(this._camH);
    const desired = new THREE.Vector3(), look = new THREE.Vector3();
    let fov = 60;
    const spd = Math.abs(p.fwd);
    const sk = Math.min(1, spd / 70);   // 0..1 при 0..250 км/ч
    if (this.camMode === 'third') {
      // при разгоне камера чуть отстаёт и опускается — так чувствуется скорость
      const dist = 6.6 + sk * 1.4, hgt = 2.5 - sk * 0.35;
      desired.set(p.x - fx * dist, hgt, p.z - fz * dist);
      look.set(p.x + fx * 5, 1.0, p.z + fz * 5);
    } else if (this.camMode === 'close') {
      desired.set(p.x - fx * (4.6 + sk * 0.8), 1.6, p.z - fz * (4.6 + sk * 0.8));
      look.set(p.x + fx * 8, 0.9, p.z + fz * 8);
    } else {
      // камера над капотом, перед лобовым стеклом
      const fwdOff = p.length * 0.2;
      desired.set(p.x + fx * fwdOff, 1.15, p.z + fz * fwdOff);
      look.set(desired.x + fx * 20, 0.85, desired.z + fz * 20);
      fov = 66;
    }
    fov += sk * 24 + (p.boosting ? 10 : 0);
    if (this.camMode === 'first' || this._camSnap || !this._camInit) {
      cam.position.copy(desired);
      this._camInit = true; this._camSnap = false;
    } else {
      const k = 1 - Math.exp(-dt * 8);
      cam.position.lerp(desired, k);
    }
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
    cam.lookAt(look);
    // дрожание камеры на большой скорости и на нитро
    const shake = (sk > 0.5 ? (sk - 0.5) * 0.05 : 0) + (p.boosting ? 0.05 : 0);
    if (shake > 0) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; }
    this._speedLines(dt, sk);
  }

  // полосы ветра вокруг камеры на большой скорости
  _speedLines(dt, sk) {
    const p = this.player, cam = this.camera.position;
    if (!this.lines) {
      const N = 140;
      this.lineData = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) this._resetLine(i, true);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      this.lines.frustumCulled = false;
      this.scene.add(this.lines);
    }
    const vis = Math.max(0, (sk - 0.45) / 0.55) + (p.boosting ? 0.4 : 0);
    this.lines.material.opacity = Math.min(0.5, vis * 0.4);
    this.lines.visible = vis > 0.01;
    if (!this.lines.visible) return;
    const h = this._camH ?? p.h, fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
    const d = this.lineData, pos = this.lines.geometry.attributes.position.array, N = d.length / 3;
    const spd = Math.abs(p.fwd), len = 1 + spd * 0.06;
    for (let i = 0; i < N; i++) {
      d[i * 3 + 2] -= spd * 1.4 * dt;           // вдоль направления: летят назад
      if (d[i * 3 + 2] < -6) this._resetLine(i, false);
      const side = d[i * 3], up = d[i * 3 + 1], along = d[i * 3 + 2];
      const x = cam.x + rx * side + fx * along, z = cam.z + rz * side + fz * along, y = cam.y + up;
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x - fx * len; pos[i * 6 + 4] = y; pos[i * 6 + 5] = z - fz * len;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
  _resetLine(i, init) {
    const d = this.lineData, a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 5;
    d[i * 3] = Math.cos(a) * r; d[i * 3 + 1] = Math.sin(a) * r * 0.5 + 0.5;
    d[i * 3 + 2] = init ? Math.random() * 40 : 25 + Math.random() * 15;
  }

  _rain(dt) {
    if (!this.rain || !this.rain.visible) return;
    const pos = this.rain.geometry.attributes.position.array, d = this.rainData;
    const cp = this.camera.position, p = this.player;
    const N = d.length / 3;
    const fall = 28 * dt;
    // капли сносит назад относительно машины
    const wx = -p.vx * 0.04, wz = -p.vz * 0.04;
    for (let i = 0; i < N; i++) {
      d[i * 3 + 1] -= fall;
      if (d[i * 3 + 1] < -2) { d[i * 3 + 1] += 30; d[i * 3] = (Math.random() - 0.5) * 80; d[i * 3 + 2] = (Math.random() - 0.5) * 80; }
      const x = cp.x + d[i * 3], y = cp.y - 6 + d[i * 3 + 1], z = cp.z + d[i * 3 + 2];
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x + wx; pos[i * 6 + 4] = y + 0.7; pos[i * 6 + 5] = z + wz;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  _results() {
    const st = this.standings();
    const { trackDef, laps, bots } = this.opts;
    const N = this.track.n;
    const rows = st.map((c, i) => ({
      place: i + 1, name: c.name, car: c.cfg.name, isPlayer: c.isPlayer,
      time: c.finished ? c.finishTime : null,
      progress: Math.min(1, Math.max(0, c.progress / (laps * N))),
    }));
    const place = st.indexOf(this.player) + 1;
    const money = rewardFor(trackDef, laps, bots, place);
    const d = this.drift; if (d.chain > 30) d.total += Math.round(d.chain);
    const driftMoney = Math.round(d.total * 0.5 / 10) * 10;
    this.opts.onFinish({ rows, place, money: money + driftMoney, placeMoney: money, driftMoney, driftPoints: d.total, bestLap: this.bestLap, newRecord: !!this.newRecord });
  }

  dispose() {
    this.opts.audio.engineStop();
    this.scene.traverse(o => {
      if (o.isMesh || o.isInstancedMesh || o.isLineSegments) {
        if (o.geometry && !o.geometry.__shared) o.geometry.dispose();
      }
    });
  }
}

function circles(c) {
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  const off = Math.max(0, c.length / 2 - c.width / 2);
  const r = c.width * 0.5;
  return [[c.x + fx * off, c.z + fz * off, r], [c.x - fx * off, c.z - fz * off, r], [c.x, c.z, r]];
}
