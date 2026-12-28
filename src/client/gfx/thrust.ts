/**
 * What a boost and a slipstream look like. Three things, each drawn in one call:
 *  Jets    what leaves a car while its special power works: flames, light, vapour. Every series has its own, on every car.
 *  Rush    streaks of air that fly past the camera while your own power works.
 *  Wake    the tunnel of air behind the car ahead. It is as wide and as long as the tow that the physics gives, so you can see where to go.
 * Nothing in here changes how fast a car is.
 */
import * as THREE from "three";
import type { SpecialKind } from "../../sim/cars.ts";
import { clamp01, loopDiff, rng } from "../../sim/math.ts";
import { ROAD } from "../../sim/pit.ts";
import type { Race } from "../../sim/race.ts";
import type { Special } from "../../sim/special.ts";
import { at, type Track } from "../../sim/track.ts";
import type { CarModel } from "./carfile.ts";
import type { Pose } from "./fleet.ts";

type RGB = readonly [number, number, number];
/** How a power feels to whoever has pressed the button. */
export interface Feel {
  /** On the display. */ css: string; /** As light. */ rgb: RGB;
  /** Degrees the lens opens, and once more for the first moment. */ fov: number; punch: number;
  /** The share by which the car runs away from the camera behind it. */ away: number; /** How far the camera is pressed down with the car, m. */ sink: number; shake: number;
  /** How much air flies past. */ air: number;
}
const NONE: Feel = { css: "#fcf551", rgb: [1, 1, 1], fov: 0, punch: 0, away: 0, sink: 0, shake: 0, air: 0 };
export const FEEL: Record<SpecialKind, Feel> = {
  none: NONE,
  slingshot: { css: "#ffa23a", rgb: [1, 0.42, 0.08], fov: 8, punch: 7, away: 0.16, sink: 0, shake: 1.3, air: 1 },
  push: { css: "#6fb4ff", rgb: [0.16, 0.42, 1], fov: 8, punch: 8, away: 0.15, sink: 0, shake: 1, air: 0.9 },
  redline: { css: "#ff6a4d", rgb: [1, 0.2, 0.05], fov: 7, punch: 5, away: 0.13, sink: 0, shake: 1.7, air: 0.85 },
  drs: { css: "#ffffff", rgb: [0.75, 0.88, 1], fov: 9, punch: 3, away: 0.12, sink: 0, shake: 0.3, air: 1 },
  override: { css: "#b9a8ff", rgb: [0.42, 0.2, 1], fov: 8, punch: 6, away: 0.14, sink: 0, shake: 0.6, air: 0.9 },
  surge: { css: "#75e8f1", rgb: [0.1, 0.85, 1], fov: 8, punch: 7, away: 0.15, sink: 0, shake: 0.4, air: 0.9 },
  hybrid: { css: "#6ff0a0", rgb: [0.12, 1, 0.38], fov: 8, punch: 6, away: 0.14, sink: 0, shake: 0.5, air: 0.9 },
  /* This one gives grip and not speed: the car is sucked down, and the picture gets tighter instead of wider. */
  vortex: { css: "#ff8fd4", rgb: [1, 0.16, 0.62], fov: -5, punch: -3, away: -0.07, sink: 0.16, shake: 1.2, air: 0.25 },
};
/** Adds light. The alpha takes away from the mask that says what the streaks of the picture may smear: these move with the cars, and on a blurred road nothing would be left of them. */
const LIGHT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
const QUAD = new THREE.PlaneGeometry(1, 1);

/** What a jet is made of. */
export const FLAME = 0, RIBBON = 1, VAPOUR = 2, SWIRL = 3, POOL = 4;
/** Pieces along one jet, and jets for one car at most. */
const PIECES = 12, EACH = 6;
const V = new THREE.Vector3(), D = new THREE.Vector3(), R = new THREE.Vector3(), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };

