/** Tyre temperatures: cold behind the safety car, hot for a while after a lock-up, and both can be felt and seen. */
import { describe, expect, it } from "vitest";
import { heatColour, heatWord } from "../src/client/ui/stats.ts";
import { grippy } from "../src/sim/ai.ts";
import { CARS, GUESTS } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { GREEN } from "../src/sim/pace.ts";
import { WET } from "../src/sim/pit.ts";
import { Race } from "../src/sim/race.ts";
import { holdOf, LOSS, warmth, WINDOW } from "../src/sim/tyres.ts";
import { createVehicle, FULL_ASSISTS, noControls, place, stepVehicle } from "../src/sim/vehicle.ts";
import { carPark } from "../tools/aids.ts";

const park = carPark(), all = { ...CARS, ...GUESTS };
/** Metres from 200 km/h to a stop on tyres of this temperature. */
const stop = (id: string, temp: number): number => { const c = createVehicle(all[id]!), u = noControls(); place(c, park, 1000, 0, 200 / 3.6); c.temp.fill(temp); const x = c.p.x; u.brake = 1; for (let i = 0; i < 240 * 9 && c.vx > 0.4; i++) stepVehicle(c, park, u, FULL_ASSISTS); return c.p.x - x; };

describe("tyre temperature", () => {
  it("has a window with all the grip, and less on both sides of it", () => {
    for (const t of [WINDOW.cold, 95, WINDOW.hot]) { expect(warmth(t)).toBeCloseTo(0, 9); expect(holdOf(warmth(t))).toBeCloseTo(1, 9); }
    expect(warmth(20)).toBe(-1); expect(warmth(200)).toBe(1); expect(holdOf(-1)).toBeCloseTo(1 - LOSS.cold, 9); expect(holdOf(1)).toBeCloseTo(1 - LOSS.hot, 9); expect(warmth(70, WET)).toBeCloseTo(0, 9);
  });
  it.each(Object.keys(all))("cold tyres need a longer way to stop in the %s", (id) => { expect(stop(id, 50)).toBeGreaterThan(stop(id, 95) * 1.04); });
  it.each(["stock", "cup", "gt", "formula", "volt"])("a lock-up in the %s stays hot for seconds and then cools", (id) => {
    const c = createVehicle(CARS[id]!), u = noControls(), as = { ...FULL_ASSISTS, abs: 0 }; place(c, park, 200, 0, 60); u.brake = 1; for (let i = 0; i < 360; i++) stepVehicle(c, park, u, as); const top = c.temp[0]!; expect(top).toBeGreaterThan(WINDOW.hot + 15);
    const roll = (s: number): number => { for (let i = 0; i < s * 240; i++) { u.brake = 0; u.throttle = c.vx < 45 ? 0.6 : 0; if (c.p.x > 3500) place(c, park, 200, 0, c.speed); stepVehicle(c, park, u, as); } return c.temp[0]!; };
    expect(roll(4)).toBeGreaterThan(WINDOW.hot); expect(roll(12)).toBeLessThan(WINDOW.hot);
  });
  it.each([["gt", "fernhallow-park"], ["formula", "monza"]])("the %s goes cold behind the safety car at %s and warms up again", (car, track) => {
    const t = getTrack(track), r = new Race(t, { car, laps: 6, seed: 9, mode: "race", damage: 0.5, wet: false, rolling: false, steward: true, safety: true }, Array.from({ length: 10 }, (_, i) => ({ id: `d${i}`, name: `D ${i}`, num: i + 2, look: i, ai: { skill: 1 - i * 0.03, nerve: 0.5, steady: 0.7 } })), getLine(t, car)), mean = (): number => { const c = r.cars[r.order[1]!]!; return c.temp.reduce((a, b) => a + b, 0) / 4; };
    (r as unknown as { dice: () => number; fate: null }).dice = () => 0; (r as unknown as { fate: null }).fate = null; r.start(); let broke = false, out = false, before = 0, cold = 999, home = 0;
    for (let n = 0; n < 240 * 260 && (!home || r.time < home + 40); n++) { r.step(); r.events.length = 0; if (!broke && r.phase === "run" && r.elapsed > 50) { broke = true; before = mean(); r.cars[r.order[6]!]!.dmg.susp = [1, 1, 1, 1]; } if (broke && r.pace.phase !== GREEN) { out = true; cold = Math.min(cold, mean()); } else if (out && !home) { home = r.time; expect(grippy(r.cars[r.order[1]!]!)).toBeLessThan(0.93); } }
    expect(home).toBeGreaterThan(0); expect(before).toBeGreaterThan(75); expect(cold).toBeLessThan(65); expect(mean()).toBeGreaterThan(cold + 15);
  }, 60000);
  it("shows blue below the window, green in it and red above", () => {
    const rgb = (w: number): number[] => heatColour(w).match(/\d+/g)!.map(Number); for (const w of [-1, -0.5, -0.1]) { const [r, g, b] = rgb(w) as [number, number, number]; expect(b).toBe(255); expect(r).toBeLessThan(80); expect(g).toBeLessThan(185); }
    const good = rgb(0), hot = rgb(1); expect(good[1]).toBeGreaterThan(good[2]!); expect(hot[0]).toBe(255); expect(hot[2]).toBeLessThan(60); expect([-1, -0.2, 0, 0.2, 1].map(heatWord)).toEqual(["Very cold", "Cold", "Good", "Hot", "Too hot"]);
  });
});
