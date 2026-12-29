// =====================================================================
//  ТРАССЫ И ЛОКАЦИИ
//  Пока каждая трасса строится из простых фигур по «зерну» (seed).
//  Когда придёт готовая модель трассы, впишите путь в model:
//    model: "assets/tracks/city.glb"
//  Тогда вместо простых фигур будет показана модель. Линия движения
//  (для ботов, кругов и бортиков) по-прежнему берётся отсюда, поэтому
//  дорога в модели должна идти по ней. Можно задать свою линию точками:
//    points: [[x, z], [x, z], ...]  — замкнутый круг, в метрах.
//
//  size   — радиус трассы в метрах (больше = длиннее круг)
//  width  — ширина дороги, м
//  wiggle — насколько извилистая (0.1 — почти овал, 0.35 — много поворотов)
//  price  — цена (0 = открыта сразу)
//  reward — деньги за 1-е место за один круг при 5 ботах
// =====================================================================
window.GAME_DATA = window.GAME_DATA || {};
window.GAME_DATA.tracks = [
  { id: "city_ring",   name: "Кольцо Ривертаун",  location: "city",       seed: 11, size: 230, width: 17, wiggle: 0.22, price: 0,     reward: 420, model: "" },
  { id: "dune_loop",   name: "Петля Дюн",         location: "desert",     seed: 23, size: 300, width: 18, wiggle: 0.25, price: 5000,  reward: 520, model: "" },
  { id: "pine_run",    name: "Сосновый бор",      location: "forest",     seed: 37, size: 340, width: 16, wiggle: 0.30, price: 9000,  reward: 600, model: "" },
  { id: "harbor",      name: "Гавань Солт-Бэй",   location: "coast",      seed: 41, size: 380, width: 18, wiggle: 0.24, price: 14000, reward: 690, model: "" },
  { id: "alpine",      name: "Горный перевал",    location: "mountains",  seed: 53, size: 420, width: 16, wiggle: 0.33, price: 20000, reward: 800, model: "" },
  { id: "foundry",     name: "Промзона «Литейная»", location: "industrial", seed: 67, size: 450, width: 19, wiggle: 0.27, price: 28000, reward: 900, model: "" },
  { id: "red_canyon",  name: "Красный каньон",    location: "canyon",     seed: 79, size: 520, width: 18, wiggle: 0.30, price: 38000, reward: 1050, model: "" },
  { id: "airfield",    name: "Аэродром «Север»",  location: "airfield",   seed: 83, size: 620, width: 22, wiggle: 0.16, price: 50000, reward: 1200, model: "" },
  { id: "palm_island", name: "Остров Пальм",      location: "tropical",   seed: 97, size: 680, width: 19, wiggle: 0.26, price: 65000, reward: 1400, model: "" },
  { id: "metropolis",  name: "Мегаполис",         location: "metropolis", seed: 101, size: 780, width: 20, wiggle: 0.28, price: 80000, reward: 1650, model: "" },
];

// Локации: текстуры земли, дороги, бортиков, небо и что стоит вокруг.
// Текстуры — имена из папки assets/textures (файлы <имя>_diff/_nor/_rough.jpg, Poly Haven, CC0).
// sky — панорамы неба из assets/sky (Poly Haven, CC0): day, night, rain, rainNight.
// sunUV — где на панораме солнце (0..1), чтобы тени совпадали с небом.
const SKY = {
  clear:   { file: "assets/sky/kloofendal_43d_clear_puresky.jpg",  sunUV: [0.604, 0.234] },
  desert:  { file: "assets/sky/lonely_road_afternoon_puresky.jpg", sunUV: [0.594, 0.398] },
  hills:   { file: "assets/sky/drakensberg_solitary_mountain_puresky.jpg", sunUV: [0.607, 0.289] },
  clouds:  { file: "assets/sky/citrus_orchard_puresky.jpg", sunUV: [0.619, 0.2] },
  sunset:  { file: "assets/sky/belfast_sunset_puresky.jpg", sunUV: [0.68, 0.398] },
  rain:    { file: "assets/sky/kloppenheim_01_puresky.jpg", sunUV: [0.604, 0.3] },
  night:   { file: "assets/sky/kloppenheim_02_puresky.jpg", sunUV: [0.598, 0.3] },
  rainNight: { file: "assets/sky/kloppenheim_07_puresky.jpg", sunUV: [0.59, 0.238] },
};
const skies = day => ({ day: SKY[day], night: SKY.night, rain: SKY.rain, rainNight: SKY.rainNight });

