// Загрузка моделей. Сначала пробуем файл из папки assets (работает, если
// игра открыта через локальный сервер). Если страница открыта двойным
// щелчком (file://), браузер не даёт читать файлы — тогда берём копию
// из assets/embedded.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const loader = new GLTFLoader();

function b64ToBuf(b64) {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

// Встроенные копии файлов лежат в assets/embedded/<имя>.js и подгружаются по требованию
export function embeddedKey(path) { return path.replace(/[^a-zA-Z0-9]/g, '_'); }
const scriptLoads = new Map();
function loadEmbedded(path) {
  window.EMBEDDED_ASSETS = window.EMBEDDED_ASSETS || {};
  if (window.EMBEDDED_ASSETS[path]) return Promise.resolve(window.EMBEDDED_ASSETS[path]);
  if (!scriptLoads.has(path)) {
    scriptLoads.set(path, new Promise(res => {
      const s = document.createElement('script');
      s.src = 'assets/embedded/' + embeddedKey(path) + '.js';
      s.onload = () => res(window.EMBEDDED_ASSETS[path] || null);
      s.onerror = () => res(null);
      document.head.appendChild(s);
    }));
  }
  return scriptLoads.get(path);
}

async function fetchBuffer(path) {
  if (!path) return null;
  if (location.protocol !== 'file:') {
    try {
      const r = await fetch(path);
      if (r.ok) return await r.arrayBuffer();
    } catch (e) { /* упадём на встроенную копию */ }
  }
  const emb = await loadEmbedded(path);
  return emb ? b64ToBuf(emb) : null;
}

// Картинка (текстура). Через сервер — обычная загрузка, двойным щелчком — встроенная копия
const texCache = new Map();
export function loadTexture(path, { srgb = true, repeat = 1 } = {}) {
  const key = path + '|' + srgb;
  let base = texCache.get(key);
  if (!base) {
    base = new THREE.Texture();
    base.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.anisotropy = 8;
    base.ready = (async () => {
      const img = new Image();
      let src = null;
      if (location.protocol !== 'file:') src = path;
      else { const b = await loadEmbedded(path); if (b) src = 'data:image/jpeg;base64,' + b; }
      if (!src) return false;
      await new Promise(res => { img.onload = res; img.onerror = res; img.src = src; });
      if (!img.width) return false;
      base.image = img; base.needsUpdate = true;
      return true;
    })();
    texCache.set(key, base);
  }
  if (repeat === 1) return base;
  const t = base.clone();
  t.repeat.set(repeat, repeat);
  base.ready.then(() => { t.needsUpdate = true; });
  t.ready = base.ready;
  return t;
}

export async function loadGLTF(path) {
  const buf = await fetchBuffer(path);
  if (!buf) return null;
  return new Promise((res) => {
    loader.parse(buf, '', g => res(g), err => { console.warn('GLB error', path, err); res(null); });
  });
}

// Матрица перевода осей модели в оси игры (верх Y, перед +Z)
function axesMatrix(axes) {
  const m = new THREE.Matrix4();
  if (axes === 'z-up,-x-forward') {
    // игра X = -файл Y, игра Y = файл Z, игра Z = -файл X
    m.set(0, -1, 0, 0,
          0, 0, 1, 0,
          -1, 0, 0, 0,
          0, 0, 0, 1);
  } else if (axes === 'z-up,+x-forward') {
    m.set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1);
  } else if (axes === 'y-up,-z-forward') {
    m.makeRotationY(Math.PI);
  } else if (axes === 'y-up,+x-forward') {
    m.makeRotationY(-Math.PI / 2);
  } else if (axes === 'y-up,-x-forward') {
    m.makeRotationY(Math.PI / 2);
  } // 'y-up,+z-forward' — без изменений
  return m;
}

function bakedMeshes(root, axesM, hide) {
  root.updateMatrixWorld(true);
  const out = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    // полное имя: имена всех родителей через "/"
    const names = [];
    for (let p = o; p && p !== root; p = p.parent) if (p.name) names.unshift(p.name);
    const path = names.join('/');
    if (hide && hide.test(path)) return;
    const g = o.geometry.clone();
    if (o.isSkinnedMesh && o.skeleton) {
      // поза скелета «запекается» в вершины
      o.skeleton.update();
      const pos = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); o.applyBoneTransform(i, v); pos.setXYZ(i, v.x, v.y, v.z); }
      g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
      g.deleteAttribute('normal');
    }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(axesM, o.matrixWorld));
    const mat = o.material;
    // текстуры: оставляем UV, если материал их использует
    const textured = !!(mat.map || mat.normalMap || mat.aoMap || mat.emissiveMap || mat.roughnessMap || mat.metalnessMap);
    const keep = textured ? ['position', 'normal', 'uv', 'uv1'] : ['position', 'normal'];
    for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
    for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
    if (!g.attributes.normal) g.computeVertexNormals();
    const ng = g.index ? g.toNonIndexed() : g;
    out.push({ name: path || o.name || '', geometry: ng, material: mat });
  });
  return out;
}

