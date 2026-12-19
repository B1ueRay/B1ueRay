// Все бренды и модели вымышленные: это архетипы классических дрифт-машин.
// Реальные марки требуют лицензий (см. docs/PRODUCTION.md).

export type BodyStyle = "coupe" | "fastback" | "sedan" | "wagon" | "roadster" | "muscle" | "box" | "hyper";
export type Origin = "JDM" | "EU" | "US" | "RU" | "EXCL";
export type Availability = "shop" | "find" | "rumor" | "premium" | "starter";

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
  body: { style: BodyStyle; length: number; width: number; height: number };
  color: string;
  price: number; // $
  carbon?: number; // ◆ для премиум-машин
  availability: Availability;
  tier: 1 | 2 | 3 | 4;
  lore: string;
  /** Для Pro Spec: id базовой машины */
  proSpecOf?: string;
}

const G5 = [3.62, 2.12, 1.45, 1.1, 0.86];
const G6 = [3.55, 2.2, 1.55, 1.18, 0.96, 0.8];

export const CARS: CarSpec[] = [
  {
    id: "vostok07", brand: "Восток", model: "07", origin: "RU", year: 1982,
    engine: "1.6 I4 атмо", cylinders: 4, turbo: false, powerHp: 76, massKg: 1030,
    wheelbase: 2.42, track: 1.37, weightFront: 0.53, cgHeight: 0.55, redline: 6200,
    gears: G5, finalDrive: 4.1, maxLock: 36,
    body: { style: "box", length: 4.15, width: 1.62, height: 1.44 }, color: "#c9c3b4",
    price: 2500, availability: "starter", tier: 1,
    lore: "Дедова «семёрка». Заводится с третьего раза, дрифтит с первого. Легенда каждого двора.",
  },
  {
    id: "toraZ86", brand: "Tora", model: "Z86 Trueno-line", origin: "JDM", year: 1985,
    engine: "1.6 I4 атмо 16V", cylinders: 4, turbo: false, powerHp: 130, massKg: 950,
    wheelbase: 2.4, track: 1.36, weightFront: 0.53, cgHeight: 0.5, redline: 7600,
    gears: G5, finalDrive: 4.3, maxLock: 38,
    body: { style: "fastback", length: 4.2, width: 1.63, height: 1.33 }, color: "#f2f2ee",
    price: 9000, availability: "shop", tier: 1,
    lore: "Лёгкая как пакет из «Пятёрочки». Мощности мало, зато каждый градус угла — твой.",
  },
  {
    id: "kanzenNA", brand: "Kanzen", model: "Roadster NA", origin: "JDM", year: 1990,
    engine: "1.8 I4 атмо", cylinders: 4, turbo: false, powerHp: 131, massKg: 960,
    wheelbase: 2.27, track: 1.41, weightFront: 0.51, cgHeight: 0.46, redline: 7200,
    gears: G5, finalDrive: 4.3, maxLock: 37,
    body: { style: "roadster", length: 3.95, width: 1.68, height: 1.23 }, color: "#b3121b",
    price: 8000, availability: "shop", tier: 1,
    lore: "Короткая база — вертлявая, как кот на пылесосе. Учит ловить машину руками.",
  },
  {
    id: "hoshiS3", brand: "Hoshi", model: "S3 Fastback", origin: "JDM", year: 1993,
    engine: "1.8 I4 турбо", cylinders: 4, turbo: true, powerHp: 175, massKg: 1220,
    wheelbase: 2.47, track: 1.47, weightFront: 0.55, cgHeight: 0.5, redline: 7000,
    gears: G5, finalDrive: 4.1, maxLock: 38,
    body: { style: "fastback", length: 4.52, width: 1.69, height: 1.29 }, color: "#3b6fb6",
    price: 14000, availability: "find", tier: 2,
    lore: "Фары-лягушки, турбо-свист и вечный запах сцепления. Чаще всего гниёт в гаражах.",
  },
  {
    id: "hoshiS5", brand: "Hoshi", model: "S5 Coupe", origin: "JDM", year: 1999,
    engine: "2.0 I4 турбо", cylinders: 4, turbo: true, powerHp: 250, massKg: 1250,
    wheelbase: 2.525, track: 1.48, weightFront: 0.55, cgHeight: 0.49, redline: 7200,
    gears: G6, finalDrive: 4.1, maxLock: 38,
    body: { style: "coupe", length: 4.45, width: 1.7, height: 1.29 }, color: "#e8e8e8",
    price: 22000, availability: "shop", tier: 2,
    lore: "Эталон дрифт-купе. Баланс, на котором учились целые поколения.",
  },
  {
    id: "vogelE3", brand: "Vogel", model: "E-Drei 325", origin: "EU", year: 1995,
    engine: "2.5 I6 атмо", cylinders: 6, turbo: false, powerHp: 192, massKg: 1350,
    wheelbase: 2.7, track: 1.42, weightFront: 0.51, cgHeight: 0.52, redline: 6800,
    gears: G5, finalDrive: 3.9, maxLock: 37,
    body: { style: "sedan", length: 4.43, width: 1.7, height: 1.39 }, color: "#1b1d22",
    price: 12000, availability: "shop", tier: 2,
    lore: "Рядная шестёрка поёт как оркестр. Длинная база — дрифт плавный и дорогой на вид.",
  },
  {
    id: "kanzenRX7", brand: "Kanzen", model: "RX-Seven FD", origin: "JDM", year: 1993,
    engine: "1.3 ротор твин-турбо", cylinders: 2, rotary: true, turbo: true, powerHp: 255, massKg: 1260,
    wheelbase: 2.425, track: 1.46, weightFront: 0.5, cgHeight: 0.46, redline: 8500,
    gears: G5, finalDrive: 4.1, maxLock: 37,
    body: { style: "coupe", length: 4.3, width: 1.76, height: 1.23 }, color: "#d9a400",
    price: 30000, availability: "find", tier: 3,
    lore: "Ротор крутится до небес и жрёт масло как не в себя. Найдёшь — береги апексы.",
  },
  {
    id: "kurogane", brand: "Tora", model: "Kurogane JZ", origin: "JDM", year: 1998,
    engine: "2.5 I6 турбо", cylinders: 6, turbo: true, powerHp: 280, massKg: 1470,
    wheelbase: 2.73, track: 1.5, weightFront: 0.54, cgHeight: 0.53, redline: 7000,
    gears: G5, finalDrive: 3.9, maxLock: 38,
    body: { style: "sedan", length: 4.7, width: 1.75, height: 1.4 }, color: "#5a5e66",
    price: 28000, availability: "shop", tier: 3,
    lore: "Седан для батиных поездок на дачу, который боком едет лучше, чем прямо.",
  },
  {
    id: "vogelTouring", brand: "Vogel", model: "Fünf Touring V8", origin: "EU", year: 2003,
    engine: "4.4 V8 атмо", cylinders: 8, turbo: false, powerHp: 286, massKg: 1700,
    wheelbase: 2.83, track: 1.51, weightFront: 0.53, cgHeight: 0.56, redline: 6500,
    gears: G6, finalDrive: 3.6, maxLock: 36,
    body: { style: "wagon", length: 4.84, width: 1.8, height: 1.49 }, color: "#2e4a3a",
    price: 26000, availability: "find", tier: 3,
    lore: "Универсал с V8. Отвезёт шкаф в ИКЕА и обратно боком. Обычно стоит на заброшках.",
  },
  {
    id: "ronin86", brand: "Ronin", model: "86 GT", origin: "JDM", year: 2022,
    engine: "2.4 B4 атмо", cylinders: 4, turbo: false, powerHp: 228, massKg: 1270,
    wheelbase: 2.575, track: 1.52, weightFront: 0.53, cgHeight: 0.46, redline: 7400,
    gears: G6, finalDrive: 4.3, maxLock: 37,
    body: { style: "coupe", length: 4.27, width: 1.78, height: 1.31 }, color: "#1d4fd6",
    price: 32000, availability: "shop", tier: 3,
    lore: "Современная, низкая, честная. Отличная база для тех, кто не хочет чинить проводку.",
  },
  {
    id: "falkonGT", brand: "Falkon", model: "GT 5.0", origin: "US", year: 2018,
    engine: "5.0 V8 атмо", cylinders: 8, turbo: false, powerHp: 450, massKg: 1720,
    wheelbase: 2.72, track: 1.58, weightFront: 0.53, cgHeight: 0.52, redline: 7400,
    gears: G6, finalDrive: 3.55, maxLock: 36,
    body: { style: "muscle", length: 4.78, width: 1.92, height: 1.38 }, color: "#c4361a",
    price: 42000, availability: "shop", tier: 4,
    lore: "Американский молоток. Дыма столько, что соседи вызывают пожарных.",
  },
  {
    id: "supreme4", brand: "Tora", model: "Supreme IV", origin: "JDM", year: 1997,
    engine: "3.0 I6 твин-турбо", cylinders: 6, turbo: true, powerHp: 320, massKg: 1510,
    wheelbase: 2.55, track: 1.52, weightFront: 0.53, cgHeight: 0.5, redline: 6900,
    gears: G6, finalDrive: 3.3, maxLock: 37,
    body: { style: "coupe", length: 4.52, width: 1.81, height: 1.27 }, color: "#e85c0d",
    price: 48000, availability: "rumor", tier: 4,
    lore: "Мотор, который держит тысячу сил и не морщится. Ходят слухи, что одна такая стоит в частном гараже.",
  },
  {
    id: "corvoC", brand: "Corvo", model: "C-Type 6.2", origin: "US", year: 2016,
    engine: "6.2 V8 атмо", cylinders: 8, turbo: false, powerHp: 460, massKg: 1500,
    wheelbase: 2.71, track: 1.6, weightFront: 0.5, cgHeight: 0.46, redline: 6600,
    gears: G6, finalDrive: 3.42, maxLock: 35,
    body: { style: "coupe", length: 4.5, width: 1.88, height: 1.24 }, color: "#f4f4f0",
    price: 65000, availability: "shop", tier: 4,
    lore: "Момент из подвала, вес по центру. Прощает ошибки, но не прощает трусливый газ.",
  },
  {
    id: "vostok05T", brand: "Восток", model: "2105 Turbo Restomod", origin: "RU", year: 1988,
    engine: "1.7 I4 турбо", cylinders: 4, turbo: true, powerHp: 185, massKg: 1060,
    wheelbase: 2.42, track: 1.4, weightFront: 0.52, cgHeight: 0.52, redline: 7200,
    gears: G5, finalDrive: 4.1, maxLock: 40,
    body: { style: "box", length: 4.13, width: 1.62, height: 1.42 }, color: "#4a6b8a",
    price: 15000, availability: "rumor", tier: 2,
    lore: "Кто-то из соседей по гаражам собрал «пятёрку» на турбине и пропал. Машина — осталась.",
  },
  // ===== Донат-эксклюзивы (только за ◆) =====
  {
    id: "oniV12", brand: "Syndicate", model: "Oni V12 Drift Spec", origin: "EXCL", year: 2025,
    engine: "6.5 V12 атмо", cylinders: 12, turbo: false, powerHp: 720, massKg: 1390,
    wheelbase: 2.65, track: 1.66, weightFront: 0.49, cgHeight: 0.42, redline: 8800,
    gears: G6, finalDrive: 3.7, maxLock: 62,
    body: { style: "hyper", length: 4.6, width: 2.0, height: 1.14 }, color: "#0e0e10",
    price: 0, carbon: 2400, availability: "premium", tier: 4,
    lore: "Эксклюзив Синдиката. V12 визжит до 8800, угол 62° из коробки. Характер: тяжёлый, длинные плавные дуги.",
  },
  {
    id: "phantomWide", brand: "Syndicate", model: "Phantom Wide RS", origin: "EXCL", year: 2024,
    engine: "3.8 B6 твин-турбо", cylinders: 6, turbo: true, powerHp: 640, massKg: 1420,
    wheelbase: 2.45, track: 1.7, weightFront: 0.42, cgHeight: 0.44, redline: 7800,
    gears: G6, finalDrive: 3.6, maxLock: 58,
    body: { style: "hyper", length: 4.5, width: 2.02, height: 1.2 }, color: "#5b2ad6",
    price: 0, carbon: 1900, availability: "premium", tier: 4,
    lore: "Мотор сзади, жопа тяжёлая, кузов шире гаража. Резкие перекладки — его стихия, но ошибок не прощает.",
  },
  {
    id: "kitsune", brand: "Syndicate", model: "Kitsune 4-Rotor", origin: "EXCL", year: 2026,
    engine: "2.6 4-ротор атмо", cylinders: 4, rotary: true, turbo: false, powerHp: 680, massKg: 1180,
    wheelbase: 2.5, track: 1.62, weightFront: 0.5, cgHeight: 0.4, redline: 9800,
    gears: G6, finalDrive: 4.0, maxLock: 60,
    body: { style: "hyper", length: 4.35, width: 1.95, height: 1.12 }, color: "#e6f0ff",
    price: 0, carbon: 2200, availability: "premium", tier: 4,
    lore: "Четыре ротора и визг на 9800. Лёгкая, нервная, обожает высокий угол и стиль.",
  },
];

/** Pro Spec — уже затюненные версии базовых машин, только за ◆. */
export interface ProSpec {
  id: string;
  baseId: string;
  carbon: number;
  title: string;
  color: string;
}

export const PRO_SPECS: ProSpec[] = [
  { id: "pro_vostok07", baseId: "vostok07", carbon: 450, title: "Восток 07 «Дворовый Pro»", color: "#e23b3b" },
  { id: "pro_toraZ86", baseId: "toraZ86", carbon: 700, title: "Z86 «Перевал Pro»", color: "#ffffff" },
  { id: "pro_hoshiS5", baseId: "hoshiS5", carbon: 1100, title: "S5 «Сайдвейс Pro»", color: "#ff3d8b" },
  { id: "pro_kurogane", baseId: "kurogane", carbon: 1200, title: "Kurogane «Чёрный Пар Pro»", color: "#101010" },
  { id: "pro_supreme4", baseId: "supreme4", carbon: 1500, title: "Supreme IV «Тысяча Сил Pro»", color: "#ffb000" },
];

export function carById(id: string): CarSpec {
  const c = CARS.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown car ${id}`);
  return c;
}

export const DEFAULT_GEARS = { G5, G6 };
