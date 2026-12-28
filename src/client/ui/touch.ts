/** What two thumbs can reach while racing: steering on one side, pedals on the other. The special power and the look back belong to the thumb that is not on the gas. Pause and the camera are at the top, everything else appears when it is needed. */
import { win } from "../device.ts";
import { clamp } from "../../sim/math.ts";
import { ROAD, tyreName, type PitStatus } from "../../sim/pit.ts";
import type { Stranded } from "../../sim/race.ts";
import type { Special } from "../../sim/special.ts";
import type { Vehicle } from "../../sim/vehicle.ts";
import { finger } from "../input.ts";
import { save, type Action } from "../store.ts";
import { tilt } from "../tilt.ts";
import { el, move, text } from "./dom.ts";
import { away, type Box, nearest } from "./places.ts";
import { Latch, press, slide } from "./thumb.ts";

interface Finger { k: "steer" | "pedal" | "key"; x: number; y: number; x0: number; y0: number; a?: Action; el?: HTMLElement }
const ICON = { pause: "M8 5v14M16 5v14", rescue: "M12 20V9M6.5 14 12 8.5l5.5 5.5M5 4h14", /* A mirror with what is behind you in it. */ look: "M12 4.2V7M3.6 7h16.8a1.7 1.7 0 0 1 1.7 1.9l-.7 5.6a1.9 1.9 0 0 1-1.9 1.7h-15a1.9 1.9 0 0 1-1.9-1.7l-.7-5.6A1.7 1.7 0 0 1 3.6 7ZM8.8 10.2 12 13l3.2-2.8", camera: "M3 7.5h11.5v9H3ZM14.5 11 21 7.5v9L14.5 13" };
function icon(d: string): SVGSVGElement { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s as SVGSVGElement; }

export class Touch {
  readonly root = el("div", { class: "touch" }); private fingers = new Map<number, Finger>(); private made = ""; private stuck = 0; private board: () => void; private used = 0; private readonly latch = new Latch(); private power: Special;
  private pad = el("div", { class: "t-pad" }); private dot = el("i"); private arrows = [el("div", { class: "t-arrow l" }), el("div", { class: "t-arrow r" })]; private hint = el("p", { class: "t-hint" });
  private gas = el("div", { class: "t-ped g" }); private brake = el("div", { class: "t-ped b" }); private gasF = el("i"); private brakeF = el("i"); private pit: HTMLButtonElement; private rescue: HTMLButtonElement; private gears: HTMLElement; private pits: boolean;

