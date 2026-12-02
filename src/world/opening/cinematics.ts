import * as THREE from 'three'

/**
 * Data-driven cinematics (schema: design/cinematics/CONTRACT.md).
 * `design/cinematics/flight_in.json` / `flight_out.json` (Astra, exported from Blender) win over the built-in
 * placeholders in `./placeholder_flight_*.json`. All camera moves, the flight path and the events (sfx, captions, ramp, shake...)
 * come from that data; this file only samples it.
 */
import placeholderIn from './placeholder_flight_in.json'
import placeholderOut from './placeholder_flight_out.json'

export type Vec3 = [number, number, number]
export type AnchorRef = Vec3 | string | { anchor: string; add?: Vec3 }

export interface CineKey {
  t: number
  shuttle: { pos: Vec3; quat: [number, number, number, number] }
  camera: {
    /** 'ship' (default): offset/look are shuttle-local. 'world': opening-space. */
    space?: 'ship' | 'world'
    offset: AnchorRef
    look: AnchorRef
    fov: number
  }
}

export type CineEvent =
  | { t: number; type: 'sfx'; name: string }
  | { t: number; type: 'caption'; speaker: string; en: string; zh: string; kind?: 'comms' | 'voice'; hold?: number }
  | { t: number; type: 'ramp'; value: 'open' | 'close' }
  | { t: number; type: 'gear'; value: 'up' | 'down' }
  | { t: number; type: 'wings'; value: 'deploy' | 'fold' }
  | { t: number; type: 'shake'; amp: number; dur: number }
  | { t: number; type: 'pilot'; clip: string }
  | { t: number; type: 'light'; cabin: number }

export interface Cinematic {
  version: number
  name: string
  duration: number
  keyframes: CineKey[]
  events: CineEvent[]
}

export type CineName = 'flight_in' | 'flight_out'

const authored = import.meta.glob('../../../design/cinematics/*.json', { eager: true, import: 'default' }) as Record<string, unknown>

function isCinematic(v: unknown): v is Cinematic {
  const c = v as Cinematic | undefined
  return !!c && Array.isArray(c.keyframes) && c.keyframes.length >= 2 && Array.isArray(c.events) && typeof c.duration === 'number'
}

export function loadCinematic(name: CineName): Cinematic {
  for (const [path, v] of Object.entries(authored)) {
    if (path.endsWith(`/${name}.json`) && isCinematic(v)) return v
  }
  const ph = (name === 'flight_in' ? placeholderIn : placeholderOut) as unknown as Cinematic
  return ph
}

export type AnchorResolver = (name: string) => THREE.Vector3 | null

const _a = new THREE.Vector3()

/**
 * Non-uniform Catmull-Rom (finite-difference tangents) on a scalar series. `lo`/`hi` bound the neighbour keys used for the
 * tangents (camera tracks pass the run of keys in the same camera space, so a ship↔world switch never bends the curve).
 */
function hermite(ts: number[], vs: number[], i: number, u: number, lo = 0, hi = ts.length - 1): number {
  const p1 = vs[i], p2 = vs[i + 1]
  const i0 = Math.max(lo, i - 1), i3 = Math.min(hi, i + 2)
  const dt = ts[i + 1] - ts[i]
  const m1 = ((p2 - vs[i0]) / (ts[i + 1] - ts[i0] || 1)) * dt
  const m2 = ((vs[i3] - p1) / (ts[i3] - ts[i] || 1)) * dt
  const u2 = u * u, u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2
}

export interface CineSample {
  shipPos: THREE.Vector3
  shipQuat: THREE.Quaternion
  camPos: THREE.Vector3 // shuttle-local or world depending on `space`
  camLook: THREE.Vector3
  space: 'ship' | 'world'
  fov: number
}