function mergeByMaterial(list) {
  const groups = new Map();
  for (const it of list) {
    if (!groups.has(it.material)) groups.set(it.material, []);
    groups.get(it.material).push(it.geometry);
  }
  const res = [];
  for (const [mat, geos] of groups) {
    // у всех частей должны быть одинаковые атрибуты
    const common = Object.keys(geos[0].attributes).filter(a => geos.every(g => g.attributes[a]));
    for (const g of geos) for (const a of Object.keys(g.attributes)) if (!common.includes(a)) g.deleteAttribute(a);
    res.push({ material: mat, geometry: geos.length === 1 ? geos[0] : mergeGeometries(geos, false) });
  }
  return res;
}

// --- Простая машина из фигур (если модели нет) ---
function primitiveProto(cfg) {
  const paint = new THREE.MeshStandardMaterial({ color: cfg.color || '#c22', metalness: 0.6, roughness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: '#16202a', metalness: 0.3, roughness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.8 });
  const lower = new THREE.BoxGeometry(1.9, 0.5, 4.4).translate(0, 0.55, 0);
  const cabin = new THREE.BoxGeometry(1.5, 0.45, 2.0).translate(0, 1.0, -0.2);
  const tire = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 18).rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]]) {
    wheels.push({ center: new THREE.Vector3(x, 0.34, z), front: z > 0, parts: [{ geometry: tire, material: dark }] });
  }
  return {
    body: [{ geometry: lower, material: paint }, { geometry: cabin, material: glass }],
    paintMaterial: paint, headMaterials: [], tailMaterials: [], wheels,
    size: new THREE.Vector3(1.9, 1.25, 4.4), primitive: true,
  };
}

const protoCache = new Map();

export async function loadCarProto(cfg) {
  if (protoCache.has(cfg.id)) return protoCache.get(cfg.id);
  const p = buildCarProto(cfg).catch(e => { console.warn('car load failed', cfg.id, e); return primitiveProto(cfg); });
  protoCache.set(cfg.id, p);
  return p;
}

// Найти колёса по форме: круглые детали внизу по углам + всё, что внутри них
function autoWheelTest(list) {
  const all = new THREE.Box3();
  for (const it of list) { it.geometry.computeBoundingBox(); all.union(it.geometry.boundingBox); }
  const S = all.getSize(new THREE.Vector3()), C = all.getCenter(new THREE.Vector3());
  const L = S.z;
  const tires = [];
  for (const it of list) {
    const bb = it.geometry.boundingBox, s = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    if (s.y > 0.1 * L && s.y < 0.32 * L && Math.abs(s.z - s.y) < 0.25 * s.y && c.y < all.min.y + 0.45 * S.y && Math.abs(c.x - C.x) > 0.15 * S.x && s.x < 0.6 * s.y)
      tires.push(bb.clone().expandByScalar(0.04 * L));
  }
  const set = new Set();
  for (const it of list) {
    const bb = it.geometry.boundingBox;
    if (tires.some(t => t.containsBox(bb))) set.add(it);
  }
  return it => set.has(it);
}

function splitByQuadrant(g, cc) {
  const pos = g.attributes.position, n = pos.count / 3;
  const names = Object.keys(g.attributes);
  const buckets = new Map();
  for (let t = 0; t < n; t++) {
    let x = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += pos.getX(t * 3 + k); z += pos.getZ(t * 3 + k); }
    const key = (z / 3 > cc.z ? 'f' : 'r') + (x / 3 > cc.x ? 'l' : 'r');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(t);
  }
  const out = [];
  for (const [key, tris] of buckets) {
    const ng = new THREE.BufferGeometry();
    for (const a of names) {
      const src = g.attributes[a], sz = src.itemSize, arr = new Float32Array(tris.length * 3 * sz);
      let o = 0;
      for (const t of tris) for (let k = 0; k < 3; k++) for (let c = 0; c < sz; c++) arr[o++] = src.getComponent(t * 3 + k, c);
      ng.setAttribute(a, new THREE.BufferAttribute(arr, sz));
    }
    out.push([key, ng]);
  }
  return out;
}

