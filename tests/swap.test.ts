/** The list of cars in a race: which part of it is on the screen while places change. */
import { describe, expect, it } from "vitest";
import { windowFrom } from "../src/client/ui/swap.ts";

const N = 21, FIT = 12, LEAD = 3, ROOM = FIT - LEAD, from = (me: number, was = -1, settle = false) => windowFrom(me, N, FIT, LEAD, was, settle);
describe("the window round the player", () => {
  it("has the player in the middle once things are quiet, and never runs over an end", () => { expect(from(10)).toBe(6); expect(from(10, 3, true)).toBe(6); expect(from(0)).toBe(LEAD); expect(from(20)).toBe(N - ROOM); });
  it("stands still while places are swapped, so two rows move and not the whole list", () => { const was = from(10); expect(from(9, was)).toBe(was); expect(from(11, was)).toBe(was); });
  it("never loses the player, wherever the car goes next", () => { for (let was = -1; was < N; was++) for (let me = 0; me < N; me++) { const f = from(me, was); expect(f).toBeGreaterThanOrEqual(LEAD); expect(f + ROOM).toBeLessThanOrEqual(N); expect(me < LEAD || (me >= f && me < f + ROOM), `${me} from ${was}`).toBe(true); } });
  it("shows everybody when there is room for all", () => { for (const me of [0, 4, 7]) expect(windowFrom(me, 8, 8, 3, -1, true)).toBe(3); });
});
