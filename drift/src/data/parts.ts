export type Compound = "street" | "sport" | "drift" | "slick" | "rain" | "snow";
export type Exhaust = "stock" | "sport" | "straight" | "popcorn";
export type Diff = "open" | "oneHalf" | "twoWay" | "welded";
/** Дизайн-ателье обвесов (вымышленные студии; силуэты машин — «по мотивам» реальных, без логотипов). */
export type Atelier = "stock" | "kaze" | "nord" | "oni" | "ural" | "west";

export interface Build {
  engine: 0 | 1 | 2 | 3;
  turbo: 0 | 1 | 2;
  ecu: 0 | 1;
  intake: 0 | 1;
  intercooler: 0 | 1;
  exhaust: Exhaust;
  diff: Diff;
  clutch: "stock" | "sport" | "twin";
  handbrake: "stock" | "hydro";
  angleKit: "stock" | "street" | "pro";
  suspension: "stock" | "coilover" | "pro";
  widebody: 0 | 1;
  wing: "none" | "duck" | "gt";
  /** передний / задний бампер и пороги — от разных ателье, можно миксовать */
  bumperF: Atelier;
  bumperR: Atelier;
  skirts: Atelier;
  /** версия «морды» и фонарей: 0 — дорест, 1 — рестайл, 2 — экспортная (у каждой модели свои) */
  face: 0 | 1 | 2;
  weight: 0 | 1 | 2;
  wheels: "stock" | "wide" | "xwide";
  tireF: Compound;
  tireR: Compound;
}

export interface Tune {
  heightF: number; // мм от стока, -70..+50
  heightR: number;
  springF: number; // 0..1
  springR: number;
  damper: number; // 0..1
  arbF: number; // 0..1
  arbR: number;
  camberF: number; // град, -8..0
  camberR: number; // -4..0
  toeF: number; // град, -0.6 (out) .. +0.6 (in)
  toeR: number;
  caster: number; // 4..10
  ackermann: number; // 0..1
  pressureF: number; // бар 1.4..3.0
  pressureR: number;
  brakeBias: number; // доля на перед 0.5..0.75
  finalDrive: number; // множитель 0.85..1.2
  diffPreload: number; // 0..1
}

export const STOCK_BUILD: Build = {
  engine: 0, turbo: 0, ecu: 0, intake: 0, intercooler: 0, exhaust: "stock", diff: "open",
  clutch: "stock", handbrake: "stock", angleKit: "stock", suspension: "stock", widebody: 0,
  wing: "none", bumperF: "stock", bumperR: "stock", skirts: "stock", face: 0, weight: 0, wheels: "stock", tireF: "street", tireR: "street",
};

export const STOCK_TUNE: Tune = {
  heightF: 0, heightR: 0, springF: 0.4, springR: 0.4, damper: 0.4, arbF: 0.4, arbR: 0.4,
  camberF: -1, camberR: -0.5, toeF: 0, toeR: 0.1, caster: 6, ackermann: 0.6,
  pressureF: 2.2, pressureR: 2.2, brakeBias: 0.62, finalDrive: 1, diffPreload: 0.3,
};

export type BuildKey = keyof Build;

export interface PartCard {
  does: string;
  feels: string;
  tip: string;
}

export interface PartOption {
  slot: BuildKey;
  value: Build[BuildKey];
  name: string;
  price: number;
  mastery: number; // требуемый уровень мастерства машины
  installSec: number;
  card: PartCard;
  requires?: Partial<Record<BuildKey, Build[BuildKey][]>>;
}

export interface SlotInfo {
  key: BuildKey;
  name: string;
  group: "Двигатель" | "Выхлоп" | "Трансмиссия" | "Подвеска" | "Кузов" | "Колёса и шины";
}

