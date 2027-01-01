import type { CarSpec } from "../../data/cars";
import type { Build } from "../../data/parts";
import type { LensKit } from "./textures";

/**
 * Body design language. Longitudinal positions use the station `s`:
 * 0 = nose, 1 = front axle, 2 = rear axle, 3 = tail, so the same table fits
 * any wheelbase / overhang. Heights in `top` / `belt` are fractions of the
 * body height; `bottom` is absolute metres.
 */
export interface StyleDef {
  top: [number, number][];
  belt: [number, number][];
  bottom: [number, number][];
  /** windshield base / top, rear glass top / base (stations) */
  ws0: number;
  ws1: number;
  rr0: number;
  rr1: number;
  /** side glass spans (stations); gaps between become pillars */
  windows: [number, number][];
  bPillar: "black" | "paint";
  /** end rounding radius, m */
  noseR: number;
  tailR: number;
  /** share of the total overhang (L − wheelbase) that sits in front of the front axle */
  frontOH: number;
  /** plan-view width at the very nose / tail (fraction) and taper length (m) */
  planF: number;
  planFLen: number;
  planR: number;
  planRLen: number;
  /** roof edge inset per metre of glass height */
  tumble: number;
  /** section corner softness multiplier */
  round: number;
  crown: number;
  hoodCrown: number;
  /** stock fender flare (m) */
  flare: number;
  /** lower side tuck-under (m) */
  tuck: number;
  /** nose / tail rake (m the top recedes relative to the bumper) and blend length */
  rakeF: number;
  rakeR: number;
  rakeLen: number;
  open?: boolean;
  /**
   * Тёмный текстурный пластик снизу (80–90-е): "bumper" — нижние юбки бамперов,
   * "full" — ещё и полоса порога между арками. Отделяет бамперы от кузова визуально.
   */
  lower?: "bumper" | "full";
  /** rear glass is a flat tailgate on the rear face (wagons) */
  tailgateGlass?: boolean;
  lens: LensKit;
  bumper: "body" | "chrome" | "black";
  /** "split" — широкая решётка из двух секций между фарами (общий приём 80–90-х, без фирменных «ноздрей»). */
  grille: "chrome" | "slats" | "mesh" | "split" | "intake";
  wheel: RimStyle;
  /** headlight / tail light layout */
  head: "rect" | "wide" | "twin" | "swept" | "slit" | "popup" | "oval";
  tail: "block" | "strip" | "quad" | "blade" | "wrap";
}

export type RimStyle = "steel" | "mesh" | "five" | "six" | "split" | "turbofan" | "dish";

// Профили сняты с пропорций реальных машин класса (высоты — доля высоты крыши H):
// у 3-объёмного седана 80–90-х кромка капота ≈ 0.53H, капот у стекла ≈ 0.66H, линия окон 0.67–0.70H,
// крышка багажника ≈ 0.72H; передний свес ≈ 43 % суммы свесов. Морда почти вертикальная, скругления малые.
const coupe90: StyleDef = {
  lower: "full",
  top: [[0, 0.48], [0.06, 0.515], [0.2, 0.535], [0.6, 0.57], [1, 0.6], [1.32, 0.64], [1.66, 0.975], [1.86, 1], [2.0, 0.99], [2.42, 0.765], [2.75, 0.75], [2.96, 0.73], [3, 0.7]],
  belt: [[0, 0.44], [0.12, 0.495], [0.5, 0.56], [1, 0.595], [1.32, 0.625], [2, 0.655], [2.5, 0.675], [2.85, 0.67], [3, 0.63]],
  bottom: [[0, 0.25], [0.3, 0.185], [1, 0.175], [2, 0.18], [2.7, 0.2], [3, 0.3]],
  ws0: 1.32, ws1: 1.66, rr0: 2.0, rr1: 2.42,
  windows: [[1.36, 2.02], [2.05, 2.3]], bPillar: "black",
  frontOH: 0.44,
  noseR: 0.065, tailR: 0.055, planF: 0.93, planFLen: 0.38, planR: 0.955, planRLen: 0.3,
  rakeF: 0.055, rakeR: 0.025, rakeLen: 0.42,
  tumble: 0.33, round: 0.8, crown: 0.035, hoodCrown: 0.025, flare: 0.022, tuck: 0.028,
  lens: "nineties", bumper: "body", grille: "intake", wheel: "five", head: "oval", tail: "quad",
};

