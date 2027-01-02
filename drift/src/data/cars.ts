// Все бренды и модели вымышленные: это архетипы классических дрифт-машин.
// Реальные марки требуют лицензий (см. docs/PRODUCTION.md).

export type BodyStyle = "coupe" | "fastback" | "sedan" | "wagon" | "roadster" | "muscle" | "box" | "hyper";
export type Origin = "JDM" | "EU" | "US" | "RU" | "EXCL";
/**
 * "premium" — машина из платного DLC-пакета Steam (см. DLC_PACKS). Название значения оставлено
 * для совместимости с кодом трафика/рендера: DLC-машины не ездят в трафике и не находятся на вылазках.
 */
export type Availability = "shop" | "find" | "rumor" | "premium" | "starter";
/** Привод: задний, полный, передний. */
export type Drive = "RWD" | "AWD" | "FWD";

/**
 * Аэродинамика кузова в стоке (без крыла и обвеса). Коэффициенты отнесены к лобовой площади:
 * F_drag = ½·ρ·Cd·A·v², подъёмная сила на ось F_lift = ½·ρ·Cl·A·v² (Cl > 0 — подъём, < 0 — прижим).
 * Значения — по опубликованным продувкам/паспортам реальных машин того же класса и эпохи
 * (см. docs/PHYSICS_RESEARCH.md, «Аэродинамика и привод по машинам»).
 */
export interface CarAero {
  cd: number;
  /** лобовая площадь, м² */
  area: number;
  clF: number;
  clR: number;
}

/**
 * Полный привод: межосевой дифференциал/муфта.
 * `front` — статическая доля момента на переднюю ось (0 — подключаемый перед, как ATTESA: вся тяга назад,
 * перед получает момент только через муфту, когда зад обгоняет). `coupling` — жёсткость вязкостной
 * муфты/блокировки между осями, Н·м на рад/с разницы средних скоростей осей (на колёсах),
 * `cap` — предел момента муфты, Н·м на колёсах.
 */
export interface AwdSpec {
  front: number;
  coupling: number;
  cap: number;
  /** Мёртвая зона муфты: доля скорости задней оси, после которой она включается (0 — чистая вязкостная). */
  dead?: number;
}

export interface CarSpec {
  id: string;
  brand: string;
  model: string;
  origin: Origin;
  year: number;
  engine: string;
  cylinders: number;
  rotary?: boolean;
  turbo: boolean;
  powerHp: number;
  massKg: number;
  wheelbase: number; // м
  track: number; // м
  weightFront: number; // доля массы на передней оси
  cgHeight: number; // м
  redline: number;
  gears: number[];
  finalDrive: number;
  maxLock: number; // град, сток
  drive: Drive;
  awd?: AwdSpec;
  aero: CarAero;
  body: { style: BodyStyle; length: number; width: number; height: number };
  color: string;
  price: number; // игровые $ (DLC-машины тоже покупаются в салоне за игровые $)
  availability: Availability;
  /** id DLC-пакета, который открывает машину в салоне. */
  dlc?: DlcPackId;
  /** Бесплатный «соперник по классу» с сопоставимым потолком (DLC = сайдгрейд, а не апгрейд). */
  peer?: string;
  tier: 1 | 2 | 3 | 4;
  lore: string;
}

const G5 = [3.62, 2.12, 1.45, 1.1, 0.86];
const G6 = [3.55, 2.2, 1.55, 1.18, 0.96, 0.8];

