// Точка входа: меню, гараж, выбор карты, запуск гонки
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { texMat, texturesReady } from './materials.js';
import { Save, UPGRADE_KEYS, UPGRADE_NAMES, MAX_UPGRADE, upgradePrice, effectiveStats } from './save.js';
import { loadCarProto, makeCarObject } from './assets.js';
import { Track } from './track.js';
import { PLATE_COUNTRIES, randomPlate, cleanPlate, drawPlate, setCarPlates } from './plates.js';
import { Race, CAMERA_NAMES, rewardFor, fmtLap } from './race.js';
import { Audio } from './audio.js';

const DATA = window.GAME_DATA;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const save = new Save(DATA);
const audio = new Audio();
audio.setVolume(save.s.settings.sound);
audio.setMusicVolume(save.s.settings.music);
const fmtMoney = v => v.toLocaleString('ru-RU') + ' ₽';

// ---------------- Движок ----------------
const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const engine = { renderer, pmrem, envMap: pmrem.fromScene(new RoomEnvironment(), 0.04).texture };
// постобработка: мягкое свечение ярких мест (фары, солнце, нитро)
const composerRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, composerRT);
const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.88);
composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(new OutputPass());

function applyQuality() {
  const q = save.s.settings.quality;
  const pr = q === 'low' ? 0.75 : q === 'medium' ? Math.min(1.25, devicePixelRatio) : Math.min(2, devicePixelRatio);
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = q !== 'low';
  resize();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
  const a = innerWidth / innerHeight;
  garage.camera.aspect = a; garage.camera.updateProjectionMatrix();
  if (race) { race.camera.aspect = a; race.camera.updateProjectionMatrix(); }
  const rc = $('#raindrops'); rc.width = innerWidth; rc.height = innerHeight;
}
addEventListener('resize', resize);

// ---------------- Экраны ----------------
let current = 'loading';
function show(id) {
  for (const s of $$('.screen')) s.classList.toggle('show', s.id === id || (id === 'pause' && s.id === 'hud') || (id === 'results' && s.id === 'hud'));
  current = id;
  updateMoney();
  if (id === 'menu') { garage.showCar(save.s.selectedCar); $('.menu-car-name').textContent = carCfg(save.s.selectedCar).name; }
  if (id === 'garage') renderGarage();
  if (id === 'tracks') renderTracks();
  if (id === 'settings') renderSettings();
}
function msg(text) { const m = $('#msg'); m.textContent = text; m.classList.add('on'); clearTimeout(msg.t); msg.t = setTimeout(() => m.classList.remove('on'), 2200); }
function updateMoney() { for (const m of $$('.money')) m.textContent = fmtMoney(save.s.money); }
const carCfg = id => DATA.cars.find(c => c.id === id) || DATA.cars[0];
document.addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go) { audio.ensure(); audio.playMusic(DATA.assets.music); show(go.dataset.go); }
});
// иконки из файлов, если заданы
for (const el of $$('[data-icon]')) { const p = DATA.assets.icons[el.dataset.icon]; if (p) el.innerHTML = `<img src="${p}" alt="">`; }
if (DATA.assets.logo) $('#logo').innerHTML = `<img src="${DATA.assets.logo}" alt="">`;