async function buildCarProto(cfg) {
  const [bodyG, wheelG] = await Promise.all([loadGLTF(cfg.body), loadGLTF(cfg.wheels)]);
  if (!bodyG) return primitiveProto(cfg);
  let axesM = axesMatrix(cfg.axes);
  if (cfg.length) {
    // привести модель к нужной длине (в метрах)
    bodyG.scene.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(bodyG.scene).applyMatrix4(axesM);
    const len = b.max.z - b.min.z;
    if (len > 0) axesM = new THREE.Matrix4().makeScale(cfg.length / len, cfg.length / len, cfg.length / len).multiply(axesM);
  }

  // материал кузова для покраски
  let paintMat = null;
  const pIdx = cfg.paintMaterial ?? 0;
  const pName = cfg.paintName ? new RegExp(cfg.paintName, 'i') : null;
  bodyG.scene.traverse(o => {
    if (o.isMesh && !paintMat) {
      if (pName) { if (pName.test(o.material.name || '')) paintMat = o.material; return; }
      const a = bodyG.parser.associations.get(o.material);
      if (a && a.materials === pIdx) paintMat = o.material;
    }
  });
  const hide = cfg.hide ? new RegExp(cfg.hide, 'i') : null;
  const bodyList = bakedMeshes(bodyG.scene, axesM, hide);
  if (!paintMat && bodyList.length) paintMat = bodyList[0].material;

  // фары и стопы — отдельные материалы, чтобы включать свечение
  const headMats = new Set(), tailMats = new Set();
  const headBySrc = new Map(), tailBySrc = new Map();
  const headRe = cfg.headRe ? new RegExp(cfg.headRe, 'i') : /head(lamp|light)/i;
  const tailRe = cfg.tailRe ? new RegExp(cfg.tailRe, 'i') : /tail(lamp|light)|brake ?light/i;
  for (const it of bodyList) {
    const nm = it.name + '|' + (it.material.name || '');
    if (headRe.test(nm)) { if (!headBySrc.has(it.material)) headBySrc.set(it.material, it.material.clone()); it.material = headBySrc.get(it.material); headMats.add(it.material); }
    else if (tailRe.test(nm)) { if (!tailBySrc.has(it.material)) tailBySrc.set(it.material, it.material.clone()); it.material = tailBySrc.get(it.material); tailMats.add(it.material); }
  }
  // стёкла: тёмные и блестящие
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0d141c', metalness: 0.1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  const clearGlass = new THREE.MeshPhysicalMaterial({ color: '#1a2630', metalness: 0, roughness: 0.04, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.8 });
  for (const it of bodyList) {
    // прозрачное стекло (transmission) очень тяжёлое — меняем на наше
    if (it.material.transmission > 0) it.material = clearGlass;
    else if (!cfg.keepMaterials && /glass|windshield|window/i.test(it.name.split('/').pop())) it.material = glass;
  }
  // объединить одинаковые клоны фар
  const headAll = [...headMats], tailAll = [...tailMats];

  // колёса: группируем части по суффиксу имени "_<ось>_<сторона>"
  let wheels = [];
  let wheelList = [];
  if (wheelG) wheelList = bakedMeshes(wheelG.scene, axesM, hide);
  // колёса могут лежать и в файле кузова
  const wheelRe = cfg.wheelRe ? new RegExp(cfg.wheelRe, 'i') : null;
  let isWheel;
  if (wheelRe) isWheel = it => wheelRe.test(it.name);
  else if (cfg.autoWheels) isWheel = autoWheelTest(bodyList);
  else isWheel = it => /(^|\/)(tire|tyre|rim|hub|spoke|wheel)/i.test(it.name);
  for (const it of bodyList.filter(isWheel)) wheelList.push(it);
  const bodyOnly = bodyList.filter(b => !isWheel(b));

  // центр машины — по кузову
  const cbox = new THREE.Box3();
  for (const b of bodyOnly) { b.geometry.computeBoundingBox(); cbox.union(b.geometry.boundingBox); }
  const cc = cbox.getCenter(new THREE.Vector3());
  const groups = new Map();
  const addTo = (key, it) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(it); };
  for (const it of wheelList) {
    const m = it.name.match(/_(-?\d+(?:\.\d+)?)_(-?\d+)$/);
    if (m && !cfg.autoWheels && !wheelRe) { addTo(m[1] + '_' + m[2], it); continue; }
    it.geometry.computeBoundingBox();
    const bb = it.geometry.boundingBox;
    const spans = (bb.min.x < cc.x && bb.max.x > cc.x) || (bb.min.z < cc.z && bb.max.z > cc.z);
    if (!spans) {
      const c = bb.getCenter(new THREE.Vector3());
      addTo((c.z > cc.z ? 'f' : 'r') + (c.x > cc.x ? 'l' : 'r'), it);
    } else {
      // одна деталь на несколько колёс — режем по четвертям
      for (const [key, part] of splitByQuadrant(it.geometry, cc)) addTo(key, { name: it.name, geometry: part, material: it.material });
    }
  }
  for (const parts of groups.values()) {
    const box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const center = box.getCenter(new THREE.Vector3());
    const merged = mergeByMaterial(parts.map(p => ({ material: p.material, geometry: p.geometry.clone().translate(-center.x, -center.y, -center.z) })));
    wheels.push({ center, radius: (box.max.y - box.min.y) / 2, parts: merged });
  }
  const body = mergeByMaterial(bodyOnly);

  // поставить машину на землю: низ колёс (или кузова) = 0
  const all = new THREE.Box3();
  for (const b of body) { b.geometry.computeBoundingBox(); all.union(b.geometry.boundingBox); }
  let minY = all.min.y;
  for (const w of wheels) minY = Math.min(minY, w.center.y - w.radius);
  for (const b of body) b.geometry.translate(0, -minY, 0);
  for (const w of wheels) w.center.y -= minY;
  all.translate(new THREE.Vector3(0, -minY, 0));
  // центрировать по длине
  const cz = (all.max.z + all.min.z) / 2, cx = (all.max.x + all.min.x) / 2;
  for (const b of body) b.geometry.translate(-cx, 0, -cz);
  for (const w of wheels) { w.center.z -= cz; w.center.x -= cx; }
  all.translate(new THREE.Vector3(-cx, 0, -cz));

  if (!wheels.length) wheels = primitiveProto(cfg).wheels;
  const zs = wheels.map(w => w.center.z), midZ = (Math.max(...zs) + Math.min(...zs)) / 2;
  for (const w of wheels) w.front = w.center.z > midZ;

  return {
    body, wheels, paintMaterial: paintMat,
    headMaterials: headAll, tailMaterials: tailAll,
    size: all.getSize(new THREE.Vector3()),
  };
}

