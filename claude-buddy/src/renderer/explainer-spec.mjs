// Объяснялка: Claude рисует маленькую 3D-сценку с подписями по шагам («почему день и ночь», «как растёт цветок»).
// Здесь только описание инструмента и проверка входа — без three.js, чтобы main-процесс тоже мог это подключить.

export const EXPLAINER_NAME = 'show_explainer';

export const EXPLAINER_DESC =
  'Показать рядом с собой окошко с маленькой 3D-анимацией и подписями по шагам — наглядно объяснить, как что-то устроено ' +
  '(почему день и ночь, как растёт растение, из чего атом, как летает самолёт, круговорот воды, дроби на пицце). ' +
  'Вызывай, когда вопрос «почему/как/что такое» про мир, природу, науку, технику или учёбу и картинка реально поможет; ' +
  'не для болтовни и не для каждого ответа. Объекты — простые фигуры и эмодзи-картинки (🌍 🌱 ✈️ 🐝 💧), ' +
  'координаты в пределах −5…5, y — вверх, камера смотрит спереди (с +z) чуть сверху. Орбиты не замыкай в круг. Шаги — 2–5 коротких подписей (у мультика — 3–6 сцен), каждая показывает нужные объекты. ' +
  'Говори как обычно: окошко дополняет ответ, а не заменяет его.';

const VEC = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };

export const EXPLAINER_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Заголовок окошка, 2–5 слов.' },
    objects: {
      type: 'array',
      description: 'До 16 объектов сцены.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Короткое имя: sun, earth, seed…' },
          kind: { type: 'string', enum: ['sphere', 'box', 'cylinder', 'cone', 'torus', 'ring', 'emoji', 'text', 'arrow'] },
          color: { type: 'string', description: 'CSS-цвет: #ffcc33 или red.' },
          size: { type: 'number', description: '0.2–4, по умолчанию 1 (≈ диаметр). Для ring — радиус кольца: ставь равным orbit.radius, чтобы нарисовать орбиту.' },
          pos: { ...VEC, description: '[x, y, z]' },
          to: { ...VEC, description: 'Только для arrow: куда указывает стрелка.' },
          emoji: { type: 'string', description: 'Для kind=emoji: один эмодзи-картинка.' },
          text: { type: 'string', description: 'Для kind=text: надпись.' },
          label: { type: 'string', description: 'Подпись над объектом, 1–3 слова.' },
          spin: { type: 'number', description: 'Вращение вокруг себя, оборотов в секунду (−2…2).' },
          orbit: {
            type: 'object',
            description: 'Летать по кругу вокруг другого объекта.',
            properties: { around: { type: 'string' }, radius: { type: 'number', description: '0.3–6' }, speed: { type: 'number', description: 'оборотов в секунду, −1…1, обычно 0.1–0.3' } },
            required: ['around'],
          },
          bounce: { type: 'number', description: 'Подпрыгивать, высота 0–2.' },
          pulse: { type: 'boolean', description: 'Плавно пульсировать (сердце, свет).' },
          glow: { type: 'boolean', description: 'Светиться (солнце, лампа, огонь).' },
          grow: { type: 'boolean', description: 'Вырасти из нуля, когда появится (росток, пузырь).' },
          move: { ...VEC, description: 'Плавно ехать туда и обратно до этой точки (капля, машина).' },
        },
        required: ['id', 'kind'],
      },
    },
    steps: {
      type: 'array',
      description: '2–5 шагов (мультик — 3–6 сцен): подпись и какие объекты видны.',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Подпись шага, одно короткое предложение. В мультике — твоя реплика к сцене вслух, 1–2 коротких предложения.' },
          show: { type: 'array', items: { type: 'string' }, description: 'id видимых объектов; нет — видны все.' },
          focus: { type: 'string', description: 'id объекта, на который смотрит камера.' },
        },
        required: ['text'],
      },
    },
    cartoon: { type: 'boolean', description: 'Мультик: шаги — сцены, сами идут одна за другой под твой голос, с субтитрами; можно сохранить видео.' },
    quiz: { type: 'string', description: 'Только для мультика: одна лёгкая загадка по теме, мультик задаст её в конце.' },
  },
  required: ['title', 'objects', 'steps'],
};

