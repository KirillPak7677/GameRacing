// Номерные знаки: страны, случайные номера, картинка номера и место на машине
import * as THREE from 'three';

const R = a => a[Math.floor(Math.random() * a.length)];
const D = () => String(Math.floor(Math.random() * 10));
const RU_L = 'АВЕКМНОРСТУХ', LAT = 'ABCDEFGHJKLMNPRSTUVWXYZ', AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const L = s => R(s.split(''));

// w, h — размер таблички в метрах; chars — какие символы можно вводить; max — сколько символов
export const PLATE_COUNTRIES = {
  ru: { name: 'Россия', w: 0.52, h: 0.112, chars: RU_L + '0123456789', max: 9, example: 'А123ВС77',
    gen: () => L(RU_L) + D() + D() + D() + L(RU_L) + L(RU_L) + R(['77', '78', '50', '99', '197', '777', '16', '23', '54', '66']) },
  kz: { name: 'Казахстан', w: 0.52, h: 0.112, chars: AZ + '0123456789', max: 8, example: '123ABC02',
    gen: () => D() + D() + D() + L(LAT) + L(LAT) + L(LAT) + R(['01', '02', '05', '13', '17']) },
  de: { name: 'Германия', w: 0.52, h: 0.11, chars: AZ + 'ÄÖÜ0123456789 ', max: 9, example: 'B AB 1234',
    gen: () => R(['B', 'M', 'HH', 'K', 'F', 'S']) + ' ' + L(LAT) + L(LAT) + ' ' + (1 + Math.floor(Math.random() * 9999)) },
  fr: { name: 'Франция', w: 0.52, h: 0.11, chars: AZ + '0123456789-', max: 9, example: 'AB-123-CD',
    gen: () => L(LAT) + L(LAT) + '-' + D() + D() + D() + '-' + L(LAT) + L(LAT) },
  gb: { name: 'Великобритания', w: 0.52, h: 0.111, chars: AZ + '0123456789 ', max: 8, example: 'AB12 CDE',
    gen: () => L(LAT) + L(LAT) + D() + D() + ' ' + L(LAT) + L(LAT) + L(LAT) },
  us: { name: 'США', w: 0.305, h: 0.152, chars: AZ + '0123456789 ', max: 7, example: '7ABC123',
    gen: () => D() + L(LAT) + L(LAT) + L(LAT) + D() + D() + D() },
  jp: { name: 'Япония', w: 0.33, h: 0.165, chars: '0123456789', max: 4, example: '1234',
    gen: () => D() + D() + D() + D() },
};

// латиница, похожая на русские буквы, превращается в русскую (для удобства ввода)
const LAT2RU = { A: 'А', B: 'В', E: 'Е', K: 'К', M: 'М', H: 'Н', O: 'О', P: 'Р', C: 'С', T: 'Т', Y: 'У', X: 'Х' };
export function cleanPlate(country, text) {
  const c = PLATE_COUNTRIES[country] || PLATE_COUNTRIES.ru;
  let s = String(text || '').toUpperCase();
  if (country === 'ru') s = s.split('').map(ch => LAT2RU[ch] || ch).join('');
  s = s.split('').filter(ch => c.chars.includes(ch)).join('').replace(/\s+/g, ' ').trim();
  return s.slice(0, c.max);
}
export function randomPlate(country = 'ru') {
  const c = PLATE_COUNTRIES[country] || PLATE_COUNTRIES.ru;
  return { country: PLATE_COUNTRIES[country] ? country : 'ru', text: c.gen() };
}
export function randomPlateAnyCountry() {
  return randomPlate(R(['ru', 'ru', 'ru', 'kz', 'de', 'fr', 'gb', 'us', 'jp']));
}

