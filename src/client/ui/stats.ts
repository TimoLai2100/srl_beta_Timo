/** The state of the car on one page: every tyre with its temperature and what is left of its rubber, and what is bent. Opened with a key or a button, so that the race screen stays free. */
import { clamp, clamp01, lerp } from "../../sim/math.ts";
import { fixTime, tyreName } from "../../sim/pit.ts";
import { warmth, WINDOW } from "../../sim/tyres.ts";
import type { Vehicle } from "../../sim/vehicle.ts";
import { cls, el, move, text } from "./dom.ts";

/** From stone cold to cooked. The step into the blue is a hard one: a tyre below its working temperature has to be seen from the corner of an eye. */
const SCALE: [number, number, number, number][] = [[-1, 20, 40, 255], [-0.5, 24, 104, 255], [-0.06, 64, 178, 255], [0, 70, 210, 130], [0.06, 255, 214, 60], [0.45, 255, 128, 30], [1, 255, 36, 28]];
/** The colour of a tyre by its warmth, see sim/tyres.ts. */
export function heatColour(w: number): string {
  const k = clamp(w, -1, 1); let i = 1; while (i < SCALE.length - 1 && SCALE[i]![0] < k) i++; const a = SCALE[i - 1]!, b = SCALE[i]!, q = (k - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map((n) => Math.round(lerp(a[n]!, b[n]!, q))).join(", ")})`;
}
export const heatWord = (w: number): string => (w < -0.5 ? "Very cold" : w < -0.06 ? "Cold" : w <= 0.06 ? "Good" : w < 0.5 ? "Hot" : "Too hot");
const LOST = "#0b0c12", WORN = "rgba(233, 230, 223, 0.26)";
/** What a tyre looks like from above: its colour says how warm it is, and the colour reaches as high as there is rubber left. */
export function tyreFill(c: Vehicle, i: number): string {
  if (c.dmg.susp[i]! >= 1) return LOST; const left = Math.round((1 - c.wear[i]!) * 50) * 2; return `linear-gradient(to top, ${heatColour(warmth(c.temp[i]!, c.tyre))} ${left}%, ${WORN} ${left}%)`;
}
/** One word about all four, for the race screen: what most of the grip suffers from, or nothing. */
export function heatNote(c: Vehicle): "" | "cold" | "hot" {
  if (!c.spec.heatF) return ""; const w = c.temp.map((t) => warmth(t, c.tyre)), cold = -(w[0]! + w[1]! + w[2]! + w[3]!) / 4; return cold > 0.22 ? "cold" : Math.max(...w) > 0.35 ? "hot" : "";
}
const state = (x: number): [string, string] => (x < 0.06 ? ["Fine", "ok"] : x < 0.4 ? ["Damaged", "mid"] : x < 1 ? ["Bad", "bad"] : ["Broken", "bad"]);
/** The scale under each tyre goes from here to there, °C. */
const FROM = 30, TO = 160, on = (t: number): number => clamp01((t - FROM) / (TO - FROM)) * 100;
const paint = (style: CSSStyleDeclaration, v: string): void => { if (style.getPropertyValue("--c") !== v) style.setProperty("--c", v); };

export class CarStats {
  readonly root = el("section", { class: "h-stats", "aria-label": "Car stats" }); private kind = el("em"); private fix = el("p", { class: "s-fix" });
  private tyres = ["Front left", "Front right", "Rear left", "Rear right"].map((name) => { const deg = el("b"), word = el("span"), left = el("small"), tread = el("i", { class: "s-tread" }), pin = el("i"), scale = el("div", { class: "s-scale" }, pin), box = el("div", { class: "s-tyre" }, tread, el("div", {}, el("small", {}, name), deg, word, scale, left)); return { box, deg, word, left, tread, pin, scale }; });
  private parts = ["Front", "Rear", "Left side", "Right side", "Engine", "Suspension"].map((name) => { const word = el("b"), bar = el("i"), li = el("li", {}, el("span", {}, name), el("div", { class: "s-bar" }, bar), word); return { li, word, bar }; });
  constructor(close: string) {
    this.root.append(el("header", {}, el("h4", {}, "Car stats"), this.kind, close ? el("kbd", {}, close) : null), el("div", { class: "s-tyres" }, ...this.tyres.map((t) => t.box)), el("div", { class: "s-car" }, el("ul", {}, ...this.parts.map((p) => p.li)), this.fix));
  }
  update(c: Vehicle, pits: boolean): void {
    const shift = warmth(WINDOW.cold - 1, c.tyre) < 0 ? 0 : WINDOW.wet; text(this.kind, `${tyreName(c.spec.id, c.tyre)} tyres`);
    this.tyres.forEach((t, i) => {
      const gone = c.dmg.susp[i]! >= 1, T = c.temp[i]!, w = warmth(T, c.tyre); paint(t.box.style, gone ? "#6b6e7a" : heatColour(w)); text(t.deg, gone ? "–" : `${Math.round(T)} °C`); text(t.word, gone ? "Wheel off" : heatWord(w)); text(t.left, gone ? "" : `${Math.round((1 - c.wear[i]!) * 100)}% rubber left`); t.tread.style.background = tyreFill(c, i); t.scale.style.setProperty("--a", `${on(WINDOW.cold - shift)}%`); t.scale.style.setProperty("--b", `${on(WINDOW.hot - shift)}%`); t.pin.style.left = `${on(T).toFixed(1)}%`; t.scale.hidden = gone;
    });
    const D = c.dmg; [Math.max(D.front, D.wingF ? 0.5 : 0), Math.max(D.rear, D.wingR ? 0.5 : 0), D.left, D.right, D.engine, Math.max(...D.susp)].forEach((x, i) => { const p = this.parts[i]!, [word, k] = state(x); text(p.word, (i === 0 && D.wingF) || (i === 1 && D.wingR) ? "Wing lost" : word); cls(p.li, k); move(p.bar, `scaleX(${(1 - clamp01(x)).toFixed(2)})`); });
    const sec = fixTime(D); text(this.fix, pits && sec > 0.5 ? `Repairs add about ${Math.max(1, Math.round(sec))} s to a pit stop.` : "");
  }
}
