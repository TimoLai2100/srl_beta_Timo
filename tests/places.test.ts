/** The race screen somebody arranged: what is kept, what is refused, and what a finger means once the buttons have moved. */
import { describe, expect, it } from "vitest";
import { away, inside, isHome, keyOf, nearest, PIECES, screenOf, spotsFrom } from "../src/client/ui/places.ts";
import { pack, unpack } from "../src/client/pack.ts";
import { defaults, save, whole, type Save } from "../src/client/store.ts";

const box = (left: number, top: number, w = 100, h = 100) => ({ left, top, right: left + w, bottom: top + h }), piece = (id: string) => PIECES.find((p) => p.id === id)!;
describe("the places of the race screen", () => {
  it("keeps one layout for a desk and one for each way of holding a phone", () => { expect(screenOf(null, true)).toBe("desk"); expect(screenOf("slide", false)).toBe("wide"); expect(screenOf("slide", true)).toBe("tall"); });
  it("keeps the pedals for each way of steering, and the rest for all of them", () => { expect(keyOf(piece("gas"), "wide", "tilt.left")).toBe("wide.tilt.left/gas"); expect(keyOf(piece("pause"), "wide", "tilt.left")).toBe("wide/pause"); expect(keyOf(piece("power"), "desk", null)).toBe("desk/power"); });
  it("accepts every name it gives, and each only once", () => { const names = PIECES.flatMap((p) => [keyOf(p, "desk", null), keyOf(p, "tall", "arrows.auto.left")]); expect(new Set(names).size).toBe(names.length); const s = { x: 0.1, y: 0, k: 1, min: false }; expect(Object.keys(spotsFrom(Object.fromEntries(names.map((n) => [n, s]))))).toEqual(names); });
  it("takes nothing strange from a save", () => {
    expect(spotsFrom(undefined)).toEqual({}); expect(spotsFrom([1])).toEqual({}); expect(spotsFrom({ "desk/map": { x: 0, y: 0, k: 1, min: false }, "bed/map": { x: 1 }, "desk/<b>": { x: 1 }, "desk/car": null })).toEqual({});
    expect(spotsFrom({ "desk/map": { x: 9, y: NaN, k: 40, min: "yes" } })).toEqual({ "desk/map": { x: 1, y: 0, k: 2, min: false } });
  });
  it("travels with a save, and older saves have none", async () => {
    const spots = { "desk/map": { x: 0.5, y: -0.25, k: 1.5, min: true } }, s: Save = { ...save, settings: { ...defaults(), spots } }; expect((await unpack(await pack(s, false), s, false)).save.settings?.spots).toEqual(spots);
    const { spots: _, ...old } = defaults(); expect(whole({ settings: old as Save["settings"] }, save).settings.spots).toEqual({});
  });
  it("brings back what is outside the screen", () => { expect(inside(box(-20, 10), 800, 400)).toEqual([20, 0]); expect(inside(box(750, 350), 800, 400)).toEqual([-50, -50]); expect(inside(box(10, 10), 800, 400)).toEqual([0, 0]); expect(inside(box(5, 5, 900), 800, 400)).toEqual([-5, 0]); });
  it("knows which button a finger means", () => { const gas = box(700, 200), brake = box(20, 20), rail = box(100, 250, 180, 60); expect(away(gas, 750, 250)).toBe(0); expect(nearest([brake, gas, rail], 650, 180)).toBe(1); expect(nearest([brake, gas, rail], 60, 140)).toBe(0); expect(nearest([brake, gas, rail], 90, 280)).toBe(2); expect(nearest([box(0, 0), box(50, 0)], 90, 50)).toBe(1); });
  it("calls an untouched part untouched", () => { expect(isHome({ x: 0, y: 0, k: 1, min: false })).toBe(true); expect(isHome({ x: 0, y: 0, k: 1, min: true })).toBe(false); });
});
