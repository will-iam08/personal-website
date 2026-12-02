// Turn-rate check for the shuttle ride: node scripts/check-ride-yaw.mjs
// Samples the production CineSampler (src/world/opening/cinematics.ts) on both flights plus the code-driven station
// arrival / "No" departure, and prints the peak yaw rate (°/s) and peak angular-velocity jump between frames.
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import * as THREE from 'three'

const src = readFileSync('src/world/opening/cinematics.ts', 'utf8').replace(/const authored = import\.meta\.glob\([^\n]+/, 'const authored = {}')
const out = await build({
  stdin: { contents: src, loader: 'ts', resolveDir: 'src/world/opening' },
  bundle: true, format: 'esm', write: false, platform: 'node', external: ['three'],
})
const tmp = new URL('./.cine-check.tmp.mjs', import.meta.url)
const { writeFileSync, rmSync } = await import('node:fs')
writeFileSync(tmp, out.outputFiles[0].text)
const { CineSampler, newCineSample } = await import(tmp.href)
rmSync(tmp)

const fwd = new THREE.Vector3()
const yawOf = (q) => { fwd.set(0, 0, -1).applyQuaternion(q); return Math.atan2(-fwd.x, -fwd.z) * 180 / Math.PI }
const wrap = (d) => ((d + 540) % 360) - 180
function report(name, qAt, t0, t1, dt = 1 / 120, alt) {
  let prevYaw = null, prevRate = null, peak = { r: 0, t: 0 }, jump = { j: 0, t: 0 }, prevQ = null, peakAng = 0
  for (let t = t0; t <= t1 + 1e-9; t += dt) {
    const q = qAt(t)
    const y = yawOf(q)
    if (prevYaw !== null) {
      const r = wrap(y - prevYaw) / dt
      if (Math.abs(r) > Math.abs(peak.r)) peak = { r, t }
      if (prevRate !== null && Math.abs(r - prevRate) > jump.j) jump = { j: Math.abs(r - prevRate), t }
      prevRate = r
      peakAng = Math.max(peakAng, (2 * Math.acos(Math.min(1, Math.abs(q.dot(prevQ))))) * 180 / Math.PI / dt)
    }
    prevYaw = y
    prevQ = q.clone()
  }
  console.log(`${name.padEnd(34)} peak yaw rate ${peak.r.toFixed(0).padStart(5)}°/s @${peak.t.toFixed(2)}s${alt ? ' (alt ' + alt(peak.t).toFixed(1) + ' m)' : ''}  peak total ang rate ${peakAng.toFixed(0)}°/s  max frame-to-frame rate jump ${jump.j.toFixed(1)}°/s @${jump.t.toFixed(2)}s`)
}

for (const name of ['flight_in', 'flight_out']) {
  const cine = JSON.parse(readFileSync(`design/cinematics/${name}.json`, 'utf8'))
  const sam = new CineSampler(cine, () => null)
  const s = newCineSample()
  const at = (t) => sam.sample(t, s).shipQuat.clone()
  const alt = (t) => sam.sample(t, s).shipPos.y - (name === 'flight_in' ? 60 : 40)
  report(`${name} (Catmull-Rom quat)`, at, 0, cine.duration, 1 / 120, alt)
  // angular acceleration (central differences of the body angular velocity at 120 Hz) and its frame-to-frame continuity
  {
    const h = 1 / 120, w = []
    for (let t = 0; t + h <= cine.duration; t += h) {
      const a = at(t), b = at(t + h)
      const d = b.clone().multiply(a.clone().invert())
      const ang = 2 * Math.acos(Math.min(1, Math.abs(d.w)))
      const axis = new THREE.Vector3(d.x, d.y, d.z)
      if (axis.lengthSq() > 1e-16) axis.normalize().multiplyScalar(Math.sign(d.w || 1) * ang / h)
      w.push({ t, v: axis })
    }
    let acc = { v: 0, t: 0 }, jerk = { v: 0, t: 0 }, prevA = null
    for (let i = 1; i < w.length; i++) {
      const av = w[i].v.clone().sub(w[i - 1].v).divideScalar(h)
      const m = av.length() * 180 / Math.PI
      if (m > acc.v) acc = { v: m, t: w[i].t }
      if (prevA) { const j = av.clone().sub(prevA).length() * 180 / Math.PI; if (j > jerk.v) jerk = { v: j, t: w[i].t } }
      prevA = av
    }
    // 100 ms window acceleration, the verifier's metric
    let win = 0
    for (let i = 12; i < w.length; i++) win = Math.max(win, w[i].v.clone().sub(w[i - 12].v).length() / 0.1 * 180 / Math.PI)
    console.log(`  angular accel: peak ${acc.v.toFixed(1)}°/s² @${acc.t.toFixed(2)}s, 100 ms window ${win.toFixed(1)}°/s², max accel step between 120 Hz frames ${jerk.v.toFixed(2)}°/s² @${jerk.t.toFixed(2)}s`)
    // ship attitude after the passenger stands (first time the eye leaves the seat after the ramp opens)
    const ro = cine.events.find((e) => e.type === 'ramp' && e.value === 'open' && e.t > 10)
    if (ro) {
      const q0 = at(ro.t)
      let dev = 0
      for (let t = ro.t; t <= cine.duration; t += h) { const q = at(t); if (sam.sample(t, s).space !== 'ship') break; dev = Math.max(dev, 2 * Math.acos(Math.min(1, Math.abs(q.dot(q0)))) * 180 / Math.PI) }
      console.log(`  attitude change from ramp-open (${ro.t.toFixed(2)} s) to the end of the walk: ${dev.toFixed(4)}°`)
    }
  }
  // the previous piecewise slerp, for comparison
  const ks = [...cine.keyframes].sort((a, b) => a.t - b.t)
  const slerpAt = (t) => {
    let i = 0
    while (i < ks.length - 2 && ks[i + 1].t <= t) i++
    const u = Math.min(1, Math.max(0, (t - ks[i].t) / (ks[i + 1].t - ks[i].t)))
    return new THREE.Quaternion(...ks[i].shuttle.quat).slerp(new THREE.Quaternion(...ks[i + 1].shuttle.quat), u)
  }
  report(`${name} (old piecewise slerp)`, slerpAt, 0, cine.duration, 1 / 120, alt)
}

// code-driven station arrival and "No" departure (formulas mirrored from StationOpening.tsx)
const ARRIVE = new THREE.CatmullRomCurve3([[160, 92, -170], [70, 70, -110], [18, 54, -52], [0, 47, -24], [0, 40, -20.5]].map((p) => new THREE.Vector3(...p)))
const DEPART = new THREE.CatmullRomCurve3([[0, 40, -20.5], [0, 48, -26], [-20, 62, -70], [-90, 84, -150], [-220, 110, -260]].map((p) => new THREE.Vector3(...p)))
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const seg = (k, a, b) => Math.min(1, Math.max(0, (k - a) / (b - a)))
const smooth = (k) => k * k * (3 - 2 * k)
const o = new THREE.Object3D(), tan = new THREE.Vector3(), flat = new THREE.Vector3(), f0 = new THREE.Vector3(0, 0, -1), I = new THREE.Quaternion()
const shipOn = (curve, u, roll) => {
  const uu = Math.min(1, Math.max(0, u))
  curve.getTangentAt(Math.min(0.995, Math.max(0.005, uu)), tan)
  o.quaternion.setFromUnitVectors(f0, flat.set(tan.x, tan.y * 0.6, tan.z).normalize())
  o.rotation.setFromQuaternion(o.quaternion)
  o.rotateZ(roll)
  return curve.getPointAt(uu)
}
const ARR = 5.6, NO = 4.8
const arriveNew = (t) => { const a = t / ARR, u = ease(a); shipOn(ARRIVE, u, Math.sin(u * Math.PI) * 0.4 * (1 - u)); const k = smooth(seg(a, 0.35, 0.88)); return o.quaternion.clone().slerp(I, k) }
const arriveOld = (t) => { const a = t / ARR, u = ease(a); shipOn(ARRIVE, u, Math.sin(u * Math.PI) * 0.4 * (1 - u)); return a > 0.8 ? I.clone() : o.quaternion.clone() }
const arrAlt = (t) => ARRIVE.getPointAt(ease(t / ARR)).y - 40
report('station arrival (new)', arriveNew, 0, ARR, 1 / 120, arrAlt)
report('station arrival (old)', arriveOld, 0, ARR, 1 / 120, arrAlt)
const pitchOf = (q) => { fwd.set(0, 0, -1).applyQuaternion(q); return Math.asin(fwd.y) * 180 / Math.PI }
for (const [label, fn] of [['new', (a, q) => q.slerp(I, 1 - smooth(seg(a, 0.72, 0.86)))], ['old', (a, q) => q]]) {
  let prev = null, peak = 0
  for (let t = 0.72 * NO; t <= NO; t += 1 / 120) {
    const a = t / NO, u = ease(seg(a, 0.72, 1))
    shipOn(DEPART, u, -Math.sin(u * Math.PI) * 0.4)
    const p = pitchOf(fn(a, o.quaternion.clone()))
    const prevP = prev ?? 0 // the shuttle sits level on the pad right before
    peak = Math.max(peak, Math.abs(p - prevP) * 120)
    prev = p
  }
  console.log(`"No" departure liftoff (${label})       peak pitch rate ${peak.toFixed(0)}°/s`)
}