// ---------------- Гараж (3D-витрина) ----------------
const garage = {
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(38, 1, 0.1, 500),
  holder: new THREE.Group(),
  current: null, carId: null, t: 0,
  init() {
    const s = this.scene;
    s.background = new THREE.Color('#0e1219');
    s.environment = engine.envMap; s.environmentIntensity = 0.6;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), texMat('concrete_pavement', { repeat: 12, color: '#3a3f48' }));
    floor.receiveShadow = true; s.add(floor);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.3, 0.12, 64), new THREE.MeshStandardMaterial({ color: '#2a303b', roughness: 0.25, metalness: 0.7 }));
    disc.position.y = 0.06; disc.receiveShadow = true; this.holder.add(disc);
    this.holder.position.y = 0;
    s.add(this.holder);
    const key = new THREE.SpotLight('#ffffff', 60, 40, 0.6, 0.8, 1.5);
    key.position.set(6, 10, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    s.add(key, new THREE.HemisphereLight('#9fb4d8', '#20242c', 0.6));
    const rim = new THREE.DirectionalLight('#ffb070', 1.2); rim.position.set(-8, 4, -6); s.add(rim);
    this.camera.position.set(7.5, 2.6, 7.5);
    this.camera.lookAt(0, 0.6, 0);
  },
  async showCar(id, color) {
    const cfg = carCfg(id);
    const st = save.carState(id);
    const col = color || st.color;
    if (this.carId === id && this.current) { this.current.paint.color.set(col); this.plate(shownPlateFor(id, st)); return; }
    this.carId = id;
    const proto = await loadCarProto(cfg);
    if (this.carId !== id) return;
    if (this.current) this.holder.remove(this.current.root);
    this.current = makeCarObject(proto, col);
    this.proto = proto; this.shownPlate = null; this.plate(shownPlateFor(id, st));
    this.current.root.position.y = 0.12;
    this.holder.add(this.current.root);
  },
  paint(color) { if (this.current) this.current.paint.color.set(color); },
  plate(p) {
    if (!this.current || !p) return;
    const key = p.country + '|' + p.text;
    if (this.shownPlate === key) return;
    this.shownPlate = key; setCarPlates(this.current, this.proto, p, carCfg(this.carId).plateShift);
  },
  render(dt) {
    this.t += dt;
    this.holder.rotation.y += dt * 0.35;
    const offs = current === 'garage' ? new THREE.Vector3(1.2, 0, 0) : new THREE.Vector3(-2.2, 0, 0);
    this.camera.position.set(7.5 + offs.x, 2.4, 7.5 - offs.x);
    this.camera.lookAt(offs.x * 0.7, 0.6, -offs.x * 0.7);
    renderer.render(this.scene, this.camera);
  },
};
garage.init();