window.GAME_DATA.locations = {
  city:       { name: "Город", sky: skies("clear"), ground: "#9aa0a0", groundTex: "concrete_pavement", groundTile: 6, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#6aa6e8", "#dce9f5"], skyNight: ["#05070f", "#1b2236"],
                props: [{ type: "building", count: 200, colors: ["#8a8f98", "#a7a298", "#6f7884", "#b9b2a6", "#c9c0b0"], h: [12, 45] }, { type: "tree", count: 90 }], lamps: true },
  desert:     { name: "Пустыня", sky: skies("desert"), ground: "#ffffff", groundTex: "sand_01", groundTile: 5, road: "#ffffff", barrier: "#e8dcc0", barrierTex: "concrete_wall_008",
                skyDay: ["#5e9be0", "#f1e0c0"], skyNight: ["#06060c", "#251d22"],
                props: [{ type: "cactus", count: 260 }, { type: "rock", count: 160, colors: ["#d9a070", "#c89060", "#e0b080"] }], lamps: false },
  forest:     { name: "Лес", sky: skies("hills"), ground: "#ffffff", groundTex: "forest_ground_04", groundTile: 5, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#6aa6e8", "#d6e8f2"], skyNight: ["#04070a", "#122019"],
                props: [{ type: "pine", count: 650 }, { type: "rock", count: 60, colors: ["#bbbbbb", "#999999"] }], lamps: false },
  coast:      { name: "Побережье", sky: skies("clouds"), ground: "#ffffff", groundTex: "coast_sand_01", groundTile: 5, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#4e98e6", "#e4f1fa"], skyNight: ["#03060e", "#101d33"],
                water: "#1d5f7e", props: [{ type: "palm", count: 220 }, { type: "building", count: 70, colors: ["#e8e2d4", "#d4c4a8", "#f2efe6"], h: [6, 18] }], lamps: true },
  mountains:  { name: "Горы", sky: skies("hills"), ground: "#ffffff", groundTex: "aerial_grass_rock", groundTile: 14, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#5b98de", "#e6eef5"], skyNight: ["#04060c", "#161c28"],
                props: [{ type: "mountain", count: 34 }, { type: "pine", count: 380 }, { type: "rock", count: 100, colors: ["#bbbbbb", "#a0a0a0"] }], lamps: false },
  industrial: { name: "Промзона", sky: skies("sunset"), ground: "#ffffff", groundTex: "dirty_concrete", groundTile: 6, road: "#ffffff", barrier: "#f2d040", barrierTex: "painted_concrete",
                skyDay: ["#7c9cc0", "#dfe3e6"], skyNight: ["#060608", "#1d1a18"],
                props: [{ type: "building", count: 110, colors: ["#7a6f66", "#8e8a83", "#5c6066", "#9a7b5c"], h: [8, 22] }, { type: "tank", count: 60 }, { type: "chimney", count: 18 }], lamps: true },
  canyon:     { name: "Каньон", sky: skies("desert"), ground: "#ffffff", groundTex: "red_sand", groundTile: 6, road: "#ffffff", barrier: "#e8c8a8", barrierTex: "concrete_wall_008",
                skyDay: ["#5f98d8", "#f2d9b8"], skyNight: ["#07050a", "#2a1815"],
                props: [{ type: "mesa", count: 70 }, { type: "rock", count: 200, colors: ["#d08060", "#c07050", "#e09070"] }, { type: "cactus", count: 60 }], lamps: false },
  airfield:   { name: "Аэродром", sky: skies("sunset"), ground: "#ffffff", groundTex: "leafy_grass", groundTile: 5, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#5d9fe6", "#e8f1f7"], skyNight: ["#03050b", "#141b26"],
                props: [{ type: "hangar", count: 14 }, { type: "tower", count: 3 }, { type: "tree", count: 120 }], lamps: true },
  tropical:   { name: "Тропики", sky: skies("clouds"), ground: "#ffffff", groundTex: "coast_sand_01", groundTile: 5, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#2f90ea", "#d7f0fb"], skyNight: ["#02060d", "#0d2130"],
                water: "#127f96", props: [{ type: "palm", count: 480 }, { type: "rock", count: 70, colors: ["#aaaaaa", "#999999"] }], lamps: false },
  metropolis: { name: "Мегаполис", sky: skies("clear"), ground: "#9aa0a0", groundTex: "concrete_pavement", groundTile: 6, road: "#ffffff", barrier: "#ffffff", barrierTex: "concrete_wall_008",
                skyDay: ["#6a9fdc", "#dde7f0"], skyNight: ["#04050c", "#1a1f33"],
                props: [{ type: "building", count: 380, colors: ["#6e7985", "#8d96a0", "#4f5966", "#a3a8ad", "#3d4652"], h: [25, 120] }, { type: "tree", count: 120 }], lamps: true },
};
// дорога во всех локациях
window.GAME_DATA.roadTex = "asphalt_02";
