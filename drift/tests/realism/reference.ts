/**
 * Реальные эталоны для REALISM-харнесса. Каждая машина ростера — вымышленный архетип реальной классики;
 * диапазоны взяты из открытых тестов/спецификаций (см. SOURCES и docs/REALISM.md §1). Где машина
 * полностью вымышленная (DLC, рестомод), диапазон выведен от ближайшего реального аналога — `derived: true`.
 *
 * Все диапазоны — «дорожная» комплектация на заводских шинах, сухой асфальт, тест журнального типа:
 *  - t100: 0–100 км/ч, с (тест-пилот, лучший старт);
 *  - topKmh: максималка БЕЗ электронного ограничителя (где у оригинала 180/250 — верх диапазона = расчёт/дерестрикт);
 *  - brake100: 100–0 км/ч, м (60–0 mph × 1.0725; 70–0 mph × 0.788);
 *  - skidG: установившееся поперечное на скидпаде (C&D 200–300 ft, ≈ R 30–46 м), g;
 *  - cdA: C_d · A, м² (A ≈ 0.84 · ширина · высота, если площадь не опубликована).
 */

export interface Range {
  lo: number;
  hi: number;
}

export type DriftExpect = "yes" | "marginal";

export interface CarRef {
  carId: string;
  archetype: string;
  /** Диапазоны выведены от аналога (машина вымышленная). */
  derived?: boolean;
  t100: Range;
  topKmh: Range;
  brake100: Range;
  skidG: Range;
  cdA: Range;
  massKg: Range;
  weightFront: Range;
  peakTorqueNm: Range;
  /** Заводской дифференциал оригинала. */
  stockDiff: "open" | "lsd" | "open/lsd option";
  /** Может ли «низовой» дрифт-сетап (сварка, угол-кит, сток-мотор) держать 30–50° ≥ 5 с в реальности. */
  drift: DriftExpect;
  /** Было ли ABS на оригинале (влияет на «педаль в пол» 100–0). */
  abs: boolean;
  sources: (keyof typeof SOURCES)[];
}

export const SOURCES = {
  lada: "https://www.ultimatespecs.com/car-specs/VAZ/28068/VAZ-Lada-2107-16.html",
  ladaAd: "https://auto-data.net/en/lada-21074-1.6-79hp-13248",
  ae86: "https://en.wikipedia.org/wiki/Toyota_AE86",
  ae86Fl: "https://fastestlaps.com/tests/1l4r0nlmbvjz",
  ae86Ams: "https://www.auto-motor-und-sport.de/oldtimer/toyota-ae86-drift-ikone-anime-star-jdm-legende-der-80er/",
  mx5: "https://en.wikipedia.org/wiki/Mazda_MX-5_(NA)",
  mx5Zp: "https://zeperfs.com/en/fiche1773-mazda-mx-5-1-8.htm",
  s15: "https://www.auto-data.net/en/nissan-silvia-s15-2.0-i-16v-t-250hp-315",
  s15Az: "https://www.autozine.org/Archive/Nissan/old/Silvia.html",
  e36: "https://zeperfs.com/en/fiche89-bmw-325-i.htm",
  e36Us: "https://www.ultimatespecs.com/car-specs/BMW/151/BMW-E36-3-Series-Sedan-325i.html",
  fd: "https://www.ultimatespecs.com/car-specs/Mazda/7613/Mazda-RX-7-FD-Twin-Turbo.html",
  fdAms: "https://www.auto-motor-und-sport.de/test/mazda-rx-7-1992/technische-daten/",
  cd93: "https://autos.yahoo.com/1993-toyota-supra-turbo-takes-154600457.html",
  jzx100: "https://www.toyota-global.com/company/history_of_toyota/75years/vehicle_lineage/car/id60011062/index.html",
  jzx100Ad: "https://www.auto-data.net/en/toyota-chaser-zx-100-2.5i-24v-twin-turbo-280hp-3241",
  r34: "https://en.wikipedia.org/wiki/Nissan_Skyline_GT-R#R34",
  r34Ad: "https://www.auto-data.net/en/nissan-skyline-gt-r-r34-2.6-i-24v-280hp-4x4-13015",
  gdSti: "https://en.wikipedia.org/wiki/Subaru_Impreza_WRX_STI",
  gdStiZp: "https://www.ultimatespecs.com/car-specs/Subaru/3386/Subaru-Impreza-WRX-STi-25.html",
  e39: "https://www.bmwgroup-classic.com/en/models/bmw-classics/product-description-page.ad-650-1.bmw-540i-touring-e39.html",
  e39Ad: "https://www.auto-data.net/en/bmw-5-series-touring-e39-540i-v8-286hp-9655",
  gr86: "https://autos.yahoo.com/2022-subaru-brz-toyota-gr86-203300559.html",
  gr86b: "https://autos.yahoo.com//tested-2022-toyota-gr86-automatic-220100038.html",
  mustang: "https://www.cars.com/articles/can-the-2018-ford-mustang-gt-really-do-a-sub-4-second-zero-to-60-1420699990226",
  mustangPp2: "https://autos.yahoo.com/2018-ford-mustang-gt-performance-200500461.html",
  supra: "https://autos.yahoo.com/2020-toyota-supra-vs-1994-130500353.html",
  supraAz: "https://autozine.org/Archive/Toyota/classic/Supra.html",
  c7: "https://www.edmunds.com/car-reviews/track-tests/2014-chevrolet-corvette-stingray-z51-vs-2009-chevrolet-corvette-z51-track-test.html",
  c7Mt: "https://www.corvetteblogger.com/2013/07/25/video-motor-trend-tests-the-2014-corvette-stingray-z51/",
} as const;

