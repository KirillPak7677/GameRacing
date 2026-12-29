// Трасса: линия движения, дорога, бортики, окружение (текстуры Poly Haven, CC0)
import * as THREE from 'three';
import { loadGLTF } from './assets.js';
import { texMat, facadeTextures, waterNormals, texturesReady } from './materials.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const SAMPLE_STEP = 2; // метров между точками линии

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- Линия трассы ----------
function controlPoints(def, ampScale) {
  if (def.points && def.points.length > 3) return def.points.map(p => new THREE.Vector3(p[0], 0, p[1]));
  const r = rng(def.seed);
  const N = 28;
  const harmonics = [];
  for (let k = 2; k <= 6; k++) harmonics.push({ k, a: (r() * 2 - 1) * def.wiggle / Math.sqrt(k - 1), ph: r() * Math.PI * 2 });
  const aspect = 0.7 + r() * 0.5;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const th = i / N * Math.PI * 2;
    let rad = 1;
    for (const h of harmonics) rad += h.a * ampScale * Math.sin(h.k * th + h.ph);
    rad = Math.max(0.35, rad);
    pts.push(new THREE.Vector3(Math.cos(th) * rad * def.size * aspect, 0, Math.sin(th) * rad * def.size));
  }
  return pts;
}

function sampleCurve(ctrl) {
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
  const len = curve.getLength();
  const n = Math.max(60, Math.round(len / SAMPLE_STEP));
  const pts = curve.getSpacedPoints(n).slice(0, n);
  return pts;
}