export const CARS: CarSpec[] = [
  {
    id: "vostok07", brand: "Восток", model: "07", origin: "RU", year: 1982,
    engine: "1.6 I4 атмо", cylinders: 4, turbo: false, powerHp: 76, massKg: 1030,
    wheelbase: 2.42, track: 1.37, weightFront: 0.53, cgHeight: 0.55, redline: 6200,
    gears: G5, finalDrive: 4.1, maxLock: 36,
    drive: "RWD", aero: { cd: 0.48, area: 1.86, clF: 0.18, clR: 0.12 },
    body: { style: "box", length: 4.15, width: 1.62, height: 1.44 }, color: "#c9c3b4",
    price: 2500, availability: "starter", tier: 1,
    lore: "Дедова «семёрка». Заводится с третьего раза, дрифтит с первого. Легенда каждого двора.",
  },
  {
    id: "toraZ86", brand: "Tora", model: "Z86 Trueno-line", origin: "JDM", year: 1985,
    engine: "1.6 I4 атмо 16V", cylinders: 4, turbo: false, powerHp: 130, massKg: 950,
    wheelbase: 2.4, track: 1.36, weightFront: 0.53, cgHeight: 0.5, redline: 7600,
    gears: G5, finalDrive: 4.3, maxLock: 38,
    drive: "RWD", aero: { cd: 0.36, area: 1.82, clF: 0.16, clR: 0.14 },
    body: { style: "fastback", length: 4.2, width: 1.63, height: 1.33 }, color: "#f2f2ee",
    price: 9000, availability: "shop", tier: 1,
    lore: "Лёгкая как пакет из «Пятёрочки». Мощности мало, зато каждый градус угла — твой.",
  },
  {
    id: "kanzenNA", brand: "Kanzen", model: "Roadster NA", origin: "JDM", year: 1990,
    engine: "1.8 I4 атмо", cylinders: 4, turbo: false, powerHp: 131, massKg: 960,
    wheelbase: 2.27, track: 1.41, weightFront: 0.51, cgHeight: 0.46, redline: 7200,
    gears: G5, finalDrive: 4.3, maxLock: 37,
    drive: "RWD", aero: { cd: 0.38, area: 1.74, clF: 0.15, clR: 0.18 },
    body: { style: "roadster", length: 3.95, width: 1.68, height: 1.23 }, color: "#b3121b",
    price: 8000, availability: "shop", tier: 1,
    lore: "Короткая база — вертлявая, как кот на пылесосе. Учит ловить машину руками.",
  },
  {
    id: "hoshiS3", brand: "Hoshi", model: "S3 Fastback", origin: "JDM", year: 1993,
    engine: "1.8 I4 турбо", cylinders: 4, turbo: true, powerHp: 175, massKg: 1220,
    wheelbase: 2.47, track: 1.47, weightFront: 0.55, cgHeight: 0.5, redline: 7000,
    gears: G5, finalDrive: 4.1, maxLock: 38,
    drive: "RWD", aero: { cd: 0.31, area: 1.81, clF: 0.1, clR: 0.12 },
    body: { style: "fastback", length: 4.52, width: 1.69, height: 1.29 }, color: "#3b6fb6",
    price: 14000, availability: "find", tier: 2,
    lore: "Фары-лягушки, турбо-свист и вечный запах сцепления. Чаще всего гниёт в гаражах.",
  },
  {
    id: "hoshiS5", brand: "Hoshi", model: "S5 Coupe", origin: "JDM", year: 1999,
    engine: "2.0 I4 турбо", cylinders: 4, turbo: true, powerHp: 250, massKg: 1250,
    wheelbase: 2.525, track: 1.48, weightFront: 0.55, cgHeight: 0.49, redline: 7200,
    gears: G6, finalDrive: 4.1, maxLock: 38,
    drive: "RWD", aero: { cd: 0.31, area: 1.85, clF: 0.08, clR: 0.06 },
    body: { style: "coupe", length: 4.45, width: 1.7, height: 1.29 }, color: "#e8e8e8",
    price: 22000, availability: "shop", tier: 2,
    lore: "Эталон дрифт-купе. Баланс, на котором учились целые поколения.",
  },
  {
    id: "vogelE3", brand: "Vogel", model: "E-Drei 325", origin: "EU", year: 1995,
    engine: "2.5 I6 атмо", cylinders: 6, turbo: false, powerHp: 192, massKg: 1350,
    wheelbase: 2.7, track: 1.42, weightFront: 0.51, cgHeight: 0.52, redline: 6800,
    gears: G5, finalDrive: 3.9, maxLock: 37,
    drive: "RWD", aero: { cd: 0.31, area: 1.91, clF: 0.14, clR: 0.1 },
    body: { style: "sedan", length: 4.43, width: 1.7, height: 1.39 }, color: "#1b1d22",
    price: 12000, availability: "shop", tier: 2,
    lore: "Рядная шестёрка поёт как оркестр. Длинная база — дрифт плавный и дорогой на вид.",
  },
  {
    id: "kanzenRX7", brand: "Kanzen", model: "RX-Seven FD", origin: "JDM", year: 1993,
    engine: "1.3 ротор твин-турбо", cylinders: 2, rotary: true, turbo: true, powerHp: 255, massKg: 1260,
    wheelbase: 2.425, track: 1.46, weightFront: 0.5, cgHeight: 0.46, redline: 8500,
    gears: G5, finalDrive: 4.1, maxLock: 37,
    drive: "RWD", aero: { cd: 0.31, area: 1.84, clF: 0.08, clR: 0.04 },
    body: { style: "coupe", length: 4.3, width: 1.76, height: 1.23 }, color: "#d9a400",
    price: 30000, availability: "find", tier: 3,
    lore: "Ротор крутится до небес и жрёт масло как не в себя. Найдёшь — береги апексы.",
  },
  {
    id: "kurogane", brand: "Tora", model: "Kurogane JZ", origin: "JDM", year: 1998,
    engine: "2.5 I6 турбо", cylinders: 6, turbo: true, powerHp: 280, massKg: 1470,
    wheelbase: 2.73, track: 1.5, weightFront: 0.54, cgHeight: 0.53, redline: 7000,
    gears: G5, finalDrive: 3.9, maxLock: 38,
    drive: "RWD", aero: { cd: 0.32, area: 2.0, clF: 0.12, clR: 0.12 },
    body: { style: "sedan", length: 4.7, width: 1.75, height: 1.4 }, color: "#5a5e66",
    price: 28000, availability: "shop", tier: 3,
    lore: "Седан для батиных поездок на дачу, который боком едет лучше, чем прямо.",
  },
  {
    id: "vogelTouring", brand: "Vogel", model: "Fünf Touring V8", origin: "EU", year: 2003,
    engine: "4.4 V8 атмо", cylinders: 8, turbo: false, powerHp: 286, massKg: 1700,
    wheelbase: 2.83, track: 1.51, weightFront: 0.53, cgHeight: 0.56, redline: 6500,
    gears: G6, finalDrive: 3.6, maxLock: 36,
    drive: "RWD", aero: { cd: 0.32, area: 2.17, clF: 0.1, clR: 0.14 },
    body: { style: "wagon", length: 4.84, width: 1.8, height: 1.49 }, color: "#2e4a3a",
    price: 26000, availability: "find", tier: 3,
    lore: "Универсал с V8. Отвезёт шкаф в ИКЕА и обратно боком. Обычно стоит на заброшках.",
  },
  {
    id: "ronin86", brand: "Ronin", model: "86 GT", origin: "JDM", year: 2022,
    engine: "2.4 B4 атмо", cylinders: 4, turbo: false, powerHp: 228, massKg: 1270,
    wheelbase: 2.575, track: 1.52, weightFront: 0.53, cgHeight: 0.46, redline: 7400,
    gears: G6, finalDrive: 4.3, maxLock: 37,
    drive: "RWD", aero: { cd: 0.29, area: 1.96, clF: 0.05, clR: 0.02 },
    body: { style: "coupe", length: 4.27, width: 1.78, height: 1.31 }, color: "#1d4fd6",
    price: 32000, availability: "shop", tier: 3,
    lore: "Современная, низкая, честная. Отличная база для тех, кто не хочет чинить проводку.",
  },
  {
    id: "falkonGT", brand: "Falkon", model: "GT 5.0", origin: "US", year: 2018,
    engine: "5.0 V8 атмо", cylinders: 8, turbo: false, powerHp: 450, massKg: 1720,
    wheelbase: 2.72, track: 1.58, weightFront: 0.53, cgHeight: 0.52, redline: 7400,
    gears: G6, finalDrive: 3.55, maxLock: 36,
    drive: "RWD", aero: { cd: 0.36, area: 2.27, clF: 0.1, clR: 0.08 },
    body: { style: "muscle", length: 4.78, width: 1.92, height: 1.38 }, color: "#c4361a",
    price: 42000, availability: "shop", tier: 4,
    lore: "Американский молоток. Дыма столько, что соседи вызывают пожарных.",
  },
  {
    id: "supreme4", brand: "Tora", model: "Supreme IV", origin: "JDM", year: 1997,
    engine: "3.0 I6 твин-турбо", cylinders: 6, turbo: true, powerHp: 320, massKg: 1510,
    wheelbase: 2.55, track: 1.52, weightFront: 0.53, cgHeight: 0.5, redline: 6900,
    gears: G6, finalDrive: 3.3, maxLock: 37,
    drive: "RWD", aero: { cd: 0.31, area: 1.89, clF: 0.05, clR: -0.01 },
    body: { style: "coupe", length: 4.52, width: 1.81, height: 1.27 }, color: "#e85c0d",
    price: 48000, availability: "rumor", tier: 4,
    lore: "Мотор, который держит тысячу сил и не морщится. Ходят слухи, что одна такая стоит в частном гараже.",
  },
  {
    id: "corvoC", brand: "Corvo", model: "C-Type 6.2", origin: "US", year: 2016,
    engine: "6.2 V8 атмо", cylinders: 8, turbo: false, powerHp: 460, massKg: 1500,
    wheelbase: 2.71, track: 1.6, weightFront: 0.5, cgHeight: 0.46, redline: 6600,
    gears: G6, finalDrive: 3.42, maxLock: 35,
    drive: "RWD", aero: { cd: 0.29, area: 1.95, clF: 0.02, clR: -0.02 },
    body: { style: "coupe", length: 4.5, width: 1.88, height: 1.24 }, color: "#f4f4f0",
    price: 65000, availability: "shop", tier: 4,
    lore: "Момент из подвала, вес по центру. Прощает ошибки, но не прощает трусливый газ.",
  },
  {
    id: "vostok05T", brand: "Восток", model: "2105 Turbo Restomod", origin: "RU", year: 1988,
    engine: "1.7 I4 турбо", cylinders: 4, turbo: true, powerHp: 185, massKg: 1060,
    wheelbase: 2.42, track: 1.4, weightFront: 0.52, cgHeight: 0.52, redline: 7200,
    gears: G5, finalDrive: 4.1, maxLock: 40,
    drive: "RWD", aero: { cd: 0.46, area: 1.84, clF: 0.16, clR: 0.12 },
    body: { style: "box", length: 4.13, width: 1.62, height: 1.42 }, color: "#4a6b8a",
    price: 15000, availability: "rumor", tier: 2,
    lore: "Кто-то из соседей по гаражам собрал «пятёрку» на турбине и пропал. Машина — осталась.",
  },
  // ===== Полный привод =====
  // Архетипы японских турбо-полноприводников конца 90-х. Оба — с задним смещением тяги, поэтому едут боком,
  // но по-другому: перед тянет из заноса, контрруля нужно меньше, а перекладка требует больше газа и решимости.
  {
    id: "raijin", brand: "Hoshi", model: "Raijin TT-4", origin: "JDM", year: 1999,
    engine: "2.6 I6 твин-турбо", cylinders: 6, turbo: true, powerHp: 330, massKg: 1560,
    wheelbase: 2.665, track: 1.48, weightFront: 0.56, cgHeight: 0.5, redline: 7500,
    gears: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79], finalDrive: 3.55, maxLock: 36,
    drive: "AWD", awd: { front: 0, coupling: 90, cap: 1400, dead: 0.03 }, aero: { cd: 0.34, area: 1.99, clF: 0.02, clR: -0.02 },
    body: { style: "coupe", length: 4.6, width: 1.785, height: 1.36 }, color: "#2b3f8c",
    price: 56000, availability: "shop", tier: 4,
    lore: "Подключаемый перед: сорвал зад — муфта тянет из заноса. Боком — только на смелом газу.",
  },
  {
    id: "soraR4", brand: "Ronin", model: "Sora R4 Turbo", origin: "JDM", year: 2006,
    engine: "2.5 B4 турбо", cylinders: 4, turbo: true, powerHp: 280, massKg: 1430,
    wheelbase: 2.525, track: 1.495, weightFront: 0.58, cgHeight: 0.5, redline: 7000,
    gears: [3.64, 2.24, 1.52, 1.14, 0.97, 0.76], finalDrive: 3.9, maxLock: 36,
    drive: "AWD", awd: { front: 0.41, coupling: 70, cap: 1100 }, aero: { cd: 0.35, area: 1.95, clF: 0.12, clR: 0.02 },
    body: { style: "sedan", length: 4.465, width: 1.74, height: 1.425 }, color: "#1e4fa8",
    price: 34000, availability: "shop", tier: 3,
    lore: "Раллийный седан, 41:59. Боком — на смелом газу и с ручником: он размыкает муфту.",
  },
  // ===== DLC «Легенды гаража» (Car Pack #1, см. DLC_PACKS) =====
  // Сайдгрейды: мощность, масса и угол подобраны так, чтобы сток и потолок PI не превышали
  // бесплатного аналога (`peer`). Характер — в балансе и развесовке, а не в цифрах.
  {
    id: "oniV12", brand: "Syndicate", model: "Oni V12 Drift Spec", origin: "EXCL", year: 2025,
    engine: "5.0 V12 атмо", cylinders: 12, turbo: false, powerHp: 320, massKg: 1560,
    wheelbase: 2.72, track: 1.6, weightFront: 0.52, cgHeight: 0.46, redline: 8500,
    gears: G6, finalDrive: 3.7, maxLock: 38,
    drive: "RWD", aero: { cd: 0.33, area: 1.95, clF: -0.12, clR: -0.18 },
    body: { style: "hyper", length: 4.6, width: 2.0, height: 1.14 }, color: "#0e0e10",
    price: 50000, availability: "premium", tier: 4, dlc: "legends", peer: "supreme4",
    lore: "«Собор». V12 поёт до 8500, тяга линейная, база длинная: огромные плавные дуги. Тяжёлая — в узких связках проигрывает лёгким. Бесплатный аналог класса — Tora Supreme IV.",
  },
  {
    id: "phantomWide", brand: "Syndicate", model: "Phantom Wide RS", origin: "EXCL", year: 2024,
    engine: "3.6 B6 твин-турбо", cylinders: 6, turbo: true, powerHp: 445, massKg: 1540,
    wheelbase: 2.45, track: 1.7, weightFront: 0.42, cgHeight: 0.44, redline: 7800,
    gears: G6, finalDrive: 3.6, maxLock: 38,
    drive: "RWD", aero: { cd: 0.35, area: 2.05, clF: -0.05, clR: -0.2 },
    body: { style: "hyper", length: 4.5, width: 2.02, height: 1.2 }, color: "#5b2ad6",
    price: 62000, availability: "premium", tier: 4, dlc: "legends", peer: "corvoC",
    lore: "«Снайпер». Мотор сзади, колея шире гаража. Резкие перекладки — его стихия, но поздних ошибок не прощает. Бесплатный аналог класса — Corvo C-Type.",
  },
  {
    id: "kitsune", brand: "Syndicate", model: "Kitsune 4-Rotor", origin: "EXCL", year: 2026,
    engine: "2.6 4-ротор атмо", cylinders: 4, rotary: true, turbo: false, powerHp: 240, massKg: 1240,
    wheelbase: 2.4, track: 1.5, weightFront: 0.5, cgHeight: 0.44, redline: 9200,
    gears: G6, finalDrive: 4.1, maxLock: 38,
    drive: "RWD", aero: { cd: 0.32, area: 1.85, clF: -0.1, clR: -0.14 },
    body: { style: "hyper", length: 4.35, width: 1.95, height: 1.12 }, color: "#e6f0ff",
    price: 32000, availability: "premium", tier: 3, dlc: "legends", peer: "kanzenRX7",
    lore: "«Лиса». Четыре ротора и визг на 9200. Короткая база, машина вертится вокруг водителя; узкая полка момента не прощает грубых рук. Бесплатный аналог класса — Kanzen RX-Seven.",
  },
];

