// =====================================================================
//  МАШИНЫ ИГРЫ
//  Этот файл можно править в Блокноте. После правки просто обновите
//  страницу игры (F5). Ничего собирать не нужно.
//
//  name      — название в игре (вымышленное)
//  price     — цена в магазине (0 = есть с самого начала)
//  body      — файл кузова (.glb)
//  wheels    — файл колёс (.glb), можно оставить пустым "" — тогда колёса
//              будут простыми цилиндрами
//  axes      — как повёрнута модель в файле:
//                "z-up,-x-forward" — так сделаны присланные модели
//                "y-up,+z-forward" — стандарт glTF (верх Y, перед по Z)
//  paintMaterial — номер материала кузова, который перекрашивается
//  color     — заводской цвет
//  stats     — характеристики:
//                topSpeed  максимальная скорость, км/ч
//                accel     разгон (м/с², больше = резвее)
//                handling  управляемость 1–10
//                braking   тормоза 1–10
//                nitro     нитро 1–10
//                mass      масса, кг (тяжёлую машину труднее оттолкнуть)
//  plateShift — сдвинуть номер вверх/вниз в метрах, например { rear: 0.1, front: -0.05 }
// =====================================================================
window.GAME_DATA = window.GAME_DATA || {};
window.GAME_DATA.cars = [
  { id: "kestrel", plateShift: { rear: 0.2 },  name: "Kestrel R",    klass: "Хот-хэтч",  price: 0,
    body: "assets/cars/n01_milano_95.glb", wheels: "", length: 3.9, autoWheels: true, keepMaterials: true,
    axes: "y-up,+x-forward", paintName: "Milano95_Bodymat", color: "#0f3b37",
    stats: { topSpeed: 240, accel: 7.0, handling: 6.0, braking: 6.0, nitro: 5, mass: 1400 } },
  { id: "orbis",    name: "Orbis R",      klass: "Хот-хэтч",  price: 6000,
    body: "assets/cars/n02_ace_11.glb", wheels: "", length: 4.0, autoWheels: true, keepMaterials: true,
    axes: "y-up,+x-forward", paintName: "Ace11_Bodymat", color: "#e0a000",
    stats: { topSpeed: 245, accel: 7.3, handling: 6.5, braking: 6.0, nitro: 5, mass: 1500 } },
  { id: "tundra",   name: "Tundra STX",   klass: "Ралли-хэтч", price: 10000,
    body: "assets/cars/n03_asti_stradale_89.glb", wheels: "", length: 3.9, autoWheels: true, keepMaterials: true,
    axes: "y-up,+x-forward", paintName: "APGRPA89_Bodymat", color: "#7a0d12",
    stats: { topSpeed: 250, accel: 7.6, handling: 7.0, braking: 6.0, nitro: 6, mass: 1550 } },
  { id: "zephyr",  plateShift: { rear: -0.1 },   name: "Zephyr 37",    klass: "Спорт-купе", price: 15000,
    body: "assets/cars/n04_azura.glb", wheels: "", length: 4.45, autoWheels: true, keepMaterials: true,
    axes: "y-up,+z-forward", paintName: "Azura_Body", color: "#e8c21a",
    stats: { topSpeed: 260, accel: 7.7, handling: 6.5, braking: 6.5, nitro: 6, mass: 1500 } },
  { id: "raptor",   name: "Raptor GT",    klass: "Спорт-купе", price: 22000,
    body: "assets/cars/n05_jdm_sport_99.glb", wheels: "", length: 4.6, autoWheels: true, keepMaterials: true,
    axes: "y-up,+x-forward", paintName: "Gallo99_Bodymat", color: "#1a3fa0",
    stats: { topSpeed: 270, accel: 8.2, handling: 7.0, braking: 7.0, nitro: 6, mass: 1550 } },
  { id: "vandal",   name: "Vandal C4",    klass: "Маслкар", price: 30000,
    body: "assets/cars/n06_phoenix_455.glb", wheels: "", length: 4.9, autoWheels: true, keepMaterials: true,
    axes: "y-up,+x-forward", paintName: "Phoenix445_Bodymat", color: "#16161a",
    stats: { topSpeed: 285, accel: 8.6, handling: 7.0, braking: 7.0, nitro: 6, mass: 1700 } },
  { id: "stinger",  name: "Stinger Z8",   klass: "Спорт-купе",  price: 42000,
    body: "assets/cars/n07_nfr_90.glb", wheels: "", length: 4.4, autoWheels: true, keepMaterials: true,
    axes: "y-up,+x-forward", paintName: "NFR90_Bodymat", color: "#c81e1e",
    stats: { topSpeed: 300, accel: 9.2, handling: 7.5, braking: 7.5, nitro: 7, mass: 1600 } },
  { id: "falke",    name: "Falke RS",     klass: "Суперкар",  price: 55000,
    body: "assets/cars/n08_sport_coupe.glb", wheels: "", length: 4.6, autoWheels: true, keepMaterials: true,
    axes: "y-up,+z-forward", paintName: "^car-body", color: "#b8141c",
    stats: { topSpeed: 305, accel: 9.4, handling: 9.0, braking: 8.5, nitro: 7, mass: 1450 } },
  { id: "ronin",    name: "Ronin GT-X",   klass: "Суперкар",  price: 68000,
    body: "assets/cars/n09_zx_r.glb", wheels: "", length: 4.5, autoWheels: true, keepMaterials: true,
    axes: "y-up,+z-forward", paintName: "^Material_37", color: "#1f9a2a",
    stats: { topSpeed: 310, accel: 9.8, handling: 8.0, braking: 8.0, nitro: 7, mass: 1750 } },
  { id: "corsa",    name: "Corsa P8",     klass: "Суперкар",  price: 85000,
    body: "assets/cars/n10_cheetah.glb", wheels: "", length: 4.2, autoWheels: true, keepMaterials: true,
    axes: "y-up,-z-forward", paintName: "Cheetah_Body", color: "#1d6f96",
    stats: { topSpeed: 330, accel: 10.2, handling: 8.5, braking: 8.5, nitro: 8, mass: 1400 } },
  { id: "toro",     name: "Toro SV",      klass: "Гиперкар",  price: 110000,
    body: "assets/cars/n11_abyss_gt7.glb", wheels: "", length: 4.7, autoWheels: true, keepMaterials: true,
    axes: "y-up,+z-forward", paintName: "^CarPaintMain", color: "#e8e8ea",
    stats: { topSpeed: 345, accel: 10.8, handling: 8.5, braking: 8.5, nitro: 8, mass: 1600 } },
  { id: "fulmine",  name: "Fulmine 76",   klass: "Гиперкар",  price: 140000,
    body: "assets/cars/n12_goblin.glb", wheels: "", length: 4.6, autoWheels: true, keepMaterials: true,
    axes: "y-up,-z-forward", paintName: "^car_body", color: "#1a1a1c",
    stats: { topSpeed: 350, accel: 11.2, handling: 9.0, braking: 9.0, nitro: 8, mass: 1300 } },
  { id: "vento",    name: "Nova Concept", klass: "Концепт",  price: 175000,
    body: "assets/cars/16_Concept_Car.glb", wheels: "", length: 4.45,
    axes: "y-up,+z-forward", paintName: "^Paint 1", keepMaterials: true, color: "#b3122a",
    stats: { topSpeed: 340, accel: 11.6, handling: 9.0, braking: 9.0, nitro: 9, mass: 1600 } },
  { id: "atlas",    name: "Atlas Hyper",  klass: "Гиперкар",  price: 220000,
    body: "assets/cars/n14_s15_hypercar.glb", wheels: "", length: 4.6, autoWheels: true, keepMaterials: true,
    axes: "y-up,+z-forward", paintName: "^body$", color: "#f2f2f2",
    stats: { topSpeed: 400, accel: 11.4, handling: 8.0, braking: 8.5, nitro: 9, mass: 1950 } },
  { id: "aurora",   name: "Aurora X",     klass: "Гиперкар",  price: 280000,
    body: "assets/cars/n15_cfs6.glb", wheels: "", length: 4.8, autoWheels: true, keepMaterials: true,
    axes: "y-up,-x-forward", paintName: "^01_-_Default", color: "#4a4d55",
    stats: { topSpeed: 410, accel: 12.0, handling: 9.5, braking: 9.5, nitro: 10, mass: 1400 } },
];

// Цвета для покраски в гараже и их цена
window.GAME_DATA.paints = {
  price: 1500,
  colors: [
    { name: "Белый", hex: "#f2f2f2" }, { name: "Чёрный", hex: "#111214" },
    { name: "Серебро", hex: "#a9adb3" }, { name: "Графит", hex: "#3c4047" },
    { name: "Красный", hex: "#d0221a" }, { name: "Оранжевый", hex: "#fd7f12" },
    { name: "Жёлтый", hex: "#f0d419" }, { name: "Лайм", hex: "#7ed321" },
    { name: "Зелёный", hex: "#1f8a62" }, { name: "Бирюза", hex: "#17b5b0" },
    { name: "Синий", hex: "#1a3fa0" }, { name: "Голубой", hex: "#3c9bf0" },
    { name: "Фиолетовый", hex: "#6b2fc0" }, { name: "Розовый", hex: "#ea3f8c" },
  ],
};

// Номера: новая машина получает случайный номер бесплатно.
// Сменить номер или страну номера в гараже стоит price.
window.GAME_DATA.plates = { price: 20000 };