export const SLOTS: SlotInfo[] = [
  { key: "engine", name: "Стейдж мотора", group: "Двигатель" },
  { key: "turbo", name: "Турбина", group: "Двигатель" },
  { key: "ecu", name: "ЭБУ / прошивка", group: "Двигатель" },
  { key: "intake", name: "Впуск", group: "Двигатель" },
  { key: "intercooler", name: "Интеркулер", group: "Двигатель" },
  { key: "exhaust", name: "Выхлоп", group: "Выхлоп" },
  { key: "diff", name: "Дифференциал", group: "Трансмиссия" },
  { key: "clutch", name: "Сцепление", group: "Трансмиссия" },
  { key: "handbrake", name: "Ручник", group: "Трансмиссия" },
  { key: "suspension", name: "Подвеска", group: "Подвеска" },
  { key: "angleKit", name: "Угол-кит", group: "Подвеска" },
  { key: "widebody", name: "Широкий кузов", group: "Кузов" },
  { key: "wing", name: "Антикрыло", group: "Кузов" },
  { key: "bumperF", name: "Передний бампер", group: "Кузов" },
  { key: "bumperR", name: "Задний бампер", group: "Кузов" },
  { key: "skirts", name: "Пороги", group: "Кузов" },
  { key: "face", name: "Морда и фонари", group: "Кузов" },
  { key: "weight", name: "Облегчение", group: "Кузов" },
  { key: "wheels", name: "Диски (ширина/вылет)", group: "Колёса и шины" },
  { key: "tireF", name: "Резина — перед", group: "Колёса и шины" },
  { key: "tireR", name: "Резина — зад", group: "Колёса и шины" },
];

const tireCards: Record<Compound, PartCard & { name: string; price: number; mastery: number }> = {
  street: {
    name: "Street (всесезонка)", price: 0, mastery: 1,
    does: "Средний зацеп везде и нигде. Предсказуемо срывается и так же предсказуемо возвращается.",
    feels: "Машина «плывёт» мягко, дым жидкий. Хорошо для обучения.",
    tip: "Не стыдно катать, стыдно не менять, когда пошли деньги.",
  },
  sport: {
    name: "Sport", price: 900, mastery: 1,
    does: "+10% сухого сцепления. Зацеп растёт быстро и так же резко обрывается за пиком.",
    feels: "Ставь на перед — машина рулится злее и лучше тянет из заноса.",
    tip: "Классика: Sport вперёд, Drift Semi назад.",
  },
  drift: {
    name: "Drift Semi", price: 1400, mastery: 2,
    does: "Пологий срыв: после пика зацеп почти не падает, занос держится ровно и долго.",
    feels: "Длинные дымные дуги без сюрпризов. Дым густой, как в бане.",
    tip: "Назад — почти всегда. Вперёд — если машина недоворачивает в заносе.",
  },
  slick: {
    name: "Slick", price: 2600, mastery: 4,
    does: "Максимум на сухом (+22%), но в дождь превращается в мыло (−50%).",
    feels: "Перед с сликами кусается как бешеный. Зад со сликами требует много мощности.",
    tip: "Слики назад на слабой машине = прямо и скучно. Сначала мотор.",
  },
  rain: {
    name: "Rain", price: 1200, mastery: 2,
    does: "Канавки отводят воду: на мокром держит почти как сухой Street. На сухом быстро перегревается.",
    feels: "В дождь — спасение. На сухом — вялость и «плывущий» руль.",
    tip: "Прогноз дождь? Ставь вперёд обязательно, назад — по вкусу.",
  },
  snow: {
    name: "Snow (шипы)", price: 1100, mastery: 2,
    does: "Шипы и ламели: на снегу в 1.8 раза цепче обычной резины. На асфальте — минус четверть зацепа.",
    feels: "Зимой — как по рельсам. Летом — как в тапочках по льду.",
    tip: "Снег и шипы спереди + Drift Semi сзади — ленивый, но рабочий зимний сетап.",
  },
};

function tireOptions(slot: "tireF" | "tireR"): PartOption[] {
  return (Object.keys(tireCards) as Compound[]).map((c) => ({
    slot, value: c, name: tireCards[c].name, price: tireCards[c].price, mastery: tireCards[c].mastery,
    installSec: 3, card: { does: tireCards[c].does, feels: tireCards[c].feels, tip: tireCards[c].tip },
  }));
}