/**
 * Подписанные сборки (бывший Pro Spec за ◆). Продажа готовых сборок отменена (`MARKET.md` §7.3):
 * теперь это БЕСПЛАТНЫЕ коды сетапа от «пилотов Синдиката». Детали покупаются за игровые $ как обычно,
 * мастерство не выдаётся.
 */
export interface SignedBuild {
  id: string;
  baseId: string;
  title: string;
  author: string;
  color: string;
}

export const SIGNED_BUILDS: SignedBuild[] = [
  { id: "pro_vostok07", baseId: "vostok07", title: "Восток 07 «Дворовый»", author: "Михалыч", color: "#e23b3b" },
  { id: "pro_toraZ86", baseId: "toraZ86", title: "Z86 «Перевал»", author: "Lena Kowalski", color: "#ffffff" },
  { id: "pro_hoshiS5", baseId: "hoshiS5", title: "S5 «Сайдвейс»", author: "Jonas Becker", color: "#ff3d8b" },
  { id: "pro_kurogane", baseId: "kurogane", title: "Kurogane «Чёрный Пар»", author: "Tomasz Nowak", color: "#101010" },
  { id: "pro_supreme4", baseId: "supreme4", title: "Supreme IV «Тысяча Сил»", author: "Kenji «Side» Walker", color: "#ffb000" },
];

