#!/usr/bin/env node
/**
 * Generates the PLACEHOLDER cinematics (same schema as design/cinematics/CONTRACT.md) that ship until Astra delivers
 * design/cinematics/flight_in.json / flight_out.json:   node src/world/opening/gen-placeholder-flights.mjs
 * It also prints the clearance of the flown path to every sky-traffic lane and billboard so a new path can be checked quickly.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const r = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n
const STPAD = [0, 40, -20.5]
const LPAD = [62, 60, -271.3]
const deg = Math.PI / 180

// ---------------- path (opening space) ----------------
// [t, x, y, z, bankDeg]  (t counted from the start of flight_in)
const FLIGHT = [
  [8.5, 0, 40, -20.5, 0],
  [11, 0, 47, -30, 0],
  [15, -6, 60, -62, 0],
  [19, -18, 68, -100, -15],
  [22.5, -10, 72, -134, 20],
  [26, 22, 78, -160, 28],
  [29, 50, 92, -170, 14],
  [32.5, 74, 118, -178, 8],
  [36, 98, 138, -190, 4],
  [40.5, 120, 140, -218, -8],
  [44, 118, 128, -250, -14],
  [47, 96, 100, -268, -20],
  [49.5, 78, 80, -272, -12],
  [51.5, 66, 66, -272, 0],
]
const END_T = 56
const hermite = (pts, t) => {
  // non-uniform Catmull-Rom (finite-difference tangents) over [t, ...vals]
  let i = pts.findIndex((p) => p[0] > t)
  if (i < 0) i = pts.length - 1
  if (i === 0) i = 1
  const p1 = pts[i - 1], p2 = pts[i]
  const p0 = pts[Math.max(0, i - 2)], p3 = pts[Math.min(pts.length - 1, i + 1)]
  const dt = p2[0] - p1[0]
  const u = Math.min(1, Math.max(0, (t - p1[0]) / dt))
  const out = []
  for (let c = 1; c < p1.length; c++) {
    const m1 = (p2[c] - p0[c]) / (p2[0] - p0[0]) * dt
    const m2 = (p3[c] - p1[c]) / (p3[0] - p1[0]) * dt
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2
    out.push(h00 * p1[c] + h10 * m1 + h01 * p2[c] + h11 * m2)
  }
  return out
}
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function quatFromBasis(X, Y, Z) {
  const m00 = X[0], m01 = Y[0], m02 = Z[0], m10 = X[1], m11 = Y[1], m12 = Z[1], m20 = X[2], m21 = Y[2], m22 = Z[2]
  const tr = m00 + m11 + m22
  let x, y, z, w
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4 }
  return norm([x, y, z, w])
}
/** orientation: nose (-Z local) along `f`, banked by `bank` radians (positive = right wing down). */
function orient(f, bank) {
  f = norm(f)
  let right = norm(cross(f, [0, 1, 0]))
  let up = cross(right, f)
  const c = Math.cos(bank), s = Math.sin(bank)
  const r2 = right.map((v, i) => v * c - up[i] * s)
  const u2 = up.map((v, i) => v * c + right[i] * s)
  return quatFromBasis(r2, u2, f.map((v) => -v))
}
const yawQuat = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)].map((v) => r(v, 5))

// ---------------- camera script helpers ----------------
const A = (anchor, add) => (add ? { anchor, add } : anchor)