function analyze(pts, width) {
  const n = pts.length;
  const tang = [], curv = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    tang.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  let minR = Infinity;
  for (let i = 0; i < n; i++) {
    const k = 6;
    const t0 = tang[(i - k + n) % n], t1 = tang[(i + k) % n];
    const ang = Math.atan2(t0.x * t1.z - t0.z * t1.x, t0.x * t1.x + t0.z * t1.z);
    const R = (2 * k * SAMPLE_STEP) / Math.max(1e-4, Math.abs(ang));
    curv.push({ R, sign: Math.sign(ang) });
    minR = Math.min(minR, R);
  }
  // проверка, что разные участки не налезают друг на друга
  const cell = width * 2;
  const grid = new Map();
  const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  pts.forEach((p, i) => { const k = key(p.x, p.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  let minGap = Infinity;
  const skip = Math.ceil(width * 4 / SAMPLE_STEP);
  for (let i = 0; i < n; i += 2) {
    const p = pts[i];
    const cx = Math.floor(p.x / cell), cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const l = grid.get((cx + dx) + ',' + (cz + dz)); if (!l) continue;
      for (const j of l) {
        let d = Math.abs(i - j); d = Math.min(d, n - d);
        if (d < skip) continue;
        minGap = Math.min(minGap, p.distanceTo(pts[j]));
      }
    }
  }
  return { tang, curv, minR, minGap };
}

export function buildCenterline(def) {
  let amp = 1;
  let pts, info;
  for (let iter = 0; iter < 25; iter++) {
    pts = sampleCurve(controlPoints(def, amp));
    info = analyze(pts, def.width);
    if ((info.minR >= 32 && info.minGap > def.width * 2.6) || def.points) break;
    amp *= 0.85;
  }
  // повернуть так, чтобы старт был на длинной прямой: ищем участок с наименьшей кривизной
  const n = pts.length;
  let best = 0, bestScore = -1;
  for (let i = 0; i < n; i += 4) {
    let s = 0;
    for (let k = -40; k <= 20; k++) s += Math.min(400, info.curv[(i + k + n) % n].R);
    if (s > bestScore) { bestScore = s; best = i; }
  }
  pts = pts.slice(best).concat(pts.slice(0, best));
  info = analyze(pts, def.width);
  return { pts, ...info };
}

// ---------- Класс трассы ----------
export class Track {
  constructor(def, location) {
    this.def = def;
    this.loc = location;
    const c = buildCenterline(def);
    this.pts = c.pts; this.tang = c.tang; this.curv = c.curv;
    this.n = this.pts.length;
    this.length = this.n * SAMPLE_STEP;
    this.halfWidth = def.width / 2;
    this.normals = this.tang.map(t => new THREE.Vector3(t.z, 0, -t.x)); // влево от направления
    this.group = new THREE.Group();
    this.maxBots = Math.max(5, Math.min(30, Math.floor(this.length / 160)));
    // примерное время круга — по средней скорости 37 м/с
    this.estLapTime = this.length / 37;
    this.maxLaps = Math.max(1, Math.min(60, Math.floor(20 * 60 / this.estLapTime)));
    // grid для поиска ближайшей точки
    this.cell = 30;
    this.grid = new Map();
    this.pts.forEach((p, i) => {
      const k = this._k(p.x, p.z);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(i);
    });
    const b = new THREE.Box3().setFromPoints(this.pts);
    this.bounds = b;
  }
  _k(x, z) { return Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell); }

  // ближайшая точка к (x,z): глобальный поиск
  nearestGlobal(x, z) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = -1, bd = Infinity;
    for (let r = 0; r < 6 && best < 0; r++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) for (let dz = -r - 1; dz <= r + 1; dz++) {
        const l = this.grid.get((cx + dx) + ',' + (cz + dz)); if (!l) continue;
        for (const i of l) { const p = this.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
      }
    }
    if (best < 0) {
      for (let i = 0; i < this.n; i++) { const p = this.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    return best;
  }
  // ближайшая точка с поиском вокруг прошлого индекса
  nearestLocal(x, z, hint, win = 14) {
    let best = hint, bd = Infinity;
    for (let k = -win; k <= win; k++) {
      const i = (hint + k + this.n) % this.n;
      const p = this.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (bd > (this.halfWidth + 25) ** 2) best = this.nearestGlobal(x, z);
    return best;
  }
  // боковое смещение от центра (+ влево)
  lateral(x, z, i) {
    const p = this.pts[i], nrm = this.normals[i];
    return (x - p.x) * nrm.x + (z - p.z) * nrm.z;
  }
  // точка на трассе: индекс (дробный) и смещение вбок
  pointAt(idx, lat, out = new THREE.Vector3()) {
    const n = this.n;
    const i0 = ((Math.floor(idx) % n) + n) % n, i1 = (i0 + 1) % n, f = idx - Math.floor(idx);
    const a = this.pts[i0], b = this.pts[i1];
    const na = this.normals[i0];
    out.set(a.x + (b.x - a.x) * f + na.x * lat, 0, a.z + (b.z - a.z) * f + na.z * lat);
    return out;
  }
  wrap(i) { return ((Math.round(i) % this.n) + this.n) % this.n; }

  // ---------- Визуал ----------
  async build(quality, data) {
    const g = this.group;
    this.quality = quality;
    this.roadTex = (data && data.roadTex) || 'asphalt_02';
    if (this.def.model) {
      const gl = await loadGLTF(this.def.model);
      if (gl) {
        gl.scene.traverse(o => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
        g.add(gl.scene);
        this.roadMaterial = null;
        this.lampPositions = [];
        this.wallHalf = this.halfWidth + 1.5;
        return;
      }
    }
    this._ground();
    this._road();
    this._barriers();
    this._startLine();
    this._props(quality);
    await texturesReady();
  }

  _ground() {
    const loc = this.loc;
    const size = Math.max(this.bounds.max.x - this.bounds.min.x, this.bounds.max.z - this.bounds.min.z) + 1600;
    const cx = (this.bounds.max.x + this.bounds.min.x) / 2, cz = (this.bounds.max.z + this.bounds.min.z) / 2;
    const seg = 96;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    // крупные пятна цвета, чтобы повтор текстуры не бросался в глаза
    const r = rng(this.def.seed + 5);
    const pos = geo.attributes.position, cols = [];
    const ph = [r() * 6, r() * 6, r() * 6];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const v = 0.82 + 0.1 * Math.sin(x * 0.011 + ph[0]) * Math.cos(z * 0.013 + ph[1]) + 0.08 * Math.sin((x + z) * 0.004 + ph[2]) + r() * 0.04;
      cols.push(v, v, v);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const tile = loc.groundTile || 6;
    const mat = texMat(loc.groundTex, { repeat: size / tile, color: loc.ground || '#fff', vertexColors: true, normalScale: 1.2 });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(cx, -0.05, cz);
    m.receiveShadow = true;
    this.group.add(m);
    this.groundMat = mat;
    this.groundCenter = new THREE.Vector3(cx, 0, cz); this.groundSize = size;
    if (loc.water) {
      const wn = waterNormals();
      const wtex = wn.clone(); wtex.repeat.set(size / 25, size / 25); wtex.needsUpdate = true;
      const wm = new THREE.MeshPhysicalMaterial({ color: loc.water, roughness: 0.06, metalness: 0.0, normalMap: wtex, normalScale: new THREE.Vector2(0.35, 0.35), clearcoat: 1, clearcoatRoughness: 0.05 });
      const w = new THREE.Mesh(new THREE.PlaneGeometry(size * 4, size * 4).rotateX(-Math.PI / 2), wm);
      w.position.set(cx, -0.6, cz);
      this.group.add(w);
      this.water = wtex;
      m.scale.set(0.55, 1, 0.55);
      this.islandScale = 0.55;
    }
  }

  // полоса между боковыми смещениями offA и offB
  _ribbon(offA, offB, y, mat, opts = {}) {
    const n = this.n, step = opts.step || 1;
    const pos = [], nor = [], idx = [], cols = [], uvs = [];
    let count = 0, dist = 0;
    for (let i = 0; i <= n; i += step) {
      const ii = i % n;
      const p = this.pts[ii], nm = this.normals[ii];
      const a = typeof offA === 'function' ? offA(ii) : offA;
      const b = typeof offB === 'function' ? offB(ii) : offB;
      const ya = typeof y === 'function' ? y(ii, 0) : y, yb = typeof y === 'function' ? y(ii, 1) : y;
      pos.push(p.x + nm.x * a, ya, p.z + nm.z * a, p.x + nm.x * b, yb, p.z + nm.z * b);
      const N = opts.normal || [0, 1, 0];
      nor.push(...N, ...N);
      const vlen = opts.vScale || 1;
      uvs.push(0, dist / vlen, opts.uWidth || 1, dist / vlen);
      dist += SAMPLE_STEP * step;
      if (opts.color) { const c = opts.color(ii); cols.push(c.r, c.g, c.b, c.r, c.g, c.b); }
      if (count > 0) {
        const k = count * 2;
        idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
      count++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (opts.color) geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    if (opts.computeNormals) geo.computeVertexNormals();
    if (opts.tangents) geo.computeTangents();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    return m;
  }

  _road() {
    const hw = this.halfWidth;
    // текстура асфальта: 1 повтор на 6 м
    this.roadMaterial = texMat(this.roadTex, { color: this.loc.road || '#fff', normalScale: 1.0, side: THREE.DoubleSide });
    this.roadBaseColor = this.roadMaterial.color.clone();
    const road = this._ribbon(hw + 0.2, -hw - 0.2, 0.02, this.roadMaterial, { uWidth: this.def.width / 6, vScale: 6 });
    this.group.add(road);
    // поребрики в поворотах: красно-белые
    const red = new THREE.Color('#c8231e'), white = new THREE.Color('#eeeeee'), grey = new THREE.Color('#9a9a9a');
    const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    const kc = i => this.curv[i].R < 140 ? ((Math.floor(i / 2) % 2) ? red : white) : grey;
    this.group.add(this._ribbon(hw + 1.3, hw + 0.1, (i, k) => k === 0 ? 0.03 : 0.08, kerbMat, { color: kc, computeNormals: true }));
    this.group.add(this._ribbon(-hw - 0.1, -hw - 1.3, (i, k) => k === 0 ? 0.08 : 0.03, kerbMat, { color: kc, computeNormals: true }));
    // разметка
    this.lineMaterial = new THREE.MeshStandardMaterial({ color: '#e8e8e0', roughness: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    this.group.add(this._ribbon(hw - 0.5, hw - 0.7, 0.03, this.lineMaterial));
    this.group.add(this._ribbon(-hw + 0.7, -hw + 0.5, 0.03, this.lineMaterial));
    const dashes = [];
    for (let i = 0; i < this.n; i += 6) {
      const p = this.pts[i], t = this.tang[i];
      const g = new THREE.PlaneGeometry(0.25, 4).rotateX(-Math.PI / 2);
      g.rotateY(Math.atan2(t.x, t.z));
      g.translate(p.x, 0.03, p.z);
      dashes.push(g);
    }
    const dm = new THREE.Mesh(mergeGeometries(dashes), this.lineMaterial);
    dm.receiveShadow = true;
    this.group.add(dm);
    // обочина из гравия за поребриком
    const shoulder = texMat('dirty_concrete', { color: '#bdb8b0', side: THREE.DoubleSide });
    this.group.add(this._ribbon(hw + 1.6, hw + 1.3, 0.025, shoulder, { uWidth: 0.1, vScale: 3 }));
    this.group.add(this._ribbon(-hw - 1.3, -hw - 1.6, 0.025, shoulder, { uWidth: 0.1, vScale: 3 }));
  }

  _barriers() {
    const hw = this.halfWidth + 1.6, h = 1.05, th = 0.6;
    const mat = texMat(this.loc.barrierTex || 'concrete_wall_008', { color: this.loc.barrier || '#fff', side: THREE.DoubleSide });
    for (const side of [1, -1]) {
      const inner = hw * side, outer = (hw + th) * side;
      const wall = this._ribbon(inner, inner, (i, k) => k === 0 ? 0 : h, mat, { computeNormals: true, uWidth: h / 2, vScale: 2 });
      wall.castShadow = true;
      this.group.add(wall);
      this.group.add(this._ribbon(inner, outer, h, mat, { uWidth: th / 2, vScale: 2 }));
      this.group.add(this._ribbon(outer, outer, (i, k) => k === 0 ? 0 : h, mat, { computeNormals: true, uWidth: h / 2, vScale: 2 }));
      // красно-белая полоса по верху стенки
      const stripeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
      const red = new THREE.Color('#c41e1e'), white = new THREE.Color('#f0f0f0');
      this.group.add(this._ribbon(inner * 1.0005, inner * 1.0005, (i, k) => k === 0 ? h - 0.25 : h - 0.02, stripeMat, { computeNormals: true, color: i => (Math.floor(i / 2) % 2 ? red : white) }));
    }
    this.wallHalf = hw;
    // столбики с отражателями каждые 10 м — по ним хорошо видна скорость
    const postGeo = new THREE.BoxGeometry(0.12, 0.9, 0.12).translate(0, 0.45, 0);
    const reflGeo = new THREE.BoxGeometry(0.13, 0.14, 0.13).translate(0, 0.78, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: '#eeeeee', roughness: 0.6 });
    this.reflMat = new THREE.MeshStandardMaterial({ color: '#ff9a20', emissive: '#ff7a00', emissiveIntensity: 0.6, roughness: 0.3 });
    const idx = [];
    for (let i = 0; i < this.n; i += 5) idx.push(i);
    const posts = new THREE.InstancedMesh(postGeo, postMat, idx.length * 2);
    const refl = new THREE.InstancedMesh(reflGeo, this.reflMat, idx.length * 2);
    const d = new THREE.Object3D(); let k = 0;
    for (const i of idx) for (const side of [1, -1]) {
      const p = this.pts[i], nm = this.normals[i], lat = (hw - 0.35) * side;
      d.position.set(p.x + nm.x * lat, 0, p.z + nm.z * lat); d.updateMatrix();
      posts.setMatrixAt(k, d.matrix); refl.setMatrixAt(k, d.matrix); k++;
    }
    posts.castShadow = true;
    this.group.add(posts, refl);
  }

  _startLine() {
    const p = this.pts[0], t = this.tang[0], nm = this.normals[0];
    const cols = 16, rows = 2, w = this.def.width / cols;
    const white = new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 });
    const black = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 });
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w).rotateX(-Math.PI / 2), (r + c) % 2 ? black : white);
      const lat = -this.halfWidth + w * (c + 0.5);
      m.position.set(p.x + nm.x * lat + t.x * (r - 0.5) * w, 0.035, p.z + nm.z * lat + t.z * (r - 0.5) * w);
      m.rotation.y = Math.atan2(t.x, t.z);
      m.receiveShadow = true;
      this.group.add(m);
    }
    const poleMat = new THREE.MeshStandardMaterial({ color: '#30343a', metalness: 0.7, roughness: 0.35 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: '#c41e2a', roughness: 0.45, emissive: '#200000' });
    const ang = Math.atan2(t.x, t.z);
    for (const s of [1, -1]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.5, 0.7), poleMat);
      const lat = s * (this.halfWidth + 3.2);
      pole.position.set(p.x + nm.x * lat, 4.25, p.z + nm.z * lat);
      pole.castShadow = true;
      this.group.add(pole);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(this.def.width + 7, 1.8, 0.6), bannerMat);
    beam.position.set(p.x, 7.8, p.z);
    beam.rotation.y = ang;
    beam.castShadow = true;
    this.group.add(beam);
    // стартовые огни
    this.startLights = [];
    for (let k = 0; k < 5; k++) {
      const lm = new THREE.MeshStandardMaterial({ color: '#220000', emissive: '#000000' });
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), lm);
      const lat = (k - 2) * 1.1;
      l.position.set(p.x + nm.x * lat - t.x * 0.35, 7.8, p.z + nm.z * lat - t.z * 0.35);
      this.group.add(l);
      this.startLights.push(lm);
    }
  }

  // ---------- окружение ----------
  _props(quality) {
    const density = quality === 'low' ? 0.45 : quality === 'medium' ? 0.75 : 1;
    const r = rng(this.def.seed * 7 + 3);
    const loc = this.loc;
    const minDist = this.halfWidth + 10;
    const span = this.groundSize * (this.islandScale || 1) * 0.5;
    const cx = this.groundCenter.x, cz = this.groundCenter.z;
    const free = (x, z, rad) => {
      const i = this.nearestGlobal(x, z);
      const p = this.pts[i];
      return Math.hypot(p.x - x, p.z - z) > minDist + rad;
    };
    const place = (count, rad, near = 1) => {
      const out = [];
      let tries = 0;
      while (out.length < count && tries < count * 12) {
        tries++;
        let x, z;
        if (r() < 0.6 * near) {
          const i = Math.floor(r() * this.n), p = this.pts[i], nm = this.normals[i];
          const d = (minDist + rad + r() * 90 * (1.5 - near * 0.5)) * (r() < 0.5 ? 1 : -1);
          x = p.x + nm.x * d; z = p.z + nm.z * d;
        } else {
          x = cx + (r() * 2 - 1) * span * 0.9; z = cz + (r() * 2 - 1) * span * 0.9;
        }
        if (free(x, z, rad)) out.push([x, z]);
      }
      return out;
    };
    const dummy = new THREE.Object3D();
    const addInstanced = (geo, mat, list, setup, shadow = true) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, k) => {
        dummy.position.set(p[0], 0, p[1]); dummy.rotation.set(0, r() * Math.PI * 2, 0); dummy.scale.set(1, 1, 1);
        const col = setup(dummy, k);
        dummy.updateMatrix();
        im.setMatrixAt(k, dummy.matrix);
        if (col) im.setColorAt(k, col);
      });
      im.castShadow = shadow; im.receiveShadow = true;
      this.group.add(im);
      return im;
    };
    const C = h => new THREE.Color(h);
    const pick = arr => arr[Math.floor(r() * arr.length)];
    // шумно смещённые вершины — чтобы камни и горы были неровными
    const lumpy = (geo, amt, seed) => {
      const rr = rng(seed); const p = geo.attributes.position; const map = new Map();
      for (let i = 0; i < p.count; i++) {
        const key = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
        if (!map.has(key)) map.set(key, 1 + (rr() - 0.5) * amt);
        const f = map.get(key);
        p.setXYZ(i, p.getX(i) * f, p.getY(i) * (p.getY(i) > 0.01 ? f : 1), p.getZ(i) * f);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const foliage = (tint) => texMat('leafy_grass', { color: tint || '#7fa060', normalScale: 1.5 });
    this.windowMats = [];
    for (const pr of loc.props) {
      const cnt = Math.round(pr.count * density);
      switch (pr.type) {
        case 'building': {
          // несколько вариантов зданий; окна — текстура, нарисованная кодом
          const variants = 6;
          const all = place(cnt, 16, 0.8);
          for (let v = 0; v < variants; v++) {
            const list = all.filter((_, k) => k % variants === v);
            if (!list.length) continue;
            const w = 12 + r() * 16, d = 12 + r() * 16;
            const h = pr.h[0] + r() ** 1.5 * (pr.h[1] - pr.h[0]);
            const floors = Math.max(2, Math.round(h / 3.4)), cols = Math.max(2, Math.round(w / 3.2));
            const tex = facadeTextures(this.def.seed * 10 + v, pick(pr.colors), 16, 8);
            tex.map.repeat.set(cols / 8, floors / 16); tex.emissiveMap.repeat.copy(tex.map.repeat);
            const mat = new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.emissiveMap, emissive: '#000000', roughness: 0.55, metalness: 0.15 });
            const roof = new THREE.MeshStandardMaterial({ color: '#555a60', roughness: 0.9 });
            this.windowMats.push(mat);
            const geo = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
            addInstanced(geo, [mat, mat, roof, roof, mat, mat], list, () => {});
          }
          break;
        }
        case 'tree': {
          const list = place(cnt, 3, 0.7);
          const sc = list.map(() => 0.8 + r() * 0.6);
          addInstanced(new THREE.CylinderGeometry(0.22, 0.35, 3.2, 7).translate(0, 1.6, 0), texMat('bark_brown_02', { repeat: 1 }), list, (d, k) => { d.scale.setScalar(sc[k]); });
          const crown = mergeGeometries([
            lumpy(new THREE.IcosahedronGeometry(2.3, 1), 0.35, 3).translate(0, 4.6, 0),
            lumpy(new THREE.IcosahedronGeometry(1.7, 1), 0.35, 4).translate(0.9, 5.6, 0.4),
            lumpy(new THREE.IcosahedronGeometry(1.6, 1), 0.35, 5).translate(-0.8, 5.3, -0.5),
          ].map(g => g.toNonIndexed()));
          addInstanced(crown, foliage('#8ab070'), list, (d, k) => { d.scale.setScalar(sc[k]); return C(pick(['#ffffff', '#d8e8c8', '#c8d8b0'])); });
          break;
        }
        case 'pine': {
          const list = place(cnt, 3, 0.8);
          const sc = list.map(() => 0.8 + r() * 0.9);
          addInstanced(new THREE.CylinderGeometry(0.2, 0.38, 3, 7).translate(0, 1.5, 0), texMat('pine_bark'), list, (d, k) => { d.scale.setScalar(sc[k]); });
          const tiers = mergeGeometries([
            new THREE.ConeGeometry(2.8, 4.5, 9).translate(0, 4.2, 0),
            new THREE.ConeGeometry(2.2, 3.8, 9).translate(0, 6.3, 0),
            new THREE.ConeGeometry(1.5, 3.2, 9).translate(0, 8.2, 0),
          ].map(g => lumpy(g.toNonIndexed(), 0.18, 7)));
          addInstanced(tiers, foliage('#4f7a45'), list, (d, k) => { d.scale.setScalar(sc[k]); return C(pick(['#ffffff', '#c8dcc0', '#a8c0a0'])); });
          break;
        }
        case 'palm': {
          const list = place(cnt, 3, 0.8);
          const sc = list.map(() => 0.8 + r() * 0.6);
          // слегка изогнутый ствол
          const trunk = new THREE.CylinderGeometry(0.18, 0.32, 9, 8, 6).translate(0, 4.5, 0);
          const tp = trunk.attributes.position;
          for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + (tp.getY(i) / 9) ** 2 * 0.9);
          trunk.computeVertexNormals();
          addInstanced(trunk, texMat('palm_tree_bark'), list, (d, k) => { d.scale.setScalar(sc[k]); });
          const leaves = [];
          for (let k = 0; k < 7; k++) {
            const leaf = new THREE.PlaneGeometry(1.1, 4.5, 1, 4).translate(0, 2.25, 0);
            const lp = leaf.attributes.position;
            for (let i = 0; i < lp.count; i++) { const y = lp.getY(i); lp.setZ(i, -((y / 4.5) ** 2) * 1.8); lp.setX(i, lp.getX(i) * (1 - y / 6)); }
            leaf.rotateX(-1.1).rotateY(k / 7 * Math.PI * 2).translate(0.9, 9, 0);
            leaves.push(leaf);
          }
          const lm = foliage('#6c9a4a'); lm.side = THREE.DoubleSide;
          addInstanced(mergeGeometries(leaves), lm, list, (d, k) => { d.scale.setScalar(sc[k]); return C(pick(['#ffffff', '#e0f0c8'])); });
          break;
        }
        case 'cactus': {
          const list = place(cnt, 2, 0.8);
          const parts = [new THREE.CylinderGeometry(0.42, 0.48, 5, 12).translate(0, 2.5, 0), new THREE.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 5, 0)];
          // «руки»
          parts.push(new THREE.CylinderGeometry(0.28, 0.28, 1.4, 10).rotateZ(Math.PI / 2).translate(0.8, 2.4, 0));
          parts.push(new THREE.CylinderGeometry(0.28, 0.3, 2, 10).translate(1.45, 3.2, 0));
          parts.push(new THREE.SphereGeometry(0.28, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(1.45, 4.2, 0));
          parts.push(new THREE.CylinderGeometry(0.25, 0.25, 1.1, 10).rotateZ(Math.PI / 2).translate(-0.7, 3.1, 0));
          parts.push(new THREE.CylinderGeometry(0.25, 0.27, 1.4, 10).translate(-1.2, 3.7, 0));
          parts.push(new THREE.SphereGeometry(0.25, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(-1.2, 4.4, 0));
          const geo = mergeGeometries(parts.map(g => g.toNonIndexed()));
          addInstanced(geo, texMat('leafy_grass', { color: '#5e8a48', flatShading: true }), list, d => { d.scale.setScalar(0.7 + r() * 0.7); });
          break;
        }
        case 'rock': {
          const list = place(cnt, 4, 0.9);
          addInstanced(lumpy(new THREE.DodecahedronGeometry(2, 1), 0.45, 11), texMat('rock_face_03', { normalScale: 1.5 }), list, d => {
            d.scale.set(0.6 + r() * 1.8, 0.4 + r() * 1.2, 0.6 + r() * 1.8); d.position.y = 0.2;
            return C(pick(pr.colors || ['#bbb']));
          });
          break;
        }
        case 'mountain': {
          const list = [];
          for (let k = 0; k < cnt; k++) {
            const a = r() * Math.PI * 2, d = span * (0.75 + r() * 0.5);
            list.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d]);
          }
          const geo = lumpy(new THREE.ConeGeometry(1, 1, 18, 6).translate(0, 0.5, 0), 0.25, 21);
          // UV по высоте для текстуры скал
          addInstanced(geo, texMat('aerial_grass_rock', { repeat: 6, normalScale: 2 }), list, d => {
            const s = 150 + r() * 250; d.scale.set(s, s * (0.6 + r() * 0.5), s);
          }, false);
          break;
        }
        case 'mesa': {
          const list = place(cnt, 30, 0.5);
          const geo = lumpy(new THREE.CylinderGeometry(1, 1.2, 1, 14, 4).translate(0, 0.5, 0), 0.18, 31);
          addInstanced(geo, texMat('red_sandstone_wall', { repeat: 4, normalScale: 2 }), list, d => {
            const s = 18 + r() * 40; d.scale.set(s, 20 + r() * 50, s * (0.6 + r() * 0.6));
            return C(pick(['#ffffff', '#f0d8c8', '#e0c0a8']));
          });
          break;
        }
        case 'tank': {
          const list = place(cnt, 8, 0.7);
          addInstanced(new THREE.CylinderGeometry(5, 5, 1, 24).translate(0, 0.5, 0), texMat('rusty_metal_02', { metalness: 0.6 }), list, d => {
            const s = 0.6 + r() * 0.8; d.scale.set(s, 8 + r() * 12, s); return C(pick(['#ffffff', '#d8d8d0', '#e8dcc0']));
          });
          break;
        }
        case 'chimney': {
          const list = place(cnt, 4, 0.5);
          addInstanced(new THREE.CylinderGeometry(1.6, 2.4, 1, 14).translate(0, 0.5, 0), texMat('painted_concrete', { color: '#b06050' }), list, d => { d.scale.set(1, 40 + r() * 30, 1); });
          break;
        }
        case 'hangar': {
          const list = place(cnt, 30, 0.6);
          addInstanced(new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), texMat('corrugated_iron', { metalness: 0.5, side: THREE.DoubleSide, repeat: 3 }), list, d => {
            d.scale.set(22, 14, 40); return C(pick(['#ffffff', '#dde4ea']));
          });
          break;
        }
        case 'tower': {
          const list = place(cnt, 6, 0.6);
          addInstanced(new THREE.BoxGeometry(5, 1, 5).translate(0, 0.5, 0), texMat('painted_concrete'), list, d => { d.scale.set(1, 28, 1); });
          addInstanced(new THREE.BoxGeometry(8, 4, 8).translate(0, 30, 0), new THREE.MeshPhysicalMaterial({ color: '#2a3a4a', metalness: 0.2, roughness: 0.05, clearcoat: 1 }), list, () => {});
          break;
        }
      }
    }
    // фонари вдоль дороги
    this.lampPositions = [];
    if (loc.lamps) {
      const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 9, 8).translate(0, 4.5, 0);
      const armGeo = new THREE.BoxGeometry(0.12, 0.12, 2.2).translate(0, 9, -1);
      const headGeo = new THREE.BoxGeometry(0.5, 0.18, 0.9).translate(0, 8.9, -2);
      const list = [];
      for (let i = 0; i < this.n; i += 30) {
        const side = (i / 30) % 2 ? 1 : -1;
        const p = this.pts[i], nm = this.normals[i];
        const lat = side * (this.wallHalf + 1.8);
        list.push({ x: p.x + nm.x * lat, z: p.z + nm.z * lat, ang: Math.atan2(nm.x * side, nm.z * side), road: new THREE.Vector3(p.x + nm.x * side * (this.halfWidth * 0.5), 0, p.z + nm.z * side * (this.halfWidth * 0.5)) });
      }
      const metal = new THREE.MeshStandardMaterial({ color: '#5a6066', metalness: 0.8, roughness: 0.35 });
      const poleIm = new THREE.InstancedMesh(mergeGeometries([poleGeo, armGeo]), metal, list.length);
      this.lampHeadMat = new THREE.MeshStandardMaterial({ color: '#ddd', emissive: '#000000' });
      const headIm = new THREE.InstancedMesh(headGeo, this.lampHeadMat, list.length);
      list.forEach((l, k) => {
        dummy.position.set(l.x, 0, l.z); dummy.rotation.set(0, l.ang + Math.PI, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        poleIm.setMatrixAt(k, dummy.matrix); headIm.setMatrixAt(k, dummy.matrix);
      });
      poleIm.castShadow = true;
      this.group.add(poleIm, headIm);
      this.lampPositions = list.map(l => l.road);
    }
  }

  // мокрая дорога в дождь
  // k: 0 = сухо, 1 = мокро (плавно)
  setWet(k) {
    k = +k || 0;
    const m = this.roadMaterial;
    if (m) {
      if (!this._roadBase) this._roadBase = { r: m.roughness, mt: m.metalness, ns: m.normalScale.x };
      const B = this._roadBase;
      m.color.copy(this.roadBaseColor).multiplyScalar(1 - 0.45 * k);
      m.roughness = B.r + (0.22 - B.r) * k; m.metalness = B.mt + (0.15 - B.mt) * k;
      m.normalScale.setScalar(B.ns + (0.6 - B.ns) * k);
    }
    if (this.groundMat) {
      if (!this._groundBase) this._groundBase = this.groundMat.color.clone();
      this.groundMat.color.copy(this._groundBase).multiplyScalar(1 - 0.25 * k);
    }
  }
  // k: 0 = день, 1 = ночь (окна загораются)
  setNight(k) {
    k = +k || 0;
    const on = Math.max(0, (k - 0.3) / 0.7);
    for (const m of this.windowMats || []) { m.emissive.set('#ffcf90'); m.emissiveIntensity = 1.6 * on; }
  }
  update(dt) { if (this.water) { this.water.offset.x += dt * 0.01; this.water.offset.y += dt * 0.006; } }
}
