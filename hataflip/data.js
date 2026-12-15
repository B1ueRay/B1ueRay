// ХатаФлип — справочники: типы домов, районы, материалы, бригады, стили.

export const TIERS = ['Убито', 'Эконом', 'Стандарт', 'Премиум', 'Люкс'];
export const TIER_Q = [0.1, 0.45, 0.65, 0.85, 1.0];

export const STYLES = {
  sovok: { name: 'Совок', wall: '#b9a27a', floor: '#8a5a3b', accent: '#6b4f2a', cost: 1, pick: false },
  scandi: { name: 'Сканди', wall: '#f2efe9', floor: '#d8b98c', accent: '#7fa7b5', cost: 1 },
  loft: { name: 'Лофт', wall: '#9b4a32', floor: '#5b4636', accent: '#2b2b2b', cost: 0.95 },
  classic: { name: 'Классика', wall: '#e6d5b8', floor: '#8b5a2b', accent: '#b08d57', cost: 1.15 },
  minimal: { name: 'Минимализм', wall: '#f7f7f5', floor: '#c9c4bc', accent: '#222222', cost: 1.05 },
  hitech: { name: 'Хай-тек', wall: '#cfd6dc', floor: '#6f7880', accent: '#1fa3d6', cost: 1.1 },
  boho: { name: 'Бохо', wall: '#e8c9a8', floor: '#b9875a', accent: '#c2593b', cost: 1 },
};
export const PICK_STYLES = Object.keys(STYLES).filter((k) => STYLES[k].pick !== false);

// mat: цена материала за единицу по уровням, labor: работа за единицу, pts: трудозатраты за единицу
// unit(room, house): сколько единиц
export const SLOTS = {
  floor: { name: 'Пол', mat: [0, 900, 2500, 5000, 7500], labor: 700, pts: 1, unit: (r) => r.area, what: ['—', 'линолеум', 'ламинат', 'паркет', 'мрамор'] },
  walls: { name: 'Стены', mat: [0, 500, 1300, 2600, 4200], labor: 600, pts: 0.7, unit: (r) => r.area * 2.6, what: ['—', 'обои', 'покраска', 'декор. штукатурка', 'венецианка'] },
  ceiling: { name: 'Потолок', mat: [0, 400, 1100, 2200, 3300], labor: 500, pts: 0.6, unit: (r) => r.area, what: ['—', 'побелка', 'натяжной', 'гипсокартон', 'дизайнерский'] },
  kitchen: { name: 'Кухня', mat: [0, 90000, 220000, 450000, 700000], labor: 40000, pts: 25, unit: () => 1, what: ['—', 'ИКЕА-стайл', 'гарнитур', 'на заказ', 'итальянская'] },
  bath: { name: 'Сантехника', mat: [0, 80000, 200000, 400000, 650000], labor: 60000, pts: 30, unit: () => 1, what: ['—', 'базовая', 'нормальная', 'дизайнерская', 'спа'] },
  furniture: { name: 'Мебель', mat: [0, 2500, 6000, 11000, 16000], labor: 200, pts: 0.3, unit: (r) => r.area, what: ['—', 'с Авито', 'новая', 'дизайнерская', 'коллекционная'] },
  facade: { name: 'Фасад', mat: [0, 1200, 3000, 5500, 7500], labor: 800, pts: 0.8, unit: (r) => r.area * 1.2, what: ['—', 'покраска', 'сайдинг', 'клинкер', 'натур. камень'] },
  roof: { name: 'Крыша', mat: [0, 1500, 3500, 6000, 8500], labor: 900, pts: 1, unit: (r) => r.area * 0.7, what: ['—', 'рубероид', 'профлист', 'черепица', 'медь'] },
  yard: { name: 'Участок', mat: [0, 300, 900, 1800, 2800], labor: 300, pts: 0.3, unit: (r) => r.area * 0.25, what: ['—', 'покос', 'газон', 'ландшафт', 'бассейн и сад'] },
};

export const ROOM_KINDS = {
  hall: ['floor', 'walls', 'ceiling', 'furniture'],
  kitchen: ['floor', 'walls', 'ceiling', 'kitchen'],
  kitliv: ['floor', 'walls', 'ceiling', 'kitchen', 'furniture'],
  bath: ['floor', 'walls', 'ceiling', 'bath'],
  living: ['floor', 'walls', 'ceiling', 'furniture'],
  ext: ['facade', 'roof'],
  yard: ['yard'],
};

