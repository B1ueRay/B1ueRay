import type { Compound } from "./parts";

export type WeatherId = "clear" | "sunset" | "overcast" | "rain" | "snow" | "fog" | "night" | "nightRain";

export interface Weather {
  id: WeatherId;
  name: string;
  surface: "dry" | "wet" | "snow";
  scoreMul: number;
  fog: number; // плотность FogExp2
  rain: boolean;
  snow: boolean;
  night: boolean;
  sun: number;
  sky: string;
  desc: string;
}

export const WEATHERS: Weather[] = [
  { id: "clear", name: "Ясно", surface: "dry", scoreMul: 1, fog: 0.0012, rain: false, snow: false, night: false, sun: 3.2, sky: "#9cc8ff", desc: "Сухо и солнечно. Максимум зацепа." },
  { id: "sunset", name: "Закат", surface: "dry", scoreMul: 1.1, fog: 0.0018, rain: false, snow: false, night: false, sun: 2.6, sky: "#f0a26a", desc: "Солнце у горизонта: длинные тени, всё в золоте, слепит на выходе из поворота." },
  { id: "overcast", name: "Облачно", surface: "dry", scoreMul: 1.05, fog: 0.002, rain: false, snow: false, night: false, sun: 1.3, sky: "#9aa3ad", desc: "Асфальт прохладный, зацеп чуть ниже." },
  { id: "rain", name: "Дождь", surface: "wet", scoreMul: 1.3, fog: 0.006, rain: true, snow: false, night: false, sun: 0.8, sky: "#5f6a75", desc: "Лужи, брызги, зацеп −28%. Rain-резина спасает." },
  { id: "snow", name: "Снег", surface: "snow", scoreMul: 1.5, fog: 0.008, rain: false, snow: true, night: false, sun: 1.0, sky: "#c9d2dc", desc: "Укатанный снег. Нужны шипы или стальные нервы." },
  { id: "fog", name: "Туман", surface: "dry", scoreMul: 1.2, fog: 0.022, rain: false, snow: false, night: false, sun: 0.7, sky: "#b8bec4", desc: "Видимость 60 метров. Ориентируйся по стенам." },
  { id: "night", name: "Ночь", surface: "dry", scoreMul: 1.15, fog: 0.004, rain: false, snow: false, night: true, sun: 0.08, sky: "#05070d", desc: "Фонари, неон и фары. Холодный асфальт." },
  { id: "nightRain", name: "Ночной ливень", surface: "wet", scoreMul: 1.45, fog: 0.01, rain: true, snow: false, night: true, sun: 0.05, sky: "#030407", desc: "Отражения фонарей в лужах. Самый красивый и злой режим." },
];

export const SURFACE_GRIP: Record<"dry" | "wet" | "snow", Record<Compound, number>> = {
  dry: { street: 1.0, sport: 1.1, drift: 1.06, slick: 1.22, rain: 0.93, snow: 0.76 },
  wet: { street: 0.72, sport: 0.74, drift: 0.71, slick: 0.5, rain: 0.92, snow: 0.7 },
  snow: { street: 0.4, sport: 0.37, drift: 0.38, slick: 0.25, rain: 0.47, snow: 0.72 },
};

export function weatherById(id: WeatherId): Weather {
  return WEATHERS.find((w) => w.id === id) ?? WEATHERS[0];
}

// ---------------- Локации для поиска машин ----------------
export type LocationKind = "parking" | "abandoned" | "alley" | "coop" | "private";

export interface ScoutLocation {
  id: string;
  name: string;
  kind: LocationKind;
  repRequired: number;
  fuelCost: number;
  desc: string;
  carPool: string[];
  loot: { car: number; part: number; note: number; rumor: number; cash: number; nothing: number };
}

export const LOCATIONS: ScoutLocation[] = [
  { id: "mall", name: "Парковка торгового центра", kind: "parking", repRequired: 0, fuelCost: 60,
    desc: "Обычная парковка у молла. Машины в основном живые, но иногда кто-то бросает «проект» с табличкой FOR SALE — AS IS.",
    carPool: ["vostok07", "toraZ86", "kanzenNA", "vogelE3"], loot: { car: 0.16, part: 0.3, note: 0.12, rumor: 0.04, cash: 0.25, nothing: 0.13 } },
  { id: "alley", name: "Задворки старого района", kind: "alley", repRequired: 150, fuelCost: 90,
    desc: "Узкие back alleys, мусорные баки, граффити и еноты. Здесь ищут детали и слухи.",
    carPool: ["vostok07", "hoshiS3", "toraZ86"], loot: { car: 0.12, part: 0.34, note: 0.18, rumor: 0.14, cash: 0.14, nothing: 0.08 } },
  { id: "deadlot", name: "Парковка мёртвого молла", kind: "abandoned", repRequired: 500, fuelCost: 140,
    desc: "Dead mall: закрыт с 2012-го. Трещины в асфальте, трава, ряды брошенных тачек — от «на ходу» до «на металл».",
    carPool: ["hoshiS3", "vogelE3", "vogelTouring", "kurogane", "kanzenRX7"], loot: { car: 0.3, part: 0.25, note: 0.12, rumor: 0.08, cash: 0.13, nothing: 0.12 } },
  { id: "coop", name: "Боксы-хранилища (storage units)", kind: "coop", repRequired: 1500, fuelCost: 220,
    desc: "Ряды гаражей-хранилищ и британских lock-up. Аукционы за неоплаченную аренду: что внутри — узнаешь, когда поднимешь ворота.",
    carPool: ["vostok07", "hoshiS3", "hoshiS5", "kanzenRX7", "vogelTouring", "kurogane"], loot: { car: 0.26, part: 0.3, note: 0.14, rumor: 0.16, cash: 0.08, nothing: 0.06 } },
  { id: "private", name: "Сарай на ферме (barn find)", kind: "private", repRequired: 4000, fuelCost: 400,
    desc: "Попадёшь только по наводке. Хозяин «уехал во Флориду». Внутри — накрытые брезентом силуэты и слой пыли в палец.",
    carPool: ["kanzenRX7", "hoshiS5", "kurogane", "supreme4", "falkonGT"], loot: { car: 0.42, part: 0.26, note: 0.12, rumor: 0.1, cash: 0.06, nothing: 0.04 } },
];

