/** Arranging the race screen: the real display of a made-up race, with a frame round each part to drag it, and a panel for its size. What it does is kept at once, see ui/places.ts. */
import { DT } from "../../sim/vehicle.ts";
import { getLine, getTrack } from "../../sim/catalog.ts";
import { clamp } from "../../sim/math.ts";
import { Race } from "../../sim/race.ts";
import { sideways, touchy, win } from "../device.ts";
import { aiLook } from "../gfx/looks.ts";
import type { Session } from "../session.ts";
import { persist, save } from "../store.ts";
import { clear, el, text } from "../ui/dom.ts";
import { Hud } from "../ui/hud.ts";
import { ask, button, layer, slider } from "../ui/kit.ts";
import { around, type Box, HOME, inside, isHome, LARGE, PIECES, type Piece, SMALL, type Spot } from "../ui/places.ts";
import { confirm } from "./settings.ts";

/** As much of a race as the display reads: a full field, a few seconds after the start. Nobody drives in it. */
function pretend(): Session {
  const track = getTrack("fernhallow-park"), entrants = Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, name: i === 4 ? save.driver.name || "You" : ["Halloway", "Brackett", "Pettigrove", "Dunlevy", "Varnholt", "Kettleby", "Oakenfeld"][i % 7]!, num: i + 1, look: i, ai: { skill: 0.5, nerve: 0.5, steady: 0.7 } }));
  const race = new Race(track, { car: "gt", laps: 9, seed: 3, mode: "race", duration: 0, damage: 1, wet: false, rolling: false, steward: false, stops: 0 }, entrants, getLine(track, "gt", false, "race")); race.start(); for (let i = 0; i < 14 / DT; i++) { race.step(); race.events.length = 0; }
  const s = { race, time: 0, plans: new Map(), o: { looks: entrants.map((_, i) => aiLook(i + 3, i + 1)), real: false }, players: [{ car: 4, auto: null, slot: { device: "keys", order: 0 } }] }; return s as unknown as Session;
}
const STEP = 8;
/** `thumbs`: the screen with the buttons for fingers on it, otherwise the one for a desk. */
export function arrange(thumbs: boolean): Promise<void> {
  const racing = !!document.querySelector(".hud"); if (touchy) sideways(true);
  return ask<void>((done) => {
    const hud = new Hud(pretend(), 4, 0, 1), grips = el("div"), name = el("b"), note = el("p", { class: "dim" }), sizeAt = el("div"), S = save.settings; hud.touch(thumbs); hud.update(1); hud.update(1); hud.sample();
    let at: Piece | null = null, shown: { p: Piece; b: HTMLElement; box: Box }[] = [], /** The arrow keys move the part instead of the choice. */ held = false, drag: { id: number; x: number; y: number; box: Box; s: Spot; size: boolean } | null = null;
    const spot = (p: Piece): Spot => S.spots[hud.keyFor(p)] ?? HOME, put = (p: Piece, s: Spot): void => { const k = hud.keyFor(p); if (isHome(s)) delete S.spots[k]; else S.spots[k] = s; hud.arrange(); persist(); };
    const boxOf = (p: Piece): Box | null => around(hud.partsOf(p).filter((e) => !e.matches(".t-who") && getComputedStyle(e).display !== "none").map((e): Box => (e.matches(".t-pad") ? hud.thumbs!.railBox() : e.getBoundingClientRect())).filter((r) => r.right - r.left > 1 && r.bottom - r.top > 1));
    const min = button("Minimise", () => { if (at) { put(at, { ...spot(at), min: !spot(at).min }); paint(); } }), back = button("Put back", () => { if (at) { put(at, HOME); choose(at); } });
    const panel = el("div", { class: "a-panel" }, el("div", { class: "a-name" }, el("button", { type: "button", "aria-label": "Part before", onclick: () => turn(-1) }, "‹"), name, el("button", { type: "button", "aria-label": "Next part", onclick: () => turn(1) }, "›")), sizeAt, el("div", { class: "row-nav" }, min, back), note, el("div", { class: "row-nav" }, button("Reset all", async () => { if (!(await confirm("Put everything back?", "Reset all", "Keep mine", "This screen gets its usual layout again."))) return; for (const { p } of shown) delete S.spots[hud.keyFor(p)]; hud.arrange(); persist(); choose(at); }), button("Done", () => fin(), { class: "btn main back" })));
    const frame = (g: { b: HTMLElement; box: Box }, r: Box): void => { g.box = r; Object.assign(g.b.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` }); };
    /** Frames where the parts are now, and the panel out of the way of the one that is chosen. */
    function paint(): void {
      for (const g of shown) { const r = boxOf(g.p); if (r) frame(g, r); g.b.classList.toggle("on", g.p === at); g.b.classList.toggle("held", g.p === at && held); } if (!at) return;
      const s = spot(at), touch = hud.partsOf(at).some((e) => hud.thumbs?.root.contains(e)); text(name, at.name); min.hidden = !!at.must; text(min.firstElementChild as HTMLElement, s.min ? "Show" : "Minimise"); (back as HTMLButtonElement).disabled = isHome(s);
      text(note, s.min && !at.must ? (touch ? "Barely visible in a race. It still works." : "Hidden in a race.") : held ? "The arrows move it. Press again to let go." : thumbs ? "Drag a part, or pull its yellow corner." : "Drag a part, or pull its yellow corner. Enter lets the arrow keys move it.");
      const b = shown.find((g) => g.p === at)?.box; if (!b || drag) return; const h = panel.offsetHeight, w = panel.offsetWidth, hits = (y: number): number => Math.max(0, Math.min(b.right, win.w / 2 + w / 2) - Math.max(b.left, win.w / 2 - w / 2)) * Math.max(0, Math.min(b.bottom, y + h / 2) - Math.max(b.top, y - h / 2)), way = ([["", 0.5], ["up", 0.27], ["down", 0.73]] as const).map(([c, y]) => ({ c, y: hits(y * win.h) })).reduce((a, q) => (q.y < a.y ? q : a)); panel.className = `a-panel ${way.c}`;
    }
    function resize(k: number): void { if (!at) return; const s = { ...spot(at), k: clamp(Math.round(k * 20) / 20, SMALL, LARGE) }; put(at, s); const b = boxOf(at); if (b) { const [x, y] = inside(b, win.w, win.h); if (x || y) put(at, { ...s, x: s.x + x / win.w, y: s.y + y / win.h }); } }
    function choose(p: Piece | null, focus = false): void { if (p !== at) held = false; at = p; clear(sizeAt); if (p) sizeAt.append(slider("Size", spot(p).k, SMALL, LARGE, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => { resize(v); paint(); })); paint(); if (focus) shown.find((g) => g.p === p)?.b.focus({ preventScroll: true }); }
    function turn(d: number): void { const i = shown.findIndex((g) => g.p === at); choose(shown[(i + d + shown.length) % shown.length]!.p); }
    /** No further than the edge of the screen, and back at its own place it stays there. */
    function shift(p: Piece, s: Spot, box: Box, dx: number, dy: number, snap: boolean): void { const x = clamp(dx, Math.min(0, -box.left), Math.max(0, win.w - box.right)), y = clamp(dy, Math.min(0, -box.top), Math.max(0, win.h - box.bottom)), to = { ...s, x: s.x + x / win.w, y: s.y + y / win.h }; if (snap && Math.hypot(to.x * win.w, to.y * win.h) < STEP) to.x = to.y = 0; put(p, to); }
    function build(): void {
      clear(grips); shown = []; for (const p of PIECES) {
        const box = boxOf(p); if (!box) continue; const b = el("button", { type: "button", class: "a-grip", "aria-label": p.name }, el("i")), g = { p, b, box }; shown.push(g); grips.append(b); frame(g, box);
        b.addEventListener("focus", () => { if (at !== p) choose(p); }); b.addEventListener("click", (e) => { /* From a key or a controller, not from a pointer. */ if (e.detail === 0) { held = !held; paint(); } });
        b.addEventListener("pointerdown", (e) => { if (drag || e.button) return; e.preventDefault(); choose(p); held = false; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, box: g.box, s: { ...spot(p) }, size: (e.target as Element).tagName === "I" }; b.setPointerCapture(e.pointerId); });
        b.addEventListener("pointermove", (e) => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y, q = drag.box; if (Math.hypot(dx, dy) > 3) panel.classList.add("off"); if (drag.size) { const w = q.right - q.left, h = q.bottom - q.top; resize(drag.s.k * (1 + (dx * w + dy * h) / (w * w + h * h))); } else shift(p, drag.s, q, dx, dy, true); paint(); });
        const up = (e: PointerEvent): void => { if (drag?.id !== e.pointerId) return; drag = null; panel.classList.remove("off"); choose(p); }; b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
      }
    }
    /** The phone was turned: another layout, and other places. */
    const again = (): void => { drag = null; hud.arrange(); build(); choose(shown.find((g) => g.p === at)?.p ?? shown[0]!.p); };
    const fin = (): void => { removeEventListener("resize", again); hud.dispose(); persist(); if (touchy && !racing) sideways(false); done(); }, l = layer("arrange", hud.root, grips, panel); addEventListener("resize", again); l.back = () => { if (held) { held = false; paint(); } else fin(); };
    l.nav = (n) => { const d = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as Record<string, [number, number]>)[n]; if (held && at && d) { const g = shown.find((x) => x.p === at)!; shift(at, spot(at), g.box, d[0] * STEP, d[1] * STEP, false); paint(); return true; } if (n === "prev" || n === "next") { turn(n === "next" ? 1 : -1); return true; } return false; };
    build(); choose((shown.find((g) => g.p.id === (thumbs ? "brake" : "map")) ?? shown[0]!).p, true); requestAnimationFrame(again); return l;
  });
}