export const SYSTEMS = {
  electric: { name: 'Электрика', cost: (a) => a * 1800 + 25000, pts: (a) => a * 0.5 + 10, pen: 0.08, bad: 'проводка алюминиевая, искрит' },
  plumbing: { name: 'Трубы', cost: (a) => a * 1400 + 35000, pts: (a) => a * 0.4 + 12, pen: 0.1, bad: 'трубы ржавые, текут' },
  windows: { name: 'Окна', cost: (a) => a * 1500, pts: (a) => a * 0.3, pen: 0.05, bad: 'деревянные рамы, дует как в аэротрубе' },
  heating: { name: 'Отопление', cost: (a) => a * 2500 + 40000, pts: (a) => a * 0.5 + 20, pen: 0.12, bad: 'котёл помнит Брежнева' },
  foundation: { name: 'Фундамент', cost: (a) => a * 4000 + 80000, pts: (a) => a * 0.8 + 30, pen: 0.25, bad: 'фундамент поплыл, дом едет в овраг' },
};

export const DISTRICTS = {
  prom: { name: 'Промзона', mult: 0.7, exp: 1, likes: ['loft'], blurb: 'Заводской гудок вместо будильника' },
  sleep: { name: 'Спальник', mult: 1, exp: 2, likes: ['scandi', 'minimal'], blurb: 'Пятёрочка, школа, гаражи' },
  center: { name: 'Центр', mult: 1.5, exp: 3, likes: ['loft', 'scandi', 'boho'], blurb: 'Кофейни и хипстеры' },
  elite: { name: 'Сосновый бор', mult: 2.2, exp: 4, likes: ['classic', 'minimal', 'hitech'], blurb: 'Заборы выше сосен' },
};

const L = (name, kind, x, y, w, h) => ({ name, kind, x, y, w, h });

