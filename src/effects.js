// Эффекты: дым из-под колёс, следы шин, искры от ударов
import * as THREE from 'three';
import { softSprite } from './materials.js';

// Частицы (дым/искры/брызги) одним объектом
export class Particles {
  constructor(max, { color = '#dddddd', additive = false, size = 1 } = {}) {
    this.max = max; this.n = 0; this.head = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max); this.size = new Float32Array(max); this.grow = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.aSize = new THREE.BufferAttribute(new Float32Array(max), 1); this.aAlpha = new THREE.BufferAttribute(new Float32Array(max), 1);
    geo.setAttribute('aSize', this.aSize); geo.setAttribute('aAlpha', this.aAlpha);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softSprite() }, color: { value: new THREE.Color(color) }, scale: { value: 600 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; varying float vA; uniform float scale;
        void main(){ vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 color; varying float vA;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color, t.a * vA); if (gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mat = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.baseSize = size;
  }
  emit(x, y, z, vx, vy, vz, life, size, grow) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size * this.baseSize; this.grow[i] = grow;
  }
  update(dt, gravity = 0, drag = 1.5) {
    const sz = this.aSize.array, al = this.aAlpha.array;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { al[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-drag * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - gravity * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.05) { this.pos[i * 3 + 1] = 0.05; this.vel[i * 3 + 1] *= -0.3; }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      sz[i] = this.size[i];
      al[i] = Math.min(1, t * 1.6) * 0.55;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
  }
}

// Следы шин: кольцевой буфер полосок на асфальте
export class SkidMarks {
  constructor(max = 4000) {
    this.max = max; this.head = 0;
    const pos = new Float32Array(max * 4 * 3), alpha = new Float32Array(max * 4);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) { const v = i * 4; idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.03,0.03,0.03, vA); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.last = new Map(); // ключ колеса -> последняя точка
  }
  // добавить кусок следа для колеса key от прошлой точки до (x,z)
  add(key, x, z, w = 0.28, strength = 0.5) {
    const prev = this.last.get(key);
    this.last.set(key, { x, z });
    if (!prev) return;
    const dx = x - prev.x, dz = z - prev.z, l = Math.hypot(dx, dz);
    if (l < 0.05 || l > 4) return;
    const nx = -dz / l * w, nz = dx / l * w;
    const i = this.head; this.head = (this.head + 1) % this.max;
    const p = this.geo.attributes.position.array, a = this.geo.attributes.aAlpha.array;
    const y = 0.035;
    p.set([prev.x + nx, y, prev.z + nz, prev.x - nx, y, prev.z - nz, x + nx, y, z + nz, x - nx, y, z - nz], i * 12);
    a.set([strength, strength, strength, strength], i * 4);
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aAlpha.needsUpdate = true;
  }
  cut(key) { this.last.delete(key); }
}