export const EXPLAINER_PROMPT =
  'Объяснялка. У тебя есть show_explainer — окошко с 3D-анимацией. Когда спрашивают, как что-то устроено или почему так бывает, ' +
  'и картинка поможет понять, — покажи её (одну на ответ) и коротко расскажи то же словами. Делай сцену простой и понятной: ' +
  '3–10 объектов, крупные эмодзи вместо сложных фигур, движение там, где оно и есть суть (орбита, капля падает, росток растёт). ' +
  'Перед вызовом — одна короткая фраза («Смотри!»), потом show_explainer. Рассказ — после того, как окошко показано: ' +
  'шаги переключаются в такт твоим предложениям, сколько шагов — примерно столько коротких фраз. ' +
  'Подписи шагов не повторяют твою речь слово в слово, а дополняют её (что видно на картинке). ' +
  'Просят мультик, видео или ролик — сделай мультик (это исключение из «коротко расскажи словами» и из «1–3 предложения»): cartoon:true, 3–6 сцен по порядку, как это происходит; text сцены — твоя реплика вслух, ' +
  '1–2 коротких тёплых предложения; quiz — одна лёгкая загадка по теме. Только эмодзи и фигуры, без реальных людей; вода, море, облако, солнце — эмодзи (🌊 💧 ☁️ ☀️), а не кубы. ' +
  'Сцены и загадку мультик озвучит сам: до вызова — одно слово («Смотри!»), после — только 2–4 слова («Ну что, отгадаешь?»).';

const KINDS = new Set(['sphere', 'box', 'cylinder', 'cone', 'torus', 'ring', 'emoji', 'text', 'arrow']);
// модель иногда пишет свою фигуру («Sphere», «cube», «heart», «volcano») — не выкидываем объект (а с ним и всю сцену:
// «нет годных объектов» → ошибка → второй заход на 5–15 с JSON), а подбираем ближайшее: синоним, эмодзи или шарик с подписью
const KIND_ALIAS = { ball: 'sphere', circle: 'sphere', planet: 'sphere', dot: 'sphere', point: 'sphere', cube: 'box', square: 'box', rect: 'box', rectangle: 'box', block: 'box', tube: 'cylinder', pipe: 'cylinder', pyramid: 'cone', triangle: 'cone', donut: 'torus', orbit: 'ring', path: 'ring', line: 'arrow', vector: 'arrow', label: 'text', word: 'text', icon: 'emoji', image: 'emoji', picture: 'emoji', sprite: 'emoji' };
const KIND_EMOJI = { plane: '✈️', airplane: '✈️', heart: '❤️', sun: '☀️', moon: '🌙', star: '⭐', cloud: '☁️', rain: '🌧️', drop: '💧', water: '💧', wave: '🌊', sea: '🌊', fire: '🔥', flame: '🔥', volcano: '🌋', mountain: '⛰️', tree: '🌳', plant: '🌱', flower: '🌸', seed: '🌰', leaf: '🍃', earth: '🌍', globe: '🌍', rocket: '🚀', car: '🚗', ship: '🚢', boat: '⛵', fish: '🐟', bird: '🐦', bee: '🐝', cat: '🐱', dog: '🐶', house: '🏠', person: '🧍', eye: '👀', lightning: '⚡', magnet: '🧲', battery: '🔋', bulb: '💡', lamp: '💡', ice: '🧊', snow: '❄️', snowflake: '❄️', wind: '💨', smoke: '💨', rock: '🪨', stone: '🪨', bone: '🦴', tooth: '🦷', brain: '🧠', lungs: '🫁', clock: '⏰', bell: '🔔', book: '📖', apple: '🍎', pizza: '🍕', cell: '🦠', microbe: '🦠', atom: '⚛️', dna: '🧬' };
const num = (v) => (typeof v === 'string' && /^\s*-?\d+(?:\.\d+)?\s*$/.test(v) ? Number(v) : v); // «3», «-1.5» — тоже числа
const clampN = (v, lo, hi, d) => ((v = num(v)), typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
// [x, y] — z = 0; лишние координаты отбрасываем; «1» — число
const vec = (v, d) => {
  if (!Array.isArray(v) || v.length < 2) return d;
  const a = [...v.slice(0, 3).map(num), 0].slice(0, 3);
  return a.every((x) => typeof x === 'number' && Number.isFinite(x)) ? a.map((x) => clampN(x, -6, 6, 0)) : d;
};
// цвет — только безопасные формы: #rgb/#rrggbb или слово
const color = (v) => (typeof v === 'string' && /^(#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]{3,20})$/i.test(v.trim()) ? v.trim() : '');
// один эмодзи-«символ»: до 16 кодовых точек, без букв и цифр
const emoji = (v) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || [...s].length > 16 || /[\p{L}\p{N}<>]/u.test(s) || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s)) return ''; // «#», «*», «—» — не эмодзи
  return s;
};