export class Jets {
  readonly mesh: THREE.Mesh; private readonly on: Float32Array; private readonly since: Float32Array; private n = 0; private readonly most: number;
  private readonly a: THREE.InstancedBufferAttribute[]; private readonly U = { uT: { value: 0 } }; private readonly g = new THREE.InstancedBufferGeometry();
  constructor(cars: number) {
    this.on = new Float32Array(cars); this.since = new Float32Array(cars).fill(9); this.most = cars * EACH; const g = this.g, pos: number[] = [], t: number[] = [], idx: number[] = [];
    for (let i = 0; i < PIECES; i++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { pos.push(x, y, 0); t.push(i / PIECES); } const k = i * 4; idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aT", new THREE.Float32BufferAttribute(t, 1)); g.setIndex(idx); g.instanceCount = 0;
    this.a = ["iP", "iD", "iR", "iC"].map((k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(this.most * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); return q; });
    // iP where it starts and how strong | iD which way and how long | iR to the right of that, and what kind | iC colour and size
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...LIGHT, side: THREE.DoubleSide, uniforms: this.U, vertexShader: /* glsl */ `attribute float aT; attribute vec4 iP,iD,iR,iC; uniform float uT; varying vec2 vU; varying vec3 vC;
float h(float x){ return fract(sin(x*127.1)*43758.5); }
void main(){
  float kind=iR.w, id=h(iP.w*.0+iC.w*7.+float(gl_InstanceID)*.37), k=iP.w; vU=position.xy; vC=vec3(0.); gl_Position=vec4(2.,2.,2.,1.); if(k<.004) return;
  if(kind>3.5){ /* light on the road */ if(aT>0.) return; vec3 w=iP.xyz+iD.xyz*position.y*iD.w+iR.xyz*position.x*iC.w; vC=iC.rgb*k*(.85+.15*sin(uT*61.+id*9.)); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); return; }
  float t=fract(aT+uT*(kind<.5?3.1:kind>2.5?-1.7:1.3)+id), flick=.72+.5*h(floor(uT*38.)+aT*17.+id*31.), len=iD.w, size=iC.w, a;
  vec3 w=iP.xyz+iD.xyz*t*len, c=iC.rgb, turn=vec3(0.);
  if(kind<.5){ a=pow(1.-t,1.3)*smoothstep(0.,.07,t)*flick; size*=(.55+1.15*t)*(1.15-.55*t)*(.8+.4*flick); c=mix(c,vec3(1.,.9,.75)*(max(c.r,max(c.g,c.b))),.75*pow(1.-t,5.)); w+=iR.xyz*(h(floor(uT*30.)+aT*5.)-.5)*.05*t; }
  else if(kind<1.5){ a=pow(1.-t,.9)*smoothstep(0.,.05,t)*(.65+.35*step(.45,fract(t*3.-uT*7.+id))); size*=1.-.5*t; }
  else if(kind<2.5){ a=pow(1.-t,1.2)*smoothstep(0.,.05,t)*(.8+.2*flick); size*=.35+1.9*t; w.y+=.12*t; }
  else { a=(1.-t)*smoothstep(0.,.1,t); float r=.10+.42*t, q=t*8.+uT*26.+aT*6.283*3.; vec3 up=cross(iR.xyz,iD.xyz); w+=(iR.xyz*cos(q)+up*sin(q))*r; turn=(up*cos(q)-iR.xyz*sin(q))*r*.5; size*=.4+.4*t; }
  /* Each piece reaches into the next one, also where it comes close to the camera. */ vec3 half_=kind>2.5?iD.xyz*.05+turn:iD.xyz*len/${PIECES}.*.8; vec4 p=viewMatrix*vec4(w-half_,1.), q=viewMatrix*vec4(w+half_,1.); if(p.z>-.4||q.z>-.4) return; vec2 d=q.xy/q.z-p.xy/p.z; float l=length(d); d=l>1e-5?-d/l:vec2(0.,1.);
  /* Seen from straight behind all of them lie on top of each other, and a flame would be a lamp. */ float end=abs(dot(normalize(p.xyz),(viewMatrix*vec4(iD.xyz,0.)).xyz)); a*=smoothstep(.5,2.2,-q.z)*(kind<.5?mix(1.,.3,smoothstep(.8,1.,end)):1.);
  vec4 m=mix(p,q,position.y*.5+.5); m.xy+=(d*position.y+vec2(-d.y,d.x)*position.x)*size; vC=c*a*k; gl_Position=projectionMatrix*m; }`,
      fragmentShader: "varying vec2 vU; varying vec3 vC; void main(){ float r=length(vU); if(r>1.) discard; vec3 c=vC*pow(1.-r,1.7); gl_FragColor=vec4(c,min(1.,max(c.r,max(c.g,c.b))*1.5)); }" }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  /** How hard the power of a car works just now, 0 to 1. */ power(i: number): number { return this.on[i] ?? 0; }
  /** Call for every car, then flush. x, y, z are measured like those in carfile.ts: from the ground under the middle of the car. */
  car(i: number, x: Special, o: Pose, S: CarModel, throttle: number, show: boolean, dt: number): void {
    const was = this.on[i]!, want = x.active ? 1 : 0; if (want && was < 0.02) this.since[i] = 0; else this.since[i]! += dt; const now = (this.on[i] = Math.abs(want - was) < 0.01 ? want : was + (want - was) * (1 - Math.exp(-dt * (want ? 14 : 7)))); if (now < 0.01 || !show || x.kind === "none") return;
    // The first moment is the strongest.
    const F = FEEL[x.kind], pop = Math.exp(-this.since[i]! * 4), gas = 0.3 + 0.7 * throttle, k = now * (1 + 0.9 * pop), s = S.spec, c = F.rgb, tail = s.boxZ + s.hz;
    const jet = (kind: number, px: number, py: number, pz: number, side: number, up: number, len: number, size: number, bright: number, rgb: RGB = c): void => {
      if (this.n >= this.most) return; const [A, B, C, E] = this.a as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute], q = this.n++;
      V.set(px, py - s.cg, pz).applyQuaternion(o.q).add(o.p); D.set(side, up, 1).normalize().applyQuaternion(o.q); R.set(1, 0, 0).applyQuaternion(o.q); A.setXYZW(q, V.x, V.y, V.z, k); B.setXYZW(q, D.x, D.y, D.z, len); C.setXYZW(q, R.x, R.y, R.z, kind); E.setXYZW(q, rgb[0] * bright, rgb[1] * bright, rgb[2] * bright, size);
    }, pool = (z: number, long: number, wide: number, bright: number): void => { jet(POOL, 0, s.cg + o.floor.h + o.floor.z * z + 0.05, z, 0, -o.floor.z, long, wide, bright); }, lights = (long: number, bright: number): void => { for (const l of S.lamps.slice(0, 2)) jet(RIBBON, l.x, l.y, l.z, 0, 0, long * (1 + pop), 0.09, bright); }, both = (f: (e: number) => void): void => { f(-1); f(1); };
    switch (x.kind) {
      case "slingshot": for (const e of S.exhaust) jet(FLAME, e.x * 1.03, e.y, e.z, Math.sign(e.x) * 0.42, 0.1, (2 + 1.6 * pop) * gas, 0.2, 9 * gas); lights(2.2, 3.5); pool(tail - 0.8, 3.2, 2.7, 1.5 * gas); break;
      case "push": for (const e of S.exhaust) jet(FLAME, e.x, e.y, e.z, 0, 0.04, (1.5 + 1.6 * pop) * gas, 0.13, 6 * gas); lights(2.2, 3.5); pool(tail + 0.7, 2.9, 1.7, 1.5 * gas); break;
      case "redline": { /* The hotter, the longer and the whiter. */ const heat = clamp01(x.charge), rgb: RGB = [1, 0.2 + 0.5 * heat, 0.05 + 0.4 * heat * heat]; for (const e of S.exhaust) jet(FLAME, e.x * (Math.abs(e.x) > 0.8 ? 1.03 : 1), e.y, e.z, Math.abs(e.x) > 0.8 ? Math.sign(e.x) * 0.42 : 0, 0.08, (1.1 + 1.6 * heat + pop) * gas, 0.09 + 0.05 * heat, (4 + 3 * heat) * gas, rgb); pool(tail - 0.4, 3, 2.4, (0.7 + 1.1 * heat) * gas); break; }
      case "drs": both((e) => { jet(VAPOUR, e * (s.hx * 0.56), 0.9, tail - 0.25, 0, 0, 8, 0.1, 0.75); jet(VAPOUR, e * s.hx * 0.95, 0.42, tail - 0.5, 0, 0, 6, 0.09, 0.45); }); break;
      case "override": for (const l of S.lamps.slice(0, 1)) both((e) => { jet(RIBBON, l.x + e * 0.1, l.y, l.z, 0, 0, 3 + 2 * pop, 0.1, 5); }); for (const e of S.exhaust) jet(FLAME, e.x, e.y, e.z, 0, 0.05, 1.2 * gas, 0.14, 5 * gas); pool(tail + 0.6, 3, 1.5, 1.4); break;
      case "surge": both((e) => { jet(RIBBON, e * s.tr, 0.16, s.b + 0.25, 0, 0, 4.5 + 3 * pop, 0.13, 4.5); jet(RIBBON, e * s.tf, 0.14, -s.a + 0.25, 0, 0, 1.6, 0.09, 3); }); pool(0.4, 3.8, 1.9, 1.6); break;
      case "hybrid": both((e) => { jet(RIBBON, e * s.tf, 0.18, -s.a + 0.3, 0, 0, 2 + pop, 0.12, 4); }); lights(3.6, 5); pool(tail + 0.4, 2.8, 1.7, 1.4); break;
      case "vortex": for (const e of S.exhaust) jet(SWIRL, e.x, e.y, e.z, 0, 0.1, 1.5, 0.075, 7); both((e) => { jet(SWIRL, e * s.hx * 0.92, 0.1, 0.4, e * 0.25, 0, 1.6, 0.06, 4); }); pool(0, 3.4, 1.9, 1.7); break;
    }
  }
  flush(time: number): void { this.U.uT.value = time % 600; this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) for (const q of this.a) { q.clearUpdateRanges(); q.addUpdateRange(0, this.n * 4); q.needsUpdate = true; } this.n = 0; }
  clear(): void { this.on.fill(0); this.n = 0; this.mesh.visible = false; }
  dispose(): void { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** A thin strip between two places, turned towards the camera. Left out when one of its ends lies behind it. */
const STRIP = /* glsl */ `vec4 strip(vec3 a, vec3 b, float wide){ vec4 p=viewMatrix*vec4(a,1.), q=viewMatrix*vec4(b,1.); if(p.z>-.4||q.z>-.4) return vec4(2.,2.,2.,1.); vec2 d=q.xy/q.z-p.xy/p.z; float l=length(d); d=l>1e-5?d/l:vec2(1.,0.); vec4 m=mix(p,q,position.x+.5); /* never thinner than a dot, or it flickers */ m.xy+=vec2(-d.y,d.x)*position.y*max(wide,-m.z*.0022); return projectionMatrix*m; }`;
const STRIP_FRAG = "varying vec2 vU; varying vec4 vC; void main(){ float e=1.-abs(vU.y*2.-1.); float a=vC.a*e*smoothstep(0.,.35,vU.x)*smoothstep(1.,.6,vU.x); gl_FragColor=vec4(vC.rgb*a,min(1.,a*2.)); }";
const strips = (n: number, uniforms: Record<string, THREE.IUniform>, vertexShader: string, seed: number): THREE.Mesh => {
  const g = new THREE.InstancedBufferGeometry(), r = rng(seed); g.index = QUAD.index; g.setAttribute("position", QUAD.attributes.position!); g.setAttribute("uv", QUAD.attributes.uv!); g.setAttribute("iA", new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...LIGHT, side: THREE.DoubleSide, uniforms, vertexShader: `attribute vec4 iA; varying vec2 vU; varying vec4 vC; ${STRIP}\n${vertexShader}`, fragmentShader: STRIP_FRAG })); m.frustumCulled = false; m.renderOrder = 7; m.visible = false; return m;
};