let garageSel = save.s.selectedCar;
function statRows(cfg, st, owned) {
  const base = effectiveStats(cfg, {}), cur = effectiveStats(cfg, st.upgrades);
  const norm = { topSpeed: 480, accel: 16, handling: 12, braking: 12, nitro: 13, mass: 2600 };
  const fmt = { topSpeed: v => Math.round(v) + ' км/ч', accel: v => v.toFixed(1), handling: v => v.toFixed(1), braking: v => v.toFixed(1), nitro: v => v.toFixed(1), mass: v => Math.round(v) + ' кг' };
  return UPGRADE_KEYS.map(k => {
    const lvl = st.upgrades[k];
    const price = lvl < MAX_UPGRADE ? upgradePrice(cfg, lvl + 1) : 0;
    const pips = Array.from({ length: MAX_UPGRADE }, (_, i) => `<span class="pip ${i < lvl ? 'on' : ''}"></span>`).join('');
    const b = Math.min(1, base[k] / norm[k]) * 100, c = Math.min(1, cur[k] / norm[k]) * 100;
    const btn = !owned ? '' : lvl >= MAX_UPGRADE ? '<span class="tag-ok">MAX</span>' :
      `<button class="up-btn" data-up="${k}" ${save.s.money < price ? 'disabled' : ''}>+ ${fmtMoney(price)}</button>`;
    return `<div class="stat"><div class="stat-top"><span>${UPGRADE_NAMES[k]}: <b>${fmt[k](cur[k])}</b></span><span><span class="pips">${pips}</span>${btn}</span></div>
      <div class="stat-bar"><div style="width:${b}%"></div><div class="up" style="left:${b}%;width:${Math.max(0, c - b)}%"></div></div></div>`;
  }).join('');
}
function renderGarage() {
  const list = $('#car-list');
  list.innerHTML = DATA.cars.map(c => {
    const owned = save.s.ownedCars.includes(c.id);
    const right = save.s.selectedCar === c.id ? '<span class="sel">✔ выбрана</span>' : owned ? '<span class="sel" style="color:#aaa">есть</span>' : `<span class="pr">${fmtMoney(c.price)}</span>`;
    return `<div class="car-item ${c.id === garageSel ? 'active' : ''}" data-car="${c.id}"><div><div class="nm">${c.name}</div><div class="cl">${c.klass}</div></div>${right}</div>`;
  }).join('');
  const cfg = carCfg(garageSel), st = save.carState(cfg.id), owned = save.s.ownedCars.includes(cfg.id);
  $('#g-name').textContent = cfg.name; $('#g-class').textContent = cfg.klass;
  const act = $('#g-action');
  if (!owned) act.innerHTML = `<div class="action-row"><button class="btn primary" id="buy-car" ${save.s.money < cfg.price ? 'disabled' : ''}>Купить за ${fmtMoney(cfg.price)}</button></div>`;
  else if (save.s.selectedCar !== cfg.id) act.innerHTML = `<div class="action-row"><button class="btn primary" id="pick-car">Выбрать для гонки</button></div>`;
  else act.innerHTML = `<div class="tag-ok">Эта машина выбрана для гонки</div>`;
  $('#g-stats').innerHTML = statRows(cfg, st, owned);
  $('#paint-price').textContent = `(${fmtMoney(DATA.paints.price)} за новый цвет)`;
  $('#g-paints').innerHTML = DATA.paints.colors.concat(st.ownedColors.filter(h => !DATA.paints.colors.some(p => p.hex === h)).map(h => ({ name: 'Заводской', hex: h })))
    .map(p => `<div class="paint ${st.color === p.hex ? 'cur' : ''} ${st.ownedColors.includes(p.hex) ? '' : 'locked'}" title="${p.name}" data-paint="${p.hex}" style="background:${p.hex}"></div>`).join('');
  renderPlate(cfg, st, owned);
  garage.showCar(cfg.id);
  updateMoney();
}
// черновик номера, который игрок сейчас редактирует (ещё не оплачен)
let plateDraft = null;
function shownPlateFor(id, st) { return plateDraft && plateDraft.car === id ? plateDraft : st.plate; }
function plateImg(p) { return drawPlate(p, false, 300).toDataURL(); }
function renderPlate(cfg, st, owned) {
  const box = $('#g-plate');
  $('#plate-price').textContent = `(смена номера или страны — ${fmtMoney(DATA.plates.price)})`;
  if (!owned) { plateDraft = null; box.innerHTML = '<div class="plate-hint">После покупки машина получит случайный номер.</div>'; return; }
  if (!plateDraft || plateDraft.car !== cfg.id) plateDraft = { car: cfg.id, country: st.plate.country, text: st.plate.text };
  const c = PLATE_COUNTRIES[plateDraft.country];
  box.innerHTML = `<div class="plate-box"><img id="plate-img" alt="">
    <div class="plate-row"><select id="plate-country">${Object.entries(PLATE_COUNTRIES).map(([k, v]) => `<option value="${k}" ${k === plateDraft.country ? 'selected' : ''}>${v.name}</option>`).join('')}</select>
    <input id="plate-text" maxlength="${c.max}" value="${plateDraft.text}" spellcheck="false" autocomplete="off">
    <button class="btn small" id="plate-rand" title="Случайный номер">🎲</button></div>
    <div class="plate-row" id="plate-act"></div>
    <div class="plate-hint">Пример для страны «${c.name}»: ${c.example}</div></div>`;
  updatePlateUI(st);
}
function updatePlateUI(st) {
  const changed = plateDraft.country !== st.plate.country || plateDraft.text !== st.plate.text;
  $('#plate-img').src = plateImg(plateDraft);
  $('#plate-act').innerHTML = changed ? `<button class="btn small primary" id="plate-buy" ${save.s.money < DATA.plates.price ? 'disabled' : ''}>Поставить номер за ${fmtMoney(DATA.plates.price)}</button><button class="btn small" id="plate-cancel">Отмена</button>` : '<span class="plate-hint">Это ваш номер. Выберите страну или впишите свой номер.</span>';
  garage.plate(changed ? plateDraft : st.plate);
}
$('#garage').addEventListener('change', e => {
  if (e.target.id !== 'plate-country' || !plateDraft) return;
  plateDraft.country = e.target.value; plateDraft.text = randomPlate(plateDraft.country).text;
  const cfg = carCfg(garageSel); renderPlate(cfg, save.carState(cfg.id), true);
});
$('#garage').addEventListener('input', e => {
  if (e.target.id !== 'plate-text' || !plateDraft) return;
  plateDraft.text = cleanPlate(plateDraft.country, e.target.value);
  updatePlateUI(save.carState(carCfg(garageSel).id));
});
$('#garage').addEventListener('focusout', e => {
  if (e.target.id === 'plate-text' && plateDraft) e.target.value = plateDraft.text;
});
$('#garage').addEventListener('click', e => {
  const it = e.target.closest('[data-car]');
  if (it) { garageSel = it.dataset.car; renderGarage(); return; }
  const cfg = carCfg(garageSel), st = save.carState(cfg.id), owned = save.s.ownedCars.includes(cfg.id);
  if (e.target.id === 'buy-car') {
    if (save.s.money >= cfg.price) { save.s.money -= cfg.price; save.s.ownedCars.push(cfg.id); st.plate = randomPlate('ru'); plateDraft = null; save.s.selectedCar = cfg.id; save.write(); msg(`Куплено: ${cfg.name}`); renderGarage(); }
    return;
  }
  if (e.target.id === 'pick-car') { save.s.selectedCar = cfg.id; save.write(); renderGarage(); return; }
  if (e.target.id === 'plate-rand' && plateDraft) { plateDraft.text = randomPlate(plateDraft.country).text; renderPlate(cfg, st, owned); return; }
  if (e.target.id === 'plate-cancel') { plateDraft = null; renderPlate(cfg, st, owned); return; }
  if (e.target.id === 'plate-buy' && plateDraft) {
    const pc = PLATE_COUNTRIES[plateDraft.country];
    if (plateDraft.text.replace(/[\s-]/g, '').length < Math.min(4, pc.max)) { msg('Номер слишком короткий'); return; }
    if (save.s.money < DATA.plates.price) { msg('Не хватает денег на новый номер'); return; }
    save.s.money -= DATA.plates.price; st.plate = { country: plateDraft.country, text: plateDraft.text }; save.write();
    msg('Новый номер поставлен'); plateDraft = null; renderGarage(); return;
  }
  const up = e.target.closest('[data-up]');
  if (up && owned) {
    const k = up.dataset.up, lvl = st.upgrades[k];
    const price = upgradePrice(cfg, lvl + 1);
    if (lvl < MAX_UPGRADE && save.s.money >= price) { save.s.money -= price; st.upgrades[k] = lvl + 1; save.write(); msg(`${UPGRADE_NAMES[k]}: уровень ${lvl + 1}`); renderGarage(); }
    return;
  }
  const pt = e.target.closest('[data-paint]');
  if (pt) {
    const hex = pt.dataset.paint;
    if (!owned) { garage.paint(hex); msg('Сначала купите машину'); return; }
    if (st.ownedColors.includes(hex)) { st.color = hex; save.write(); garage.paint(hex); renderGarage(); return; }
    if (save.s.money >= DATA.paints.price) { save.s.money -= DATA.paints.price; st.ownedColors.push(hex); st.color = hex; save.write(); garage.paint(hex); msg('Машина перекрашена'); renderGarage(); }
    else { garage.paint(hex); msg('Не хватает денег на покраску'); setTimeout(() => garage.paint(st.color), 1500); }
  }
});