/**
 * Проверка и подрезка входа инструмента. Кидает Error с понятной причиной (уходит в tool_result).
 * mask(text) — необязательный фильтр подписей (детский режим).
 */
export function explainerSpec(input, mask = (t) => t) {
  if (!input || typeof input !== 'object') throw new Error('нужен объект {title, objects, steps}');
  const m = (t) => (t ? mask(t) : t);
  const title = m(str(input.title, 48)) || 'Смотри';
  const objs = [];
  const ids = new Set();
  const unplaced = [];
  for (const o of Array.isArray(input.objects) ? input.objects.slice(0, 64) : []) {
    if (objs.length >= 16) break;
    if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
    const k0 = typeof o.kind === 'string' ? o.kind.trim().toLowerCase() : '';
    // фон/пол/небо-подложка — не объект: иначе огромный шар закрывает сцену. {} без ничего — мусор
    // фон/пол — только с настоящим эмодзи (🟫 земля), и не крупнее полутора; с одной подписью «Небо» вышел бы шар посреди сцены. «plane» — самолёт ✈️
    const bg = /^(?:background|backdrop|bg|ground|floor|scene|фон|пол|земля-фон)$/.test(k0);
    if (bg && !emoji(o.emoji)) continue;
    if (!k0 && !o.emoji && !o.label && !o.id) continue;
    const k1 = KINDS.has(k0) ? k0 : KIND_ALIAS[k0];
    const guess = KIND_EMOJI[k0] || KIND_EMOJI[str(o.emoji, 24).toLowerCase()] || KIND_EMOJI[str(o.id, 24).toLowerCase()];
    const kind = k1 === 'emoji' && !emoji(o.emoji) ? (guess ? 'emoji' : 'sphere') : k1 || (emoji(o.emoji) || guess ? 'emoji' : 'sphere');
    let id = str(o.id, 24) || `o${objs.length}`;
    while (ids.has(id)) id += '_';
    const x = {
      id,
      kind,
      color: color(o.color),
      size: clampN(o.size, 0.2, !bg && (k1 || KIND_EMOJI[k0]) ? 4 : 1.5, 1), // незнакомая фигура-шар — не больше полутора
      pos: vec(o.pos, [0, 0, 0]),
      label: m(str(o.label, 28)),
      spin: clampN(o.spin, -2, 2, 0),
      bounce: clampN(o.bounce, 0, 2, 0),
      pulse: o.pulse === true,
      glow: o.glow === true,
      grow: o.grow === true,
    };
    if (kind === 'arrow') x.to = vec(o.to, [x.pos[0] + 1, x.pos[1], x.pos[2]]);
    if (kind === 'emoji') {
      x.emoji = emoji(o.emoji) || guess || '';
      if (!x.emoji) continue;
    }
    if (kind === 'text') {
      x.text = m(str(o.text, 40));
      if (!x.text) continue;
    }
    const mv = vec(o.move, null);
    if (mv) x.move = mv;
    if (o.orbit && typeof o.orbit === 'object' && typeof o.orbit.around === 'string') {
      x.orbit = { around: str(o.orbit.around, 24), radius: clampN(o.orbit.radius, 0.3, 6, 2), speed: clampN(o.orbit.speed, -1, 1, 0.15) };
    }
    ids.add(id); // только годные: ссылки orbit/focus/show на отсеянный объект иначе роняют окошко
    if (!vec(o.pos, null) && kind !== 'arrow' && kind !== 'ring' && !x.orbit) unplaced.push(x); // кольцо-орбита — вокруг центра, ему и место в центре
    objs.push(x);
  }
  if (!objs.length) throw new Error('в сцене нет ни одного годного объекта (kind: sphere/box/…/emoji/text/arrow)');
  // без pos все стояли бы в одной точке кашей — раскладываем рядком (центр — первый)
  if (unplaced.length > 1) {
    const step = Math.min(2.4, 10 / unplaced.length);
    unplaced.forEach((x, i) => (x.pos = [(i - (unplaced.length - 1) / 2) * step, 0, 0]));
  }
  for (const o of objs) if (o.orbit && (!ids.has(o.orbit.around) || o.orbit.around === o.id)) delete o.orbit;
  // цепочка орбит не должна замыкаться (Земля вокруг Луны, Луна вокруг Земли — улетят в бесконечность)
  const byId = new Map(objs.map((o) => [o.id, o]));
  for (const o of objs) {
    let cur = o;
    for (let k = 0; k < 17 && cur?.orbit; k++) {
      cur = byId.get(cur.orbit.around);
      if (cur === o) {
        delete o.orbit;
        break;
      }
    }
  }
  const steps = [];
  for (const s0 of Array.isArray(input.steps) ? input.steps.slice(0, 6) : []) {
    // подпись не в text («caption», «title») или шаг строкой — тоже подпись
    const s = typeof s0 === 'string' ? { text: s0 } : s0 && typeof s0 === 'object' ? s0 : {};
    // первое непустое: {text:'', caption:'…'} — подпись в caption; число — тоже текст
    const text = m([s.text, s.caption, s.title, s.label, s.say].map((v) => str(typeof v === 'number' ? String(v) : v, 160)).find(Boolean) || '');
    if (!text) continue;
    const show = Array.isArray(s.show) ? s.show.map((v) => str(v, 24)).filter((v) => ids.has(v)) : null;
    const focus = ids.has(str(s.focus, 24)) ? str(s.focus, 24) : '';
    steps.push({ text, show: show && show.length ? show : null, focus });
  }
  if (!steps.length) steps.push({ text: title, show: null, focus: '' });
  const spec = { title, objects: objs, steps };
  if (input.cartoon === true) cartoonize(spec, input.quiz, m); // старые спеки — ровно как раньше, без новых полей
  return spec;
}