// Создать 3D-объект машины из заготовки. color — цвет краски
export function makeCarObject(proto, color) {
  const root = new THREE.Group();
  // краска с лаком (clearcoat) — как у настоящей машины
  const src = proto.paintMaterial;
  const paint = new THREE.MeshPhysicalMaterial({
    color, metalness: Math.min(0.9, src.metalness ?? 0.6), roughness: Math.max(0.18, src.roughness ?? 0.3),
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3,
    side: src.side ?? THREE.FrontSide,
  });
  // текстуры кузова (наклейки, швы) сохраняем
  for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) if (src[k]) paint[k] = src[k];
  if (src.normalScale) paint.normalScale.copy(src.normalScale);
  if (src.aoMap) paint.aoMapIntensity = src.aoMapIntensity ?? 1;
  const head = proto.headMaterials.map(m => m.clone());
  const tail = proto.tailMaterials.map(m => m.clone());
  const swap = m => m === proto.paintMaterial ? paint : (proto.headMaterials.includes(m) ? head[proto.headMaterials.indexOf(m)] : (proto.tailMaterials.includes(m) ? tail[proto.tailMaterials.indexOf(m)] : m));
  for (const b of proto.body) {
    const mesh = new THREE.Mesh(b.geometry, swap(b.material));
    mesh.castShadow = true; mesh.receiveShadow = false;
    root.add(mesh);
  }
  const wheels = [];
  for (const w of proto.wheels) {
    const pivot = new THREE.Group();
    pivot.position.copy(w.center);
    const spin = new THREE.Group();
    pivot.add(spin);
    for (const p of w.parts) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.castShadow = true;
      spin.add(mesh);
    }
    root.add(pivot);
    wheels.push({ pivot, spin, front: w.front, radius: w.radius || 0.34 });
  }
  return { root, paint, head, tail, wheels, size: proto.size };
}