const fastback80: StyleDef = {
  lower: "bumper",
  top: [[0, 0.47], [0.08, 0.505], [0.3, 0.53], [1, 0.58], [1.3, 0.612], [1.63, 0.975], [1.8, 1], [1.98, 0.99], [2.8, 0.745], [2.96, 0.725], [3, 0.69]],
  belt: [[0, 0.45], [0.15, 0.5], [1.3, 0.598], [2.2, 0.632], [2.85, 0.64], [3, 0.6]],
  bottom: [[0, 0.26], [0.3, 0.2], [2.7, 0.2], [3, 0.3]],
  ws0: 1.3, ws1: 1.63, rr0: 1.98, rr1: 2.85,
  windows: [[1.34, 1.98], [2.01, 2.55]], bPillar: "black",
  frontOH: 0.45,
  noseR: 0.06, tailR: 0.05, planF: 0.94, planFLen: 0.35, planR: 0.96, planRLen: 0.3,
  rakeF: 0.07, rakeR: 0.03, rakeLen: 0.4,
  tumble: 0.26, round: 0.6, crown: 0.025, hoodCrown: 0.018, flare: 0.012, tuck: 0.015,
  lens: "eighties", bumper: "black", grille: "slats", wheel: "mesh", head: "wide", tail: "strip",
};

const sedan: StyleDef = {
  lower: "full",
  top: [[0, 0.5], [0.05, 0.53], [0.18, 0.545], [0.6, 0.58], [1, 0.612], [1.3, 0.655], [1.58, 0.975], [1.8, 1], [2.06, 0.99], [2.36, 0.74], [2.7, 0.732], [2.96, 0.715], [3, 0.69]],
  belt: [[0, 0.46], [0.1, 0.51], [0.5, 0.575], [1, 0.615], [1.3, 0.652], [2.0, 0.675], [2.4, 0.695], [2.85, 0.69], [3, 0.64]],
  bottom: [[0, 0.27], [0.22, 0.2], [1, 0.19], [2, 0.195], [2.75, 0.22], [3, 0.3]],
  ws0: 1.3, ws1: 1.58, rr0: 2.06, rr1: 2.36,
  windows: [[1.33, 1.82], [1.85, 2.2]], bPillar: "black",
  frontOH: 0.43,
  noseR: 0.045, tailR: 0.045, planF: 0.955, planFLen: 0.3, planR: 0.965, planRLen: 0.28,
  rakeF: 0.035, rakeR: 0.02, rakeLen: 0.3,
  tumble: 0.28, round: 0.55, crown: 0.03, hoodCrown: 0.02, flare: 0.015, tuck: 0.02,
  lens: "nineties", bumper: "body", grille: "split", wheel: "mesh", head: "twin", tail: "wrap",
};

const wagon: StyleDef = {
  ...sedan,
  top: [[0, 0.5], [0.05, 0.53], [0.18, 0.545], [0.6, 0.58], [1, 0.612], [1.3, 0.655], [1.58, 0.975], [1.8, 1], [2.6, 0.995], [2.92, 0.975], [3, 0.9]],
  belt: [[0, 0.46], [0.1, 0.51], [0.5, 0.575], [1, 0.615], [1.3, 0.652], [3, 0.675]],
  rr0: 2.99, rr1: 3.0,
  windows: [[1.33, 1.8], [1.83, 2.25], [2.28, 2.86]],
  frontOH: 0.42,
  tailR: 0.05, planR: 0.97, planRLen: 0.3,
  tailgateGlass: true, wheel: "split", tail: "wrap",
};

const roadster: StyleDef = {
  top: [[0, 0.45], [0.1, 0.52], [1, 0.575], [1.36, 0.62], [1.6, 0.64], [2.5, 0.67], [2.85, 0.665], [3, 0.61]],
  belt: [[0, 0.44], [0.22, 0.53], [1.36, 0.61], [2.5, 0.645], [3, 0.6]],
  bottom: [[0, 0.25], [0.3, 0.18], [2.7, 0.19], [3, 0.29]],
  ws0: 1.36, ws1: 1.6, rr0: 2.2, rr1: 2.25,
  windows: [], bPillar: "paint",
  frontOH: 0.47,
  noseR: 0.14, tailR: 0.11, planF: 0.86, planFLen: 0.5, planR: 0.92, planRLen: 0.4,
  rakeF: 0.12, rakeR: 0.05, rakeLen: 0.6,
  tumble: 0.3, round: 1.1, crown: 0.03, hoodCrown: 0.03, flare: 0.022, tuck: 0.03,
  open: true,
  lens: "eighties", bumper: "body", grille: "intake", wheel: "six", head: "popup", tail: "block",
};

