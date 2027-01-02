// 3D-сцена: летающий полупрозрачный островок, гриб-табуретка и сам Клод-колобок.
// Всё процедурное, без внешних моделей — только three.js.
import * as THREE from '../../node_modules/three/build/three.module.js';

const C = {
  body: 0xd97757,
  bodyDark: 0xbf5b3a,
  belly: 0xf7dfcc,
  outline: 0x3a1d14,
  eyeWhite: 0xffffff,
  pupil: 0x24130e,
  brow: 0x5c2a1b,
  mouth: 0x5a1c18,
  tongue: 0xef7f86,
  blush: 0xff6f7a,
  heart: 0xff3d6e,
  grass: 0x86cf72,
  grassDark: 0x5fae58,
  rock: 0x9a8576,
  rockDark: 0x6f5d51,
  cap: 0xe9574a,
  capDot: 0xfff4e6,
  stem: 0xf3e3cb,
  trunk: 0x8b5a3b,
  leaves: 0x6cc36f,
  mug: 0xf4f1ea,
  coffee: 0x5b3a26,
};

const R = 0.6; // радиус тела
const BODY_Y = 0.64; // центр тела над точкой опоры
const TAU = Math.PI * 2;
const MOUTH_N = 16; // точек на губе
const TONGUE_N = 24; // точек по краю языка (как у ShapeGeometry эллипса с 12 сегментами)

// ---------- утилиты ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const ease = {
  outBack: (k) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2,
  inBack: (k) => 2.70158 * k ** 3 - 1.70158 * k ** 2,
  outCubic: (k) => 1 - (1 - k) ** 3,
  inQuad: (k) => k * k,
  inOut: (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2),
  outElastic: (k) => (k === 0 || k === 1 ? k : 2 ** (-9 * k) * Math.sin((k * 10 - 0.75) * ((2 * Math.PI) / 3.2)) + 1),
};

function makeGradient() {
  const data = new Uint8Array([70, 150, 215, 255]);
  const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
const GRADIENT = makeGradient();
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: GRADIENT, ...extra });
const OUTLINE = new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide });

function outline(mesh, k = 1.05) {
  const o = new THREE.Mesh(mesh.geometry, OUTLINE);
  o.scale.setScalar(k);
  o.userData.isOutline = true;
  mesh.add(o);
  return o;
}

function jitter(geo, amount, seed = 1) {
  const pos = geo.attributes.position;
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647 - 0.5;
  };
  const map = new Map();
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!map.has(key)) map.set(key, [rnd() * amount, rnd() * amount, rnd() * amount]);
    const [dx, dy, dz] = map.get(key);
    pos.setXYZ(i, pos.getX(i) + dx, pos.getY(i) + dy, pos.getZ(i) + dz);
  }
  geo.computeVertexNormals();
  return geo;
}

function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