export const HOUSE_TYPES = {
  dacha: {
    name: 'Дача в СНТ', acc: 'дачу в СНТ', lvl: 1, ppm: 140000, cell: 1.2, gw: 7, gh: 4, house: true, floors: 1, plot: 400, sysMul: 0.6,
    districts: { prom: 3, sleep: 2 },
    sys: ['electric', 'plumbing', 'windows', 'heating', 'foundation'],
    rooms: [L('Комната', 'living', 0, 0, 4, 4), L('Кухня-веранда', 'kitchen', 4, 0, 3, 3), L('Санузел', 'bath', 4, 3, 3, 1)],
  },
  khrush: {
    name: 'Однушка в хрущёвке', acc: 'однушку в хрущёвке', lvl: 1, ppm: 115000, cell: 1, gw: 8, gh: 4,
    districts: { prom: 3, sleep: 3, center: 1 },
    sys: ['electric', 'plumbing', 'windows'],
    rooms: [L('Комната', 'living', 0, 0, 5, 4), L('Кухня', 'kitchen', 5, 0, 3, 2), L('Прихожая', 'hall', 5, 2, 1.5, 2), L('Санузел', 'bath', 6.5, 2, 1.5, 2)],
  },
  panel: {
    name: 'Двушка в панельке', acc: 'двушку в панельке', lvl: 2, ppm: 108000, cell: 1, gw: 10, gh: 5.5,
    districts: { prom: 2, sleep: 4, center: 1 },
    sys: ['electric', 'plumbing', 'windows'],
    rooms: [L('Гостиная', 'living', 0, 0, 4, 5.5), L('Спальня', 'living', 4, 0, 3, 3.5), L('Кухня', 'kitchen', 7, 0, 3, 3.5), L('Прихожая', 'hall', 4, 3.5, 4, 2), L('Санузел', 'bath', 8, 3.5, 2, 2)],
  },
  stalin: {
    name: 'Трёшка в сталинке', acc: 'трёшку в сталинке', lvl: 2, ppm: 112000, cell: 1, gw: 12, gh: 7,
    districts: { sleep: 2, center: 4 },
    sys: ['electric', 'plumbing', 'windows'],
    rooms: [L('Гостиная', 'living', 0, 0, 5, 4), L('Спальня', 'living', 5, 0, 4, 4), L('Кабинет', 'living', 9, 0, 3, 4), L('Детская', 'living', 0, 4, 4, 3), L('Прихожая', 'hall', 4, 4, 3, 3), L('Кухня', 'kitchen', 7, 4, 3, 3), L('Санузел', 'bath', 10, 4, 2, 3)],
  },
  town: {
    name: 'Таунхаус', acc: 'таунхаус', lvl: 3, ppm: 110000, cell: 1.25, gw: 12, gh: 8, house: true, floors: 2, plot: 300,
    districts: { sleep: 3, center: 1, elite: 1 },
    sys: ['electric', 'plumbing', 'windows', 'heating', 'foundation'],
    rooms: [L('Кухня-гостиная', 'kitliv', 0, 0, 6, 5), L('Спальня', 'living', 6, 0, 3, 4), L('Детская', 'living', 9, 0, 3, 4), L('Санузел', 'bath', 6, 4, 3, 2), L('Гостевой санузел', 'bath', 9, 4, 3, 2), L('Прихожая', 'hall', 0, 5, 6, 3), L('Кабинет', 'living', 6, 6, 6, 2)],
  },
  cottage: {
    name: 'Коттедж', acc: 'коттедж', lvl: 3, ppm: 115000, cell: 1.6, gw: 14, gh: 9, house: true, floors: 2, plot: 1200,
    districts: { prom: 1, sleep: 2, elite: 2 },
    sys: ['electric', 'plumbing', 'windows', 'heating', 'foundation'],
    rooms: [L('Гостиная', 'living', 0, 0, 6, 5), L('Кухня', 'kitchen', 6, 0, 4, 5), L('Спальня', 'living', 10, 0, 4, 5), L('Прихожая', 'hall', 0, 5, 3, 4), L('Санузел', 'bath', 3, 5, 2, 2), L('Санузел 2', 'bath', 3, 7, 2, 2), L('Детская', 'living', 5, 5, 4, 4), L('Кабинет', 'living', 9, 5, 3, 4), L('Гостевая', 'living', 12, 5, 2, 4)],
  },
  mansion: {
    name: 'Особняк', acc: 'особняк', lvl: 4, ppm: 130000, cell: 2.2, gw: 16, gh: 10, house: true, floors: 2, plot: 2500,
    districts: { center: 1, elite: 4 },
    sys: ['electric', 'plumbing', 'windows', 'heating', 'foundation'],
    rooms: [L('Гостиная', 'living', 0, 0, 6, 5), L('Кухня', 'kitchen', 6, 0, 4, 5), L('Столовая', 'living', 10, 0, 3, 5), L('Кинозал', 'living', 13, 0, 3, 5), L('Холл', 'hall', 0, 5, 3, 5), L('Мастер-спальня', 'living', 3, 5, 5, 5), L('Санузел', 'bath', 8, 5, 2, 2.5), L('СПА', 'bath', 8, 7.5, 2, 2.5), L('Спальня', 'living', 10, 5, 3, 5), L('Кабинет', 'living', 13, 5, 3, 5)],
  },
  villa: {
    name: 'Вилла', acc: 'виллу', lvl: 5, ppm: 150000, cell: 2.8, gw: 18, gh: 10, house: true, floors: 2, plot: 4000,
    districts: { center: 1, elite: 5 },
    sys: ['electric', 'plumbing', 'windows', 'heating', 'foundation'],
    rooms: [L('Гостиная', 'living', 0, 0, 7, 5), L('Кухня', 'kitchen', 7, 0, 4, 5), L('Столовая', 'living', 11, 0, 3, 5), L('Винотека', 'living', 14, 0, 4, 5), L('Холл', 'hall', 0, 5, 3, 5), L('Мастер-спальня', 'living', 3, 5, 5, 5), L('Санузел', 'bath', 8, 5, 2, 2.5), L('СПА', 'bath', 8, 7.5, 2, 2.5), L('Спальня', 'living', 10, 5, 4, 5), L('Гостевая', 'living', 14, 5, 4, 5)],
  },
};

export const CREWS = {
  diy: { name: 'Сам себе прораб', lvl: 1, labor: 0, speed: 8, defect: 0.25, blurb: 'Бесплатно, медленно, руки из… ну ты понял. Растёт навык.' },
  hack: { name: 'Шабашники «Халтура»', lvl: 1, labor: 0.6, speed: 25, defect: 0.3, blurb: 'Дёшево, быстро, криво. Иногда пропадает плитка.' },
  norm: { name: 'СтройБыт', lvl: 1, labor: 1, speed: 30, defect: 0.12, blurb: 'Нормальные мужики. Без сюрпризов. Почти.' },
  euro: { name: 'Евроремонт ПРО', lvl: 2, labor: 1.8, speed: 45, defect: 0.04, blurb: 'Бахилы, сметы, гарантия. Дорого.' },
  atelier: { name: 'Ателье «Шёлк»', lvl: 4, labor: 3, speed: 40, defect: 0.01, bonus: 0.04, blurb: 'Дизайнеры в шарфиках. Каждый плинтус — искусство.' },
};

export const LEVELS = [
  { xp: 0, name: 'Перекуп-новичок' },
  { xp: 6, name: 'Прораб' },
  { xp: 50, name: 'Девелопер' },
  { xp: 160, name: 'Застройщик' },
  { xp: 400, name: 'Магнат' },
];

export const GOAL = 100_000_000;
export const START_CASH = 2_500_000;
export const LIVING_COST = 7000;
export const WEEK_RATE = 0.005;