const muscle: StyleDef = {
  top: [[0, 0.5], [0.06, 0.55], [0.3, 0.58], [1, 0.622], [1.42, 0.662], [1.74, 0.98], [1.92, 1], [2.02, 0.99], [2.6, 0.785], [2.9, 0.775], [3, 0.74]],
  belt: [[0, 0.48], [0.12, 0.54], [1, 0.612], [1.42, 0.642], [2.2, 0.675], [2.7, 0.695], [3, 0.67]],
  bottom: [[0, 0.24], [0.3, 0.18], [2.7, 0.19], [3, 0.3]],
  ws0: 1.42, ws1: 1.74, rr0: 2.02, rr1: 2.6,
  windows: [[1.45, 2.06], [2.08, 2.32]], bPillar: "black",
  frontOH: 0.46,
  noseR: 0.06, tailR: 0.06, planF: 0.94, planFLen: 0.38, planR: 0.96, planRLen: 0.3,
  rakeF: 0.0, rakeR: 0.025, rakeLen: 0.45,
  tumble: 0.4, round: 1, crown: 0.035, hoodCrown: 0.02, flare: 0.04, tuck: 0.035,
  lens: "modern", bumper: "body", grille: "mesh", wheel: "split", head: "swept", tail: "blade",
};

const box: StyleDef = {
  top: [[0, 0.6], [0.04, 0.625], [1, 0.645], [1.28, 0.66], [1.5, 0.985], [1.7, 1], [2.14, 0.995], [2.32, 0.715], [2.9, 0.71], [3, 0.68]],
  belt: [[0, 0.57], [0.06, 0.6], [1.3, 0.632], [3, 0.645]],
  bottom: [[0, 0.3], [0.2, 0.22], [2.75, 0.22], [3, 0.32]],
  ws0: 1.28, ws1: 1.5, rr0: 2.14, rr1: 2.32,
  windows: [[1.3, 1.8], [1.83, 2.24]], bPillar: "black",
  frontOH: 0.43,
  noseR: 0.04, tailR: 0.04, planF: 0.985, planFLen: 0.2, planR: 0.985, planRLen: 0.2,
  rakeF: 0.03, rakeR: 0.02, rakeLen: 0.3,
  tumble: 0.18, round: 0.45, crown: 0.02, hoodCrown: 0.012, flare: 0, tuck: 0.01,
  lens: "box", bumper: "chrome", grille: "chrome", wheel: "steel", head: "rect", tail: "block",
};

const hyper: StyleDef = {
  top: [[0, 0.39], [0.12, 0.46], [0.6, 0.525], [1, 0.56], [1.3, 0.6], [1.72, 0.975], [1.9, 1], [2.02, 0.985], [2.6, 0.73], [2.92, 0.71], [3, 0.6]],
  belt: [[0, 0.34], [0.2, 0.48], [1, 0.56], [1.4, 0.58], [2, 0.62], [2.5, 0.66], [3, 0.6]],
  bottom: [[0, 0.17], [0.3, 0.13], [2.7, 0.14], [3, 0.22]],
  ws0: 1.3, ws1: 1.72, rr0: 2.02, rr1: 2.6,
  windows: [[1.34, 2.2]], bPillar: "paint",
  frontOH: 0.47,
  noseR: 0.14, tailR: 0.1, planF: 0.85, planFLen: 0.6, planR: 0.93, planRLen: 0.4,
  rakeF: 0.1, rakeR: 0.05, rakeLen: 0.6,
  tumble: 0.48, round: 1.25, crown: 0.05, hoodCrown: 0.035, flare: 0.05, tuck: 0.04,
  lens: "modern", bumper: "body", grille: "intake", wheel: "turbofan", head: "slit", tail: "blade",
};

/** Modern coupe (2010+): lower nose, softer surfaces, LED lights. */
function modernize(s: StyleDef): StyleDef {
  return {
    ...s,
    top: s.top.map(([x, y]) => [x, x < 0.4 ? y - 0.045 * (1 - x / 0.4) : y]),
    noseR: s.noseR + 0.05,
    rakeF: s.rakeF + 0.03,
    planF: s.planF - 0.04,
    flare: s.flare + 0.005,
    round: s.round * 1.1,
    lens: "modern",
    grille: "mesh",
    head: "swept",
    tail: "blade",
    wheel: "split",
  };
}

export function styleFor(spec: CarSpec, build?: Build): StyleDef {
  const s = baseStyle(spec);
  return build ? withBuildLook(s, spec, build) : s;
}