function buildIn() {
  const keys = []
  const K = (t, pos, quat, offset, look, fov) =>
    keys.push({ t, shuttle: { pos: pos.map((v) => r(v)), quat: quat.map((v) => r(v, 5)) }, camera: { offset, look, fov } })
  const rest = [0, 0, 0, 1]
  const flightKeys = (t) => {
    const p = hermite(FLIGHT, t)
    const q = hermite(FLIGHT.map((f) => [f[0], f[1], f[2], f[3]]), t + 0.05)
    const q0 = hermite(FLIGHT.map((f) => [f[0], f[1], f[2], f[3]]), t - 0.05)
    const fwd = [q[0] - q0[0], (q[1] - q0[1]) * 0.7, q[2] - q0[2]]
    const bank = hermite(FLIGHT.map((f) => [f[0], f[4]]), t)[0] * deg
    return { pos: p, quat: orient(fwd, bank) }
  }
  // 0..8.5 : on the pad. camera: ramp top -> seat, sit, look out of the forward window
  K(0, STPAD, rest, A('CamRampTop'), [0, 2.2, -4], 62)
  K(1.6, STPAD, rest, A('CamRampTop', [0, 0, -1.8]), [0, 2.0, -6], 62)
  K(3.2, STPAD, rest, A('CamSeat', [0, 0.25, 1.8]), [0, 2.0, -8], 62)
  K(4.6, STPAD, rest, A('CamSeat'), [0, 1.9, -9], 62)
  K(7.0, STPAD, rest, A('CamSeat'), [0, 2.1, -10], 62)
  // takeoff + canyon: look forward, then out of the right-hand window through the banked turn
  const camAt = (t) => {
    if (t < 17) return [A('CamSeat'), [0, 2.1, -10 ], 62 + Math.min(8, (t - 8.5) * 2.5)]
    if (t < 20) { const k = (t - 17) / 3; return [A('CamSeat'), [k * 9, 2.2, -10 + k * 9], 70] }
    if (t < 29) return [A('CamSeat'), [9, 2.3, -1.2 + (t - 20) * 0.04], 68]
    if (t < 33) { const k = (t - 29) / 4; return [A('CamSeat'), [9 - k * 1, 2.3 - k * 1.8, -1], 66] }
    if (t < 42) return [A('CamSeat', [0, 0.05, 0]), [8, 0.4, -0.8], 64] // above the clouds: down through the window
    if (t < 46) { const k = (t - 42) / 4; return [A('CamSeat', [0, k * 0.6, -k * 3.5]), [k * 0, 2 - k * 0.2, -10], 62] }
    return [A('CamCockpit'), [0, 1.6, -30], 60] // standing behind the pilot seats, looking through the canopy at the pad
  }
  for (let t = 8.5; t <= 51.5 + 1e-6; t += 1) {
    const { pos, quat } = flightKeys(Math.min(t, 51.5))
    const [o, l, f] = camAt(t)
    K(t, pos, quat, o, l, f)
  }
  // hover turn + touchdown
  const e = flightKeys(51.5)
  const yawA = Math.atan2(-(66 - 78), 0 - -(-272 - -272)) // heading west => +90deg
  void yawA
  K(53, [64, 63, -271.8], yawQuat(Math.PI * 0.75), A('CamCockpit'), [0, 0.2, -30], 60)
  K(54.4, LPAD.map((v, i) => (i === 1 ? v + 0.5 : v)), yawQuat(Math.PI), A('CamCockpit'), [0, 0.6, -30], 58)
  K(55, LPAD, yawQuat(Math.PI), A('CamCockpit'), [0, 1.6, -20], 58)
  // ramp opens, walk down it to the rooftop spawn
  K(57, LPAD, yawQuat(Math.PI), A('CamCockpit', [0, 0, 4]), [0, 1.8, 8], 58)
  K(59.2, LPAD, yawQuat(Math.PI), A('CamRampTop'), [0, 1.3, 14], 56)
  K(60.6, LPAD, yawQuat(Math.PI), A('CamRampBottom'), [0, 1.7, 19], 56)
  K(62.4, LPAD, yawQuat(Math.PI), [0, 1.65, 19.3], [0, 1.65 + Math.tan(0.08) * 20, 20], 56)
  void e
  const events = [
    { t: 3.0, type: 'ramp', value: 'close' },
    { t: 3.0, type: 'sfx', name: 'ramp-close' },
    { t: 4.2, type: 'pilot', clip: 'TurnToCabin' },
    { t: 4.6, type: 'caption', speaker: 'PILOT // W.LI-01', en: "Hold tight, we'll be there soon.", zh: '坐稳了，我们马上就到。', kind: 'comms', hold: 3.5 },
    { t: 7.6, type: 'pilot', clip: 'TurnBack' },
    { t: 8.2, type: 'sfx', name: 'scene:flight' },
    { t: 8.4, type: 'sfx', name: 'shuttle-takeoff' },
    { t: 8.5, type: 'shake', amp: 0.45, dur: 4.5 },
    { t: 9.4, type: 'gear', value: 'up' },
    { t: 19, type: 'shake', amp: 0.16, dur: 9 },
    { t: 30, type: 'light', cabin: 0.45 },
    { t: 46, type: 'light', cabin: 1.0 },
    { t: 52.5, type: 'gear', value: 'down' },
    { t: 54.4, type: 'sfx', name: 'shuttle-land' },
    { t: 54.5, type: 'shake', amp: 0.9, dur: 0.7 },
    { t: 56.4, type: 'ramp', value: 'open' },
    { t: 56.4, type: 'sfx', name: 'ramp-open' },
    { t: 62.2, type: 'sfx', name: 'scene:lab' },
  ]
  return { version: 1, name: 'flight_in', placeholder: true, duration: 62.4, space: 'opening', keyframes: keys, events }
}