  constructor(special: HTMLElement, power: Special, pits: boolean, board: () => void) {
    this.board = board; this.power = power; this.pits = pits; special.dataset.a = "boost"; const key = (a: Action, name: string, ...kids: (Node | string)[]) => el("button", { type: "button", tabindex: "-1", "data-a": a, "aria-label": name }, ...kids) as HTMLButtonElement;
    this.pit = key("pit", "Pit stop", "Pit stop"); this.pit.className = "t-pit"; this.pit.hidden = true; this.rescue = key("rescue", "Back on track", icon(ICON.rescue), "Back on track"); this.rescue.className = "t-rescue"; this.rescue.hidden = true;
    this.pad.append(this.dot); this.gas.append(this.gasF, el("span", {}, "Gas")); this.brake.append(this.brakeF, el("span", {}, "Brake")); this.gears = el("div", { class: "t-gears" }, key("down", "Gear down", "−"), key("up", "Gear up", "+"));
    this.root.append(this.pad, ...this.arrows, this.brake, this.gas, this.hint, this.gears, el("div", { class: "t-side" }, key("look", "Look back, for as long as you hold it", icon(ICON.look), el("span", {}, "Behind")), special), this.rescue, el("button", { type: "button", tabindex: "-1", class: "t-who", "aria-label": "Show everybody and the map" }), el("div", { class: "t-tools" }, this.pit, key("camera", "Next camera", icon(ICON.camera), el("span", {}, "Camera")), key("pause", "Pause", icon(ICON.pause))));
    // Without this, Safari zooms, selects text, or swipes back out of the race from the edge.
    this.root.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false }); this.root.addEventListener("contextmenu", (e) => e.preventDefault());
    this.root.addEventListener("pointerdown", (e) => this.down(e)); this.root.addEventListener("pointermove", (e) => { const f = this.fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; this.apply(); } });
    const up = (e: PointerEvent) => { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (f.a === "boost") { this.latch.up(performance.now(), this.power.kind); this.hold(); } else if (f.a) { finger.on.delete(f.a); f.el?.classList.remove("on"); } this.apply(); }; this.root.addEventListener("pointerup", up); this.root.addEventListener("pointercancel", up); this.layout();
  }
  /** How somebody steers right now, in the words of ui/places.ts. */
  get way(): string { this.layout(); const c = this.root.classList; return [c.contains("tilted") ? "tilt" : c.contains("arrows") ? "arrows" : "slide", c.contains("auto") && "auto", c.contains("lefty") && "left"].filter(Boolean).join("."); }
  /** Pedals or steering stand somewhere else than usual, so a finger means whatever it is closest to and not a half of the screen. `size` is the size of the rail. */
  private own = false; private size = 1; private rail: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  placed(own: boolean, size: number): void { this.own = own; this.size = size; /* While a thumb is on it, it is somewhere else. */ if (!this.pad.classList.contains("held")) this.rail = this.railBox(); }
  /** The rail under the thumb, while nobody holds it. */
  railBox(): Box { const r = this.pad.getBoundingClientRect(), w = 90 * this.size, h = 32 * this.size; return { left: r.left - w, right: r.left + w, top: r.top - h, bottom: r.top + h }; }
  private wheels(): Box[] { return this.root.classList.contains("arrows") ? this.arrows.map((a) => a.getBoundingClientRect()) : [this.rail]; }
  private pedals(): Box[] { return [this.brake, this.gas].map((p) => p.getBoundingClientRect()).filter((r) => r.width > 0); }
  private aim(x: number, y: number): "steer" | "pedal" { const S = save.settings; if (this.root.classList.contains("tilted")) return "pedal"; if (!this.own) return (x > win.w / 2) !== S.lefty ? "pedal" : "steer"; const p = this.pedals(); return nearest([...p, ...this.wheels()], x, y) < p.length ? "pedal" : "steer"; }
  /** The special power is on, under a finger or by itself. */ get special(): boolean { return this.latch.on; }
  private hold(): void { if (this.latch.on) finger.on.add("boost"); else finger.on.delete("boost"); }
  private layout(): void {
    const S = save.settings, tilted = S.touch === "tilt" && tilt.live, k = `${S.touch}${tilted}${S.autoGas}${S.lefty}${S.auto}`; if (k === this.made) return; this.made = k;
    this.root.className = `touch ${tilted ? "tilted" : S.touch === "arrows" ? "arrows" : "sliding"} ${S.autoGas ? "auto" : ""} ${S.lefty ? "lefty" : ""} ${this.used >= 9 ? "known" : ""}`; this.gears.hidden = S.auto; text(this.hint, tilted ? "Turn the phone to steer" : S.touch === "arrows" ? "" : "Slide to steer"); this.free();
  }
  /** Lets go of everything. */
  free(): void { this.fingers.clear(); this.latch.clear(); finger.on.clear(); finger.tap.clear(); for (const b of this.root.querySelectorAll(".on")) b.classList.remove("on"); this.apply(); }
  private down(e: PointerEvent): void {
    e.preventDefault(); const f: Finger = { k: "key", x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }, on = e.target as HTMLElement, b = on.closest<HTMLElement>("[data-a]"); if (on.closest(".t-who") && !(this.own && [...this.pedals(), ...this.wheels()].some((q) => !away(q, f.x, f.y)))) { this.board(); return; }
    if (b) { f.a = b.dataset.a as Action; f.el = b; finger.tap.add(f.a); if (f.a === "boost") { this.latch.down(performance.now()); this.hold(); } else { finger.on.add(f.a); b.classList.add("on"); } }
    else { f.k = this.aim(f.x, f.y); if (f.k === "steer") this.hint.classList.add("gone"); }
    this.fingers.set(e.pointerId, f); try { this.root.setPointerCapture(e.pointerId); } catch { /* a synthetic event has nothing to capture */ } this.apply();
  }
  private apply(): void {
    const S = save.settings, long = clamp(win.w * 0.085, 58, 96) * S.reach, /* A larger rail is a longer way. */ reach = long * this.size, box = (q: HTMLElement) => q.getBoundingClientRect(); let steer = 0, gas = 0, brake = 0, hold: Finger | null = null;
    for (const f of this.fingers.values()) {
      if (f.k === "steer") { hold = f; if (S.touch === "arrows") { if (this.own) steer = nearest(this.wheels(), f.x, f.y) ? 1 : -1; else { const m = (box(this.arrows[0]!).right + box(this.arrows[1]!).left) / 2; steer = f.x < m ? -1 : 1; } } else steer = slide(f, reach); }
      if (f.k !== "pedal") continue; const B = box(this.brake), G = box(this.gas), far = (q: DOMRect): number => Math.abs(f.x - (q.left + q.right) / 2);
      if (S.autoGas || (this.own ? nearest([B, G], f.x, f.y) === 0 : far(B) < far(G))) brake = Math.max(brake, press(f.y, B.top, B.bottom)); else gas = Math.max(gas, press(f.y, G.top, G.bottom));
    }
    finger.steer = steer; finger.brake = brake; finger.throttle = S.autoGas ? (brake > 0 ? 0 : 1) : gas;
    if (S.touch === "arrows") this.arrows.forEach((a, i) => a.classList.toggle("on", steer === (i ? 1 : -1)));
    else { this.pad.classList.toggle("on", !!hold); if (hold) { this.pad.style.left = `${hold.x0}px`; this.pad.style.top = `${hold.y0}px`; /* Under a thumb it is where the thumb is, wherever it waits otherwise. */ this.pad.classList.add("held"); this.dot.style.transform = `translateX(${clamp(hold.x - hold.x0, -reach, reach) / this.size}px)`; this.pad.style.setProperty("--reach", `${long}px`); } else { this.pad.classList.remove("held"); this.pad.style.left = this.pad.style.top = ""; /* under a turned phone the dot moves by itself */ if (!this.root.classList.contains("tilted")) this.dot.style.transform = ""; } }
  }
  /** Shows the buttons that only come when they are needed. */
  sample(): void { text(this.pit, "Pit stop"); this.pit.hidden = this.rescue.hidden = false; }
  update(dt: number, v: Vehicle, on: { running: boolean; lost: Stranded | null; order: number; pit: PitStatus; /** There is a reason to think about the pits. */ need: boolean }): void {
    this.layout(); this.latch.step(this.power, v.brake); this.hold(); move(this.gasF, `scaleY(${v.throttle.toFixed(2)})`); move(this.brakeF, `scaleY(${v.brake.toFixed(2)})`); /* After a few corners nobody needs to read which pedal is which. */ if (this.used < 9 && v.speed > 8 && (this.used += dt) >= 9) this.root.classList.add("known");
    if (this.root.classList.contains("tilted")) { const x = tilt.steer(save.settings.reach); move(this.dot, `translateX(${(x * 46).toFixed(1)}px)`); /* Turning it further does nothing more. */ this.pad.classList.toggle("full", Math.abs(x) > 0.985); if (Math.abs(x) > 0.5) this.hint.classList.add("gone"); }
    // Stuck, off the road for a while, facing the wrong way, or wrecked: then the way out is one tap, in the middle of the screen.
    this.stuck = on.running && on.lost ? this.stuck + dt : 0; const out = this.stuck < (on.lost === "stuck" ? 0.01 : 1.6), box = !this.pits || !on.need; if (this.rescue.hidden !== out) this.rescue.hidden = out; if (this.pit.hidden !== box) this.pit.hidden = box;
    if (!box) { text(this.pit, on.order ? tyreName(v.spec.id, on.order - 1) : on.pit.at === ROAD ? "Pit stop" : "In the pits"); this.pit.classList.toggle("set", on.order > 0); }
  }
}