const HEAD_FACELIFT: Record<StyleDef["head"], StyleDef["head"]> = { popup: "rect", rect: "twin", wide: "twin", twin: "oval", oval: "swept", swept: "slit", slit: "swept" };
const TAIL_FACELIFT: Record<StyleDef["tail"], StyleDef["tail"]> = { block: "strip", strip: "wrap", wrap: "quad", quad: "blade", blade: "strip" };
const GRILLE_FACELIFT: Record<StyleDef["grille"], StyleDef["grille"]> = { chrome: "slats", slats: "mesh", split: "split", mesh: "intake", intake: "mesh" };

/** Обвес ателье и версия «морды» меняют силуэт и оптику поверх базового дизайна модели. */
function withBuildLook(base: StyleDef, spec: CarSpec, b: Build): StyleDef {
  let s = base;
  // ---- версия кузова: рестайл сдвигает оптику на «поколение» вперёд, экспорт — рынок другой страны
  if (b.face === 1) s = { ...s, head: HEAD_FACELIFT[s.head], tail: TAIL_FACELIFT[s.tail], grille: GRILLE_FACELIFT[s.grille] };
  else if (b.face === 2) {
    s = spec.year < 1992
      ? { ...s, head: "twin", tail: "wrap", grille: "chrome", bumper: s.bumper === "body" ? "body" : "chrome" } // US-спек: квадратные «запаянные» фары и хром
      : { ...s, head: s.head === "oval" ? "swept" : "oval", tail: s.tail === "quad" ? "wrap" : "quad", grille: s.grille === "split" ? "split" : "chrome" };
  }
  // ---- силуэт бампера: подбородок ниже, морда острее (днище в метрах, станции 0..3)
  const chinF = { stock: 0, kaze: 0.06, nord: 0.035, oni: 0.12, ural: -0.02, west: 0.075 }[b.bumperF];
  const chinR = { stock: 0, kaze: 0.05, nord: 0.03, oni: 0.06, ural: -0.02, west: 0.06 }[b.bumperR];
  if (chinF || chinR) {
    const minY = 0.09;
    s = {
      ...s,
      bottom: s.bottom.map(([st, y]) => {
        if (st <= 0.45) return [st, Math.max(minY, y - chinF * (1 - st / 0.45))] as [number, number];
        if (st >= 2.55) return [st, Math.max(minY, y - chinR * ((st - 2.55) / 0.45))] as [number, number];
        return [st, y] as [number, number];
      }),
    };
  }
  if (b.bumperF === "kaze" || b.bumperF === "west") s = { ...s, noseR: s.noseR * 0.75, planF: Math.min(0.98, s.planF + 0.04) };
  if (b.bumperF === "oni") s = { ...s, noseR: s.noseR * 0.6, planF: Math.min(0.99, s.planF + 0.08) };
  if (b.bumperR === "west" || b.bumperR === "kaze") s = { ...s, tailR: s.tailR * 0.8 };
  return s;
}

function baseStyle(spec: CarSpec): StyleDef {
  const st = spec.body.style;
  let s: StyleDef;
  switch (st) {
    case "coupe":
      s = spec.year >= 2010 ? modernize(coupe90) : coupe90;
      break;
    case "fastback":
      s = fastback80;
      break;
    case "sedan":
      s = sedan;
      break;
    case "wagon":
      s = wagon;
      break;
    case "roadster":
      s = roadster;
      break;
    case "muscle":
      s = muscle;
      break;
    case "box":
      s = box;
      break;
    case "hyper":
      s = hyper;
      break;
  }
  // per-model flavour
  if (spec.id === "kanzenRX7") s = { ...s, head: "popup", tail: "strip", lens: "nineties", wheel: "five" };
  if (spec.id === "supreme4") s = { ...s, tail: "quad", wheel: "five" };
  if (spec.id === "hoshiS3") s = { ...s, head: "popup" };
  if (spec.id === "toraZ86") s = { ...s, head: "popup" };
  if (spec.id === "kurogane") s = { ...s, grille: "slats", tail: "quad", wheel: "five" };
  if (spec.id === "vostok05T") s = { ...s, wheel: "dish", lens: "box" };
  // полноприводники: «Райдзин» — рубленое купе с высокой тупой мордой; «Сора» — раллийный седан
  if (spec.id === "raijin") s = { ...s, head: "swept", tail: "strip", grille: "mesh", wheel: "six", noseR: 0.045, planF: 0.96, rakeF: 0.03, round: 0.6, top: s.top.map(([x, y]) => [x, x < 1 ? y + 0.03 * (1 - x) : y] as [number, number]) };
  if (spec.id === "soraR4") s = { ...s, head: "oval", grille: "mesh", wheel: "five", tail: "quad" };
  // задний мотор: багажник спереди, передний свес длиннее
  if (spec.id === "phantomWide") s = { ...s, frontOH: 0.52 };
  return s;
}