function canvasTexture(draw, size = 128) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  draw(cv.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const GLOW_TEX = canvasTexture((g, s) => {
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,190,140,0.9)');
  grd.addColorStop(0.35, 'rgba(240,130,90,0.35)');
  grd.addColorStop(1, 'rgba(240,120,80,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
});
const SPARK_TEX = canvasTexture((g, s) => {
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,220,170,0.8)');
  grd.addColorStop(1, 'rgba(255,200,150,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
}, 64);
const DUST_TEX = canvasTexture((g, s) => {
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,250,240,0.95)');
  grd.addColorStop(1, 'rgba(255,250,240,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
}, 64);

// направление на поверхности сферы: yaw влево-вправо, pitch вверх-вниз
function surfDir(yaw, pitch) {
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
}
function placeOnSurface(obj, yaw, pitch, radius) {
  const d = surfDir(yaw, pitch);
  obj.position.copy(d.clone().multiplyScalar(radius));
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
}

// ---------- эмоции: целевые параметры лица/тела ----------
const FACES = {
  // neutral — маленький спокойный ротик, happy — широкая открытая улыбка: иначе на 150 px они близнецы
  neutral: { eye: 1, shape: 'open', pupil: 1, browY: 0, browA: 0, smile: 0.12, open: 0, width: 0.72, blush: 0.15 },
  happy: { eye: 0.92, shape: 'open', pupil: 1.05, browY: 0.04, browA: 0.08, smile: 1, open: 0.34, width: 1.22, blush: 0.5 },
  laugh: { eye: 1, shape: 'arc', pupil: 1, browY: 0.04, browA: 0.1, smile: 1, open: 0.62, width: 1.15, blush: 0.6, bounce: 1 },
  surprised: { eye: 1.25, shape: 'open', pupil: 0.72, browY: 0.07, browA: 0.12, smile: 0, open: 0.55, width: 0.62, blush: 0.1, round: 1 },
  // sad: брови домиком, дрожащая подкова, взгляд в пол
  sad: { eye: 0.74, shape: 'open', pupil: 1.12, browY: -0.005, browA: 0.95, smile: -1, open: 0.04, width: 0.86, blush: 0.05, droop: 1, wave: 0.35, look: [0, -0.45] },
  angry: { eye: 0.7, shape: 'open', pupil: 0.85, browY: 0.0, browA: -0.8, smile: -0.7, open: 0.18, width: 0.95, blush: 0.55, shake: 0.4 },
  // thinking: одна бровь вверх, рот уехал в кривую ухмылку набок, глаза под потолок
  thinking: { eye: 0.85, shape: 'open', pupil: 1, browY: 0.0, browA: -0.1, browAsym: 0.1, smile: -0.1, open: 0.03, width: 0.62, blush: 0.1, mouthX: 0.07, tilt: 1, look: [-0.5, 0.6] },
  love: { eye: 1, shape: 'heart', pupil: 1, browY: 0.03, browA: 0.1, smile: 0.8, open: 0.1, width: 1, blush: 0.9 },
  smug: { eye: 0.52, shape: 'open', pupil: 1, browY: 0.01, browA: -0.05, browAsym: 0.07, smile: 0.6, open: 0, width: 1.05, blush: 0.25, mouthX: 0.05 },
  sleepy: { eye: 0.4, shape: 'open', pupil: 1, browY: -0.01, browA: 0.15, smile: 0, open: 0.1, width: 0.6, blush: 0.2, droop: 0.6 },
  sleep: { eye: 0, shape: 'closed', pupil: 1, browY: -0.01, browA: 0.05, smile: 0.1, open: 0.08, width: 0.5, blush: 0.3, droop: 0.4 },
  scared: { eye: 1.22, shape: 'open', pupil: 0.45, browY: 0.06, browA: 0.55, smile: -0.8, open: 0.35, width: 0.7, blush: 0, shake: 1 },
  // embarrassed: рот-волнушка, щёки горят с штриховкой ///, взгляд в сторону и вниз
  embarrassed: { eye: 0.85, shape: 'open', pupil: 1, browY: 0.02, browA: 0.45, smile: 0.1, open: 0.06, width: 0.85, blush: 1.6, lookAway: 1, wave: 1 },
  wink: { eye: 1, shape: 'wink', pupil: 1, browY: 0.03, browA: 0.05, smile: 0.8, open: 0.1, width: 1.05, blush: 0.4 },
};

// поза тела под эмоцию — то, что читается даже краем глаза, когда лицо мелкое:
// slump — осесть и ссутулиться, hop — пружинить от радости, roll — склонить голову, sway — мяться, arm — руки
// [60] lean — наклон (+ вперёд, − назад), tall — вытянулся/сжался, puff — надулся вширь, rock — медленно качается, doze — клюёт носом
const POSES = {
  happy: { hop: 1 },
  sad: { slump: 1, roll: -0.07 },
  thinking: { roll: 0.14, arm: 'scratch' },
  embarrassed: { roll: -0.1, sway: 1, arm: 'shy' },
  // [60] раньше у этих тело было как у neutral: на 150 px «испугался» и «удивился» различались только зрачками
  surprised: { lean: -0.07, tall: 1, arm: 'oh' }, // отпрянул, вытянулся, руки врозь: «ой!»
  scared: { lean: -0.1, tall: -1, arm: 'panic' }, // сжался, отпрянул, руки вверх — «а-а-а!» (и трясётся: shake в лице)
  angry: { lean: 0.1, puff: 1, arm: 'fists' }, // подался вперёд, надулся, руки в боки
  smug: { lean: -0.06, roll: 0.09, arm: 'back' }, // голову набок, нос кверху, руки за спину — важный
  love: { rock: 1, arm: 'clasp' }, // ладошки к груди, мечтательно качается
  wink: { roll: 0.09 }, // подмигнул — голову к прищуренному глазу
  sleepy: { doze: 1 }, // клюёт носом: медленно никнет и вздрагивает
};
const POSE_ZERO = { hop: 0, slump: 0, roll: 0, sway: 0, lean: 0, tall: 0, puff: 0, rock: 0, doze: 0 };
// [60] как эмоция «включается»: испуг и удивление — подскок, злость — топнул
const KICK = { surprised: 'pop', scared: 'pop', angry: 'stomp' };

// ---------- сама сцена ----------
// у каждой черты лица своя скорость: глаза быстрые, брови и рот мягче, румянец медленный
const FACE_RATE = { eye: 14, pupil: 10, browY: 7, browA: 7, browAsym: 7, smile: 8, open: 9, width: 8, mouthX: 6, tilt: 6, wave: 6, blush: 3, bounce: 8, shake: 10, droop: 4, round: 8, lookAway: 6 };
const AFTERGLOW_KEYS = ['eye', 'pupil', 'browY', 'browA', 'browAsym', 'smile', 'open', 'width', 'blush', 'mouthX', 'tilt', 'droop'];
const FACE_DEFAULTS = { browAsym: 0, mouthX: 0, tilt: 0, wave: 0, bounce: 0, shake: 0, droop: 0, round: 0, lookAway: 0 };

export class BuddyScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);
    this.ppu = 110; // css-пикселей на единицу мира
    this.clock = new THREE.Clock();
    this.time = 0;
    this.anims = [];
    this.raycaster = new THREE.Raycaster();

    // состояние
    this.mode = 'hidden'; // hidden | descending | hanging | dropping | sitting | ascending | peeking
    this.emotion = 'neutral';
    this.emotionUntil = 0;
    this.baseEmotion = 'neutral';
    this.activity = { listening: false, thinking: false, speaking: false, looking: false, sleeping: false };
    this.lip = { open: 0, round: 0 };
    this.talk = 0; // [50] 0..1: «говорит» плавно (voice.speaking между фразами на миг падает в false)
    this.listenK = 0; // [50] 0..1: «слушает» плавно
    this.micLevel = 0;
    this.nodT = -10; // кивок: «угу» во время диктовки, «принял» при отправке
    this.gaze = { x: 0, y: 0 }; // -1..1
    this.gazeTarget = { x: 0, y: 0 };
    this.eyeGaze = { x: 0, y: 0 }; // [50] зрачки — быстрее головы
    this.gazeTo = { x: 0, y: 0 };
    this.blinkAgain = false;
    this.cursor = null;
    this.cursorMovedAt = -10;
    this.screenDir = -1;
    this.nextBlink = 2;
    this.blinkT = -1;
    this.nextGlance = 4;
    // мелкие действия в простое: смотрит на кружку/кристаллик/дерево, переминается, мурлычет
    this.idleAct = null;
    this.nextIdleAct = 6;
    this.idleBag = [];
    // [50] вздох на долгой тишине: с какого момента тихо, через сколько вздохнуть, ход вздоха и его вдох/выдох 0..1
    this.quietAt = 0;
    this.sighGap = 70 + Math.random() * 50;
    this.sighT = -1;
    this.sighIn = 0;
    this.sighOut = 0;
    this.steamT = 0;
    this.glance = null;
    this.dragV = 0; // скорость перетаскивания островка (px/мс), тело кренится против движения
    this.dragLean = 0;
    this.dropT = 9; // с момента, как поставили на место
    this.wave = 0;
    this.pokeT = -10;
    this.dizzyUntil = 0;
    this.crownT = -10; // [16] ткнули в корону — лучики пружинят
    this.treeShakeT = 9; // [16] ткнули в дерево — качается
    this.saluteUntil = -10; // [НГ] пока летит салют — кадр полный
    this.garland = null; // [НГ] гирлянда на деревце (20.12–10.01), создаётся по setFestive(true)
    this.treeHits = false; // крона ловит клики (телефон) или пропускает их насквозь (оверлей на компе)
    this.deadUntil = 0; // [16] «умер» от тычков: лежит на боку
    this.deadSide = 1;
    this.hopeAt = null; // [16] ждёт ответа: куда смотреть (css px; null — прямо на тебя)
    this.afterglow = null;
    this.pose = { ...POSE_ZERO };
    this.face = { ...FACES.neutral, ...FACE_DEFAULTS };
    this.mouthKey = '';
    this.threadAttach = null; // мир. точка, куда цепляется нитка (null = нитки нет)
    this.threadTopY = 0;

    this.buildLights();
    this.buildStage();
    this.buildBuddy();
    this.buildThread();
    this.buildFx();
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.islandGroup.scale.setScalar(0.0001);
    this.buddy.visible = false;
  }

  // ---------- построение ----------
  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff3e6, 0x6b5a7a, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-3, 6, 8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffd2b0, 1.2);
    rim.position.set(5, 3, -4);
    this.scene.add(rim);
  }

  buildStage() {
    this.stageRoot = new THREE.Group(); // позиция островка в мире
    this.scene.add(this.stageRoot);
    this.stage = new THREE.Group(); // наклон/покачивание (персонаж живёт здесь)
    this.stage.rotation.x = 0.24; // чуть сверху — видно травку
    this.stageRoot.add(this.stage);
    this.islandGroup = new THREE.Group(); // островок отдельно: его масштабируем при появлении/исчезновении
    this.stage.add(this.islandGroup);

    const island = new THREE.Group();
    this.island = island;
    this.islandGroup.add(island);
    const IR = 1.5;

    const grassGeo = jitter(new THREE.CylinderGeometry(IR, IR * 0.97, 0.22, 30, 1), 0.05, 7);
    const grass = new THREE.Mesh(flat(grassGeo), toon(C.grass, { transparent: true, opacity: 0.93 }));
    grass.position.y = -0.11;
    island.add(grass);

    const dirtGeo = jitter(new THREE.CylinderGeometry(IR * 0.98, IR * 0.9, 0.22, 30, 1), 0.06, 11);
    const dirt = new THREE.Mesh(flat(dirtGeo), toon(0x8a6448, { transparent: true, opacity: 0.88 }));
    dirt.position.y = -0.32;
    island.add(dirt);

    const rockGeo = jitter(new THREE.ConeGeometry(IR * 0.9, 1.9, 10, 4), 0.16, 3);
    rockGeo.rotateX(Math.PI);
    const rock = new THREE.Mesh(flat(rockGeo), toon(C.rock, { transparent: true, opacity: 0.8 }));
    rock.position.y = -0.43 - 0.95;
    island.add(rock);
    const rock2Geo = jitter(new THREE.ConeGeometry(0.42, 0.8, 7, 2), 0.06, 5);
    rock2Geo.rotateX(Math.PI);
    const rock2 = new THREE.Mesh(flat(rock2Geo), toon(C.rockDark, { transparent: true, opacity: 0.8 }));
    rock2.position.set(-0.75, -0.75, 0.3);
    island.add(rock2);

    // гриб-табуретка
    const mush = new THREE.Group();
    mush.position.set(0.25, 0, 0.12);
    island.add(mush);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.46, 18), toon(C.stem));
    stem.position.y = 0.23;
    mush.add(stem);
    const capGeo = new THREE.SphereGeometry(0.56, 28, 14, 0, TAU, 0, Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, toon(C.cap));
    cap.scale.set(1, 0.5, 1);
    cap.position.y = 0.42;
    mush.add(cap);
    const capUnder = new THREE.Mesh(new THREE.CircleGeometry(0.56, 28), toon(0xf1d6b8, { side: THREE.DoubleSide }));
    capUnder.rotation.x = Math.PI / 2;
    capUnder.position.y = 0.42;
    mush.add(capUnder);
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * TAU + 0.4;
      const el = i % 2 ? 0.55 : 0.95;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), toon(C.capDot));
      const d = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      dot.position.set(d.x * 0.56, 0.42 + d.y * 0.28, d.z * 0.56);
      dot.scale.set(1, 0.45, 1);
      dot.lookAt(dot.position.clone().multiplyScalar(2));
      mush.add(dot);
    }
    this.seat = new THREE.Vector3(0.25, 0.66, 0.12);

    // деревце
    const tree = new THREE.Group();
    tree.position.set(-0.95, 0, -0.45);
    island.add(tree);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 8), toon(C.trunk));
    trunk.position.y = 0.4;
    tree.add(trunk);
    [[0, 0.95, 0, 0.38], [0.2, 0.78, 0.1, 0.27], [-0.2, 0.8, -0.05, 0.28], [0.02, 1.22, 0.02, 0.25]].forEach(([x, y, z, r], i) => {
      const leaf = new THREE.Mesh(flat(jitter(new THREE.IcosahedronGeometry(r, 1), 0.04, 20 + i)), toon(i % 2 ? C.leaves : 0x5db463));
      leaf.position.set(x, y, z);
      tree.add(leaf);
    });
    this.tree = tree;

    // цветочки
    const flowerColors = [0xffd34d, 0xff8fb1, 0xffffff, 0xa98bff, 0xff9d4d];
    [[-0.4, 0.75], [0.95, 0.55], [1.1, -0.3], [-1.15, 0.35], [0.7, 0.95], [-0.55, -0.9]].forEach(([x, z], i) => {
      const f = new THREE.Group();
      f.position.set(x, 0, z);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), toon(C.grassDark));
      st.position.y = 0.08;
      f.add(st);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), toon(flowerColors[i % flowerColors.length]));
      head.position.y = 0.17;
      f.add(head);
      f.userData.phase = i * 1.7;
      island.add(f);
      (this.flowers ||= []).push(f);
    });

    // камушки
    [[1.05, 0.2, 0.12], [-0.25, -1.05, 0.09], [-1.2, -0.25, 0.1]].forEach(([x, z, r], i) => {
      const s = new THREE.Mesh(flat(jitter(new THREE.IcosahedronGeometry(r, 0), 0.02, 40 + i)), toon(0xb8a79a));
      s.position.set(x, r * 0.5, z);
      island.add(s);
    });

    // кружка кофе — он же программист
    const mug = new THREE.Group();
    mug.position.set(0.95, 0, 0.55);
    const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.18, 16), toon(C.mug));
    mugBody.position.y = 0.09;
    mug.add(mugBody);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), toon(C.coffee));
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.y = 0.175;
    mug.add(coffee);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 12), toon(C.mug));
    handle.position.set(0.1, 0.09, 0);
    mug.add(handle);
    island.add(mug);
    this.mug = mug;
    this.mugHome = mug.position.clone();
    this.mugTo = new THREE.Vector3();
    this.sip = 0; // 0..1: кружка у рта (глоток кофе)

    // свечение под островком
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    glow.scale.set(4.2, 3.2, 1);
    glow.position.y = -1.3;
    this.glow = glow;
    this.islandGroup.add(glow);

    // кристаллик-спутник
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), toon(0xffb48a, { emissive: 0x7a2e12, emissiveIntensity: 0.6 }));
    this.crystal = crystal;
    this.islandGroup.add(crystal);

    // хитбокс островка (для клика/перетаскивания)
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(IR, 0.3, 2.3, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = -1.0;
    this.islandHit = hit;
    this.islandGroup.add(hit);
  }

  buildBuddy() {
    const buddy = new THREE.Group(); // точка опоры (низ тела)
    this.buddy = buddy;
    this.stage.add(buddy);
    this.squash = new THREE.Group();
    buddy.add(this.squash);
    this.tilt = new THREE.Group();
    this.squash.add(this.tilt);
    this.bodyGroup = new THREE.Group();
    this.bodyGroup.position.y = BODY_Y;
    this.tilt.add(this.bodyGroup);
    this.shape = new THREE.Group();
    this.shape.scale.set(1, 1.06, 0.94);
    this.bodyGroup.add(this.shape);

    const bodyMat = toon(C.body);
    this.bodyMat = bodyMat;
    const body = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 36), bodyMat);
    outline(body, 1.045);
    this.shape.add(body);
    this.bodyMesh = body;

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.4, 32, 24), toon(C.belly));
    belly.position.set(0, -0.4, 0.3);
    belly.scale.set(0.95, 0.6, 0.66);
    this.shape.add(belly);

    // лицо — отдельная группа: вращаем её, и глаза/рот "скользят" по шару, как поворот головы
    this.faceGroup = new THREE.Group();
    this.shape.add(this.faceGroup);
    this.eyes = [-1, 1].map((side) => this.makeEye(side));
    this.brows = [-1, 1].map((side) => this.makeBrow(side));
    this.makeMouth();
    this.blushes = [-1, 1].map((side) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.075, 20), new THREE.MeshBasicMaterial({ color: C.blush, transparent: true, opacity: 0, depthWrite: false }));
      placeOnSurface(m, side * 0.55, -0.08, R + 0.006);
      m.scale.set(1.15, 0.65, 1);
      this.faceGroup.add(m);
      // штриховка /// поверх румянца — включается только при сильном смущении (blush > 1)
      const hatch = new THREE.Group();
      placeOnSurface(hatch, side * 0.55, -0.08, R + 0.012);
      const hm = new THREE.MeshBasicMaterial({ color: 0xc8404e, transparent: true, opacity: 0, depthWrite: false });
      for (let i = -1; i <= 1; i += 1) {
        const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.075), hm);
        ln.position.x = i * 0.04;
        ln.rotation.z = -0.5;
        hatch.add(ln);
      }
      this.faceGroup.add(hatch);
      m.userData = { hatch, hm };
      return m;
    });

    // корона-искорка
    this.crown = new THREE.Group();
    this.crown.position.y = R * 1.06 - 0.06;
    this.bodyGroup.add(this.crown);
    this.rays = [];
    const rayGeo = new THREE.SphereGeometry(0.06, 14, 10);
    const rayMat = toon(0xe0784f);
    const N = 7;
    for (let i = 0; i < N; i += 1) {
      const a = lerp(-1.15, 1.15, i / (N - 1));
      const pivot = new THREE.Group();
      pivot.rotation.z = a;
      pivot.rotation.x = -0.15;
      const ray = new THREE.Mesh(rayGeo, rayMat);
      const len = i === (N - 1) / 2 ? 2.9 : i % 2 ? 2.2 : 2.6;
      ray.scale.set(0.62, len, 0.62);
      ray.position.y = 0.06 * len * 0.85;
      outline(ray, 1.12);
      pivot.add(ray);
      pivot.userData = { base: a, phase: i * 0.9, len };
      this.crown.add(pivot);
      this.rays.push(pivot);
    }

    // ручки
    this.arms = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.56, -0.02, 0.05);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.2, 4, 10), toon(C.body));
      arm.position.y = -0.15;
      outline(arm, 1.12);
      pivot.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), toon(C.bodyDark));
      hand.position.y = -0.3;
      outline(hand, 1.12);
      pivot.add(hand);
      pivot.userData = { side, hand };
      this.bodyGroup.add(pivot);
      return pivot;
    });

    // ножки
    this.legs = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.22, 0.16, 0.12);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 4, 10), toon(C.body));
      leg.position.y = -0.12;
      outline(leg, 1.12);
      pivot.add(leg);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), toon(C.bodyDark));
      foot.scale.set(1, 0.7, 1.35);
      foot.position.set(0, -0.23, 0.04);
      outline(foot, 1.1);
      pivot.add(foot);
      pivot.userData = { side };
      this.tilt.add(pivot);
      return pivot;
    });

    // хитбокс персонажа
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.1;
    this.buddyHit = hit;
    this.bodyGroup.add(hit);

    this.buildJetpack();
  }

  // ранец-джетпак: два баллона, сопла и огонь
  buildJetpack() {
    const jp = new THREE.Group();
    jp.position.set(0, BODY_Y - 0.02, -0.52);
    jp.visible = false;
    jp.scale.setScalar(0.001);
    this.tilt.add(jp);
    this.jetpack = jp;
    const metal = toon(0xcfd8e3);
    const red = toon(C.cap);
    this.flames = [];
    [-1, 1].forEach((s) => {
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.3, 6, 14), metal);
      tank.position.set(s * 0.15, 0, 0);
      outline(tank, 1.1);
      jp.add(tank);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.123, 0.024, 6, 18), red);
      band.rotation.x = Math.PI / 2;
      band.position.set(s * 0.15, 0.1, 0);
      jp.add(band);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.1, 12), toon(0x56606c));
      nozzle.position.set(s * 0.15, -0.3, 0);
      jp.add(nozzle);
      const flameGeo = new THREE.ConeGeometry(0.085, 0.85, 12);
      flameGeo.rotateX(Math.PI);
      flameGeo.translate(0, -0.42, 0);
      const outer = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      const inner = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.95, depthWrite: false }));
      inner.scale.set(0.5, 0.65, 0.5);
      const flame = new THREE.Group();
      flame.position.set(s * 0.15, -0.35, 0);
      flame.add(outer, inner);
      flame.scale.setScalar(0.001);
      jp.add(flame);
      this.flames.push(flame);
    });
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.06), toon(0x6b4a3a));
    strap.position.set(0, 0.12, 0.08);
    jp.add(strap);
    this.thrust = 0;
    this.thrustTarget = 0;
    this.flyBank = 0;
    this.flySpin = 0;
    this.puffT = 0;
  }

  makeEye(side) {
    const g = new THREE.Group();
    placeOnSurface(g, side * 0.34, 0.2, R - 0.035);
    this.faceGroup.add(g);
    const inner = new THREE.Group(); // масштабируем для "широко открытых"
    g.add(inner);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 18), toon(C.eyeWhite));
    white.scale.set(1, 1.22, 0.55);
    const whiteEdge = outline(white, 1.09);
    inner.add(white);
    const pupilG = new THREE.Group();
    inner.add(pupilG);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.074, 18, 14), new THREE.MeshBasicMaterial({ color: C.pupil }));
    pupil.scale.set(1, 1.15, 0.42);
    pupil.position.z = 0.058;
    pupilG.add(pupil);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(0.026, 0.034, 0.09);
    pupilG.add(hl);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl2.position.set(-0.022, -0.028, 0.09);
    pupilG.add(hl2);

    // сердечко вместо зрачка
    const hs = new THREE.Shape();
    hs.moveTo(0, -0.06);
    hs.bezierCurveTo(-0.11, 0.0, -0.06, 0.08, 0, 0.035);
    hs.bezierCurveTo(0.06, 0.08, 0.11, 0.0, 0, -0.06);
    const heart = new THREE.Mesh(new THREE.ShapeGeometry(hs, 12), new THREE.MeshBasicMaterial({ color: C.heart }));
    heart.position.z = 0.074;
    heart.visible = false;
    inner.add(heart);

    // веко: полусфера цвета тела. rotation.x: -PI/2 открыто, 0 полуприкрыто, +PI/2 закрыто
    const lidGeo = new THREE.SphereGeometry(0.13 * 1.07, 24, 12, 0, TAU, 0, Math.PI / 2);
    const lid = new THREE.Mesh(lidGeo, toon(C.body, { side: THREE.DoubleSide }));
    const lidEdge = new THREE.Mesh(lidGeo, OUTLINE);
    lidEdge.scale.setScalar(1.08); // ресничный контур: закрытый глаз читается как глаз, а не как пятно
    lid.add(lidEdge);
    const lidWrap = new THREE.Group();
    lidWrap.scale.set(1.05, 1.22 * 1.05, 0.55 * 1.45);
    lidWrap.add(lid);
    lid.rotation.x = -Math.PI / 2;
    inner.add(lidWrap);

    // дуги ^ ^ (смех) и ‿ ‿ (сон)
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 24, Math.PI), new THREE.MeshBasicMaterial({ color: C.pupil }));
    arc.position.z = 0.06;
    arc.visible = false;
    g.add(arc);

    return { group: g, inner, white, whiteEdge, pupilG, heart, lid, arc, side, lidAngle: -Math.PI / 2 };
  }

  makeBrow(side) {
    const pivot = new THREE.Group();
    placeOnSurface(pivot, side * 0.33, 0.47, R + 0.012);
    this.faceGroup.add(pivot);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 4, 8), new THREE.MeshBasicMaterial({ color: C.brow }));
    brow.rotation.z = Math.PI / 2;
    const holder = new THREE.Group();
    holder.add(brow);
    pivot.add(holder);
    return { pivot, holder, side };
  }

  makeMouth() {
    // [50] рот, его обводка и язык — постоянные буферы: точки переписываются на месте, топология одна и та же.
    // Раньше КАЖДАЯ смена рта (в речи — каждый кадр) строила три ShapeGeometry с триангуляцией и выкидывала
    // старые: ~75 КБ мусора и 9 новых GL-буферов за кадр — больше половины всех аллокаций, пока он говорит
    const strip = () => {
      // рот — полоса между верхней и нижней губой: точки 2i (верх) и 2i+1 (низ), концы губ совпадают
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOUTH_N + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (let i = 0; i < MOUTH_N; i += 1) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
      g.setIndex(idx);
      return g;
    };
    const fan = () => {
      // язык — эллипс веером из центра; приподнят над ртом с запасом (0.011): плоские треугольники хорды проседают
      // под сферу, и при 0.008 тёмная заливка рта резала язык «осколками» (видно в HEAD на радости/смехе)
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((TONGUE_N + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (let j = 1; j <= TONGUE_N; j += 1) idx.push(0, j, (j % TONGUE_N) + 1);
      g.setIndex(idx);
      return g;
    };
    this.mouthMesh = new THREE.Mesh(strip(), new THREE.MeshBasicMaterial({ color: C.mouth, side: THREE.DoubleSide }));
    this.tongueMesh = new THREE.Mesh(fan(), new THREE.MeshBasicMaterial({ color: C.tongue, side: THREE.DoubleSide }));
    this.mouthLine = new THREE.Mesh(strip(), new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.DoubleSide }));
    // границы рта меняются на лету — не отсекаем его по устаревшей сфере (он всегда на лице, рядом с глазами)
    for (const m of [this.mouthLine, this.mouthMesh, this.tongueMesh]) m.frustumCulled = false;
    this.faceGroup.add(this.mouthLine, this.mouthMesh, this.tongueMesh);
    this.mouthPitch = -0.13;
    this.mouthD0 = surfDir(0, this.mouthPitch).multiplyScalar(R);
    this.mouthUp = new THREE.Vector3(0, Math.cos(this.mouthPitch), -Math.sin(this.mouthPitch));
    this.mouthV = new THREE.Vector3();
  }

  // 2D-точка рта -> на поверхность шара (рот "обтягивает" тело, а не висит плоской наклейкой), прямо в буфер
  wrapAt(arr, j, x, y, lift) {
    const v = this.mouthV.copy(this.mouthD0);
    v.x += x; // «вправо» по лицу — это ось x
    v.addScaledVector(this.mouthUp, y).normalize().multiplyScalar(R + lift);
    arr[j * 3] = v.x;
    arr[j * 3 + 1] = v.y;
    arr[j * 3 + 2] = v.z;
  }

  // tilt: один уголок вверх, другой вниз (кривая ухмылка); wave: рот-волнушка, ph — её фаза
  updateMouth(open, smile, width, offsetX, tilt = 0, wave = 0, ph = 0) {
    if (wave < 0.02) ph = 0;
    // ключ с шагом 0.01 (≈0.2 css px) — хвосты затухания эмоций не переписывают рот сотни раз в минуту
    const key = `${open.toFixed(2)}|${smile.toFixed(2)}|${width.toFixed(2)}|${offsetX.toFixed(3)}|${tilt.toFixed(2)}|${wave.toFixed(2)}|${ph.toFixed(2)}`;
    if (key === this.mouthKey) return;
    this.mouthKey = key;
    const w = 0.18 * width;
    const frown = Math.max(0, -smile); // подкова: уголки ниже, середина выше — чтобы читалась издалека
    const cy = smile * 0.055 - frown * 0.02;
    const upper = -smile * 0.012 + frown * 0.03 + open * 0.025;
    let lower = -open * 0.2 - Math.max(0, smile) * 0.07 + Math.min(0, smile) * 0.02;
    lower = Math.min(lower, upper - 0.036);
    const ox = offsetX;
    // та же квадратичная кривая, что раньше (y = cy + (1-u²)(c-cy)/2), плюс наклон и волна; губы делят концы
    const fill = (mesh, k, lift) => {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i <= MOUTH_N; i += 1) {
        const u = -1 + (2 * i) / MOUTH_N;
        const x = ox + u * w * k;
        const e = tilt * u * 0.032 + wave * 0.013 * Math.sin(u * Math.PI * 2.5 + ph) * (1 - 0.4 * u * u);
        const b = (1 - u * u) * 0.5;
        this.wrapAt(pos.array, 2 * i, x, (cy + b * (upper - cy) + e) * k, lift);
        this.wrapAt(pos.array, 2 * i + 1, x, (cy + b * (lower - cy) + e) * k, lift);
      }
      pos.needsUpdate = true;
    };
    fill(this.mouthLine, 1.12, 0.003);
    fill(this.mouthMesh, 1, 0.006);
    // язык не поспевает за кривым/волнистым ртом — при сильном наклоне или волне прячем его
    if (open > 0.18 && wave < 0.5 && Math.abs(tilt) < 0.5) {
      const lowMid = (cy + lower) / 2 + wave * 0.013 * Math.sin(ph); // та же волна, что у губ в центре
      const ry = Math.min(0.05, open * 0.07);
      const ty = lowMid + ry * 0.75;
      const pos = this.tongueMesh.geometry.attributes.position;
      this.wrapAt(pos.array, 0, ox, ty, 0.011);
      for (let j = 0; j < TONGUE_N; j += 1) {
        const a = (j / TONGUE_N) * TAU;
        this.wrapAt(pos.array, j + 1, ox + w * 0.5 * Math.cos(a), ty + ry * Math.sin(a), 0.011);
      }
      pos.needsUpdate = true;
      this.tongueMesh.visible = true;
    } else {
      this.tongueMesh.visible = false;
    }
  }

  buildThread() {
    const geo = new THREE.CylinderGeometry(0.014, 0.014, 1, 6);
    geo.translate(0, 0.5, 0);
    this.thread = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff6ec }));
    // тёмная обводка, чтобы нитку было видно и на белых окнах
    const edgeGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, 6);
    edgeGeo.translate(0, 0.5, 0);
    this.thread.add(new THREE.Mesh(edgeGeo, new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide })));
    this.thread.visible = false;
    this.scene.add(this.thread);
  }

  buildFx() {
    // искорки вокруг островка
    const n = 26;
    this.sparkles = [];
    for (let i = 0; i < n; i += 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPARK_TEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      s.userData = { a: Math.random() * TAU, r: 1.2 + Math.random() * 1.0, y: -1.6 + Math.random() * 2.6, speed: 0.15 + Math.random() * 0.3, phase: Math.random() * TAU };
      s.scale.setScalar(0.09 + Math.random() * 0.08);
      this.islandGroup.add(s);
      this.sparkles.push(s);
    }
    this.dust = [];
  }

  // [НГ] гирлянда на деревце: 10 огоньков одним InstancedMesh (1 вызов отрисовки), бегущий огонёк — смена цвета
  // экземпляров 4 раза в секунду, без новых материалов и без «живого» кадра (в простое хватает 30 к/с)
  setFestive(on) {
    if (!on && !this.garland) return;
    if (!this.garland) {
      const n = 10;
      const g = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
      const m = new THREE.Matrix4();
      for (let i = 0; i < n; i += 1) {
        const k = i / (n - 1);
        const a = k * TAU * 1.75 + 0.6;
        const y = 0.72 + k * 0.64;
        // по поверхности кроны (большой и верхний шар листвы) — чуть снаружи, чтобы огоньки не тонули в листве
        const r = Math.max(Math.sqrt(Math.max(0, 0.38 ** 2 - (y - 0.95) ** 2)), Math.sqrt(Math.max(0, 0.25 ** 2 - (y - 1.22) ** 2))) + 0.05;
        m.makeTranslation(Math.sin(a) * r, y, Math.cos(a) * r);
        g.setMatrixAt(i, m);
        g.setColorAt(i, new THREE.Color(0xffffff));
      }
      g.userData = { step: -1, cols: [0xff4d5e, 0xffd34d, 0x5ad1ff, 0x8dff7a].map((c) => new THREE.Color(c)), dim: new THREE.Color(0x5a4a40) };
      this.tree.add(g);
      this.garland = g;
    }
    this.garland.visible = Boolean(on);
  }
  updateGarland(t) {
    const g = this.garland;
    if (!g?.visible) return;
    const step = Math.floor(t * 4);
    if (step === g.userData.step) return;
    g.userData.step = step;
    const { cols, dim } = g.userData;
    for (let i = 0; i < g.count; i += 1) g.setColorAt(i, (i + step) % 5 === 0 ? dim : cols[(i + Math.floor(step / 8)) % cols.length]);
    g.instanceColor.needsUpdate = true;
  }

  // [НГ] салют над островком: залпы искорок в небе над облачком (оно — над головой). Тот же пул dust и тот же updateFx,
  // плюс тяжесть; ≤ 24 спрайта на залп, живут 1,5 с — после последнего залпа сцена снова в покое
  salute(volleys = 3) {
    if (this.islandGroup.scale.x < 0.3) return false;
    const cols = [0xffd34d, 0xff6b8b, 0x7ee0ff, 0xb59bff, 0x9dff7a, 0xffa64d];
    const c0 = Math.floor(Math.random() * cols.length);
    for (let v = 0; v < volleys; v += 1) this.wait(v * 0.5).then(() => this.burst(cols[(c0 + v) % cols.length], v % 2 ? 1 : -1));
    this.saluteUntil = Math.max(this.saluteUntil, this.time + volleys * 0.5 + 1.6);
    return true;
  }
  burst(color, side = 1) {
    if (this.islandGroup.scale.x < 0.3 || this.dust.length > 160) return;
    const cx = side * (0.5 + Math.random() * 0.8);
    // над облачком, но рядом с колобком (на высоком окне компа — не под самым потолком); на коротком экране — у верхнего края, искры не режутся
    const cy = Math.max(2.6, Math.min(this.visH - 3.7, 4.3) - Math.random() * 0.45);
    const n = 22;
    const col = new THREE.Color(color);
    for (let i = 0; i < n; i += 1) {
      // обычное смешивание, не сложение: на белом окне или светлых обоях сложение выцветает до невидимого
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPARK_TEX, color: col, transparent: true, depthWrite: false, opacity: 1 }));
      const a = (i / n) * TAU + Math.random() * 0.2;
      const sp = 1.25 + Math.random() * 0.35;
      s.position.set(cx, cy, 0.2);
      s.userData = { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 0.25, vz: (Math.random() - 0.5) * 0.4, life: 0, base: 0.2, grow: -0.1, op: 1.3, fade: 0.85, max: 1.5, g: 1.1 };
      this.stage.add(s);
      this.dust.push(s);
    }
    this.onBurst?.();
  }

  // перетаскивание островка: v — скорость в px/мс (знак — направление), null — поставили на место
  setDrag(v) {
    if (v == null) {
      this.dropT = 0;
      this.squashT = 0.1;
      return;
    }
    this.dragV = v;
  }

  // ---------- размеры ----------
  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // масштаб и по ширине, и по высоте: на коротком экране колобок с облачком должны влезть
    this.ppu = Math.min(110 * (w / 440), Math.max(60, (h - 220) / 4.98));
    const visH = h / this.ppu;
    const dist = visH / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.camera.position.set(0, visH / 2, dist);
    this.camera.lookAt(0, visH / 2, 0);
    this.camera.near = dist * 0.3;
    this.camera.far = dist * 3;
    this.camera.updateProjectionMatrix();
    this.visH = visH;
    this.stageRoot.position.set(0.05, 2.75, 0);
    this.threadTopY = visH + 0.5;
  }

  // ---------- маленький движок анимаций ----------
  animate(duration, fn, easing = (k) => k) {
    return new Promise((resolve) => {
      this.anims.push({ t: 0, duration, fn, easing, resolve });
      this.onWake?.(); // цикл мог "припарковаться", пока бадди спрятан
    });
  }
  wait(sec) {
    return this.animate(sec, () => {});
  }

  stageLocal(worldY) {
    // какая высота в системе координат островка соответствует мировой высоте worldY
    this.stage.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(this.seat.x, worldY, this.seat.z);
    // наклон маленький — достаточно сдвига
    return this.stage.worldToLocal(v).y;
  }

  // ---------- сценарии появления ----------
  async showIsland() {
    const from = this.islandGroup.scale.x;
    await this.animate(0.7, (k) => this.islandGroup.scale.setScalar(Math.max(0.0001, lerp(from, 1, k))), ease.outBack);
  }

  async hideIsland() {
    const from = this.islandGroup.scale.x;
    await this.animate(0.45, (k) => this.islandGroup.scale.setScalar(Math.max(0.0001, lerp(from, 0, k))), ease.inBack);
  }

  // спуск на ниточке сверху (островка может ещё не быть)
  async descend(targetY = null, duration = 1.6) {
    this.mode = 'descending';
    this.buddy.visible = true;
    this.buddy.rotation.set(0, 0, 0);
    const topY = this.stageLocal(this.threadTopY + 1.6);
    const hangY = targetY ?? this.seat.y + 1.55;
    this.buddy.position.set(this.seat.x, topY, this.seat.z);
    this.threadOn = true;
    await this.animate(duration, (k) => {
      this.buddy.position.y = lerp(topY, hangY, k);
    }, ease.outElastic);
    this.mode = 'hanging';
  }

  async drop() {
    this.mode = 'dropping';
    const y0 = this.buddy.position.y;
    // ниточка рвётся и улетает вверх
    this.threadOn = false;
    this.threadSnap = 0;
    this.onSnap?.();
    await this.animate(0.36, (k) => {
      this.buddy.position.y = lerp(y0, this.seat.y, k);
    }, ease.inQuad);
    this.buddy.position.y = this.seat.y;
    this.mode = 'sitting';
    this.impact();
    await this.wait(0.5);
  }

  impact() {
    this.onImpact?.();
    this.squashT = 0;
    this.stageBumpT = 0;
    this.spawnDust();
  }

  // уход на джетпаке: присел, прогрев, свечой вверх с вилянием
  async jetpackExit() {
    this.mode = 'flying';
    this.jetpack.visible = true;
    await this.animate(0.3, (k) => this.jetpack.scale.setScalar(Math.max(0.001, k)), ease.outBack);
    this.thrustTarget = 0.45;
    this.squashT = 0.25;
    await this.wait(0.45);
    this.thrustTarget = 1;
    this.onThrust?.(1.8);
    const x0 = this.buddy.position.x;
    const y0 = this.buddy.position.y;
    const topY = this.stageLocal(this.threadTopY + 2.5);
    await this.animate(1.2, (k) => {
      this.buddy.position.y = lerp(y0, topY, k * k * (1.6 - 0.6 * k));
      this.buddy.position.x = x0 + Math.sin(k * 9) * 0.18 * (1 - k);
      this.flyBank = Math.sin(k * 9) * 0.25 * (1 - k);
    });
    this.thrustTarget = 0;
    this.thrust = 0;
    this.flyBank = 0;
    this.jetpack.visible = false;
    this.jetpack.scale.setScalar(0.001);
    this.buddy.visible = false;
    this.buddy.position.x = x0;
    this.mode = 'hidden';
  }

  async ascend() {
    this.mode = 'ascending';
    this.threadOn = true;
    // встаём, хватаемся за нитку
    await this.animate(0.35, (k) => {
      this.buddy.position.y = this.seat.y + ease.outBack(k) * 0.25;
    });
    const y0 = this.buddy.position.y;
    const topY = this.stageLocal(this.threadTopY + 2);
    await this.animate(0.7, (k) => {
      this.buddy.position.y = lerp(y0, topY, k);
    }, ease.inBack);
    this.threadOn = false;
    this.buddy.visible = false;
    this.mode = 'hidden';
  }

  // подглядывание, когда спрятан: спуститься до середины, повисеть
  async peekDown() {
    this.mode = 'peeking';
    const midY = this.stageLocal(this.visH * 0.55);
    await this.descend(midY, 1.8);
    this.mode = 'peeking';
  }

  async peekUp() {
    this.mode = 'ascending';
    const y0 = this.buddy.position.y;
    const topY = this.stageLocal(this.threadTopY + 2);
    await this.animate(0.9, (k) => {
      this.buddy.position.y = lerp(y0, topY, k);
    }, ease.inBack);
    this.threadOn = false;
    this.buddy.visible = false;
    this.mode = 'hidden';
  }

  // с середины экрана: нитка рвётся, островок появляется, падаем на гриб
  async dropFromPeek() {
    const showing = this.showIsland();
    await this.wait(0.25);
    await this.drop();
    await showing;
  }

  spawnPuff(worldPos) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: DUST_TEX, transparent: true, depthWrite: false, opacity: 0.7 }));
    this.stage.worldToLocal(s.position.copy(worldPos));
    s.position.y -= 0.35;
    s.userData = { vx: (Math.random() - 0.5) * 0.4, vz: (Math.random() - 0.5) * 0.3, vy: -0.9, life: 0 };
    s.scale.setScalar(0.12);
    this.stage.add(s);
    this.dust.push(s);
  }

  spawnDust() {
    for (let i = 0; i < 10; i += 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: DUST_TEX, transparent: true, depthWrite: false, opacity: 0.9 }));
      const a = (i / 10) * TAU;
      s.position.set(this.seat.x + Math.cos(a) * 0.3, this.seat.y - 0.05, this.seat.z + Math.sin(a) * 0.3);
      s.userData = { vx: Math.cos(a) * 1.4, vz: Math.sin(a) * 0.8, vy: 0.5 + Math.random() * 0.4, life: 0 };
      s.scale.setScalar(0.18);
      this.stage.add(s);
      this.dust.push(s);
    }
  }

  // ---------- реакции ----------
  setEmotion(name, holdSec = 0, { idle = false } = {}) {
    if (!FACES[name]) name = 'neutral';
    this.emotionIsIdle = idle; // эмоция от бытовой мелочи, а не от разговора
    // смена эмоции иногда прячется за моргание — так живее, чем мгновенный щелчок
    if (name !== this.emotion && this.blinkT < 0 && Math.random() < 0.5) this.blinkT = 0;
    if (name !== this.emotion && KICK[name] && !idle) this.kick = { kind: KICK[name], t0: this.time };
    this.afterglow = null;
    this.emotion = name;
    this.emotionUntil = holdSec ? this.time + holdSec : 0;
  }

  setBaseEmotion(name) {
    this.baseEmotion = FACES[name] ? name : 'neutral';
  }

  setActivity(patch) {
    Object.assign(this.activity, patch);
  }

  setLip(open, round = 0, cue = null) {
    this.lip.open = open;
    this.lip.round = round;
    this.cue = cue; // [кивки] { beat: с с ударного места, beatK, ask: фраза-вопрос }
  }

  setCursor(x, y, screenDir) {
    const prev = this.cursor;
    this.cursor = { x, y };
    if (!prev || Math.abs(prev.x - x) + Math.abs(prev.y - y) > 3) this.cursorMovedAt = this.time;
    if (screenDir) this.screenDir = screenDir;
  }

  // головокружение: потрясли мышкой перед носом
  dizzy(sec = 2) {
    this.dizzyUntil = this.time + sec;
    this.pokeT = this.time;
  }

  // [16] куда ткнули: в пузо — проминается глубже, в корону — лучики пружинят, в лицо — жмурится
  poke(part = 'face') {
    this.pokeT = this.time;
    this.squashT = part === 'belly' ? 0.02 : 0.15;
    if (part === 'crown') this.crownT = this.time;
    if (part === 'face' && this.blinkT < 0) this.blinkT = 0;
  }

  // [16] затыкали: заваливается набок и не дышит; тычок продлевает, revive() — встаёт
  playDead(sec = 6) {
    if (!this.dead) this.deadSide = Math.random() < 0.5 ? -1 : 1;
    this.deadUntil = this.time + sec;
  }

  revive() {
    // сбрасываем и «скрытый» остаток (dead=false, пока он не сидит), а пружинку — только если реально лежал
    const lying = this.dead;
    this.deadUntil = 0;
    if (lying) this.squashT = 0.1;
  }

  get dead() {
    // на нитке/в полёте не лежим (остаток «смерти» после прятания не тащим)
    return this.mode === 'sitting' && this.time < this.deadUntil;
  }

  shakeTree() {
    this.treeShakeT = 0;
  }

  bumpIsland() {
    this.stageBumpT = 0;
  }

  waveHello(sec = 1.6) {
    this.wave = sec;
  }

  get canTrick() {
    return this.mode === 'sitting' && !this.trick && !this.dead; // [16] «мёртвый» сальто не крутит
  }

  // ---------- трюки ----------
  async jetpackFlight() {
    if (!this.canTrick) return;
    this.mode = 'flying';
    this.jetpack.visible = true;
    await this.animate(0.35, (k) => this.jetpack.scale.setScalar(Math.max(0.001, k)), ease.outBack);
    this.thrustTarget = 0.45;
    this.squashT = 0.25; // присел перед стартом
    await this.wait(0.55);
    this.thrustTarget = 1;
    this.onThrust?.(7.2);
    const s = this.seat.clone();
    const top = this.stageLocal(this.visH - 1.3);
    const H = Math.max(1.6, Math.min(5.5, top - s.y));
    const path = [[0, 0], [0, 0.22], [-0.8, 0.5], [0.45, 1], [0.85, 0.62], [-0.95, 0.78], [-0.3, 0.92], [0.75, 0.42], [0.1, 0.18], [0, 0]];
    const curve = new THREE.CatmullRomCurve3(
      path.map(([x, y]) => new THREE.Vector3(s.x + x, s.y + y * H, s.z + Math.sin(x * 2) * 0.35)),
      false,
      'centripetal',
    );
    const prev = curve.getPointAt(0);
    await this.animate(
      7,
      (k) => {
        const p = curve.getPointAt(k);
        const vx = p.x - prev.x;
        prev.copy(p);
        this.buddy.position.copy(p);
        this.flyBank = damp(this.flyBank, clamp(-vx * 22, -0.75, 0.75), 6, 1 / 60);
        this.flySpin = k > 0.42 && k < 0.58 ? ease.inOut((k - 0.42) / 0.16) * TAU : 0; // волчок в воздухе
        this.thrustTarget = k > 0.9 ? 0.5 : 1;
      },
      ease.inOut,
    );
    this.buddy.position.copy(s);
    this.thrustTarget = 0;
    this.flySpin = 0;
    this.flyBank = 0;
    this.mode = 'sitting';
    this.impact();
    await this.wait(0.45);
    await this.animate(0.3, (k) => this.jetpack.scale.setScalar(Math.max(0.001, 1 - k)), ease.inBack);
    this.jetpack.visible = false;
  }

  async backflip() {
    if (!this.canTrick) return;
    this.trick = { name: 'flip' };
    this.squashT = 0.3;
    await this.wait(0.3);
    const s = this.seat;
    await this.animate(1.0, (k) => {
      const th = -ease.inOut(k) * TAU;
      this.flipAngle = th;
      const jump = 4 * k * (1 - k) * 1.5;
      this.buddy.position.set(s.x, s.y + jump + BODY_Y * (1 - Math.cos(th)), s.z - BODY_Y * Math.sin(th));
    });
    this.flipAngle = 0;
    this.buddy.position.copy(s);
    this.trick = null;
    this.impact();
    await this.wait(0.4);
  }

  async dance(sec = 4) {
    if (!this.canTrick) return;
    this.trick = { name: 'dance', t0: this.time, sec };
    await this.wait(sec);
    this.trick = null;
    this.buddy.position.copy(this.seat);
  }

  async stretch() {
    if (!this.canTrick) return;
    this.trick = { name: 'stretch' };
    await this.wait(2.4);
    this.trick = null;
  }

  // ---------- попадание мышью ----------
  hitTest(clientX, clientY) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ndc = new THREE.Vector2((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    if (this.buddy.visible && this.raycaster.intersectObject(this.buddyHit, false).length) return 'buddy';
    // [16] крона дерева торчит над хитбоксом островка — по ней тоже можно попасть
    // крона дерева торчит над островком: на компе клик по ней уходит насквозь на рабочий стол (treeHits=false),
    // на телефоне сквозных кликов нет — там по дереву можно тыкать
    if (this.islandGroup.scale.x > 0.5 && (this.raycaster.intersectObject(this.islandHit, false).length || (this.treeHits && this.raycaster.intersectObject(this.tree, true).length))) return 'island';
    return null;
  }

  // [16] то же, но подробнее: макушка/корона, лицо, пузо; на островке — дерево, кружка или сам остров
  hitPart(clientX, clientY) {
    const what = this.hitTest(clientX, clientY); // заодно настроил луч
    if (what === 'buddy') {
      const p = this.raycaster.intersectObject(this.buddyHit, false)[0].point.clone();
      this.bodyGroup.worldToLocal(p);
      return p.y > R * 0.72 ? 'crown' : p.y < -R * 0.3 ? 'belly' : 'face';
    }
    if (what !== 'island') return null;
    if (this.raycaster.intersectObject(this.tree, true).length) return 'tree';
    if (this.raycaster.intersectObject(this.mug, true).length) return 'mug';
    return 'island';
  }

  // где голова на экране (css px) — для облачка
  headScreen() {
    const v = new THREE.Vector3(0, R * 1.2 + 0.3, 0);
    this.bodyGroup.localToWorld(v);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      visible: this.buddy.visible && v.y > -1.2 && v.y < 1.2,
    };
  }

  faceScreen() {
    const v = new THREE.Vector3(0, 0.1, R);
    this.bodyGroup.localToWorld(v);
    v.project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  // ---------- кадр ----------
  // спрятан и ничего не летит — рисовать нечего
  get idleHidden() {
    return this.mode === 'hidden' && !this.anims.length && this.threadSnap === undefined && !this.dust.length && this.islandGroup.scale.x < 0.01;
  }

  // само что-то быстро движется — нужен полный кадр
  get lively() {
    const t = this.time;
    return Boolean(this.anims.length || this.trick || this.mode !== 'sitting' || t < this.dizzyUntil || t - this.crownT < 0.8 || t < this.saluteUntil || this.treeShakeT < 1.6 || this.wave > 0 || t - this.pokeT < 1.2 || t - this.nodT < 0.6 || t - (this.kick?.t0 ?? -9) < 0.45 || (this.squashT ?? 9) < 0.9 || this.dropT < 1.2 || Math.abs(this.dragLean) > 0.01 || this.face.shake > 0.1 || this.face.bounce > 0.1 ||
      // [50] моргание и рывок глаз — самые заметные мелочи в простое: на 30 к/с моргание было 5 кадров, рисуем их на 60
      this.blinkT >= 0 || Math.abs(this.eyeGaze.x - this.gazeTo.x) + Math.abs(this.eyeGaze.y - this.gazeTo.y) > 0.08);
  }

  frame(dtIn) {
    // dt задаёт цикл (он знает, сколько кадров пропущено); без него — как раньше
    const dt = dtIn ?? Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const t = this.time;

    // анимации-обещания
    for (let i = this.anims.length - 1; i >= 0; i -= 1) {
      const a = this.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.duration);
      a.fn(a.easing(k), k);
      if (k >= 1) {
        this.anims.splice(i, 1);
        a.resolve();
      }
    }

    this.updateStage(dt, t);
    if (this.buddy.visible) this.updateBuddy(dt, t);
    this.updateThread(dt);
    this.updateFx(dt, t);

    this.renderer.render(this.scene, this.camera);
  }

  updateStage(dt, t) {
    // покачивание островка
    let bump = 0;
    if (this.stageBumpT !== undefined && this.stageBumpT < 1.2) {
      this.stageBumpT += dt;
      bump = -Math.exp(-this.stageBumpT * 5) * Math.sin(this.stageBumpT * 16) * 0.12;
    }
    this.stage.position.y = Math.sin(t * 0.9) * 0.06 + bump;
    this.stage.rotation.z = Math.sin(t * 0.6) * 0.015;
    this.glow.material.opacity = 0.4 + Math.sin(t * 1.7) * 0.12;
    this.crystal.position.set(Math.cos(t * 0.7) * 1.9, 0.9 + Math.sin(t * 1.3) * 0.15, Math.sin(t * 0.7) * 0.9);
    this.crystal.rotation.y = t * 1.5;
    let shake = 0;
    if (this.treeShakeT < 1.6) {
      this.treeShakeT += dt;
      shake = Math.exp(-this.treeShakeT * 3) * Math.sin(this.treeShakeT * 22) * 0.22;
    }
    this.tree.rotation.z = Math.sin(t * 1.1) * 0.025 + shake;
    for (const f of this.flowers) f.rotation.z = Math.sin(t * 1.8 + f.userData.phase) * 0.12;
    this.updateGarland(t);
    // пар над кружкой — кофе горячий
    if (this.islandGroup.scale.x > 0.5 && t > this.steamT) {
      this.steamT = t + 0.7;
      const w = new THREE.Vector3(0, 0.2, 0);
      this.mug.localToWorld(w);
      const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: DUST_TEX, transparent: true, depthWrite: false, opacity: 0.35 }));
      this.stage.worldToLocal(st.position.copy(w));
      st.userData = { vx: (Math.random() - 0.5) * 0.05, vz: 0, vy: 0.35, life: 0, base: 0.05, grow: 0.12, op: 0.35, fade: 0.25, max: 1.4, keepVy: true };
      this.stage.add(st);
      this.dust.push(st);
    }
  }

  computeFace(dt) {
    const a = this.activity;
    let name = this.emotion;
    if (this.emotionUntil && this.time > this.emotionUntil) {
      // не падаем сразу в ноль: эмоция ещё пару секунд "догорает"
      if (this.emotion !== this.baseEmotion) this.afterglow = { name: this.emotion, t0: this.time };
      this.emotion = this.baseEmotion;
      this.emotionUntil = 0;
      name = this.emotion;
    }
    if (a.sleeping) name = 'sleep';
    else if (a.thinking && name === 'neutral') name = 'thinking';
    else if (this.mode === 'hanging' || this.mode === 'peeking') name = this.emotion === 'neutral' ? 'happy' : this.emotion;
    this.faceName = name;
    const target = { ...FACES.neutral, ...FACE_DEFAULTS, ...FACES[name] };
    if (this.trick?.name === 'stretch') {
      Object.assign(target, { eye: 0, shape: 'arc', open: 0.8, smile: 0, width: 0.75, browA: 0.2, round: 1 }); // зевок с зажмуренными ^^
    }
    if (this.sip > 0.6) Object.assign(target, { eye: 0, shape: 'arc', open: 0.05, width: 0.6, smile: 0.2, blush: 0.45 }); // ^^ отхлебнул
    if (this.mode === 'flying' || this.trick?.name === 'flip') {
      Object.assign(target, { shape: this.mode === 'flying' ? 'open' : 'arc', smile: 1, open: 0.45, eye: 1.1, blush: 0.5 });
    }
    if (a.hopeful && !a.speaking && name !== 'sleep') {
      // [16] ждёт ответа: глаза пошире, брови домиком, полуулыбка — «ну? ну?»
      Object.assign(target, { eye: Math.max(target.eye, 1.1), pupil: 1.12, browY: target.browY + 0.03, browA: 0.3, smile: Math.max(target.smile, 0.35), lookAway: 0 });
    }
    if (this.dead) {
      Object.assign(target, { eye: 0, shape: 'closed', pupil: 1, browA: 0.3, browAsym: 0, smile: -0.35, open: 0.2, width: 0.55, wave: 0.7, blush: 0, round: 0, bounce: 0, shake: 0, droop: 1, lookAway: 0, mouthX: 0.04, tilt: 0 });
    }
    if (this.time < this.dizzyUntil) {
      Object.assign(target, { shape: 'open', eye: 1.08, pupil: 0.75, browA: 0.35, browAsym: 0.05, smile: -0.15, open: 0.3, width: 0.7, round: 1, blush: 0.2 });
    }
    if (a.listening) {
      target.eye = Math.max(target.eye, 1.12);
      target.browY += 0.03;
    }
    if (a.looking) {
      target.eye = Math.min(target.eye, 0.78);
      target.browA = -0.12;
      target.smile = 0.1;
    }
    if (this.sighIn > 0.01 || this.sighOut > 0.01) {
      // [50] вздох: на вдохе брови вверх и глаза шире, на выдохе веки и брови «эх», губы трубочкой
      const i = this.sighIn;
      const o = this.sighOut;
      target.browY += 0.03 * i - 0.01 * o;
      target.browA += 0.3 * o;
      target.eye = target.eye * (1 - 0.45 * o) + 0.08 * i;
      target.open = Math.max(target.open, 0.16 * o);
      target.round = Math.max(target.round, o);
      target.smile *= 1 - 0.7 * o;
    }
    const ag = this.afterglow;
    if (ag && name === this.baseEmotion && !a.sleeping) {
      const g = 0.45 * (1 - (this.time - ag.t0) / 3.5);
      if (g <= 0) this.afterglow = null;
      else for (const key of AFTERGLOW_KEYS) target[key] = lerp(target[key], FACES[ag.name][key] ?? target[key], g);
    }
    const f = this.face;
    for (const key of Object.keys(FACE_RATE)) {
      f[key] = damp(f[key], target[key], FACE_RATE[key], dt);
    }
    if (target.shape !== f.shape) {
      if (this.blinkT < 0) this.blinkT = 0; // моргаем, чтобы спрятать смену формы глаз
      if (this.blinkT >= 0.07) f.shape = target.shape; // меняем, когда веки сомкнуты
    }
    return f;
  }

  updateGaze(dt, t) {
    const a = this.activity;
    let gx = 0;
    let gy = 0;
    if (t < this.dizzyUntil) {
      gx = Math.cos(t * 5) * 0.5; // голова плывёт по кругу
      gy = Math.sin(t * 5) * 0.3;
    } else if (a.looking) {
      gx = this.screenDir * 0.9 + Math.sin(t * 2.4) * 0.35;
      gy = Math.sin(t * 1.3) * 0.25;
    } else if (a.thinking) {
      gx = -0.45;
      gy = 0.6;
    } else if (this.face.lookAway > 0.5) {
      gx = 0.7;
      gy = -0.4;
    } else if (a.hopeful && !(this.cursor && t - this.cursorMovedAt < 2.5)) {
      // [16] ждёт ответа на свой вопрос — смотрит на поле ввода (или прямо на тебя)
      if (this.hopeAt) {
        const fs = this.faceScreen();
        gx = clamp(Math.atan2(this.hopeAt.x - fs.x, 600) / 0.9, -1, 1);
        gy = clamp(-Math.atan2(this.hopeAt.y - fs.y, 600) / 0.9, -1, 1);
      } else {
        gx = 0;
        gy = -0.05;
      }
    } else if (FACES[this.faceName]?.look && !a.speaking && !(this.cursor && t - this.cursorMovedAt < 2.5)) {
      [gx, gy] = FACES[this.faceName].look; // грусть смотрит в пол, раздумье — под потолок
      if (this.faceName === 'sad' && t % 6.5 > 5.2) gy = -0.05; // [60] и изредка поднимает глаза на тебя — а не стоит столбом
    } else if (this.cursor && t - this.cursorMovedAt < 2.5 && !a.speaking) {
      const fs = this.faceScreen();
      const dx = this.cursor.x - fs.x;
      const dy = this.cursor.y - fs.y;
      gx = clamp(Math.atan2(dx, 600) / 0.9, -1, 1);
      gy = clamp(-Math.atan2(dy, 600) / 0.9, -1, 1);
    } else if (this.idleAct?.target) {
      // смотрим на предмет на островке (кристаллик ещё и летает — следим за ним)
      const v = new THREE.Vector3(0, this.idleAct.target.up, 0);
      this.idleAct.target.obj.localToWorld(v);
      this.bodyGroup.worldToLocal(v);
      if (v.z < 0) {
        // предмет ушёл за спину — не дёргаем глаза, держим прежний взгляд
        gx = this.gaze.x;
        gy = this.gaze.y;
      } else {
        gx = clamp((Math.atan2(v.x, Math.max(0.2, v.z)) / 0.9) * 0.6, -0.75, 0.75);
        gy = clamp((Math.atan2(v.y, Math.hypot(v.x, v.z)) / 0.7) * 0.6, -0.75, 0.75);
      }
    } else if (this.idleAct?.name === 'user') {
      gx = 0;
      gy = 0;
    } else if (this.glance && t < this.glance.until) {
      gx = this.glance.x;
      gy = this.glance.y;
    } else if (t > this.nextGlance && !a.speaking) {
      this.glance = { x: (Math.random() - 0.5) * 1.6, y: (Math.random() - 0.3) * 0.8, until: t + 0.8 + Math.random() * 1.2 };
      this.nextGlance = t + 3 + Math.random() * 6;
    }
    gy -= 0.3 * this.sighOut; // [50] выдыхая, опускает глаза
    if (a.sleeping || this.dead) {
      gx = 0;
      gy = -0.3;
    }
    // [50] резко перевёл взгляд (глянул в сторону, на кружку, на мышь) — часто с морганием, как люди
    if (Math.abs(gx - this.gazeTo.x) + Math.abs(gy - this.gazeTo.y) > 0.9 && this.blinkT < 0 && !a.sleeping && Math.random() < 0.4) this.blinkT = 0;
    this.gazeTo.x = gx;
    this.gazeTo.y = gy;
    this.gaze.x = damp(this.gaze.x, gx, 9, dt);
    this.gaze.y = damp(this.gaze.y, gy, 9, dt);
    // глаза ведут, голова догоняет: зрачки прыгают за ~0.1 с (саккада), лицо поворачивается за медленным gaze
    this.eyeGaze.x = damp(this.eyeGaze.x, gx, 24, dt);
    this.eyeGaze.y = damp(this.eyeGaze.y, gy, 24, dt);
  }

  updateIdleAct(t) {
    const a = this.activity;
    // busy: идёт ответ, очередь речи или открыт чат — бытовые мелочи не перебивают разговор
    const held = this.emotionUntil && t < this.emotionUntil && !this.emotionIsIdle;
    const free = this.mode === 'sitting' && !this.trick && !a.listening && !a.thinking && !a.speaking && !a.busy && !a.looking && !a.sleeping && !a.hopeful && !this.dead && !held;
    if (this.idleAct && (t > this.idleAct.until || !free)) this.idleAct = null;
    if (!free) this.nextIdleAct = Math.max(this.nextIdleAct, t + 4);
    // [50] полторы-две минуты никто не говорит и не слушает — набрал воздуха, «э-эх…», осел. Потом снова не раньше чем через 2–4 мин
    this.idleFree = free;
    // окошко объяснялки открыто (читает, мультик на паузе) — это не «тишина»: не вздыхаем (бытовые мелочи можно)
    if (!free || a.reading || t < this.dizzyUntil) this.quietAt = t;
    else if (this.sighT < 0 && !this.idleAct && t - this.quietAt > this.sighGap) {
      this.sighT = 0;
      this.quietAt = t;
      this.sighGap = 100 + Math.random() * 120;
      this.nextIdleAct = Math.max(this.nextIdleAct, t + 5);
      this.onIdleAct?.('sigh');
    }
    if (!free || this.idleAct || t < this.nextIdleAct || this.sighT >= 0) return;
    if (!this.idleBag.length) this.idleBag = ['mug', 'crystal', 'tree', 'user', 'fidget', 'hum'].sort(() => Math.random() - 0.5);
    const name = this.idleBag.shift();
    // точка, куда смотреть: у дерева — крона, а не корни
    const target = { mug: { obj: this.mug, up: 0.1 }, crystal: { obj: this.crystal, up: 0 }, tree: { obj: this.tree, up: 0.95 } }[name] || null;
    this.idleAct = { name, target, until: t + 1.5 + Math.random() * 1.5 + (name === 'crystal' ? 1.5 : 0) };
    this.nextIdleAct = t + 7 + Math.random() * 9;
    if (name === 'user') this.setEmotion('happy', 1.2, { idle: true });
    if (name === 'mug') {
      this.setEmotion('love', 1.5, { idle: true }); // кофе!
      this.idleAct.until = t + 3.4; // глоток: поднёс, отхлебнул, поставил
    }
    this.onIdleAct?.(name);
  }

  updateBuddy(dt, t) {
    const a = this.activity;
    this.updateIdleAct(t);
    // [50] вздох: вдох 0–0.9 с (грудь вверх, брови вверх), выдох 0.9–2.8 с (осел вперёд, веки вниз, губы «о»)
    let sIn = 0;
    let sOut = 0;
    if (this.sighT >= 0) {
      this.sighT += dt;
      const s = this.sighT;
      sIn = smooth(0, 0.9, s) * (1 - smooth(0.9, 1.5, s));
      sOut = smooth(0.9, 1.5, s) * (1 - smooth(2, 2.8, s));
      // перебили чем угодно (написали — «думает», открыли чат, «посмотри на экран», потрясли) — тает плавно
      if (s > 2.8 || !this.idleFree || a.reading || t < this.dizzyUntil) this.sighT = -1;
    }
    this.sighIn = damp(this.sighIn, sIn, 10, dt);
    this.sighOut = damp(this.sighOut, sOut, 10, dt);
    const f = this.computeFace(dt);
    this.updateGaze(dt, t);
    // [50] речь и микрофон включаются плавно: раньше рот за кадр прыгал из позы эмоции в «говорю» (смех: 0.62 → 0.16)
    // и обратно на КАЖДОЙ паузе между фразами, а брови и зрачки — на каждом нажатии микрофона
    this.talk = damp(this.talk, a.speaking ? 1 : 0, a.speaking ? 14 : 4, dt);
    this.listenK = damp(this.listenK, a.listening ? 1 : 0, 8, dt);

    // моргание
    if (t > this.nextBlink && this.blinkT < 0 && !a.sleeping) { // во сне глаза закрыты — невидимое моргание гнало кадр до 60
      this.blinkT = 0;
      this.nextBlink = t + 1.8 + Math.random() * 4 + (Math.random() < 0.2 ? -1.4 : 0);
      this.blinkAgain = Math.random() < 0.14; // [50] иногда — двойное «хлоп-хлоп»
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      // [50] сонный и хитрый моргают медленно, тяжёлыми веками; длину берём на старте — иначе смена эмоции посреди моргания щёлкала веком
      this.blinkLen ||= f.eye < 0.6 ? 0.28 : 0.16;
      const len = this.blinkLen;
      this.blinkT += dt;
      blink = Math.sin(clamp(this.blinkT / len, 0, 1) * Math.PI);
      if (this.blinkT > len) {
        this.blinkT = -1;
        this.blinkLen = 0; // следующее моргание (откуда бы ни началось) возьмёт свою длину
        if (this.blinkAgain) {
          this.blinkAgain = false;
          this.nextBlink = t + 0.09;
        }
      }
    }
    // [50] зрачки чуть впереди головы: на рывке взгляда забегают дальше, пока лицо не довернулось
    const ex = clamp(this.eyeGaze.x + (this.eyeGaze.x - this.gaze.x) * 0.8, -1.3, 1.3);
    const ey = clamp(this.eyeGaze.y + (this.eyeGaze.y - this.gaze.y) * 0.8, -1.3, 1.3);
    const lidDown = 1 - 0.3 * clamp(-this.eyeGaze.y, 0, 1); // смотрит вниз — верхнее веко опускается следом

    // лицо поворачивается за взглядом
    const lookYaw = this.gaze.x * 0.42;
    const lookPitch = this.gaze.y * 0.22;
    this.faceGroup.rotation.y = damp(this.faceGroup.rotation.y, lookYaw, 10, dt);
    this.faceGroup.rotation.x = damp(this.faceGroup.rotation.x, -lookPitch, 10, dt);

    // глаза
    const shake = f.shake * Math.sin(t * 40) * 0.006;
    this.eyes.forEach((e) => {
      const wide = f.eye > 1 ? f.eye : 1;
      e.inner.scale.setScalar(damp(e.inner.scale.x, wide, 14, dt));
      let open = clamp(f.eye, 0, 1);
      if (f.shape === 'wink' && e.side === 1) open = 0;
      open = open * lidDown * (1 - blink);
      const lidTarget = lerp(Math.PI / 2, -Math.PI / 2, open);
      e.lidAngle = lidTarget; // моргание уже сглажено синусом
      e.lid.rotation.x = e.lidAngle;
      // почти закрытый глаз: контур белка торчал бы "кольцом" из-под века
      e.whiteEdge.visible = open > 0.3;
      const useArc = f.shape === 'arc' || f.shape === 'closed' || (f.shape === 'wink' && e.side === 1);
      e.arc.visible = useArc;
      e.white.visible = !useArc;
      e.pupilG.visible = !useArc && f.shape !== 'heart' && open > 0.25; // блики не пробивают закрытое веко
      e.lid.visible = !useArc;
      e.heart.visible = !useArc && f.shape === 'heart';
      e.arc.rotation.z = f.shape === 'arc' || f.shape === 'wink' ? 0 : Math.PI;
      if (e.heart.visible) e.heart.scale.setScalar(1 + Math.sin(t * 8) * 0.12);
      // при головокружении зрачки крутятся в разные стороны
      const dzz = t < this.dizzyUntil ? 1 : 0;
      const sp = t * 13 * e.side;
      e.pupilG.position.set(ex * 0.038 + shake + dzz * Math.cos(sp) * 0.024, ey * 0.045 + dzz * Math.sin(sp) * 0.028, 0);
      const ps = f.pupil * (1 + 0.1 * this.listenK);
      e.pupilG.scale.set(ps, ps, 1); // по z не масштабируем, иначе зрачок тонет в белке
    });

    // брови
    this.brows.forEach((b) => {
      const inner = -b.side; // направление к переносице
      b.holder.position.y = f.browY + (b.side === 1 ? f.browAsym : 0) + 0.02 * this.listenK;
      b.holder.rotation.z = f.browA * inner * 0.9 + Math.sin(t * 3 + b.side) * 0.01;
    });

    // рот: эмоция + липсинк
    const lipOpen = this.lip.open;
    const speakingOpen = lipOpen * this.talk;
    // пока говорит, эмоция лишь приоткрывает рот — иначе у радости губы не смыкаются на м/б/п
    const baseOpen = f.open * (1 - 0.75 * this.talk);
    const open = clamp(Math.max(baseOpen, speakingOpen * 0.75 + baseOpen * 0.4), 0, 1);
    const width = f.width * (1 - this.lip.round * 0.35 * speakingOpen) * (1 - f.round * 0.15);
    const smile = f.smile * (1 - speakingOpen * 0.35);
    // фаза волны квантуется (12 шагов/с в речи, 6 в простое): геометрия рта не пересобирается каждый кадр
    const q = a.speaking ? 12 : 6;
    this.updateMouth(open, smile, width, f.mouthX, f.tilt * (1 - speakingOpen * 0.5), f.wave, (Math.round(t * q) / q) * 5);

    const hot = clamp(f.blush - 1, 0, 1); // сверх 1 — "горят щёки": ярче, крупнее, со штриховкой
    this.blushes.forEach((bl) => {
      bl.material.opacity = clamp(f.blush, 0, 1) * 0.55 + hot * 0.3;
      bl.scale.set(1.15 * (1 + hot * 0.35), 0.65 * (1 + hot * 0.35), 1);
      bl.userData.hm.opacity = clamp(hot * 1.6 - 0.2, 0, 1);
      bl.userData.hatch.visible = hot > 0.15;
    });

    // корона-искорка: пружинит, реагирует на голос и микрофон
    const energy = lipOpen * this.talk;
    this.rays.forEach((p, i) => {
      const u = p.userData;
      const wob = Math.sin(t * 2.2 + u.phase) * 0.05 + (f.bounce ? Math.sin(t * 18 + i) * 0.08 : 0);
      const ck = t - this.crownT < 0.8 ? Math.sin((t - this.crownT) * 26) * 0.35 * (1 - (t - this.crownT) / 0.8) * (i % 2 ? 1 : -1) : 0;
      p.rotation.z = u.base * (1 + this.micLevel * 0.25 + energy * 0.06) + wob + ck;
      const s = 1 + this.micLevel * 0.35 + energy * 0.08 + (f.droop ? -0.18 * f.droop : 0);
      p.scale.setScalar(damp(p.scale.x, s, 12, dt));
    });

    // поза эмоции: плавно, медленнее лица — тело тяжелее бровей
    const P = (this.idleAct?.name !== 'mug' && POSES[this.faceName]) || POSE_ZERO;
    const busyBody = this.trick || this.mode !== 'sitting' || a.sleeping || this.dead;
    for (const k of Object.keys(POSE_ZERO)) {
      // пока говорит, не пружиним: облачко над головой должно стоять, его читают
      const want = busyBody || (k === 'hop' && a.speaking) ? 0 : P[k] || 0;
      this.pose[k] = damp(this.pose[k], want, 4, dt);
    }
    const pose = this.pose;
    const hopK = Math.abs(Math.sin(t * 6)) * pose.hop;

    // тело: дыхание, позы
    const breathe = Math.sin(t * 2.1) * 0.018 * (a.sleeping ? 2 : 1);
    let sy = 1 + breathe;
    let sx = 1 - breathe * 0.6;
    if (this.squashT !== undefined && this.squashT < 0.9) {
      this.squashT += dt;
      const q = Math.exp(-this.squashT * 6) * Math.cos(this.squashT * 18);
      sy -= q * 0.38;
      sx += q * 0.26;
    }
    if (f.bounce > 0.1) {
      const b = Math.abs(Math.sin(t * 14)) * 0.06 * f.bounce;
      sy += b;
      sx -= b * 0.5;
    }
    sy += energy * 0.03;
    // грусть: осели, раздались вширь и медленно вздыхаем; радость: мелко пружиним
    const sigh = pose.slump * (0.5 + 0.5 * Math.sin(t * 1.1)) * 0.02;
    sy += -0.05 * pose.slump - sigh + hopK * 0.025;
    sx += 0.03 * pose.slump + sigh * 0.5 - hopK * 0.012 - pose.sway * 0.02;
    sy += 0.03 * pose.tall - 0.015 * Math.max(0, -pose.tall); // [60] вытянулся от удивления, сжался от страха
    sx += 0.03 * pose.puff - 0.01 * Math.max(0, -pose.tall) + Math.sin(t * 2.6) * 0.006 * pose.puff; // злой — надулся и пыхтит
    // [60] подскок «ой!» и «топнул»: 0,4 с, только сидя
    const kt = this.kick && this.mode === 'sitting' && !this.trick ? t - this.kick.t0 : 9;
    const kickK = kt < 0.4 ? Math.sin((kt / 0.4) * Math.PI) : 0;
    if (kickK && this.kick.kind === 'pop') sy += 0.05 * kickK;
    if (kickK && this.kick.kind === 'stomp') { sy -= 0.06 * kickK; sx += 0.04 * kickK; }
    sy += 0.07 * this.sighIn - 0.04 * this.sighOut; // [50] вздох: грудь вверх — и осел
    sx += -0.025 * this.sighIn + 0.025 * this.sighOut;
    this.squash.scale.set(sx, sy, sx);

    let leanX = 0;
    let turnY = 0;
    let rollZ = Math.sin(t * 0.8) * 0.02;
    if (a.listening) leanX = 0.16;
    if (a.looking) turnY = this.screenDir * 0.55;
    if (a.sleeping) {
      leanX = 0.12;
      rollZ = 0.18 + Math.sin(t * 0.7) * 0.03;
    }
    if (f.droop) leanX += 0.08 * f.droop;
    if (a.thinking) rollZ += 0.08;
    leanX += 0.05 * pose.slump; // голову повесил
    rollZ += (a.thinking ? 0 : pose.roll) + Math.sin(t * 2.3) * 0.04 * pose.sway; // ждём Claude — наклон уже есть выше
    turnY += Math.sin(t * 2.3) * 0.2 * pose.sway; // застенчиво мнётся
    leanX += pose.lean;
    rollZ += Math.sin(t * 1.5) * 0.07 * pose.rock; // влюблённо покачивается
    if (pose.doze > 0.01) {
      // клюёт носом: 4,6 с медленно никнет, потом за 0,3 с вздрагивает обратно
      const c = (t % 4.6) / 4.6;
      leanX += (c < 0.93 ? smooth(0.1, 0.93, c) : 1 - smooth(0.93, 1, c)) * 0.2 * pose.doze;
    }
    rollZ += f.shake * Math.sin(t * 34) * 0.025;
    if (t - this.pokeT < 0.6) rollZ += Math.sin((t - this.pokeT) * 30) * 0.12 * (1 - (t - this.pokeT) / 0.6);
    const hanging = this.mode === 'hanging' || this.mode === 'descending' || this.mode === 'peeking' || this.mode === 'ascending';
    const flying = this.mode === 'flying';
    const trick = this.trick?.name;
    if (hanging) rollZ += Math.sin(t * 2.4) * 0.12;
    if (flying) {
      rollZ += this.flyBank;
      leanX += 0.15;
    }
    if (trick === 'dance') {
      rollZ += Math.sin(t * 8) * 0.22;
      turnY += Math.sin(t * 4) * 0.35;
    }
    if (trick === 'stretch') leanX -= 0.18;
    if (this.idleAct?.name === 'fidget') rollZ += Math.sin(t * 3) * 0.12;
    // тащат островок — кренится против движения, отпустили — пару раз качнулся и встал
    this.dragV *= Math.exp(-dt * 6);
    this.dragLean += (Math.max(-0.3, Math.min(0.3, this.dragV * 0.35)) - this.dragLean) * (1 - Math.exp(-dt * 10));
    rollZ += this.dragLean;
    if (this.dropT < 1.2) {
      this.dropT += dt;
      rollZ += Math.sin(this.dropT * 14) * 0.1 * Math.exp(-this.dropT * 4);
    }
    if (t < this.dizzyUntil) {
      const w = Math.min(1, this.dizzyUntil - t);
      rollZ += Math.sin(t * 6) * 0.16 * w;
      leanX += Math.cos(t * 6) * 0.08 * w;
    }
    // кивок — только сидя и без трюка: в полёте, в танце и лёжа «мёртвым» не кивают
    if (t - this.nodT < 0.45 && this.mode === 'sitting' && !this.trick && !this.dead) leanX += Math.sin(((t - this.nodT) / 0.45) * Math.PI) * 0.32;
    if (a.hopeful && !a.speaking) rollZ += 0.13; // склонил голову набок: «ну?»
    // [кивки] в такт речи: ударное слово — лёгкий кивок, вопрос — голова набок (и после него «ну?» продолжает ту же позу)
    const cue = this.cue;
    const calm = a.speaking && this.mode === 'sitting' && !this.trick && !this.dead && !a.sleeping;
    this.askK = damp(this.askK || 0, calm && cue?.ask ? 1 : 0, 3, dt);
    rollZ += 0.1 * this.askK;
    if (calm && cue && cue.beat < 0.34) leanX += Math.sin((cue.beat / 0.34) * Math.PI) * 0.12 * cue.beatK;
    if (this.dead) {
      // лёг на бок поперёк гриба, руки раскинул, ножка подёргивается
      rollZ = this.deadSide * 1.2;
      leanX = 0.1;
      turnY = 0;
    }
    leanX += -0.07 * this.sighIn + 0.1 * this.sighOut; // откинулся на вдохе, ссутулился на выдохе
    this.squash.rotation.y = flying ? this.flySpin : 0;
    this.squash.rotation.x = trick === 'flip' ? this.flipAngle || 0 : 0;
    this.tilt.rotation.x = damp(this.tilt.rotation.x, leanX, 6, dt);
    this.tilt.rotation.y = damp(this.tilt.rotation.y, turnY, 5, dt);
    this.tilt.rotation.z = damp(this.tilt.rotation.z, rollZ, 8, dt);

    // руки
    const seated = this.mode === 'sitting' || this.mode === 'dropping';
    const sipK = this.idleAct?.name === 'mug' && this.mode === 'sitting' ? (t - this.idleAct.until + 3.4) / 3.4 : -1;
    this.sip = damp(this.sip, sipK > 0.12 && sipK < 0.8 ? 1 : 0, 3.5, dt);
    this.arms.forEach((arm) => {
      const s = arm.userData.side;
      let z = s * 0.38 + Math.sin(t * 2.1 + s) * 0.04;
      let x = 0;
      if (hanging && s === 1) {
        z = Math.PI * 0.92; // держится за нитку
      } else if (hanging) {
        z = -0.9 + Math.sin(t * 7) * 0.5; // машет
      } else if (this.wave > 0 && s === 1) {
        z = 2.4 + Math.sin(t * 14) * 0.4;
      } else if (a.thinking && s === -1) {
        z = -2.3 + Math.sin(t * 9) * 0.12; // чешет репу
      } else if (P.arm === 'scratch' && s === -1 && !busyBody) {
        z = -2.65 + Math.sin(t * 7) * 0.1; // ладонь к виску, почёсывает
        x = -0.25;
      } else if (P.arm === 'shy' && !busyBody) {
        z = s * 0.06; // руки прижал, теребит
        x = -0.45 + Math.sin(t * 7 + s * 1.7) * 0.18;
      } else if (P.arm === 'oh' && !busyBody) {
        z = s * (1.25 + Math.sin(t * 2.1 + s) * 0.05); // руки врозь
        x = -0.3;
      } else if (P.arm === 'panic' && !busyBody) {
        z = s * (2.6 + Math.sin(t * 30) * 0.04); // руки вверх и дрожат
        x = -0.3;
      } else if (P.arm === 'fists' && !busyBody) {
        z = s * (0.62 + Math.sin(t * 2.6) * 0.03); // руки в боки
        x = 0.5;
      } else if (P.arm === 'back' && !busyBody) {
        z = s * 0.12; // руки за спину
        x = 0.75 + Math.sin(t * 1.3 + s) * 0.05;
      } else if (P.arm === 'clasp' && !busyBody) {
        z = s * -0.05; // ладошки к груди
        x = -0.85 + Math.sin(t * 1.5 + s) * 0.05;
      } else if (f.bounce > 0.3) {
        z = s * (0.9 + Math.sin(t * 14) * 0.25);
      } else if (a.speaking) {
        z = s * (0.45 + energy * 0.35) + Math.sin(t * 3.1 + s * 2) * 0.12;
        x = -0.25 * energy;
      } else if (a.listening) {
        z = s * 0.25;
        x = -0.35;
      } else if (f.droop > 0.5) {
        z = s * 0.15;
      }
      z += s * (0.14 * this.sighIn - 0.06 * this.sighOut); // плечи вверх — и опустил
      if (this.dead) {
        z = s * 1.5;
        x = 0;
      }
      if (this.mode === 'dropping') z = s * 2.6;
      if (s === 1 && this.sip > 0.01) {
        z = lerp(z, -0.6, this.sip); // рука с кружкой — ко рту
        x = lerp(x, -1.5, this.sip);
      }
      if (flying) z = s * (1.35 + Math.sin(t * 6 + s) * 0.15);
      if (trick === 'dance') z = s * (1.8 + Math.sin(t * 8 + (s > 0 ? 0 : Math.PI)) * 0.9);
      if (trick === 'stretch') z = s * (2.75 + Math.sin(t * 3) * 0.08);
      if (trick === 'flip') z = s * 2.4;
      arm.rotation.z = damp(arm.rotation.z, z, 10, dt);
      arm.rotation.x = damp(arm.rotation.x, x, 10, dt);
    });
    if (this.wave > 0) this.wave -= dt;
    // глоток: кружка подъезжает к уголку рта и наклоняется (рука короткая — кисть прячется за кружку)
    const sp = this.sip > 0.01 ? this.sip : 0;
    if (sp) this.island.worldToLocal(this.bodyGroup.localToWorld(this.mugTo.set(0.26, -0.2, 0.64)));
    this.mug.position.lerpVectors(this.mugHome, sp ? this.mugTo : this.mugHome, sp);
    this.mug.rotation.z = sp * 0.9;

    // ножки
    this.legs.forEach((leg) => {
      const s = leg.userData.side;
      let x = 0;
      if (trick === 'dance') x = Math.max(0, Math.sin(t * 8 + (s > 0 ? 0 : Math.PI))) * -0.7;
      else if (trick === 'flip') x = -0.6;
      else if (this.dead) x = -0.3 + (s === this.deadSide && Math.sin(t * 1.9) > 0.93 ? -0.7 : 0);
      else if (seated) {
        const fidget = this.idleAct?.name === 'fidget';
        x = -1.35 + Math.sin(t * (fidget ? 6 : 2.6) + (s > 0 ? 0 : Math.PI)) * (a.sleeping ? 0.03 : fidget ? 0.45 : 0.22);
      }
      else if (hanging || flying) x = Math.sin(t * 3.4 + s) * 0.35 + (flying ? 0.25 : 0);
      leg.rotation.x = damp(leg.rotation.x, x, 10, dt);
      leg.rotation.z = damp(leg.rotation.z, hanging ? -s * 0.15 : 0, 8, dt);
    });

    // на грибе чуть подпрыгиваем, когда смеёмся
    if (this.mode === 'sitting' && trick === 'dance') {
      // [50] в пляс и из пляса — за четверть секунды: раньше на старте и в конце он прыгал на 9–24 px за один кадр
      const tr = this.trick;
      const env = tr.t0 === undefined ? 1 : smooth(0, 0.25, Math.min(t - tr.t0, tr.t0 + tr.sec - t));
      this.buddy.position.y = this.seat.y + (0.08 + Math.abs(Math.sin(t * 8)) * 0.14) * env;
    } else if (seated && this.mode === 'sitting' && trick !== 'flip') {
      this.buddy.position.y = this.seat.y + (f.bounce > 0.1 ? Math.abs(Math.sin(t * 14)) * 0.05 * f.bounce : 0) + hopK * 0.03 + (kickK && this.kick.kind === 'pop' ? kickK * 0.07 : 0);
    }

    // огонь из сопел и дымок
    this.thrust = damp(this.thrust, this.thrustTarget, 8, dt);
    this.flames.forEach((fl, i) => {
      const flick = this.thrust > 0.02 ? 0.85 + Math.random() * 0.35 : 0;
      fl.scale.set(Math.max(0.001, this.thrust * (0.9 + Math.sin(t * 50 + i) * 0.1)), Math.max(0.001, this.thrust * flick), Math.max(0.001, this.thrust));
    });
    if (this.thrust > 0.3 && this.jetpack.visible) {
      this.puffT -= dt;
      if (this.puffT <= 0) {
        this.puffT = 0.05;
        const w = new THREE.Vector3();
        this.flames[Math.random() < 0.5 ? 0 : 1].getWorldPosition(w);
        this.spawnPuff(w);
      }
    }
  }

  updateThread(dt) {
    const th = this.thread;
    let attach = null;
    if (this.buddy.visible && this.threadOn) {
      const hand = this.arms[1].userData.hand;
      attach = new THREE.Vector3();
      hand.getWorldPosition(attach);
      this.threadSnap = undefined;
    }
    if (attach) {
      th.visible = true;
      th.position.copy(attach);
      th.scale.set(1, Math.max(0.01, this.threadTopY + 2 - attach.y), 1);
      th.rotation.set(0, 0, 0);
      this.lastAttach = attach;
    } else if (this.threadSnap !== undefined && this.lastAttach) {
      // оборванная нитка улетает вверх
      this.threadSnap += dt;
      const y = this.lastAttach.y + this.threadSnap * this.threadSnap * 60;
      th.position.set(this.lastAttach.x, y, this.lastAttach.z);
      th.scale.set(1, Math.max(0.01, this.threadTopY + 2 - y), 1);
      th.rotation.z = Math.sin(this.threadSnap * 30) * 0.05;
      th.visible = y < this.threadTopY + 2;
      if (!th.visible) this.threadSnap = undefined;
    } else {
      th.visible = false;
    }
  }

  updateFx(dt, t) {
    const vis = this.islandGroup.scale.x > 0.3;
    for (const s of this.sparkles) {
      const u = s.userData;
      u.a += u.speed * dt * 0.5;
      u.y += u.speed * dt * 0.4;
      if (u.y > 1.4) u.y = -1.8;
      s.position.set(Math.cos(u.a) * u.r, u.y, Math.sin(u.a) * u.r * 0.6);
      const fade = clamp(1 - Math.abs(u.y + 0.2) / 1.6, 0, 1);
      s.material.opacity = vis ? fade * (0.5 + Math.sin(t * 3 + u.phase) * 0.35) : 0;
    }
    for (let i = this.dust.length - 1; i >= 0; i -= 1) {
      const s = this.dust[i];
      const u = s.userData;
      u.life += dt;
      s.position.x += u.vx * dt;
      s.position.z += u.vz * dt;
      s.position.y += u.vy * dt;
      if (u.g !== undefined) {
        // искры салюта: сопротивление от dt (одинаково при 30 и 60 к/с) и тяжесть
        const k = Math.exp(-dt * 2.4);
        u.vx *= k;
        u.vz *= k;
        u.vy = u.vy * k - u.g * dt;
      } else {
        u.vx *= 0.92;
        u.vz *= 0.92;
        if (!u.keepVy) u.vy *= 0.9;
      }
      s.scale.setScalar(Math.max(0.02, (u.base ?? 0.18) + u.life * (u.grow ?? 0.6)));
      s.material.opacity = Math.max(0, (u.op ?? 0.9) - u.life * (u.fade ?? 1.6));
      if (u.life > (u.max ?? 0.6)) {
        this.stage.remove(s);
        s.material.dispose();
        this.dust.splice(i, 1);
      }
    }
  }
}