const r = (lo: number, hi: number): Range => ({ lo, hi });

export const CAR_REFS: CarRef[] = [
  {
    carId: "vostok07", archetype: "ВАЗ-2107 1.5/1.6 (1982–)", t100: r(15, 17), topKmh: r(148, 157), brake100: r(44, 54), skidG: r(0.68, 0.77),
    cdA: r(0.85, 1.0), massKg: r(1020, 1060), weightFront: r(0.52, 0.55), peakTorqueNm: r(104, 121), stockDiff: "open", drift: "marginal", abs: false,
    sources: ["lada", "ladaAd"],
  },
  {
    carId: "toraZ86", archetype: "Toyota AE86 Trueno GT-APEX", t100: r(8.5, 9.5), topKmh: r(190, 200), brake100: r(41, 48), skidG: r(0.75, 0.82),
    cdA: r(0.6, 0.72), massKg: r(940, 970), weightFront: r(0.53, 0.56), peakTorqueNm: r(142, 156), stockDiff: "open/lsd option", drift: "yes", abs: false,
    sources: ["ae86", "ae86Fl", "ae86Ams"],
  },
  {
    carId: "kanzenNA", archetype: "Mazda MX-5 NA 1.8", t100: r(8.2, 9.2), topKmh: r(195, 205), brake100: r(39, 44), skidG: r(0.8, 0.87),
    cdA: r(0.6, 0.7), massKg: r(960, 1000), weightFront: r(0.5, 0.53), peakTorqueNm: r(150, 162), stockDiff: "open/lsd option", drift: "yes", abs: false,
    sources: ["mx5", "mx5Zp"],
  },
  {
    carId: "hoshiS3", archetype: "Nissan 180SX / S13 CA18DET", t100: r(6.8, 7.8), topKmh: r(220, 235), brake100: r(39, 44), skidG: r(0.8, 0.86),
    cdA: r(0.52, 0.62), massKg: r(1180, 1250), weightFront: r(0.54, 0.57), peakTorqueNm: r(215, 236), stockDiff: "open/lsd option", drift: "yes", abs: false,
    sources: ["s15Az"],
  },
  {
    carId: "hoshiS5", archetype: "Nissan Silvia S15 Spec-R", t100: r(5.6, 6.6), topKmh: r(235, 255), brake100: r(36, 40), skidG: r(0.85, 0.91),
    cdA: r(0.54, 0.62), massKg: r(1240, 1270), weightFront: r(0.54, 0.57), peakTorqueNm: r(262, 289), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["s15", "s15Az"],
  },
  {
    carId: "vogelE3", archetype: "BMW E36 325i", t100: r(7.9, 8.6), topKmh: r(229, 235), brake100: r(37, 41), skidG: r(0.82, 0.87),
    cdA: r(0.58, 0.66), massKg: r(1290, 1380), weightFront: r(0.5, 0.53), peakTorqueNm: r(233, 257), stockDiff: "open/lsd option", drift: "yes", abs: true,
    sources: ["e36", "e36Us"],
  },
  {
    carId: "kanzenRX7", archetype: "Mazda RX-7 FD3S", t100: r(5.3, 6.0), topKmh: r(250, 260), brake100: r(36, 40), skidG: r(0.9, 0.98),
    cdA: r(0.53, 0.6), massKg: r(1260, 1310), weightFront: r(0.5, 0.52), peakTorqueNm: r(280, 309), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["fd", "fdAms", "cd93"],
  },
  {
    carId: "kurogane", archetype: "Toyota Chaser JZX100 Tourer V", t100: r(5.9, 6.9), topKmh: r(245, 265), brake100: r(38, 42), skidG: r(0.8, 0.87),
    cdA: r(0.62, 0.7), massKg: r(1450, 1480), weightFront: r(0.53, 0.56), peakTorqueNm: r(359, 397), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["jzx100", "jzx100Ad"],
  },
  {
    carId: "vogelTouring", archetype: "BMW E39 540i Touring", t100: r(6.3, 7.0), topKmh: r(250, 275), brake100: r(37, 41), skidG: r(0.8, 0.86),
    cdA: r(0.68, 0.76), massKg: r(1700, 1790), weightFront: r(0.51, 0.54), peakTorqueNm: r(418, 462), stockDiff: "open", drift: "yes", abs: true,
    sources: ["e39", "e39Ad"],
  },
  {
    carId: "ronin86", archetype: "Toyota GR86 (2022)", t100: r(6.1, 6.9), topKmh: r(222, 232), brake100: r(34, 37), skidG: r(0.95, 0.99),
    cdA: r(0.55, 0.62), massKg: r(1270, 1300), weightFront: r(0.53, 0.55), peakTorqueNm: r(238, 262), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["gr86", "gr86b"],
  },
  {
    carId: "falkonGT", archetype: "Ford Mustang GT S550 (2018)", t100: r(4.1, 4.7), topKmh: r(250, 270), brake100: r(32, 36), skidG: r(0.95, 1.06),
    cdA: r(0.76, 0.86), massKg: r(1700, 1760), weightFront: r(0.52, 0.55), peakTorqueNm: r(540, 600), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["mustang", "mustangPp2"],
  },
  {
    carId: "supreme4", archetype: "Toyota Supra A80 Turbo", t100: r(4.8, 5.4), topKmh: r(250, 285), brake100: r(35, 39), skidG: r(0.93, 0.98),
    cdA: r(0.58, 0.64), massKg: r(1490, 1570), weightFront: r(0.52, 0.55), peakTorqueNm: r(410, 455), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["supra", "supraAz", "cd93"],
  },
  {
    carId: "corvoC", archetype: "Chevrolet Corvette C7 Stingray Z51", t100: r(3.9, 4.3), topKmh: r(285, 295), brake100: r(30, 35), skidG: r(1.03, 1.11),
    cdA: r(0.55, 0.61), massKg: r(1490, 1540), weightFront: r(0.49, 0.51), peakTorqueNm: r(600, 660), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["c7", "c7Mt"],
  },
  // ---- полный привод (рейндж Cd·A: A ≈ 0.82·ширина·высота) ----
  {
    carId: "raijin", archetype: "Nissan Skyline GT-R R34 (ATTESA E-TS)", t100: r(4.8, 5.6), topKmh: r(280, 300), brake100: r(35, 39), skidG: r(0.9, 0.97),
    cdA: r(0.63, 0.71), massKg: r(1540, 1600), weightFront: r(0.55, 0.58), peakTorqueNm: r(392, 440), stockDiff: "lsd", drift: "marginal", abs: true,
    sources: ["r34", "r34Ad"],
  },
  {
    carId: "soraR4", archetype: "Subaru Impreza WRX STI GD 2.5 (DCCD 41:59)", t100: r(4.9, 5.6), topKmh: r(250, 260), brake100: r(35, 39), skidG: r(0.9, 0.95),
    cdA: r(0.63, 0.7), massKg: r(1400, 1470), weightFront: r(0.57, 0.6), peakTorqueNm: r(392, 407), stockDiff: "lsd", drift: "marginal", abs: true,
    sources: ["gdSti", "gdStiZp"],
  },
  // ---- вымышленные: диапазоны от ближайшего аналога по удельной мощности/компоновке ----
  {
    carId: "vostok05T", archetype: "ВАЗ-2105 турбо-рестомод (аналог: S13 по л.с./т)", derived: true, t100: r(6.5, 7.8), topKmh: r(205, 225), brake100: r(40, 47), skidG: r(0.75, 0.85),
    cdA: r(0.82, 0.98), massKg: r(1040, 1100), weightFront: r(0.51, 0.55), peakTorqueNm: r(210, 260), stockDiff: "open", drift: "yes", abs: false,
    sources: ["lada", "s15Az"],
  },
  {
    carId: "oniV12", archetype: "V12 GT (аналог: Supra A80 по л.с./т)", derived: true, t100: r(4.9, 5.8), topKmh: r(270, 300), brake100: r(33, 37), skidG: r(0.95, 1.02),
    cdA: r(0.58, 0.66), massKg: r(1520, 1600), weightFront: r(0.5, 0.53), peakTorqueNm: r(330, 420), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["supra"],
  },
  {
    carId: "phantomWide", archetype: "задномоторное RWD-купе (аналог: 911 GT2 996)", derived: true, t100: r(3.8, 4.4), topKmh: r(300, 315), brake100: r(31, 35), skidG: r(1.0, 1.1),
    cdA: r(0.65, 0.73), massKg: r(1440, 1560), weightFront: r(0.38, 0.42), peakTorqueNm: r(520, 640), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["c7"],
  },
  {
    carId: "kitsune", archetype: "4-роторное купе (аналог: RX-8 / S2000 по л.с./т)", derived: true, t100: r(5.8, 6.6), topKmh: r(240, 255), brake100: r(34, 38), skidG: r(0.92, 0.98),
    cdA: r(0.55, 0.63), massKg: r(1200, 1280), weightFront: r(0.49, 0.52), peakTorqueNm: r(230, 280), stockDiff: "lsd", drift: "yes", abs: true,
    sources: ["fd"],
  },
];

/** Общие эталоны поведения (не зависят от машины). */
export const GENERIC = {
  /** Ручник на 60 км/ч (0.5 с рывок + выжатое сцепление): до 20° заноса за 0.3–1.0 с, потеря 3–12 км/ч. */
  handbrakeT20: r(0.3, 1.0),
  handbrakeLossKmh: r(3, 12),
  /** Штатный угол поворота колёс дорожной машины, град; дрифт-кит 55–70°. */
  stockLockDeg: r(30, 42),
  kitLockDeg: r(55, 70),
} as const;

export function refFor(carId: string): CarRef | undefined {
  return CAR_REFS.find((c) => c.carId === carId);
}

/** Машины по умолчанию (быстрый прогон): по одной на эпоху/класс/компоновку. REALISM_FULL=1 — весь ростер. */
export const DEFAULT_SUBSET = ["vostok07", "toraZ86", "hoshiS5", "vogelE3", "falkonGT", "corvoC"];