// ---------------- Трассы ----------------
const trackCache = new Map();
function trackInfo(def) {
  if (!trackCache.has(def.id)) trackCache.set(def.id, new Track(def, DATA.locations[def.location]));
  return trackCache.get(def.id);
}
function trackPreview(def, tr) {
  const c = document.createElement('canvas'); c.width = 560; c.height = 300;
  const g = c.getContext('2d'); const loc = DATA.locations[def.location];
  const gr = g.createLinearGradient(0, 0, 0, 300); gr.addColorStop(0, loc.skyDay[0]); gr.addColorStop(1, loc.ground);
  g.fillStyle = gr; g.fillRect(0, 0, 560, 300);
  const b = tr.bounds, sx = b.max.x - b.min.x, sz = b.max.z - b.min.z, s = Math.min(500 / sx, 250 / sz);
  g.lineWidth = 9; g.strokeStyle = 'rgba(20,22,26,.85)'; g.lineJoin = 'round'; g.beginPath();
  tr.pts.forEach((p, i) => { const x = 280 + (p.x - b.min.x - sx / 2) * s, y = 150 + (p.z - b.min.z - sz / 2) * s; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.stroke(); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke();
  return c;
}
let chosenTrack = null;
function renderTracks() {
  const grid = $('#track-grid'); grid.innerHTML = '';
  for (const def of DATA.tracks) {
    const tr = trackInfo(def), owned = save.s.ownedTracks.includes(def.id), loc = DATA.locations[def.location];
    const card = document.createElement('div');
    card.className = 'track-card' + (owned ? '' : ' locked');
    const prevPath = DATA.assets.trackPreviews && DATA.assets.trackPreviews[def.id];
    card.innerHTML = `<div class="prev"></div><div class="body"><div class="nm">${def.name}</div>
      <div class="meta">${loc.name} · круг ${(tr.length / 1000).toFixed(1)} км · до ${tr.maxBots} ботов</div>
      <div class="rec">🏆 Рекорд круга: ${save.s.records && save.s.records[def.id] ? fmtLap(save.s.records[def.id].lap) : 'ещё нет'}</div>
      <div class="buy">${owned ? '<span class="tag-ok">Открыта</span><span>Выбрать →</span>' : `<span>${fmtMoney(def.price)}</span><button class="btn small primary" ${save.s.money < def.price ? 'disabled' : ''}>Купить</button>`}</div></div>`;
    if (prevPath) card.querySelector('.prev').innerHTML = `<img src="${prevPath}" alt="">`;
    else card.querySelector('.prev').appendChild(trackPreview(def, tr));
    card.addEventListener('click', e => {
      if (!owned) {
        if (e.target.tagName === 'BUTTON' && save.s.money >= def.price) { save.s.money -= def.price; save.s.ownedTracks.push(def.id); save.write(); msg(`Открыта трасса: ${def.name}`); renderTracks(); }
        else if (e.target.tagName !== 'BUTTON') msg(`Трасса закрыта. Цена: ${fmtMoney(def.price)}`);
        return;
      }
      chosenTrack = def; openSetup();
    });
    grid.appendChild(card);
  }
  updateMoney();
}
function openSetup() {
  const def = chosenTrack, tr = trackInfo(def);
  $('#setup-title').textContent = def.name;
  const rec = save.s.records && save.s.records[def.id];
  $('#setup-info').textContent = `${DATA.locations[def.location].name} · круг ${(tr.length / 1000).toFixed(1)} км · рекорд круга: ${rec ? fmtLap(rec.lap) : 'ещё нет'}`;
  const bots = $('#bots'), laps = $('#laps');
  bots.max = tr.maxBots; laps.max = tr.maxLaps;
  const last = save.s.lastSetup && save.s.lastSetup[def.id];
  bots.value = Math.min(tr.maxBots, last ? last.bots : Math.min(8, tr.maxBots));
  laps.value = Math.min(tr.maxLaps, last ? last.laps : 3);
  const upd = () => {
    $('#bots-val').textContent = `${bots.value} (максимум для этой карты — ${tr.maxBots})`;
    const mins = Math.max(1, Math.round(tr.estLapTime * laps.value / 60));
    $('#laps-val').textContent = `${laps.value} (до ${tr.maxLaps})`;
    $('#setup-est').textContent = `Примерно ${mins} мин. Награда за 1-е место: ${fmtMoney(rewardFor(def, +laps.value, +bots.value, 1))}`;
  };
  bots.oninput = laps.oninput = upd; upd();
  show('setup');
}
$('#start-race').addEventListener('click', () => {
  save.s.lastSetup = save.s.lastSetup || {};
  save.s.lastSetup[chosenTrack.id] = { bots: +$('#bots').value, laps: +$('#laps').value };
  save.write();
  startRace(chosenTrack, +$('#bots').value, +$('#laps').value);
});

// ---------------- Настройки ----------------
function renderSettings() {
  const s = save.s.settings;
  $('#set-quality').value = s.quality; $('#set-sound').value = s.sound; $('#set-music').value = s.music; $('#set-camera').value = s.camera;
  $('#reset-progress').textContent = 'Сбросить прогресс';
}
$('#set-quality').onchange = e => { save.s.settings.quality = e.target.value; save.write(); applyQuality(); };
$('#set-sound').oninput = e => { save.s.settings.sound = +e.target.value; audio.setVolume(+e.target.value); save.write(); };
$('#set-music').oninput = e => { save.s.settings.music = +e.target.value; audio.setMusicVolume(+e.target.value); save.write(); };
$('#set-camera').onchange = e => { save.s.settings.camera = e.target.value; save.write(); };
$('#reset-progress').onclick = e => {
  if (e.target.dataset.confirm) save.reset();
  else { e.target.dataset.confirm = '1'; e.target.textContent = 'Точно? Нажмите ещё раз'; setTimeout(() => { delete e.target.dataset.confirm; e.target.textContent = 'Сбросить прогресс'; }, 3000); }
};

// ---------------- Гонка ----------------
const keys = { w: false, a: false, s: false, d: false, shift: false, space: false };
let race = null, paused = false, lastRaceArgs = null;
const ui = {
  countdown(text) { const el = $('#h-count'); el.textContent = text; el.classList.add('on'); clearTimeout(ui._ct); ui._ct = setTimeout(() => el.classList.remove('on'), text.length > 2 ? 900 : 700); },
  banner(text) { ui.countdown(text); },
  weather(text) { toast('#h-weather', text, 3500); },
  record(text) { toast('#h-record', text, 4000); },
  hud(h) {
    $('#h-place').textContent = h.place; $('#h-total').textContent = h.total;
    $('#h-lap').textContent = `${h.lap}/${h.laps}`;
    const m = Math.floor(h.time / 60), s = (h.time % 60).toFixed(1).padStart(4, '0');
    $('#h-time').textContent = `${m}:${s}`;
    $('#h-laptime').textContent = h.lapTime != null ? `Круг: ${fmtLap(h.lapTime)}` : '';
    $('#h-best').textContent = `Рекорд: ${fmtLap(h.bestLap)}`;
    $('#h-speed').textContent = Math.round(h.speed);
    const nb = $('#h-nitro');
    nb.style.width = (h.nitro * 100).toFixed(1) + '%';
    nb.className = h.nitroState === 'active' ? 'active' : h.nitroState === 'recharge' ? 'recharge' : '';
    $('#h-nitro-text').textContent = h.nitroState === 'ready' ? 'НИТРО ГОТОВО' : h.nitroState === 'active' ? 'НИТРО!' : `ПЕРЕЗАРЯДКА ${Math.round(h.nitro * 100)}%`;
    $('#h-wrong').style.display = h.wrong ? 'block' : 'none';
    const dr = $('#h-drift');
    if (h.drift && h.drift.chain > 5) { dr.textContent = `ДРИФТ +${Math.round(h.drift.chain)}`; dr.classList.add('on'); }
    else dr.classList.remove('on');
    $('#h-drift-total').textContent = h.drift && h.drift.total ? `Очки дрифта: ${h.drift.total}` : '';
    if (race) race.drawMinimap(minimapCtx);
  },
};
const minimapCtx = $('#minimap').getContext('2d');
function toast(sel, text, ms) { const el = $(sel); el.textContent = text; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), ms); }

