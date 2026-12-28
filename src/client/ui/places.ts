/**
 * Where the parts of the race screen are, once somebody has moved them. Everything is kept as a distance from where the part stands by itself, in parts of the screen,
 * so whoever changes nothing keeps the usual layout, and a layout made in a small window still fits a large one. Plain numbers in and out, so tests can check it.
 * A new part of the race screen becomes movable with one line in PIECES, and a line for its corner under "Parts that can be moved" in style.css.
 */
import { clamp } from "../../sim/math.ts";

/** x, y: how far it was moved, as a share of the width and height. k: its size, 1 is normal. min: a display is gone, a button is only a faint trace that still works. */
export interface Spot { x: number; y: number; k: number; min: boolean }
export type Spots = Record<string, Spot>;
export const SMALL = 0.5, LARGE = 2, HOME: Readonly<Spot> = { x: 0, y: 0, k: 1, min: false };
export interface Piece {
  id: string; name: string; /** What belongs to it, at a desk and under thumbs. Without one, that screen doesn't have it. */ desk?: string; thumbs?: string;
  /** Its own place depends on how somebody steers, on the gas and on the side, so each of these ways keeps its own. */ way?: true;
  /** Needed to drive: `pedal` or `steer` tells a thumb what it has come down on. */ drive?: "pedal" | "steer";
  /** Can't be made to go away. */ must?: true;
}
export const PIECES: readonly Piece[] = [
  { id: "place", name: "Position and lap", desk: ".h-head", thumbs: ".h-head, .clocked .h-tr, .t-who" },
  { id: "duel", name: "Car ahead and behind", thumbs: ".h-duel" },
  { id: "tower", name: "Standings", desk: ".h-tower" },
  { id: "times", name: "Lap times", desk: ".h-tr" },
  { id: "map", name: "Map", desk: ".h-map", thumbs: ".h-map" },
  { id: "speed", name: "Speed and gear", desk: ".h-main", thumbs: ".h-main" },
  { id: "car", name: "Tyres and damage", desk: ".h-car", thumbs: ".h-car" },
  { id: "words", name: "Messages", desk: ".h-steward, .h-rear", thumbs: ".h-steward, .h-rear, .h-pit, .h-radio", must: true },
  { id: "pits", name: "Pit stop and safety car", desk: ".h-pit", must: true },
  { id: "radio", name: "Team radio", desk: ".h-radio" },
  { id: "power", name: "Special power", desk: ".h-special", thumbs: ".h-special", way: true },
  { id: "look", name: "Look back", thumbs: "[data-a=look]", way: true },
  { id: "steer", name: "Steering", thumbs: ".t-pad, .t-hint", way: true, drive: "steer" },
  { id: "left", name: "Steer left", thumbs: ".t-arrow.l", way: true, drive: "steer" },
  { id: "right", name: "Steer right", thumbs: ".t-arrow.r", way: true, drive: "steer" },
  { id: "brake", name: "Brake", thumbs: ".t-ped.b", way: true, drive: "pedal" },
  { id: "gas", name: "Gas", thumbs: ".t-ped.g", way: true, drive: "pedal" },
  { id: "gears", name: "Gears", thumbs: ".t-gears", way: true },
  { id: "stats", name: "Car stats", thumbs: "[data-a=stats]" },
  { id: "camera", name: "Camera", thumbs: "[data-a=camera]" },
  { id: "pause", name: "Pause", thumbs: "[data-a=pause]" },
  { id: "pit", name: "Pit stop", thumbs: ".t-pit" },
  { id: "rescue", name: "Back on track", thumbs: ".t-rescue", must: true },
];

/** Which screen it is: a desk, or thumbs with the phone on its side or upright. `way`: how somebody steers with thumbs, nothing at a desk. */
export const screenOf = (way: string | null, upright: boolean): string => (way === null ? "desk" : upright ? "tall" : "wide");
/** The name a part's place is kept under. */
export const keyOf = (p: Piece, screen: string, way: string | null): string => `${screen}${p.way && way !== null ? `.${way}` : ""}/${p.id}`;
export const isHome = (s: Spot): boolean => !s.x && !s.y && s.k === 1 && !s.min;
/** Older saves have none, and a save from somewhere else may hold anything. */
export function spotsFrom(x: unknown): Spots {
  const out: Spots = {}; if (typeof x !== "object" || x === null || Array.isArray(x)) return out; const num = (v: unknown, a: number, b: number, none: number): number => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : none);
  for (const [k, v] of Object.entries(x).slice(0, 300)) { if (!/^(desk|wide|tall)(\.[a-z.]{1,30})?\/[a-z]{1,20}$/.test(k) || typeof v !== "object" || v === null) continue; const s = v as Partial<Spot>, q: Spot = { x: num(s.x, -1, 1, 0), y: num(s.y, -1, 1, 0), k: num(s.k, SMALL, LARGE, 1), min: s.min === true }; if (!isHome(q)) out[k] = q; }
  return out;
}
export interface Box { left: number; top: number; right: number; bottom: number }
/** How far something has to go to be on the screen again. What is larger than the screen shows its beginning. */
export function inside(b: Box, w: number, h: number): [number, number] { const one = (a: number, z: number, size: number): number => (a < 0 || z - a > size ? -a : z > size ? size - z : 0); return [one(b.left, b.right, w), one(b.top, b.bottom, h)]; }
/** How far a point is from a box, 0 inside it. */
export const away = (b: Box, x: number, y: number): number => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
/** The box a finger means: the one it is in or closest to, and among several the one whose middle is closer. */
export function nearest(list: readonly Box[], x: number, y: number): number { let best = -1, bd = Infinity; list.forEach((b, i) => { const d = away(b, x, y) + Math.hypot(x - (b.left + b.right) / 2, y - (b.top + b.bottom) / 2) * 1e-3; if (d < bd) { bd = d; best = i; } }); return best; }
export const around = (list: readonly Box[]): Box | null => (list.length ? { left: Math.min(...list.map((b) => b.left)), top: Math.min(...list.map((b) => b.top)), right: Math.max(...list.map((b) => b.right)), bottom: Math.max(...list.map((b) => b.bottom)) } : null);
