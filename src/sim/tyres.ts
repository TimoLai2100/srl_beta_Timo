/** How warm a tyre is, and what that does to its grip. The physics, the AI and every display ask here, so a colour always means what the car feels. */
import { WET } from "./pit.ts";
import { clamp01 } from "./math.ts";

/** Between these two a tyre has all its grip, °C. `floor` and `peak`: where it cannot get any worse. A wet tyre works at lower temperatures. */
export const WINDOW = { floor: 50, cold: 80, hot: 118, peak: 146, wet: 16 } as const;
/** Grip a stone cold tyre and a cooked one have lost. */
export const LOSS = { cold: 0.2, hot: 0.15 } as const;
/** Air round the tyre, and the most that sliding can add to it, °C. */
export const AIR = 34, MOST = 120;

/** -1 stone cold, 0 at work, 1 cooked. */
export function warmth(temp: number, tyre = 0): number {
  const T = tyre === WET ? temp + WINDOW.wet : temp;
  return T < WINDOW.cold ? -clamp01((WINDOW.cold - T) / (WINDOW.cold - WINDOW.floor)) : clamp01((T - WINDOW.hot) / (WINDOW.peak - WINDOW.hot));
}
/** Share of its grip a tyre has at this warmth. */
export const holdOf = (w: number): number => (w < 0 ? 1 + LOSS.cold * w : 1 - LOSS.hot * w);