async function startRace(def, bots, laps) {
  lastRaceArgs = [def, bots, laps];
  audio.ensure();
  if (race) { race.dispose(); race = null; }
  show('loading'); $('#loadtext').textContent = 'Строим трассу…'; $('#loadbar').style.width = '0%';
  await new Promise(r => setTimeout(r, 30));
  const r = new Race(engine, {
    data: DATA, save, trackDef: def, bots, laps, ui, audio, keys,
    onFinish: res => finishRace(res),
  });
  await r.init(p => { $('#loadbar').style.width = Math.round(p * 100) + '%'; $('#loadtext').textContent = p < 0.3 ? 'Строим трассу…' : 'Загружаем машины…'; });
  race = r; paused = false;
  resize();
  // прогреть шейдеры, чтобы не было рывка на старте
  renderer.compile(race.scene, race.camera);
  show('hud');
  audio.engineStart();
  const w = race.weather;
  toast('#h-weather', `${w.night ? 'Ночь' : 'День'} · ${w.rain ? 'Дождь' : 'Ясно'} · ${CAMERA_NAMES[race.camMode]} камера (C — сменить)`, 4500);
  $('#raindrops').style.display = w.rain ? 'block' : 'none';
  drops.length = 0;
}
function finishRace(res) {
  save.s.money += res.money; save.s.stats.races++; if (res.place === 1) save.s.stats.wins++;
  save.write();
  audio.engineStop();
  $('#r-place').textContent = `${res.place}-е место`;
  $('#r-money').innerHTML = '+ ' + fmtMoney(res.money) + (res.driftMoney ? `<div style="font-size:14px;opacity:.8">за место ${fmtMoney(res.placeMoney)} · за дрифт ${fmtMoney(res.driftMoney)}</div>` : '');
  $('#r-table').innerHTML = res.rows.map(r => {
    const t = r.time != null ? `${Math.floor(r.time / 60)}:${(r.time % 60).toFixed(1).padStart(4, '0')}` : `${Math.round(r.progress * 100)}% дистанции`;
    return `<div class="res-row ${r.isPlayer ? 'me' : ''}"><span>${r.place}</span><span>${r.name}</span><span>${r.car}</span><span>${t}</span></div>`;
  }).join('');
  show('results');
}
function exitRace() {
  if (race) { race.dispose(); race = null; }
  $('#raindrops').style.display = 'none';
  paused = false;
  show('menu');
}
$('#r-menu').onclick = exitRace;
$('#r-again').onclick = () => startRace(...lastRaceArgs);
$('#p-resume').onclick = () => { paused = false; show('hud'); };
$('#p-restart').onclick = () => startRace(...lastRaceArgs);
$('#p-menu').onclick = exitRace;

