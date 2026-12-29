import { describe, expect, it } from "vitest";
import { bindLabel, keyLabel } from "../src/engine/input";
import { DEFAULT_BINDINGS, DRIVE_ACTIONS, bindingConflicts, blockingConflicts, type Action } from "../src/core/settings";

// Ручной QA: подписи вида «↑↓←→ L» / «Shift L», и одна клавиша на двух функциях вождения.
describe("подписи клавиш", () => {
  it("стрелки, модификаторы, пробел, буквы и цифры читаются по-человечески", () => {
    const cases: [string, string][] = [
      ["ArrowLeft", "←"], ["ArrowRight", "→"], ["ArrowUp", "↑"], ["ArrowDown", "↓"],
      ["ShiftLeft", "L Shift"], ["ShiftRight", "R Shift"], ["ControlLeft", "L Ctrl"], ["AltRight", "R Alt"],
      ["Space", "Space"], ["KeyA", "A"], ["Digit7", "7"], ["Numpad5", "Num 5"], ["Escape", "Esc"], ["BracketLeft", "["],
    ];
    for (const [code, label] of cases) expect(keyLabel(code), code).toBe(label);
    expect(bindLabel("ShiftLeft", "kb")).toBe("L Shift");
  });

  it("ни одна подпись в раскладке по умолчанию не содержит «сырых» кодов", () => {
    for (const keys of Object.values(DEFAULT_BINDINGS.keys))
      for (const k of keys) expect(bindLabel(k, "kb")).not.toMatch(/Arrow|Key|Digit|Left|Right|Control/);
  });
});

describe("конфликты назначений", () => {
  const binds = () => JSON.parse(JSON.stringify(DEFAULT_BINDINGS)) as typeof DEFAULT_BINDINGS;

  it("раскладка по умолчанию без конфликтов между функциями вождения", () => {
    const b = binds();
    for (const a of DRIVE_ACTIONS) for (const k of b.keys[a]) expect(blockingConflicts(b, a, { key: k }), `${a}:${k}`).toEqual([]);
    for (const a of DRIVE_ACTIONS) for (const p of b.pad[a]) expect(blockingConflicts(b, a, { pad: p }), `${a}`).toEqual([]);
  });

  it("газ на клавишу тормоза — запрет; та же клавиша на «Камеру» — только предупреждение", () => {
    const b = binds();
    expect(blockingConflicts(b, "throttle", { key: "KeyS" })).toEqual(["brake"]);
    expect(blockingConflicts(b, "throttle", { key: "ArrowDown" })).toEqual(["brake"]);
    expect(blockingConflicts(b, "camera", { key: "KeyS" })).toEqual([]);
    expect(bindingConflicts(b, "camera", { key: "KeyS" })).toEqual(["brake" as Action]);
    expect(blockingConflicts(b, "throttle", { key: "KeyV" })).toEqual([]); // V — «Камера», не вождение
    expect(blockingConflicts(b, "throttle", { key: "KeyW" })).toEqual([]); // своя же клавиша
  });

  it("геймпад: кнопка и полуось с тем же направлением — конфликт, противоположная полуось — нет", () => {
    const b = binds();
    expect(blockingConflicts(b, "throttle", { pad: { t: "btn", i: 6 } })).toEqual(["brake"]);
    expect(blockingConflicts(b, "throttle", { pad: { t: "axis", i: 0, dir: 1 } })).toEqual(["steerRight"]);
    expect(blockingConflicts(b, "steerLeft", { pad: { t: "axis", i: 0, dir: -1 } })).toEqual([]);
  });
});