export class CineSampler {
  private ts: number[]
  private resolved: { off: THREE.Vector3; look: THREE.Vector3 }[] = []
  constructor(readonly cine: Cinematic, resolve: AnchorResolver) {
    const ks = [...cine.keyframes].sort((a, b) => a.t - b.t)
    this.keys = ks
    this.ts = ks.map((k) => k.t)
    const res = (r: AnchorRef): THREE.Vector3 => {
      if (Array.isArray(r)) return new THREE.Vector3(r[0], r[1], r[2])
      const name = typeof r === 'string' ? r : r.anchor
      const add = typeof r === 'string' ? null : r.add
      const base = resolve(name) ?? new THREE.Vector3()
      const out = base.clone()
      if (add) out.add(_a.set(add[0], add[1], add[2]))
      return out
    }
    this.resolved = ks.map((k) => ({ off: res(k.camera.offset), look: res(k.camera.look) }))
    const cols = (f: (i: number) => number) => ks.map((_, i) => f(i))
    this.cols = {
      px: cols((i) => ks[i].shuttle.pos[0]), py: cols((i) => ks[i].shuttle.pos[1]), pz: cols((i) => ks[i].shuttle.pos[2]),
      ox: cols((i) => this.resolved[i].off.x), oy: cols((i) => this.resolved[i].off.y), oz: cols((i) => this.resolved[i].off.z),
      lx: cols((i) => this.resolved[i].look.x), ly: cols((i) => this.resolved[i].look.y), lz: cols((i) => this.resolved[i].look.z),
      fov: cols((i) => ks[i].camera.fov),
    }
    // Shuttle rotation: keep every key on the same hemisphere as the previous one, then interpolate the four
    // components with the same non-uniform Catmull-Rom as the position and renormalise. Unlike piecewise slerp,
    // the turn rate is continuous across keys, so a hover-turn eases in and out instead of starting with a jolt.
    const qs: number[][] = []
    for (const k of ks) {
      const q = [...k.shuttle.quat]
      const p = qs[qs.length - 1]
      if (p && p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0) for (let j = 0; j < 4; j++) q[j] = -q[j]
      qs.push(q)
    }
    this.qcols = [0, 1, 2, 3].map((j) => qs.map((q) => q[j]))
    // first / last key index of the camera-space run each key belongs to
    const sp = ks.map((k) => k.camera.space ?? 'ship')
    this.runLo = sp.map((_, i) => { let j = i; while (j > 0 && sp[j - 1] === sp[i]) j--; return j })
    this.runHi = sp.map((_, i) => { let j = i; while (j < sp.length - 1 && sp[j + 1] === sp[i]) j++; return j })
  }
  private runLo: number[]
  private runHi: number[]
  private qcols: number[][]
  readonly keys: CineKey[]
  private cols: Record<string, number[]>

  sample(t: number, out: CineSample): CineSample {
    const ks = this.keys
    const last = ks.length - 1
    const tt = Math.min(Math.max(t, ks[0].t), ks[last].t)
    let i = 0
    while (i < last - 1 && ks[i + 1].t <= tt) i++
    const span = ks[i + 1].t - ks[i].t || 1
    const u = Math.min(1, Math.max(0, (tt - ks[i].t) / span))
    const c = this.cols
    out.shipPos.set(hermite(this.ts, c.px, i, u), hermite(this.ts, c.py, i, u), hermite(this.ts, c.pz, i, u))
    const qc = this.qcols
    if (qc.every((col) => Math.abs(col[i] - col[i + 1]) < 1e-7)) {
      // a held attitude (parked on a pad) stays exactly still: no Catmull-Rom drift from the neighbouring keys
      out.shipQuat.set(qc[0][i], qc[1][i], qc[2][i], qc[3][i])
    } else {
      out.shipQuat.set(hermite(this.ts, qc[0], i, u), hermite(this.ts, qc[1], i, u), hermite(this.ts, qc[2], i, u), hermite(this.ts, qc[3], i, u))
    }
    out.shipQuat.normalize()
    const sa = ks[i].camera.space ?? 'ship'
    const sb = ks[i + 1].camera.space ?? 'ship'
    out.space = sa
    if (sa === sb) {
      const lo = this.runLo[i], hi = this.runHi[i]
      const h = (col: number[]) => hermite(this.ts, col, i, u, lo, hi)
      out.camPos.set(h(c.ox), h(c.oy), h(c.oz))
      out.camLook.set(h(c.lx), h(c.ly), h(c.lz))
    } else {
      // space switch: hold the earlier key's camera until the next key (author keys so the cut is invisible)
      out.camPos.copy(this.resolved[i].off)
      out.camLook.copy(this.resolved[i].look)
      if (tt >= ks[i + 1].t) {
        out.space = sb
        out.camPos.copy(this.resolved[i + 1].off)
        out.camLook.copy(this.resolved[i + 1].look)
      }
    }
    out.fov = hermite(this.ts, c.fov, i, u)
    return out
  }
}

export const newCineSample = (): CineSample => ({
  shipPos: new THREE.Vector3(),
  shipQuat: new THREE.Quaternion(),
  camPos: new THREE.Vector3(),
  camLook: new THREE.Vector3(),
  space: 'ship',
  fov: 60,
})

/** Dense shuttle-path samples (opening space) used by the city to keep towers clear of the flown lane. */
export function samplePath(cine: Cinematic, step = 0.5): THREE.Vector3[] {
  const sam = new CineSampler(cine, () => null)
  const out: THREE.Vector3[] = []
  const s = newCineSample()
  for (let t = 0; t <= cine.duration + 1e-6; t += step) {
    const k = sam.keys.filter((q) => (q.camera.space ?? 'ship') !== 'world')
    const lastShipT = k.length ? k[k.length - 1].t : cine.duration
    sam.sample(Math.min(t, lastShipT), s)
    out.push(s.shipPos.clone())
  }
  return out
}