export class Rush {
  readonly mesh: THREE.Mesh; private readonly U = { uE: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uK: { value: 0 }, uC: { value: new THREE.Vector3() } };
  constructor(detail: number) {
    this.mesh = strips(Math.round(170 + 190 * Math.min(1, detail)), this.U, /* glsl */ `uniform vec3 uE,uV,uC; uniform float uK;
void main(){ vU=uv; const vec3 B=vec3(56.,9.,56.); vec3 q=iA.xyz*B, e=uE+vec3(0.,2.6,0.), p=mod(q-e,B)-B*.5+e, r=p-uE; float v=length(uV); vec3 d=uV/max(v,.1); float side=length(r-d*dot(r,d)), far=length(r);
  /* The air stands still, the camera flies. What is right in the way of it stays clear. */ vC=vec4(uC,uK*step(iA.w,uK*.9+.1)*smoothstep(1.3,3.2,side)*smoothstep(28.,16.,far)); gl_Position=vC.a<.004?vec4(2.,2.,2.,1.):strip(p,p+d*v*.06*(.6+.8*iA.w),.016+.018*iA.y); }`, 11);
  }
  /** Call for each camera, before it takes its picture. */
  set(eye: THREE.Vector3, vel: THREE.Vector3, k: number, c: RGB, day: number): void { const U = this.U; this.mesh.visible = k > 0.02 && vel.lengthSq() > 100; if (!this.mesh.visible) return; U.uE.value.copy(eye); U.uV.value.copy(vel); U.uK.value = Math.min(1, k); /* mostly white: it is air, with a little of the light behind the car in it */ const b = 0.7 + 1.3 * day; U.uC.value.set(0.62 + 0.38 * c[0], 0.62 + 0.38 * c[1], 0.62 + 0.38 * c[2]).multiplyScalar(b); }
}

