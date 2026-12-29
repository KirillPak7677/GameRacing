// Сохранение прогресса в браузере (localStorage)
const KEY = 'race_game_save_v1';

import { randomPlate } from './plates.js';
export const UPGRADE_KEYS = ['topSpeed', 'accel', 'handling', 'braking', 'nitro', 'mass'];
export const UPGRADE_NAMES = {
  topSpeed: 'Макс. скорость', accel: 'Разгон', handling: 'Управляемость',
  braking: 'Торможение', nitro: 'Нитро', mass: 'Масса и прочность',
};
export const MAX_UPGRADE = 5;

function defaults(data) {
  const firstCar = data.cars[0];
  const firstTrack = data.tracks[0];
  return {
    money: 1000,
    ownedCars: [firstCar.id],
    selectedCar: firstCar.id,
    ownedTracks: [firstTrack.id],
    cars: {},
    settings: { quality: 'medium', sound: 0.7, music: 0.5, camera: 'third' },
    stats: { races: 0, wins: 0 },
  };
}

export class Save {
  constructor(data) {
    this.data = data;
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
    const d = defaults(data);
    this.s = Object.assign(d, s || {});
    this.s.settings = Object.assign(defaults(data).settings, (s && s.settings) || {});
    // убрать удалённые из конфигурации машины/трассы
    const carIds = new Set(data.cars.map(c => c.id));
    const trackIds = new Set(data.tracks.map(t => t.id));
    this.s.ownedCars = this.s.ownedCars.filter(id => carIds.has(id));
    if (!this.s.ownedCars.length) this.s.ownedCars = [data.cars[0].id];
    if (!carIds.has(this.s.selectedCar)) this.s.selectedCar = this.s.ownedCars[0];
    this.s.ownedTracks = this.s.ownedTracks.filter(id => trackIds.has(id));
    for (const t of data.tracks) if (t.price === 0 && !this.s.ownedTracks.includes(t.id)) this.s.ownedTracks.push(t.id);
    for (const c of data.cars) if (c.price === 0 && !this.s.ownedCars.includes(c.id)) this.s.ownedCars.push(c.id);
    this.write();
  }
  write() {
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) { console.warn('save failed', e); }
  }
  carState(id) {
    const cfg = this.data.cars.find(c => c.id === id);
    if (!this.s.cars[id]) {
      this.s.cars[id] = { upgrades: {}, color: cfg ? cfg.color : '#cc2222', ownedColors: [] };
    }
    const st = this.s.cars[id];
    for (const k of UPGRADE_KEYS) if (typeof st.upgrades[k] !== 'number') st.upgrades[k] = 0;
    if (!st.ownedColors) st.ownedColors = [];
    if (!st.plate) st.plate = randomPlate('ru'); // у каждой машины свой случайный номер
    if (cfg && !st.ownedColors.includes(cfg.color)) st.ownedColors.push(cfg.color);
    return st;
  }
  reset() {
    localStorage.removeItem(KEY);
    location.reload();
  }
}

export function upgradePrice(carCfg, level /* следующий уровень 1..5 */) {
  return Math.round((800 + carCfg.price * 0.05) * level / 50) * 50;
}

// Итоговые характеристики машины с учётом прокачки
export function effectiveStats(carCfg, upgrades) {
  const s = carCfg.stats, u = upgrades || {};
  const L = k => u[k] || 0;
  return {
    topSpeed: s.topSpeed * (1 + 0.04 * L('topSpeed')),
    accel: s.accel * (1 + 0.06 * L('accel')),
    handling: Math.min(12, s.handling * (1 + 0.05 * L('handling'))),
    braking: Math.min(12, s.braking * (1 + 0.06 * L('braking'))),
    nitro: s.nitro * (1 + 0.08 * L('nitro')),
    nitroRecharge: 1 / (1 + 0.1 * L('nitro')),
    mass: s.mass * (1 + 0.07 * L('mass')),
  };
}