/* ------------------------------------------------------------ обвесы ателье */

export interface AtelierInfo {
  id: Atelier;
  name: string;
  country: string;
  vibe: string;
  /** изменение массы, кг: перед / зад / пороги */
  kg: [number, number, number];
  /** прибавка прижима (коэфф. ×u², как у крыла) и сопротивления от переднего бампера */
  downF: number;
  dragF: number;
  price: [number, number, number];
  mastery: number;
}

export const ATELIERS: AtelierInfo[] = [
  { id: "stock", name: "Заводской", country: "—", vibe: "Как с конвейера.", kg: [0, 0, 0], downF: 0, dragF: 0, price: [0, 0, 0], mastery: 1 },
  { id: "kaze", name: "Kaze Works", country: "Япония", vibe: "Стрит тайм-аттак: огромный рот, сплиттер из трёх частей, канарды, диффузор с четырьмя рёбрами.", kg: [-2, -2, 1], downF: 0.12, dragF: 0.01, price: [1400, 1100, 700], mastery: 2 },
  { id: "nord", name: "Nordkante Design", country: "Германия", vibe: "OEM+: три аккуратных воздухозаборника, тонкая губа, противотуманки. Выглядит как с завода, только злее.", kg: [-1, -1, 0], downF: 0.05, dragF: -0.005, price: [1200, 900, 600], mastery: 1 },
  { id: "oni", name: "Oni Bōsō", country: "Япония", vibe: "Босодзоку: подбородок-«деппа» вперёд на ладонь, трубы такэяри в небо, пороги-кирпичи. Громко даже стоя.", kg: [7, 6, 4], downF: 0.02, dragF: 0.06, price: [1800, 1600, 900], mastery: 3 },
  { id: "ural", name: "Урал-Гараж", country: "Россия", vibe: "Дворовый дрифт: бампера сняты, стальной кенгурятник-труба, буксировочные проушины. Не жалко.", kg: [-6, -5, -3], downF: 0, dragF: 0.02, price: [500, 400, 200], mastery: 1 },
  { id: "west", name: "Westcoast Wide", country: "США", vibe: "Формула-дрифт: сплиттер на растяжках, диффузор на шесть рёбер, центральный выхлоп, пороги с плавниками.", kg: [-3, -3, 1], downF: 0.18, dragF: 0.02, price: [2200, 1800, 900], mastery: 3 },
];

export function atelier(id: Atelier): AtelierInfo {
  return ATELIERS.find((a) => a.id === id) ?? ATELIERS[0];
}

/** Масса обвеса относительно стока, кг. */
export function kitMassKg(b: Build): number {
  return atelier(b.bumperF).kg[0] + atelier(b.bumperR).kg[1] + atelier(b.skirts).kg[2];
}

function kitOptions(): PartOption[] {
  const out: PartOption[] = [];
  const slotName = ["Передний бампер", "Задний бампер", "Пороги"] as const;
  const slots = ["bumperF", "bumperR", "skirts"] as const;
  slots.forEach((slot, i) => {
    for (const a of ATELIERS) {
      const kg = a.kg[i];
      const mass = kg === 0 ? "масса как у стока" : `${kg > 0 ? "+" : "−"}${Math.abs(kg)} кг`;
      out.push({
        slot, value: a.id, name: a.id === "stock" ? "Заводской" : `${a.name} — ${slotName[i].toLowerCase()}`,
        price: a.price[i], mastery: a.mastery, installSec: a.id === "stock" ? 2 : 4,
        card: {
          does: `${a.vibe} ${a.country !== "—" ? `(${a.country})` : ""} · ${mass}.`.replace(" .", "."),
          feels: i === 0 && a.downF > 0.1 ? "Перед чуть цепче на скорости — на входе в длинную дугу машина меньше «плывёт» мордой." : "На езду почти не влияет — это про внешний вид и характер.",
          tip: "Бампера разных ателье можно миксовать: перед от одного, зад от другого.",
        },
      });
    }
  });
  const faces = [
    { v: 0 as const, name: "Дорестайл", does: "Первая версия кузова: оригинальная оптика и решётка." },
    { v: 1 as const, name: "Рестайлинг", does: "Обновлённая морда: другая оптика, решётка и фонари." },
    { v: 2 as const, name: "Экспортная версия", does: "Морда и фонари с рынка другой страны — то, что на родине машины не продавали." },
  ];
  for (const f of faces)
    out.push({ slot: "face", value: f.v, name: f.name, price: f.v === 0 ? 0 : 900, mastery: 1, installSec: 5,
      card: { does: f.does, feels: "Только внешний вид.", tip: "Классика свапов: морду от рестайла на дорест — и машина узнаётся с другого конца парковки." } });
  return out;
}

