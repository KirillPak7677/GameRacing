// Материалы с текстурами (Poly Haven, CC0). Имя текстуры = файлы
// assets/textures/<имя>_diff.jpg, _nor.jpg, _rough.jpg
import * as THREE from 'three';
import { loadTexture } from './assets.js';

const DIR = 'assets/textures/';
const pending = [];

export function texSet(name, repeat = 1) {
  if (!name) return {};
  const map = loadTexture(DIR + name + '_diff.jpg', { srgb: true, repeat });
  const normalMap = loadTexture(DIR + name + '_nor.jpg', { srgb: false, repeat });
  const roughnessMap = loadTexture(DIR + name + '_rough.jpg', { srgb: false, repeat });
  pending.push(map.ready, normalMap.ready, roughnessMap.ready);
  return { map, normalMap, roughnessMap };
}

// Материал. opts: color (оттенок), repeat, normalScale, roughness, metalness
export function texMat(name, opts = {}) {
  const t = texSet(name, opts.repeat || 1);
  const m = new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
    color: opts.color || '#ffffff', roughness: opts.roughness ?? 1, metalness: opts.metalness ?? 0,
    side: opts.side || THREE.FrontSide, vertexColors: !!opts.vertexColors, flatShading: !!opts.flatShading,
  });
  const ns = opts.normalScale ?? 1;
  m.normalScale.set(ns, ns);
  return m;
}

// дождаться, пока загрузятся все текстуры, запрошенные до этого момента
export async function texturesReady() {
  const list = pending.splice(0);
  await Promise.all(list);
}

// ---------- Текстуры, нарисованные кодом ----------
// Фасад со окнами (цвет и свечение окон ночью)
export function facadeTextures(seed, wallColor, floors, cols) {
  const W = 256, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const e = document.createElement('canvas'); e.width = W; e.height = H;
  const g = c.getContext('2d'), ge = e.getContext('2d');
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = wallColor; g.fillRect(0, 0, W, H);
  // лёгкая грязь/шум
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 6, 2 + rnd() * 6); }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  const fh = H / floors, cw = W / cols;
  for (let f = 0; f < floors; f++) {
    // межэтажный пояс
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, f * fh, W, 2);
    for (let k = 0; k < cols; k++) {
      const x = k * cw + cw * 0.18, y = f * fh + fh * 0.22, w = cw * 0.64, h = fh * 0.56;
      const sky = 40 + rnd() * 40;
      const gr = g.createLinearGradient(x, y, x, y + h);
      gr.addColorStop(0, `rgb(${sky + 60},${sky + 80},${sky + 100})`); gr.addColorStop(1, `rgb(${sky},${sky + 10},${sky + 25})`);
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x, y, w, 2);
      g.strokeStyle = 'rgba(40,40,40,0.6)'; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
      if (rnd() < 0.35) { ge.fillStyle = `rgba(255,${200 + rnd() * 40},${130 + rnd() * 60},1)`; ge.fillRect(x, y, w, h); }
    }
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(e); emissiveMap.colorSpace = THREE.SRGBColorSpace; emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

// мягкое круглое пятно (дым, свет)
let soft = null;
export function softSprite() {
  if (soft) return soft;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  soft = new THREE.CanvasTexture(c);
  return soft;
}

// карта нормалей для воды (рябь), рисуется кодом
let waterN = null;
export function waterNormals() {
  if (waterN) return waterN;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  const h = new Float32Array(N * N);
  const waves = [];
  for (let i = 0; i < 14; i++) waves.push([Math.round(Math.cos(i * 2.4) * (2 + i % 5)), Math.round(Math.sin(i * 2.4) * (2 + i % 4)), Math.random() * 6.28, 1 / (1 + i * 0.3)]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0; for (const [kx, ky, p, a] of waves) v += a * Math.sin((kx * x + ky * y) / N * 6.283 + p);
    h[y * N + x] = v;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h[y * N + (x + 1) % N] - h[y * N + (x - 1 + N) % N];
    const dy = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x];
    const nx = -dx * 2, ny = -dy * 2, nz = 1, l = Math.hypot(nx, ny, nz);
    const i = (y * N + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  waterN = new THREE.CanvasTexture(c); waterN.wrapS = waterN.wrapT = THREE.RepeatWrapping;
  return waterN;
}