/** How far a wake reaches, and how far to the side it is worth showing one, m. The physics asks the same in wakes() in sim/collide.ts. */
export const REACH = 60, BESIDE = 7;
/** Whose wake a car should see: the nearest one ahead that drives on the road. -1 for nobody. */
export function wakeOf(r: Pick<Race, "cars" | "st" | "track">, i: number): number {
  const c = r.cars[i]!; let best = -1, near = REACH; if (c.speed < 25 || r.st[i]!.pit.at !== ROAD) return -1;
  for (let j = 0; j < r.cars.length; j++) { const o = r.cars[j]!; if (j === i || r.st[j]!.out || r.st[j]!.pit.at !== ROAD || o.speed < 20) continue; const g = loopDiff(o.loc.s, c.loc.s, r.track.length); if (g > 3 && g < near && Math.abs(o.loc.d - c.loc.d) < BESIDE) { near = g; best = j; } }
  return best;
}
const POINTS = 14, LONG = 56;
export class Wake {
  readonly mesh: THREE.Mesh; private readonly U = { uP: { value: Array.from({ length: POINTS }, () => new THREE.Vector3()) }, uT: { value: 0 }, uK: { value: 0 }, uIn: { value: 0 }, uC: { value: new THREE.Vector3() } }; private readonly k = [0, 0]; private readonly who = [-1, -1]; private readonly inside = [0, 0];
  constructor(detail: number) {
    this.mesh = strips(Math.round(130 + 170 * Math.min(1, detail)), this.U, /* glsl */ `uniform vec3 uP[${POINTS}],uC; uniform float uT,uK,uIn;
vec3 place(float s, float a){ float f=clamp(s/${LONG}.,0.,.999)*${POINTS - 1}.; int i=int(f); vec3 c=mix(uP[i],uP[i+1],f-float(i)), d=normalize(uP[i+1]-uP[i]), r=normalize(cross(d,vec3(0.,1.,0.))); /* as wide as the tow */ float w=1.15+s*.026, q=a+s*.05*sign(cos(a)); return c+r*cos(q)*w*(.85+.3*iA.z)+vec3(0.,.12+max(0.,sin(q))*(1.05+s*.012)*(.75+.5*iA.z),0.); }
void main(){ vU=uv; float u=fract(iA.x+uT*(.34+.22*iA.w)), s=u*${LONG}., a=-.12+iA.y*3.38, len=1.6+2.6*iA.w+1.8*uIn; vec3 p=place(s,a), q=place(s+len,a+.06); float z=-(viewMatrix*vec4(p,1.)).z;
  bool wide=iA.w>.7; /* Threads, and between them broad soft bands. */ vC=vec4(uC,uK*(wide?.16+.12*uIn:1.)*smoothstep(0.,.05,u)*pow(1.-u,.7)*smoothstep(1.6,5.,z)); gl_Position=vC.a<.004?vec4(2.,2.,2.,1.):strip(q,p,wide?.16+s*.004:.014+.02*uIn+s*.0004); }`, 23);
  }
  /** Call for each camera, before it takes its picture. `tow` is what the physics gives, 0 to 1. */
  set(view: number, r: Race, i: number, tow: number, time: number, day: number, soft: number, dt: number): void {
    const j = i < 0 ? -1 : wakeOf(r, i), same = j === this.who[view], U = this.U, want = same && j >= 0 ? 0.5 + 0.5 * clamp01(tow * 1.5) : 0; /* It fades out behind one car before it comes up behind another. */ this.k[view]! += (want - this.k[view]!) * Math.min(1, dt * (want ? 4 : 9)); if (!same && this.k[view]! < 0.03) this.who[view] = j;
    this.inside[view]! += (tow - this.inside[view]!) * Math.min(1, dt * 5); const lead = this.who[view]!, k = this.k[view]!; this.mesh.visible = lead >= 0 && k > 0.02; if (!this.mesh.visible) return;
    const c = r.cars[lead]!, t: Track = r.track, n = this.inside[view]!, b = (0.75 + 0.9 * day) * (0.75 + 0.9 * n) * soft; for (let q = 0; q < POINTS; q++) { const s = c.loc.s - c.spec.boxZ - c.spec.hz - (q * LONG) / (POINTS - 1); at(t, ((s % t.length) + t.length) % t.length, c.loc.d, P); U.uP.value[q]!.set(P.x, P.y, P.z); }
    U.uT.value = time % 600; U.uK.value = k; U.uIn.value = n; /* cool from outside, bright once you are in it */ U.uC.value.set(0.42 + 0.4 * n, 0.85 + 0.1 * n, 1).multiplyScalar(b);
  }
  clear(): void { this.k.fill(0); this.who.fill(-1); this.mesh.visible = false; }
}

/** All of it together, for a session. */
export class Thrust {
  readonly group = new THREE.Group(); readonly jets: Jets; readonly rush: Rush; readonly wake: Wake;
  constructor(cars: number, detail: number) { this.jets = new Jets(Math.max(1, cars)); this.rush = new Rush(detail); this.wake = new Wake(detail); this.group.add(this.jets.mesh, this.rush.mesh, this.wake.mesh); }
  /** For replays and photographs, which don't know who had the power on. */
  clear(): void { this.jets.clear(); this.wake.clear(); this.rush.mesh.visible = false; }
  dispose(): void { this.jets.dispose(); for (const m of [this.rush.mesh, this.wake.mesh]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