export const PARTS: PartOption[] = [
  // ---------- Двигатель ----------
  { slot: "engine", value: 0, name: "Сток", price: 0, mastery: 1, installSec: 2,
    card: { does: "Заводская мощность. Надёжно, тихо, грустно.", feels: "Хватает, чтобы сорвать зад ручником, не хватает, чтобы держать.", tip: "Стейдж 1 — самая выгодная покупка в игре." } },
  { slot: "engine", value: 1, name: "Stage 1", price: 1500, mastery: 2, installSec: 5,
    card: { does: "+12% мощности: свечи, фильтры, распредвалы помягче. Ресурс не страдает.", feels: "Зад легче отпускает на газу, занос держится на передаче выше.", tip: "Ставь первым делом — дальше всё раскрывается." } },
  { slot: "engine", value: 2, name: "Stage 2", price: 4200, mastery: 3, installSec: 7,
    card: { does: "+28%: валы, форсунки, облегчённый маховик. Мотор быстрее набирает обороты.", feels: "Газом можно рулить углом. Перебор — и ты в отбойнике.", tip: "С открытым дифом половина силы уходит в дым одного колеса." } },
  { slot: "engine", value: 3, name: "Stage 3", price: 9500, mastery: 5, installSec: 9,
    card: { does: "+55%: кованая поршневая, усиленные шатуны, всё по-взрослому.", feels: "Машина хочет стоять боком всегда. Твоя задача — разрешать это аккуратно.", tip: "Без хорошего сцепления и дифа Stage 3 — просто дорогой дым." } },
  { slot: "turbo", value: 0, name: "Сток / без турбины", price: 0, mastery: 1, installSec: 2,
    card: { does: "Заводская схема наддува (или его отсутствие).", feels: "Атмосферник отвечает мгновенно, турбо — с задержкой.", tip: "Атмо — это про отклик. Турбо — про мощь." } },
  { slot: "turbo", value: 1, name: "Турбо-кит Street", price: 3800, mastery: 3, installSec: 8,
    card: { does: "+18% мощности. Турбина небольшая — подхват с ~3500 об/мин, задержка ≈0.4 с.", feels: "Появляется «пинок» в середине оборотов. Свист на сбросе — бесплатно.", tip: "Держи обороты выше подхвата, иначе в заносе машина «уснёт»." } },
  { slot: "turbo", value: 2, name: "Big Turbo", price: 8200, mastery: 5, installSec: 10,
    card: { does: "+35% мощности, но подхват с ~4800 и задержка ≈0.8 с.", feels: "До подхвата — тыква. После — ракета. Учись предугадывать.", tip: "Попкорн-выхлоп частично гасит лаг: турбина не успевает остыть." } },
  { slot: "ecu", value: 0, name: "Заводская прошивка", price: 0, mastery: 1, installSec: 2,
    card: { does: "Отсечка и карты как у завода.", feels: "Отсечка ловит тебя в самый неудобный момент.", tip: "Прошивка — это +300 оборотов до отсечки." } },
  { slot: "ecu", value: 1, name: "Чип-тюнинг", price: 1100, mastery: 2, installSec: 4,
    card: { does: "+6% мощности и отсечка выше на 300 об/мин.", feels: "Можно дольше крутить одну передачу в заносе, не втыкаясь в отсечку.", tip: "Обязателен для попкорн-выхлопа: карты отсечки и поздний угол зажигания." } },
  { slot: "intake", value: 0, name: "Сток", price: 0, mastery: 1, installSec: 1, card: { does: "Заводской воздушный фильтр.", feels: "Тихо.", tip: "Дешёвый апгрейд, если не жалко соседей." } },
  { slot: "intake", value: 1, name: "Холодный впуск", price: 500, mastery: 1, installSec: 3,
    card: { does: "+4% мощности: мотор дышит холодным воздухом.", feels: "Чуть живее отклик + приятное шипение под капотом.", tip: "Мелочь, а приятно." } },
  { slot: "intercooler", value: 0, name: "Сток", price: 0, mastery: 1, installSec: 1, card: { does: "Заводское охлаждение воздуха.", feels: "На жаре и длинных заездах мотор слегка «скисает».", tip: "Актуально для турбо-машин." } },
  { slot: "intercooler", value: 1, name: "Фронтальный интеркулер", price: 1300, mastery: 3, installSec: 5,
    card: { does: "+5% мощности для турбо (+2% атмо), мощность не плавает от нагрева.", feels: "Стабильная тяга на всём заезде.", tip: "Чем больше турбина — тем нужнее." } },
  // ---------- Выхлоп ----------
  { slot: "exhaust", value: "stock", name: "Сток", price: 0, mastery: 1, installSec: 2,
    card: { does: "Заводской глушитель. Законно и скучно.", feels: "Звук — как у холодильника.", tip: "Любой другой выхлоп звучит лучше." } },
  { slot: "exhaust", value: "sport", name: "Спорт", price: 800, mastery: 1, installSec: 4,
    card: { does: "+3% мощности, бархатный бас на холостых.", feels: "Слышно обороты — легче ловить момент переключения.", tip: "Звук = информация. Это реально помогает." } },
  { slot: "exhaust", value: "straight", name: "Прямоток", price: 1600, mastery: 2, installSec: 5,
    card: { does: "+6% мощности, никакого глушения. Иногда стреляет на сбросе.", feels: "Громко. Очень громко. Гаишники плачут.", tip: "Лучшая отдача по мощности за деньги." } },
  { slot: "exhaust", value: "popcorn", name: "Попкорн (pops & bangs)", price: 2400, mastery: 2, installSec: 6,
    requires: { ecu: [1] },
    card: { does: "+5% мощности, хлопки и огонь на сбросе газа. Поддерживает турбину раскрученной: лаг −30%.", feels: "Каждый сброс газа — салют. В перекладке турбо не проваливается.", tip: "Требует чип-тюнинг. Самая полезная понтовая деталь в игре." } },
  // ---------- Трансмиссия ----------
  { slot: "diff", value: "open", name: "Открытый", price: 0, mastery: 1, installSec: 2,
    card: { does: "Отдаёт момент на колесо, которое легче крутится. В заносе — на разгруженное.", feels: "Одно колесо дымит, второе стоит. Занос «гаснет».", tip: "Главный враг дрифтера. Меняй как можно раньше." } },
  { slot: "diff", value: "oneHalf", name: "LSD 1.5-way", price: 1800, mastery: 2, installSec: 6,
    card: { does: "Блокируется сильно на газу, слабо на сбросе.", feels: "Занос держится на газу, при сбросе машина мягко выпрямляется.", tip: "Лучший первый диф: прощает ошибки." } },
  { slot: "diff", value: "twoWay", name: "LSD 2-way", price: 2900, mastery: 4, installSec: 7,
    card: { does: "Одинаково блокируется на газу и на сбросе.", feels: "Машина остаётся боком даже без газа. Перекладки резче.", tip: "Для тех, кто уже не боится длинных заносов." } },
  { slot: "diff", value: "welded", name: "Сварка", price: 300, mastery: 3, installSec: 4,
    card: { does: "Колёса жёстко связаны. 100% блокировки всегда.", feels: "Срывается от одного взгляда, на парковке скрипит. Дёшево и сердито.", tip: "Для дворовой классики — святое. Для грип-заездов — никак." } },
  { slot: "clutch", value: "stock", name: "Сток", price: 0, mastery: 1, installSec: 2,
    card: { does: "Держит ~1.3× момента мотора.", feels: "Клатч-кик получается вялым, а после Stage 2 диск начинает буксовать.", tip: "Мощность без сцепления никуда не доходит." } },
  { slot: "clutch", value: "sport", name: "Спорт (металлокерамика)", price: 1200, mastery: 2, installSec: 6,
    card: { does: "Держит ~1.8× момента, схватывает резче.", feels: "Клатч-кик реально пинает зад.", tip: "Клатч-кик: выжал сцепление, поднял обороты, бросил." } },
  { slot: "clutch", value: "twin", name: "Двухдисковое", price: 2600, mastery: 4, installSec: 8,
    card: { does: "Держит ~2.4× момента. Схватывает как капкан.", feels: "Клатч-кик срывает даже тяжёлый седан с места в занос.", tip: "Для Stage 3 и Big Turbo — обязательно." } },
  { slot: "handbrake", value: "stock", name: "Тросовый", price: 0, mastery: 1, installSec: 2,
    card: { does: "Блокирует зад слабо, сцепление остаётся включённым.", feels: "Иногда душит мотор.", tip: "Работает, но лень ему завидная." } },
  { slot: "handbrake", value: "hydro", name: "Гидроручник", price: 900, mastery: 2, installSec: 5,
    card: { does: "Мгновенно и жёстко блокирует зад, автоматически выжимает сцепление.", feels: "Точный инструмент: дёрнул — зад ушёл, отпустил — газ сразу в дело.", tip: "Короткие дёрги, а не держать. Ручник — это жест, а не тормоз." } },
  // ---------- Подвеска ----------
  { slot: "suspension", value: "stock", name: "Сток", price: 0, mastery: 1, installSec: 2,
    card: { does: "Мягкие пружины, крены, никаких настроек.", feels: "Машина качается как лодка, перекладки ватные.", tip: "Койловеры открывают регулировку высоты и жёсткости." } },
  { slot: "suspension", value: "coilover", name: "Койловеры", price: 2200, mastery: 1, installSec: 8,
    card: { does: "Регулируемые стойки: высота (занизить/поднять), жёсткость пружин, амортизаторы.", feels: "Ниже — стабильнее, выше — мягче и больше крены.", tip: "Слишком низко — подвеска «бьёт в отбой» и теряет зацеп." } },
  { slot: "suspension", value: "pro", name: "Pro-подвеска", price: 5200, mastery: 3, installSec: 10,
    card: { does: "Всё от койловеров + стабилизаторы и регулируемые рычаги (развал).", feels: "Машина собранная, крены под контролем, перед держит на большом угле.", tip: "Развал перед −3…−5° — золотая середина для дрифта." } },
  { slot: "angleKit", value: "stock", name: "Сток", price: 0, mastery: 1, installSec: 2,
    card: { does: "Заводской выворот колёс (~36°).", feels: "На глубоком заносе руль упирается — и машина крутится.", tip: "Угол-кит — главный апгрейд для глубоких заносов." } },
  { slot: "angleKit", value: "street", name: "Угол-кит Street", price: 1900, mastery: 2, installSec: 7,
    card: { does: "Выворот до 52°: укороченные тяги, проставки.", feels: "Можно держать заметно больший угол и ловить машину, где раньше крутило.", tip: "Больше угла — больше очков. Математика простая." } },
  { slot: "angleKit", value: "pro", name: "Угол-кит Pro", price: 4600, mastery: 4, installSec: 9,
    card: { does: "Выворот до 65°, исправленная геометрия.", feels: "Почти невозможно закрутиться, перед держит даже «задом наперёд».", tip: "Слишком много угла без мощности = медленно и красиво. Иногда это и нужно." } },
  // ---------- Кузов ----------
  { slot: "widebody", value: 0, name: "Узкий (сток)", price: 0, mastery: 1, installSec: 2,
    card: { does: "Заводская ширина.", feels: "Скромно.", tip: "Широкий кузов открывает самые широкие диски." } },
  { slot: "widebody", value: 1, name: "Широкий кузов", price: 3500, mastery: 3, installSec: 9,
    card: { does: "Расширители арок +80 мм на сторону, колея шире: машина устойчивее, зад цепче.", feels: "Занос медленнее и стабильнее, меньше риск «перекрутить».", tip: "Обязателен для дисков X-Wide." } },
  { slot: "wing", value: "none", name: "Без крыла", price: 0, mastery: 1, installSec: 1, card: { does: "Чистая крышка багажника.", feels: "Ничего не мешает.", tip: "На дрифте крыло — скорее стабилизатор, чем гоночный прижим." } },
  { slot: "wing", value: "duck", name: "Утиный хвост", price: 600, mastery: 1, installSec: 3,
    card: { does: "Небольшой прижим задней оси на скорости, почти без сопротивления.", feels: "Чуть спокойнее на высокой скорости.", tip: "Красиво и почти бесплатно." } },
  { slot: "wing", value: "gt", name: "GT-крыло", price: 1800, mastery: 3, installSec: 5,
    card: { does: "Серьёзный прижим зада на скорости, но и сопротивление выше.", feels: "На скоростных дугах зад «прибит», на медленных — разницы нет.", tip: "Если машина слишком легко срывается на скорости — сюда." } },
  ...kitOptions(),
  { slot: "weight", value: 0, name: "Сток", price: 0, mastery: 1, installSec: 1, card: { does: "С ковриками, музыкой и запаской.", feels: "Уютно.", tip: "Каждые 10 кг — как +1 л.с." } },
  { slot: "weight", value: 1, name: "Облегчение Street", price: 1000, mastery: 2, installSec: 6,
    card: { does: "−4% массы: без запаски, задних сидений и шумки.", feels: "Отзывчивее на газ и руль.", tip: "Дёшево и всегда в плюс." } },
  { slot: "weight", value: 2, name: "Облегчение Race", price: 3200, mastery: 4, installSec: 9,
    card: { does: "−9% массы: карбон-капот, лексан, ковши.", feels: "Машина живая, как после спортзала.", tip: "Лёгкая машина требует меньше мощности на тот же угол." } },
  { slot: "wheels", value: "stock", name: "Сток", price: 0, mastery: 1, installSec: 2, card: { does: "Заводская ширина и вылет.", feels: "Колёса глубоко в арках.", tip: "Шире диск — шире пятно контакта." } },
  { slot: "wheels", value: "wide", name: "Wide (+1\", вылет −15)", price: 1500, mastery: 2, installSec: 5,
    card: { does: "+5% сцепления и колея шире на 30 мм.", feels: "Стабильнее и цепче, особенно спереди.", tip: "Вылет меньше — колесо ближе к крылу. Стенс-эффект в комплекте." } },
  { slot: "wheels", value: "xwide", name: "X-Wide (+2\", вылет −30)", price: 3000, mastery: 4, installSec: 6,
    requires: { widebody: [1] },
    card: { does: "+9% сцепления, колея шире на 60 мм.", feels: "Машина стоит на дороге как утюг.", tip: "Требует широкий кузов. Слишком цепкий зад гасит заносы на слабом моторе." } },
  ...tireOptions("tireF"),
  ...tireOptions("tireR"),
];