// ================= DLC-пакеты (модель Steam DLC, `MARKET.md` §7.2, §9) =================
export type DlcPackId = "legends" | "supporter";
export type Money3 = { USD: number; EUR: number; GBP: number };

export interface DlcPack {
  id: DlcPackId;
  /** Название как на странице Steam. */
  name: string;
  nameRu: string;
  kind: "cars" | "cosmetic";
  /** Фиксированная цена в реальной валюте (НДС ЕС/UK включён Steam). Без игровой валюты. */
  price: Money3;
  /** Когда выходит в Steam по плану `MARKET.md`. */
  release: string;
  contents: string[];
  /** Машины, которые открываются в салоне за игровые $. */
  carIds: string[];
  /** Косметические цвета, которые добавляются в гараж. */
  paints: string[];
}

export const DLC_PACKS: DlcPack[] = [
  {
    id: "legends", name: "Drift Legends Pack", nameRu: "Car Pack #1 «Легенды гаража»", kind: "cars",
    price: { USD: 7.99, EUR: 7.99, GBP: 6.79 }, release: "после 1.0 (+0–3 мес.)",
    contents: [
      "3 машины Синдиката: Oni V12, Phantom Wide RS, Kitsune 4-Rotor — появляются в салоне за игровые $",
      "Каждая — сайдгрейд в своём PI-классе с бесплатным аналогом; без бонусов к $, REP и мастерству",
      "Слух-цепочка и тех-заметки про каждую машину",
    ],
    carIds: ["oniV12", "phantomWide", "kitsune"], paints: [],
  },
  {
    id: "supporter", name: "Supporter Pack", nameRu: "Пакет поддержки (косметика)", kind: "cosmetic",
    price: { USD: 9.99, EUR: 9.99, GBP: 8.49 }, release: "старт раннего доступа",
    contents: [
      "Саундтрек и цифровой артбук",
      "4 ливреи-цвета Синдиката в гараже",
      "Рамка профиля и имя в титрах",
      "Ноль игровых преимуществ",
    ],
    carIds: [], paints: ["#00e0c6", "#ff2e63", "#c9a227", "#7a7f87"],
  },
];

export function packById(id: string): DlcPack | undefined {
  return DLC_PACKS.find((p) => p.id === id);
}

/** Формат цены как в Steam: $7.99 · €7,99 · £6.79. */
export function formatPackPrice(p: Money3): string {
  return `$${p.USD.toFixed(2)} · €${p.EUR.toFixed(2).replace(".", ",")} · £${p.GBP.toFixed(2)}`;
}

/** Подпись привода для UI: «RWD задний» / «AWD 41:59» / «AWD подключаемый». */
export function driveLabel(c: CarSpec): string {
  if (c.drive === "RWD") return "RWD (задний)";
  if (c.drive === "FWD") return "FWD (передний)";
  const f = c.awd?.front ?? 0.4;
  return f <= 0 ? "AWD (подключаемый)" : `AWD ${Math.round(f * 100)}:${Math.round((1 - f) * 100)}`;
}

/** Машина каталога или undefined — для проверки данных из сейва. */
export function findCar(id: unknown): CarSpec | undefined {
  return CARS.find((x) => x.id === id);
}

export function carById(id: string): CarSpec {
  const c = CARS.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown car ${id}`);
  return c;
}

export const DEFAULT_GEARS = { G5, G6 };