/** flight_out: lab rooftop -> ramp -> seat -> reverse lane -> station pad -> walk out; shuttle departs. */
function buildOut() {
  const keys = []
  const K = (t, pos, quat, space, offset, look, fov) =>
    keys.push({ t, shuttle: { pos: pos.map((v) => r(v)), quat: quat.map((v) => r(v, 5)) }, camera: { space, offset, look, fov } })
  const D = 52 // reverse path occupies [8.5 .. D]
  const rev = FLIGHT.map((f) => [D + 8.5 - f[0], f[1], f[2], f[3], -f[4]]).reverse()
  const flightKeys = (t) => {
    const p = hermite(rev, t)
    const a = hermite(rev.map((f) => [f[0], f[1], f[2], f[3]]), t + 0.05)
    const b = hermite(rev.map((f) => [f[0], f[1], f[2], f[3]]), t - 0.05)
    const fwd = [a[0] - b[0], (a[1] - b[1]) * 0.7, a[2] - b[2]]
    const bank = hermite(rev.map((f) => [f[0], f[4]]), t)[0] * deg
    return { pos: p, quat: orient(fwd, bank) }
  }
  const L = 'ship'
  const pi = Math.PI
  K(0, LPAD, yawQuat(pi), L, [0, 1.65, 19.3], [0, 1.65, 8], 56)
  K(1.8, LPAD, yawQuat(pi), L, A('CamRampBottom'), [0, 1.9, 0], 58)
  K(3.0, LPAD, yawQuat(pi), L, A('CamRampTop'), [0, 1.9, -6], 60)
  K(5.0, LPAD, yawQuat(pi), L, A('CamSeat', [0, 0.25, 1.8]), [0, 2.0, -8], 62)
  K(6.4, LPAD, yawQuat(pi), L, A('CamSeat'), [0, 1.9, -9], 62)
  K(7.4, LPAD, yawQuat(pi), L, A('CamSeat'), [0, 2.1, -10], 62)
  // hover-turn off the pad: yaw pi -> heading of the reverse path
  const first = flightKeys(D - 43.5 + 8.5 - 8.5)
  void first
  const camAt = (t) => {
    const k = (t - 8.5) / (D - 8.5)
    if (k < 0.2) return [A('CamSeat'), [0, 2.1, -10], 62 + Math.min(8, (t - 8.5) * 2.5)]
    if (k < 0.35) { const u = (k - 0.2) / 0.15; return [A('CamSeat'), [-u * 9, 2.2, -10 + u * 9], 68] }
    if (k < 0.7) return [A('CamSeat'), [-8, 1.8 - (k - 0.35) * 2.4, -1], 66]
    return [A('CamSeat'), [0, 2.0, -10], 62]
  }
  K(8.5, [LPAD[0], LPAD[1] + 0.2, LPAD[2]], yawQuat(pi), L, ...camAt(8.5).slice(0, 1), camAt(8.5)[1], camAt(8.5)[2])
  keys[keys.length - 1].camera.offset = A('CamSeat')
  for (let t = 10; t <= D - 1.5; t += 1) {
    const { pos, quat } = flightKeys(t)
    const [o, l, f] = camAt(t)
    K(t, pos, quat, L, o, l, f)
  }
  // final approach: hover turn to face -Z and settle on the station pad
  const ps = flightKeys(D - 1.5)
  K(D - 1.5, ps.pos, ps.quat, L, A('CamSeat'), [0, 2.0, -10], 60)
  K(D, [0, 42.4, -24.5], yawQuat(pi * 0.5), L, A('CamSeat'), [0, 2.0, -10], 58)
  K(D + 2.2, [0, 40.4, -20.7], yawQuat(0.12), L, A('CamSeat'), [0, 2.0, -10], 58)
  K(D + 3.0, STPAD, yawQuat(0), L, A('CamSeat'), [0, 1.9, -9], 58)
  K(D + 5.6, STPAD, yawQuat(0), L, A('CamSeat', [0, 0.25, 1.8]), [0, 1.9, 8], 58)
  K(D + 7.0, STPAD, yawQuat(0), L, A('CamRampTop'), [0, 1.7, 14], 56)
  K(D + 8.4, STPAD, yawQuat(0), L, A('CamRampBottom'), [0, 1.8, 20], 56)
  K(D + 10.0, STPAD, yawQuat(0), L, [0, 1.75, 24], [0, 2.2, 40], 56)
  // camera stays on the platform (opening space) while the shuttle departs
  const STCAM = [0, 41.75, 3.5]
  K(D + 10.0, STPAD, yawQuat(0), 'world', STCAM, [0, 43, -20], 56)
  keys.splice(keys.length - 2, 1) // drop the ship-space duplicate; the world-space key carries on
  const dep = [[D + 11.2, 0, 40, -20.5], [D + 12.2, 0, 48, -26], [D + 14, -20, 62, -70], [D + 16, -90, 84, -150]]
  for (const [t, x, y, z] of dep) {
    K(t, [x, y, z], yawQuat(t < D + 12.5 ? 0 : 0.5), 'world', STCAM, [x * 0.8, Math.max(43, y), z * 0.8], 56)
  }
  const events = [
    { t: 3.0, type: 'ramp', value: 'open' },
    { t: 0.1, type: 'ramp', value: 'open' },
    { t: 0.1, type: 'sfx', name: 'ramp-open' },
    { t: 5.4, type: 'ramp', value: 'close' },
    { t: 5.4, type: 'sfx', name: 'ramp-close' },
    { t: 6.0, type: 'pilot', clip: 'TurnToCabin' },
    { t: 6.4, type: 'caption', speaker: 'PILOT // W.LI-01', en: "Hold tight, we'll be there soon.", zh: '坐稳了，我们马上就到。', kind: 'comms', hold: 3.5 },
    { t: 9.2, type: 'pilot', clip: 'TurnBack' },
    { t: 8.0, type: 'sfx', name: 'scene:flight' },
    { t: 8.2, type: 'sfx', name: 'shuttle-takeoff' },
    { t: 8.5, type: 'shake', amp: 0.45, dur: 4.5 },
    { t: 9.2, type: 'gear', value: 'up' },
    { t: 24, type: 'shake', amp: 0.14, dur: 9 },
    { t: 32, type: 'light', cabin: 0.45 },
    { t: 44, type: 'light', cabin: 1.0 },
    { t: D - 2, type: 'gear', value: 'down' },
    { t: D + 2.2, type: 'sfx', name: 'shuttle-land' },
    { t: D + 2.3, type: 'sfx', name: 'scene:station' },
    { t: D + 2.3, type: 'shake', amp: 0.9, dur: 0.7 },
    { t: D + 4.4, type: 'ramp', value: 'open' },
    { t: D + 4.4, type: 'sfx', name: 'ramp-open' },
    { t: D + 10.6, type: 'ramp', value: 'close' },
    { t: D + 10.6, type: 'sfx', name: 'ramp-close' },
    { t: D + 11.2, type: 'sfx', name: 'shuttle-takeoff' },
  ].sort((a, b) => a.t - b.t).filter((e, i, a) => !(e.t === 3.0 && e.type === 'ramp' && e.value === 'open' && i >= 0 && a.some((x) => x !== e && x.t < 1 && x.type === 'ramp')))
  const lastT = keys[keys.length - 1].t
  return { version: 1, name: 'flight_out', placeholder: true, duration: lastT, space: 'opening', keyframes: keys, events }
}