export function optionsFor(slot: BuildKey): PartOption[] {
  return PARTS.filter((p) => p.slot === slot);
}

export function partOf(slot: BuildKey, value: Build[BuildKey]): PartOption {
  const p = PARTS.find((x) => x.slot === slot && x.value === value);
  if (!p) throw new Error(`Unknown part ${slot}=${String(value)}`);
  return p;
}

export function partKey(slot: BuildKey, value: Build[BuildKey]): string {
  return `${slot}:${String(value)}`;
}

export interface TuneSliderInfo {
  key: keyof Tune;
  name: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  needs: "coilover" | "pro" | `note:${string}` | null;
  hint: string;
}

export const TUNE_SLIDERS: TuneSliderInfo[] = [
  { key: "heightF", name: "Высота перед", min: -70, max: 50, step: 5, unit: "мм", needs: "coilover", hint: "Ниже — меньше крены и центр тяжести, но ниже −45 подвеска бьёт в отбой и теряет зацеп." },
  { key: "heightR", name: "Высота зад", min: -70, max: 50, step: 5, unit: "мм", needs: "coilover", hint: "Зад ниже переда — больше веса и зацепа на заду. Зад выше — легче срывается." },
  { key: "springF", name: "Пружины перед", min: 0, max: 1, step: 0.05, unit: "", needs: "coilover", hint: "Жёстче перед — машина меньше поворачивает (недостаточная поворачиваемость)." },
  { key: "springR", name: "Пружины зад", min: 0, max: 1, step: 0.05, unit: "", needs: "coilover", hint: "Жёстче зад — легче срывается в занос." },
  { key: "damper", name: "Амортизаторы", min: 0, max: 1, step: 0.05, unit: "", needs: "coilover", hint: "Жёстче — быстрее реакция в перекладках, но машина нервнее." },
  { key: "arbF", name: "Стабилизатор перед", min: 0, max: 1, step: 0.05, unit: "", needs: "pro", hint: "Как пружины, только сильнее влияет на баланс в повороте." },
  { key: "arbR", name: "Стабилизатор зад", min: 0, max: 1, step: 0.05, unit: "", needs: "pro", hint: "Жёстче зад — зад меньше держит, заносы проще." },
  { key: "camberF", name: "Развал перед", min: -8, max: 0, step: 0.25, unit: "°", needs: "pro", hint: "−3…−5° держат перед на большом угле. Дальше — пятно контакта уменьшается." },
  { key: "camberR", name: "Развал зад", min: -4, max: 0, step: 0.25, unit: "°", needs: "pro", hint: "Минус на заду — меньше тяги, легче буксует. Около −0.5…−1 — норм." },
  { key: "toeF", name: "Схождение перед", min: -0.6, max: 0.6, step: 0.05, unit: "°", needs: "note:toe", hint: "Расхождение (минус) — острее вход в поворот, но нервнее на прямой." },
  { key: "toeR", name: "Схождение зад", min: -0.6, max: 0.6, step: 0.05, unit: "°", needs: "note:toe", hint: "Схождение (плюс) на заду — стабильность. Минус — зад гуляет." },
  { key: "caster", name: "Кастор", min: 4, max: 10, step: 0.5, unit: "°", needs: "note:caster", hint: "Больше кастор — руль сам быстрее возвращается в контрруль. Кайф для дрифта." },
  { key: "ackermann", name: "Аккерман", min: 0, max: 1, step: 0.05, unit: "", needs: "note:ackermann", hint: "Меньше — передние колёса параллельнее, лучше держат на большом угле." },
  { key: "pressureF", name: "Давление перед", min: 1.4, max: 3, step: 0.05, unit: "бар", needs: "note:pressure", hint: "Ниже давление — больше пятно и зацеп, но руль ватнее." },
  { key: "pressureR", name: "Давление зад", min: 1.4, max: 3, step: 0.05, unit: "бар", needs: "note:pressure", hint: "Накачай зад — легче срывается и больше дыма." },
  { key: "brakeBias", name: "Баланс тормозов", min: 0.5, max: 0.75, step: 0.01, unit: "перед", needs: "note:brakes", hint: "Смести назад — торможение на входе разворачивает машину." },
  { key: "finalDrive", name: "Главная пара", min: 0.85, max: 1.2, step: 0.01, unit: "×", needs: "note:gearing", hint: "Короче (больше) — злее разгон и легче буксовать, длиннее — выше скорость на передаче." },
  { key: "diffPreload", name: "Преднатяг дифа", min: 0, max: 1, step: 0.05, unit: "", needs: "note:diff", hint: "Больше — диф держит блокировку даже без газа. Стабильнее перекладки." },
];