// ---------- картинка номера ----------
function euBand(g, H, code) {
  const bw = H * 0.42;
  g.fillStyle = '#1f3fa0'; g.fillRect(0, 0, bw, H);
  g.fillStyle = '#ffd400';
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, x = bw / 2 + Math.cos(a) * bw * 0.26, y = H * 0.32 + Math.sin(a) * bw * 0.26;
    g.beginPath(); g.arc(x, y, H * 0.025, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#fff'; g.font = `bold ${H * 0.3}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(code, bw / 2, H * 0.76);
  return bw;
}
function fitText(g, text, x, y, maxW, size, font = 'Arial, sans-serif', weight = 'bold') {
  let s = size;
  g.font = `${weight} ${s}px ${font}`;
  while (g.measureText(text).width > maxW && s > 10) { s -= 2; g.font = `${weight} ${s}px ${font}`; }
  g.fillText(text, x, y);
}
export function drawPlate(plate, front = false, W = 512) {
  const c = PLATE_COUNTRIES[plate.country] || PLATE_COUNTRIES.ru;
  const H = Math.round(W * c.h / c.w);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const text = plate.text || '';
  const round = (r, fill, stroke, lw) => {
    g.beginPath(); g.roundRect(lw / 2, lw / 2, W - lw, H - lw, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); }
  };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cc = plate.country;
  if (cc === 'ru') {
    round(H * 0.12, '#f7f7f2', '#111', H * 0.06);
    const m = text.match(/^(.*?)(\d{2,3})$/);
    const main = m && text.length > 6 ? m[1] : text, reg = m && text.length > 6 ? m[2] : '';
    const rx = W * 0.77;
    g.fillStyle = '#111'; g.fillRect(rx, H * 0.05, H * 0.05, H * 0.9);
    // буквы чуть меньше цифр, как на настоящих номерах
    g.font = `600 ${H * 0.78}px "Arial Narrow", Arial, sans-serif`;
    const parts = main.split('').map(ch => ({ ch, s: /\d/.test(ch) ? 0.8 : 0.62 }));
    let tw = 0; for (const p of parts) { g.font = `600 ${H * p.s}px "Arial Narrow", Arial, sans-serif`; tw += g.measureText(p.ch).width + W * 0.012; }
    const k = Math.min(1, (rx - W * 0.06) / tw);
    let x = (rx + W * 0.02) / 2 - tw * k / 2;
    g.save(); g.translate(x, 0); g.scale(k, 1); x = 0;
    for (const p of parts) {
      g.font = `600 ${H * p.s}px "Arial Narrow", Arial, sans-serif`;
      const w = g.measureText(p.ch).width; g.fillText(p.ch, x + w / 2, H * 0.56 + (p.s < 0.7 ? H * 0.05 : 0)); x += w + W * 0.012;
    }
    g.restore();
    const cxr = (rx + W) / 2;
    fitText(g, reg, cxr, H * 0.4, W - rx - W * 0.03, H * 0.56, '"Arial Narrow", Arial, sans-serif', '600');
    g.font = `bold ${H * 0.17}px Arial, sans-serif`; g.fillText('RUS', cxr - H * 0.16, H * 0.82);
    const fx = cxr + H * 0.06, fw = H * 0.26, fh = H * 0.15, fy = H * 0.75;
    [['#fff', 0], ['#1c4fd0', 1], ['#d52b1e', 2]].forEach(([col, i]) => { g.fillStyle = col; g.fillRect(fx, fy + i * fh / 3, fw, fh / 3); });
    g.strokeStyle = '#111'; g.lineWidth = 1; g.strokeRect(fx, fy, fw, fh);
  } else if (cc === 'kz') {
    round(H * 0.1, '#f7f7f2', '#111', H * 0.06);
    const bw = H * 0.45; g.fillStyle = '#00a3c8'; g.fillRect(H * 0.06, H * 0.06, bw, H * 0.88);
    g.fillStyle = '#ffd400'; g.beginPath(); g.arc(H * 0.06 + bw / 2, H * 0.36, H * 0.12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = `bold ${H * 0.24}px Arial`; g.fillText('KZ', H * 0.06 + bw / 2, H * 0.76);
    const m = text.match(/^(.*?)(\d{2})$/);
    const main = m && text.length > 6 ? m[1] : text, reg = m && text.length > 6 ? m[2] : '';
    const rx = W * 0.82; g.fillStyle = '#111'; g.fillRect(rx, H * 0.05, H * 0.05, H * 0.9);
    const pretty = main.replace(/^(\d+)([A-Z]+)$/, '$1 $2');
    fitText(g, pretty, (H * 0.55 + rx) / 2, H * 0.55, rx - H * 0.6, H * 0.78);
    fitText(g, reg, (rx + W) / 2, H * 0.55, W - rx - W * 0.03, H * 0.7);
  } else if (cc === 'de' || cc === 'fr' || cc === 'gb') {
    const bg = cc === 'gb' && !front ? '#f7c51e' : '#f7f7f2';
    round(H * 0.1, bg, '#111', H * 0.05);
    g.save(); g.beginPath(); g.roundRect(0, 0, W, H, H * 0.1); g.clip();
    const bw = euBand(g, H, cc === 'de' ? 'D' : cc === 'fr' ? 'F' : 'UK');
    if (cc === 'fr') { g.fillStyle = '#1f3fa0'; g.fillRect(W - bw, 0, bw, H); }
    g.restore();
    g.fillStyle = '#111';
    const right = cc === 'fr' ? W - bw : W;
    fitText(g, text, (bw + right) / 2, H * 0.55, right - bw - W * 0.05, H * 0.8, '"Arial Narrow", Arial, sans-serif', cc === 'gb' ? 'bold' : '600');
  } else if (cc === 'us') {
    round(H * 0.12, '#f4f6fa', '#3a4a7a', H * 0.04);
    g.fillStyle = '#c3192d'; g.font = `italic bold ${H * 0.2}px Georgia, serif`; g.fillText('U S A', W / 2, H * 0.18);
    g.fillStyle = '#1b2a6b';
    fitText(g, text, W / 2, H * 0.58, W * 0.9, H * 0.56, '"Arial Narrow", Arial, sans-serif', 'bold');
    g.fillStyle = '#3a4a7a'; g.font = `${H * 0.11}px Arial`; g.fillText('ROAD RACER', W / 2, H * 0.9);
  } else if (cc === 'jp') {
    round(H * 0.08, '#f7f7f2', '#1a5d2c', H * 0.05);
    g.fillStyle = '#1a5d2c';
    g.font = `bold ${H * 0.2}px sans-serif`; g.fillText('東京 300', W / 2, H * 0.22);
    g.font = `bold ${H * 0.2}px sans-serif`; g.fillText('さ', W * 0.12, H * 0.66);
    const t = text.padStart(4, '·');
    fitText(g, t.slice(0, 2) + '-' + t.slice(2), W * 0.56, H * 0.64, W * 0.78, H * 0.58, 'Arial, sans-serif', 'bold');
  }
  return cv;
}

// ---------- где на кузове номер ----------
const ray = new THREE.Raycaster();
export function findPlateSpots(proto) {
  if (proto.plateSpots !== undefined) return proto.plateSpots;
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const meshes = proto.body.filter(b => !b.material.transparent && !(b.material.opacity < 0.9)).map(b => new THREE.Mesh(b.geometry, mat));
  const box = new THREE.Box3(); for (const b of proto.body) { b.geometry.computeBoundingBox(); box.union(b.geometry.boundingBox); }
  const Hh = box.max.y - box.min.y;
  const spot = (dir, lim = 0.09) => { // dir = -1 сзади, +1 спереди
    const z0 = dir > 0 ? box.max.z + 1 : box.min.z - 1, d = new THREE.Vector3(0, 0, -dir);
    const hit = (x, y) => { ray.set(new THREE.Vector3(x, y, z0), d); ray.far = 3; const h = ray.intersectObjects(meshes, false)[0]; return h ? h.point.z : null; };
    const target = box.min.y + Hh * (dir > 0 ? 0.3 : 0.36);
    let best = null;
    for (let y = box.min.y + Hh * 0.15; y < box.min.y + Hh * 0.62; y += Hh * 0.015) {
      const zs = [];
      for (const dx of [-0.26, -0.13, 0, 0.13, 0.26]) for (const dy of [-0.06, 0, 0.06]) zs.push(hit(dx, y + dy));
      if (zs.some(z => z === null)) continue;
      const spread = Math.max(...zs) - Math.min(...zs);
      const score = spread + Math.abs(y - target) * 0.25;
      const out = dir > 0 ? Math.max(...zs) : Math.min(...zs);
      if (spread < lim && (!best || score < best.score)) best = { score, y, z: out + dir * 0.012 };
    }
    if (!best && lim < 0.2) { lim = 0.2; return spot(dir, lim); }
    return best ? { y: best.y, z: best.z } : null;
  };
  proto.plateSpots = { rear: spot(-1), front: spot(1) };
  return proto.plateSpots;
}

const texCache = new Map();
function plateTex(plate, front) {
  const key = plate.country + '|' + plate.text + '|' + front;
  if (!texCache.has(key)) {
    const t = new THREE.CanvasTexture(drawPlate(plate, front));
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    texCache.set(key, t);
    if (texCache.size > 80) { const k = texCache.keys().next().value; texCache.get(k).dispose(); texCache.delete(k); }
  }
  return texCache.get(key);
}
// повесить (или поменять) номера на 3D-объект машины
// shift — сдвиг номера по высоте в метрах из data/cars.js: plateShift: { rear: 0.1, front: 0 }
export function setCarPlates(obj, proto, plate, shift) {
  if (obj.plates) for (const m of obj.plates) { m.parent && m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }
  obj.plates = [];
  if (!plate) return;
  const spots = findPlateSpots(proto), c = PLATE_COUNTRIES[plate.country] || PLATE_COUNTRIES.ru;
  for (const [key, front] of [['rear', false], ['front', true]]) {
    const s = spots[key]; if (!s) continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h),
      new THREE.MeshStandardMaterial({ map: plateTex(plate, front), roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(0, s.y + ((shift && shift[key]) || 0), s.z);
    if (!front) m.rotation.y = Math.PI;
    obj.root.add(m); obj.plates.push(m);
  }
}