// мультик: вся озвучка (заставка, сцены, загадка, финал) — не дольше минуты; лишние сцены с конца отрезаем.
// Речь ≈ 14 знаков в секунду плюс пауза между фразами
export const CARTOON_MAX_SEC = 60;
export const cartoonSec = (t) => 1.1 + t.length / 14;
function cartoonize(spec, quiz, m) {
  spec.cartoon = true;
  // реплики звучат как есть: теги эмоций, если модель их туда сунула, не читаем вслух
  for (const s of spec.steps) s.text = s.text.replace(/\[[a-z_ ]{2,20}\]/gi, '').replace(/\s+/g, ' ').trim() || spec.title;
  const q = m(str(quiz, 140));
  if (q) spec.quiz = q;
  let sec = 2 + 2.5 + (q ? cartoonSec(`Загадка! ${q}`) : 0);
  const keep = [];
  for (const s of spec.steps) {
    sec += cartoonSec(s.text);
    if (keep.length >= 2 && sec > CARTOON_MAX_SEC) break;
    keep.push(s);
  }
  spec.steps = keep;
}

// tool_result для мультика (комп и телефон): сцены уже стоят в очереди голоса — модель не пересказывает
export const cartoonResult = (spec) =>
  `Мультик запущен (сцен: ${spec.steps.length}${spec.quiz ? ', в конце загадка' : ''}); реплики сцен${spec.quiz ? ' и загадку' : ''} ты озвучиваешь автоматически. ` +
  'Не пересказывай их: скажи только 2–4 слова, они прозвучат после мультика (например «Ну что, отгадаешь?»), и жди ответа ребёнка. ' +
  'Ответит на загадку — верно: похвали (звёздочка — по правилу про [star]); нет — мягко подскажи и спроси ещё раз. Второй раз окошко не вызывай.';