const KEYMAP = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ShiftLeft: 'shift', Space: 'space' };
addEventListener('keydown', e => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; if (race) e.preventDefault(); }
  if (e.code === 'KeyC' && race && !paused && !e.repeat) { const m = race.cycleCamera(); toast('#h-camera', 'Камера: ' + CAMERA_NAMES[m], 1200); }
  if (e.code === 'Escape' && race && race.state !== 'done') { paused = !paused; show(paused ? 'pause' : 'hud'); }
});
addEventListener('keyup', e => { if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (race && race.state !== 'done' && !paused) { paused = true; show('pause'); } });

// капли на экране в дождь
const drops = [];
const dropCtx = $('#raindrops').getContext('2d');
function drawDrops(dt) {
  const c = dropCtx, W = innerWidth, H = innerHeight;
  c.clearRect(0, 0, W, H);
  const speed = race ? Math.abs(race.player.fwd) : 0;
  if (drops.length < 60 && Math.random() < dt * 25) drops.push({ x: Math.random() * W, y: Math.random() * H, r: 3 + Math.random() * 10, life: 1.5 + Math.random() * 2.5, t: 0 });
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]; d.t += dt;
    d.y += dt * (8 + speed * 0.6) * (d.r / 8); d.x += (d.x - W / 2) * dt * speed * 0.004;
    const a = Math.max(0, 1 - d.t / d.life);
    if (a <= 0 || d.y > H + 20) { drops.splice(i, 1); continue; }
    const g = c.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, 1, d.x, d.y, d.r);
    g.addColorStop(0, `rgba(255,255,255,${0.35 * a})`); g.addColorStop(0.7, `rgba(200,215,230,${0.12 * a})`); g.addColorStop(1, `rgba(40,50,60,${0.25 * a})`);
    c.fillStyle = g; c.beginPath(); c.ellipse(d.x, d.y, d.r * 0.85, d.r, 0, 0, Math.PI * 2); c.fill();
  }
}

// ---------------- Главный цикл ----------------
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (race && current !== 'loading') {
    if (!paused && race.state !== 'done') race.update(dt);
    if (save.s.settings.quality !== 'low') { renderPass.scene = race.scene; renderPass.camera = race.camera; composer.render(dt); }
    else renderer.render(race.scene, race.camera);
    if (race.weather.rain && !paused) drawDrops(dt);
  } else if (current !== 'loading') {
    garage.render(dt);
  }
}
window.__game = { save, get race() { return race; }, startRace, DATA, keys, show, garage, renderer };

// ---------------- Старт ----------------
(async () => {
  applyQuality();
  $('#loadtext').textContent = 'Загружаем машину…';
  show('loading');
  await garage.showCar(save.s.selectedCar);
  await texturesReady();
  $('#loadbar').style.width = '100%';
  show('menu');
  requestAnimationFrame(frame);
})();
