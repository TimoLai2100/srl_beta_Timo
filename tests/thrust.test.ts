import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { FEEL, Jets, REACH, wakeOf } from "../src/client/gfx/thrust.ts";
import type { CarModel } from "../src/client/gfx/carfile.ts";
import { newPose } from "../src/client/gfx/fleet.ts";
import { Rig } from "../src/client/gfx/camera.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { CARS, type SpecialKind } from "../src/sim/cars.ts";
import { wakes } from "../src/sim/collide.ts";
import { Race } from "../src/sim/race.ts";
import { newSpecial } from "../src/sim/special.ts";
import { place } from "../src/sim/vehicle.ts";

const KINDS = (Object.keys(FEEL) as SpecialKind[]).filter((k) => k !== "none");
const shape = (id: string): CarModel => ({ spec: CARS[id]!, exhaust: [new THREE.Vector3(0.5, 0.3, 2.3), new THREE.Vector3(-0.5, 0.3, 2.3)], lamps: [new THREE.Vector3(0.6, 0.6, 2.4), new THREE.Vector3(-0.6, 0.6, 2.4)] }) as unknown as CarModel;

describe("what a boost looks like", () => {
  it("is different for every series", () => { expect(new Set(Object.values(CARS).map((c) => c.special).filter((k) => k !== "none")).size).toBe(KINDS.length); expect(new Set(KINDS.map((k) => FEEL[k].css)).size).toBe(KINDS.length); });
  it("comes at once, on every car that has one, and goes when the power goes", () => {
    for (const k of KINDS) { const id = Object.keys(CARS).find((c) => CARS[c]!.special === k)!, J = new Jets(2), x = newSpecial(k), o = newPose(), S = shape(id), count = () => (J.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount; const run = (n: number) => { for (let i = 0; i < n; i++) { J.car(0, x, o, S, 1, true, 1 / 60); J.flush(i / 60); } };
      run(5); expect(J.mesh.visible, k).toBe(false); x.active = true; run(6); expect(J.power(0), k).toBeGreaterThan(0.7); expect(count(), k).toBeGreaterThan(1); expect(count(), k).toBeLessThanOrEqual(6); for (const a of Object.values(J.mesh.geometry.attributes)) expect(Array.from(a.array).every(Number.isFinite)).toBe(true); x.active = false; run(90); expect(J.mesh.visible, k).toBe(false); }
  });
  it("opens the lens for power and narrows it for grip", () => {
    const fov = (k: SpecialKind | null): number => { const rig = new Rig(16 / 9), r = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(0, 0, -70), ax: 0, ay: 0, speed: 70, rough: 0 }; for (let i = 0; i < 90; i++) rig.update(r, V0, V0, CARS.gt!, 1 / 60, k && i > 30 ? 1 : 0, 1, k ? FEEL[k] : null, 0); return rig.cam.fov; }, V0 = new THREE.Vector3(), still = fov(null);
    for (const k of KINDS) if (k === "vortex") expect(fov(k)).toBeLessThan(still - 3); else expect(fov(k), k).toBeGreaterThan(still + 6);
  });
});
describe("the wake you can see", () => {
  const t = getTrack("fernhallow-park"), race = new Race(t, { car: "stock", laps: 3, seed: 1, mode: "race", damage: 1, wet: false, rolling: false, steward: false, stops: 0, safety: false } as never, [0, 1, 2].map((i) => ({ id: `c${i}`, name: `C ${i}`, num: i + 1 })) as never, getLine(t, "stock"));
  const put = (gap: number, side: number, v = 65): void => { place(race.cars[0]!, t, 100, 0, v); place(race.cars[1]!, t, (100 + gap) % t.length, side, v); place(race.cars[2]!, t, 100 + t.length / 2, 0, v); };
  it("shows behind the car that gives the tow", () => { for (const gap of [6, 15, 30, 50]) { put(gap, 0); wakes(race.cars); expect(race.cars[0]!.tow, `${gap} m`).toBeGreaterThan(0.1); expect(wakeOf(race, 0)).toBe(1); } });
  it("already shows from the side, where there is no tow yet", () => { put(20, 5); wakes(race.cars); expect(race.cars[0]!.tow).toBe(0); expect(wakeOf(race, 0)).toBe(1); });
  it("doesn't show where there is nothing to gain", () => { put(REACH + 5, 0); expect(wakeOf(race, 0)).toBe(-1); put(20, 9); expect(wakeOf(race, 0)).toBe(-1); put(20, 0, 15); expect(wakeOf(race, 0)).toBe(-1); put(-10, 0); expect(wakeOf(race, 0)).toBe(-1); });
});
