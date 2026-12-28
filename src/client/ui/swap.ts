/** Lists of cars whose rows really change places: whoever gains one slides up in front, whoever loses one slides down behind. */
import { clamp } from "../../sim/math.ts";
import { save } from "../store.ts";

/** A place in a list, and who stands in it at the moment (-1: nobody yet). */
export interface Row { li: HTMLElement; car: number }
type Way = "up" | "down" | "along";
interface Run { car: number; x: number; y: number; way: Way; parts: Animation[] }
const EASE = "cubic-bezier(0.35, 0, 0.2, 1)", LONG = 650, LATE = 1;

/** First place of the window round the player, counted from 0. While places change it stands still, or a swap would look like the whole list moving; `settle` brings the player back to the middle. */
export function windowFrom(me: number, n: number, fit: number, lead: number, was: number, settle: boolean): number {
  const room = fit - lead, last = Math.max(lead, n - room), best = clamp(me - (room >> 1), lead, last); if (settle || was < 0) return best;
  const held = clamp(was, lead, last); return me >= lead && (me < held || me >= held + room) ? best : held;
}

export class Swaps {
  private runs = new Map<HTMLElement, Run>(); private last = -Infinity;
  /** `write` fills the rows anew. If somebody stands elsewhere afterwards, the row travels there from where it was seen last. `now` in seconds: a list that was not kept up to date, because it was shut, just shows how things are. */
  play(now: number, rows: readonly Row[], changed: boolean, write: () => void): void {
    const live = now - this.last < LATE; this.last = now; if (!changed || !live) { write(); if (changed) this.stop(); return; }
    const was = new Map<number, { x: number; y: number; place: number; way: Way }>();
    rows.forEach(({ li, car }, place) => { if (car < 0 || li.hidden) return; const run = this.runs.get(li), on = run?.parts[0]?.playState === "running", m = on ? new DOMMatrixReadOnly(getComputedStyle(li).transform) : null; was.set(car, { x: li.offsetLeft + (m?.e ?? 0), y: li.offsetTop + (m?.f ?? 0), place, way: on ? run!.way : "along" }); });
    write(); if (!was.size) return;
    // All is measured before anything starts to move.
    const seats = rows.map(({ li }) => ({ x: li.offsetLeft, y: li.offsetTop }));
    rows.forEach(({ li, car }, place) => {
      const run = this.runs.get(li), { x, y } = seats[place]!; if (run && run.car === car && run.x === x && run.y === y && !li.hidden) return; for (const a of run?.parts ?? []) a.cancel(); this.runs.delete(li); if (car < 0 || li.hidden) return;
      const w = was.get(car); if (!w) { li.animate([{ opacity: 0 }, {}], { duration: LONG * 0.6 }); return; }
      const dx = w.x - x, dy = w.y - y, way = place < w.place ? "up" : place > w.place ? "down" : w.way; if (Math.abs(dx) + Math.abs(dy) < 0.5) return; this.runs.set(li, { car, x, y, way, parts: this.go(li, dx, dy, way) });
    });
  }
  private go(li: HTMLElement, dx: number, dy: number, way: Way): Animation[] {
    const cyan = "var(--cyan)", tint = (): Animation => li.animate([{ backgroundColor: cyan }, { backgroundColor: cyan, offset: 0.4 }, {}], { duration: LONG * 1.4 });
    if (save.settings.calm) return way === "up" ? [tint()] : [];
    const z = way === "up" ? "3" : way === "down" ? "1" : "auto", parts = [li.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: z }, { transform: "none", zIndex: z }], { duration: LONG, easing: EASE })];
    // The one in front swings out a little, like a car that pulls out to pass.
    if (way === "up") parts.push(tint(), li.animate([{ translate: "0 0", easing: "ease-out" }, { translate: "0.9em 0", offset: 0.4, easing: "ease-in-out" }, { translate: "0 0" }], { duration: LONG }));
    return parts;
  }
  private stop(): void { for (const r of this.runs.values()) for (const a of r.parts) a.cancel(); this.runs.clear(); }
}