// ---------------- Тех-заметки: прочитал → открыл продвинутую настройку ----------------
export interface TechNote {
  id: string;
  unlocks: string;
  title: string;
  text: string;
}

export const TECH_NOTES: TechNote[] = [
  { id: "toe", unlocks: "Схождение", title: "Записка на обороте календаря 1994 г.",
    text: "Схождение — это куда смотрят носки колёс. Перед чуть врозь (минус) — машина охотнее ныряет в поворот, но на прямой её надо держать. Зад чуть вместе (плюс) — зад как приклеенный, отпускает только по команде. Минус на заду — для психов: машину будет мотать как флаг." },
  { id: "caster", unlocks: "Кастор", title: "Тетрадь механика «Кузьмич»",
    text: "Кастор — наклон оси поворота назад. Чем больше, тем сильнее руль сам тянется в контрруль, когда зад уходит. Отпусти руль в заносе — и машина сама поймает угол. 7–8° — дрифт, 4–5° — для бабушки на рынок." },
  { id: "ackermann", unlocks: "Аккерман", title: "Распечатка с форума, вся в масле",
    text: "Аккерман — насколько внутреннее колесо поворачивает сильнее внешнего. Для парковки — полезно. Для дрифта на угле 50° — внутреннее колесо начинает тормозить и тащить. Меньше Аккерман — передок держит на большом угле." },
  { id: "pressure", unlocks: "Давление шин", title: "Наклейка на компрессоре",
    text: "Спускаешь — пятно контакта растёт, зацепа больше, руль ватнее. Накачиваешь — шина круглее, меньше пятно, легче срыв и больше дыма. Классика: перед 2.0, зад 2.6. На мокром — наоборот, качать не надо." },
  { id: "brakes", unlocks: "Баланс тормозов", title: "Схема тормозов на салфетке",
    text: "Тормоза на перед — машина клюёт носом, но едет прямо. Сместил назад — на входе зад сам начинает обгонять перед. Это называется «вход на тормозах», и это дёшево и красиво. Только не переборщи: 50/50 — это уже вертолёт." },
  { id: "gearing", unlocks: "Главная пара", title: "Таблица передаточных чисел карандашом",
    text: "Главная пара — множитель всех передач. Короче — каждая передача злее, легче сорвать колёса, но быстрее упираешься в отсечку. Длиннее — плавнее и больше скорости. Подбирай так, чтобы весь заезд шёл на 2–3 передаче." },
  { id: "diff", unlocks: "Преднатяг дифа", title: "Инструкция к дифу на японском (кто-то перевёл маркером)",
    text: "Преднатяг — блокировка, которая есть всегда, ещё до газа. Высокий — машина стабильна при сбросе газа и в перекладках, но тупо едет прямо на малой скорости. Низкий — живее, но нервнее." },
];

// ---------------- Слухи: цепочки, ведущие к редким машинам ----------------
export interface RumorChain {
  id: string;
  carId: string;
  steps: string[];
  locations: string[]; // где искать каждый шаг
}

export const RUMORS: RumorChain[] = [
  { id: "r_vostok05", carId: "vostok05T", locations: ["alley", "coop"],
    steps: ["Механик-эмигрант из Риги в баре: «Был у меня проект — восточноевропейская классика на турбине. Оставил в боксе-хранилище, аренду не платил…»", "Аукцион хранилищ, бокс 113. Поднимаешь ворота — синий седан с интеркулером, торчащим из бампера."] },
  { id: "r_supreme", carId: "supreme4", locations: ["alley", "deadlot", "private"],
    steps: ["Объявление на столбе: «Supreme IV, 1997, no title. Barn, county road 9». Телефон не отвечает.", "На парковке мёртвого молла нашёл квитанцию эвакуатора: груз — оранжевое купе, адрес фермы почти читается.", "Сарай на ферме. Под брезентом — оранжевая Supreme IV. Шины спущены, сердце живо."] },
  { id: "r_rx7", carId: "kanzenRX7", locations: ["mall", "deadlot"],
    steps: ["На парковке молла чувак продаёт апекс-уплотнения: «От тачки, что гниёт на мёртвом молле».", "Ряд 7 на парковке мёртвого молла. Жёлтая RX-Seven, ротор провёрнут, но не заклинил."] },
];