const cin = buildIn()
const out = buildOut()
// keyframes must be time sorted
for (const c of [cin, out]) c.keyframes.sort((a, b) => a.t - b.t)
fs.writeFileSync(path.join(here, 'placeholder_flight_in.json'), JSON.stringify(cin))
fs.writeFileSync(path.join(here, 'placeholder_flight_out.json'), JSON.stringify(out))

// ---------------- clearance report ----------------
const SKY = [
  { a: 'z', x: -42, y: 58 }, { a: 'z', x: -34, y: 64 }, { a: 'z', x: 104, y: 70 }, { a: 'z', x: 112, y: 78 },
  { a: 'x', z: -118, y: 96 }, { a: 'x', z: -126, y: 102 }, { a: 'x', z: -205, y: 54 }, { a: 'x', z: -212, y: 58 },
  { a: 'z', x: -90, y: 88 }, { a: 'x', z: -40, y: 22 }, { a: 'x', z: -330, y: 90 },
]
const BOARDS = [[-46, 58, -110], [70, 64, -150], [-28, 48, -230]]
let worst = [1e9, '']
for (const c of [cin, out]) {
  for (let t = 0; t <= c.duration; t += 0.1) {
    const k = c.keyframes.filter((q) => q.camera.space !== 'world')
    let i = k.findIndex((q) => q.t > t)
    if (i <= 0) continue
    const a = k[i - 1].shuttle.pos, b = k[i].shuttle.pos
    const u = (t - k[i - 1].t) / (k[i].t - k[i - 1].t)
    const p = a.map((v, j) => v + (b[j] - v) * u)
    for (const s of SKY) {
      const d = s.a === 'z' ? Math.hypot(p[0] - s.x, p[1] - s.y) : Math.hypot(p[2] - s.z, p[1] - s.y)
      if (d < worst[0]) worst = [d, `${c.name} t=${t.toFixed(1)} lane ${JSON.stringify(s)}`]
    }
    for (const bd of BOARDS) {
      const d = Math.hypot(p[0] - bd[0], p[1] - bd[1], p[2] - bd[2])
      if (d < worst[0]) worst = [d, `${c.name} t=${t.toFixed(1)} board ${bd}`]
    }
  }
}
console.log('placeholder flights written. in:', cin.keyframes.length, 'keys', cin.duration + 's; out:', out.keyframes.length, 'keys', out.duration + 's')
console.log('closest approach to traffic lane / billboard (m):', r(worst[0], 1), worst[1])
