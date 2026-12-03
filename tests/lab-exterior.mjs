#!/usr/bin/env node
/**
 * Lab exterior test (desktop, Playwright, dev server): the tower and rooftop the shuttle lands on (public/models/lab_exterior.glb).
 * Usage: node tests/lab-exterior.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME, GL); QA_OUT (default .qa-shots/lab-exterior);
 *        LABEL (default "after"; "before" = legacy procedural exterior via ?ext=0, skips the glb checks), W, H (1440x900), DSF (2), PARAMS (q=ultra).
 * 1. flight_in held at 16 / 22 s (approach through the city) and 36 / 42 / 46 s (landed, down the ramp, facing the tower): captures;
 *    draw calls and frame time measured at 22 s (approach) and 42 s (walk-off).
 * 2. Skips to play on the rooftop: draw calls / frame time on the pad (facing the entry), captures of the entry and the pad seam;
 *    sign crops (header / service / visitor lettering projected to the screen) from the pad seam (z 11.6) and the spawn (z 10.2).
 * 3. Roof walk: pushes into the side rails, the front gate rail and the pavilion shoulders. Deterministic: no 100 ms sample may enter
 *    a COL_* box grown by the player radius or leave the forecourt; the stop point is only logged.
 * 4. Walks into the entry: the visitor must end up inside the lab (main floor).
 * Fails on console errors, (after) a missing LabExterior / visible COL_* / legacy exterior still drawn, a push that is not stopped,
 * or an entry that does not reach the lab.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'
import { holdSkip } from './lib/keys.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const LABEL = process.env.LABEL ?? 'after'
const W = +(process.env.W ?? 1440), H = +(process.env.H ?? 900), DSF = +(process.env.DSF ?? 2)
const PARAMS = (process.env.PARAMS ?? 'q=ultra') + (process.env.LABEL === 'before' ? '&ext=0' : '')
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'lab-exterior')
const TAG = `${LABEL}-${W}x${H}@${DSF}`
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const gl = process.env.GL === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...gl, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF })
await ctx.addInitScript(() => {
  window.__draws = { cur: 0, frames: [] }
  const rAF = window.requestAnimationFrame.bind(window)
  rAF(function loop(ts) { const d = window.__draws; if (d.rec) d.frames.push({ ts, n: d.cur }); d.cur = 0; rAF(loop) })
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (t, o) {
    const c = orig.call(this, t, o)
    if (c && (t === 'webgl2' || t === 'webgl') && !c.__wrapped) {
      c.__wrapped = true
      for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const f = c[n]
        if (f) c[n] = function (...a) { window.__draws.cur++; return f.apply(this, a) }
      }
    }
    return c
  }
})
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway|\/api\//.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
async function waitFor(fn, ms, label) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(150) }
  log('TIMEOUT', label); return false
}
const fails = []
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}-${TAG}.png`) })
async function measure(label) {
  await page.evaluate(() => { const d = window.__draws; d.frames = []; d.rec = true; window.__gpuS = []; const f = () => { if (!window.__draws.rec) return; const g = window.__frameGpu; if (g && g.ms != null) window.__gpuS.push(g.ms); requestAnimationFrame(f) }; requestAnimationFrame(f) })
  await sleep(4000)
  const r = await page.evaluate(() => { const d = window.__draws; d.rec = false; return { frames: d.frames, gpu: window.__gpuS, tier: window.__quality?.tier, canvas: [window.__renderer.domElement.width, window.__renderer.domElement.height] } })
  const fr = r.frames.slice(5)
  const draws = fr.map((f) => f.n).filter((n) => n > 0).sort((a, b) => a - b)
  const dts = fr.slice(1).map((f, i) => f.ts - fr[i].ts).sort((a, b) => a - b)
  const gpu = r.gpu.slice(5).sort((a, b) => a - b)
  const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null)
  const res = { label, draws_p50: q(draws, 0.5), draws_max: draws.at(-1), frame_ms_p50: +q(dts, 0.5)?.toFixed(2), frame_ms_p95: +q(dts, 0.95)?.toFixed(2), gpu_ms_p50: gpu.length ? +q(gpu, 0.5).toFixed(2) : null, gpu_ms_p95: gpu.length ? +q(gpu, 0.95).toFixed(2) : null, frames: fr.length, tier: r.tier, canvas: r.canvas }
  log('measure', JSON.stringify(res))
  return res
}
const extState = () => page.evaluate(() => {
  const sc = window.__scene
  const ext = sc.getObjectByName('LabExterior')
  let col = 0
  ext?.traverse((o) => { if (/^COL_/.test(o.name) && o.visible) col++ })
  const legacy = sc.getObjectByName('lab-exterior-legacy')
  let legacyVisible = !!legacy
  for (let o = legacy; o; o = o.parent) if (!o.visible) legacyVisible = false
  return { ext: !!ext, extVisible: !!ext?.visible, colVisible: col, legacyVisible }
})

await enterLab(page, `${BASE}/?${PARAMS}`)
await waitFor(async () => S('s.worldReady'), 60000, 'worldReady')
await page.click('.nn-btn--main')
await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
await sleep(800)
await page.click('.nn-dlg .nn-btn--main')
await waitFor(async () => (await page.evaluate(() => window.__opening?.state().mode)) === 'cine', 60000, 'cine')
if (LABEL !== 'before') await waitFor(async () => page.evaluate(() => !!window.__scene?.getObjectByName('LabExterior')), 30000, 'lab_exterior.glb')
await sleep(1500)

// 1. approach (flight_in held at fixed times)
const metrics = {}
for (const t of [16, 22, 36, 42, 46]) {
  await page.evaluate((tt) => window.__opening.cine('flight_in', tt), t)
  await sleep(700)
  await shot(`approach-${String(t).replace('.', '_')}s`)
  if (t === 22) metrics.approach = await measure('approach flight_in 22 s')
  if (t === 42) metrics.walkoff = await measure('walk-off flight_in 42 s (facing the tower)')
}
if (LABEL !== 'before') {
  const st = await extState()
  log('exterior', JSON.stringify(st))
  if (!st.ext || !st.extVisible) fails.push('LabExterior not shown on the approach')
  if (st.colVisible) fails.push(`${st.colVisible} COL_* boxes drawn`)
  if (st.legacyVisible) fails.push('legacy exterior still drawn')
}

// 2. on the pad / forecourt
await holdSkip(page)
await waitFor(async () => (await S('s.screen')) === 'play', 60000, 'play')
await sleep(2500)
const pose = () => page.evaluate(() => { const p = window.__pose.current; return { x: p.x, y: p.y, z: p.z, yaw: p.yaw } })
const setPose = (o) => page.evaluate((v) => Object.assign(window.__pose.current, v), o)
const spawn = await pose()
log('play at', JSON.stringify(spawn))
// sign crops: the lettering mesh's vertices, split into header (high) / service (west) / visitor (east), projected to CSS px
async function signCrops(tag) {
  if (LABEL === 'before') return
  const rects = await page.evaluate(() => {
    const cam = window.__opening.camera(), cv = window.__renderer.domElement.getBoundingClientRect()
    const ext = window.__scene.getObjectByName('LabExterior')
    const out = {}, v = ext.position.clone(), l = v.clone(), inv = ext.matrixWorld.clone().invert()
    ext.traverse((o) => {
      if (!o.isMesh || !o.visible) return
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      if (!mats.some((m) => /lettering/i.test(m.name))) return
      const p = o.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
        l.copy(v).applyMatrix4(inv) // rooftop-local: floor y = 0, entry on -z of the pad
        const k = l.y > 4.4 ? 'header' : l.x < 0 ? 'service' : 'visitor'
        v.project(cam)
        if (v.z > 1) continue
        const sx = cv.left + (v.x * 0.5 + 0.5) * cv.width, sy = cv.top + (-v.y * 0.5 + 0.5) * cv.height
        const r = (out[k] ??= { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 })
        r.x0 = Math.min(r.x0, sx); r.y0 = Math.min(r.y0, sy); r.x1 = Math.max(r.x1, sx); r.y1 = Math.max(r.y1, sy)
      }
    })
    return out
  })
  for (const k of ['header', 'service', 'visitor']) {
    const r = rects[k]
    if (!r) { fails.push(`${tag}: no ${k} lettering on screen`); continue }
    const pad = 14, x = Math.max(0, r.x0 - pad), y = Math.max(0, r.y0 - pad)
    const width = Math.min(W - x, r.x1 - r.x0 + 2 * pad), height = Math.min(H - y, r.y1 - r.y0 + 2 * pad)
    log(`${tag} ${k} crop ${Math.round(width)}x${Math.round(height)} css px at (${Math.round(x)}, ${Math.round(y)})`)
    await page.screenshot({ path: path.join(OUT, `sign-${k}-${tag}-${TAG}.png`), clip: { x, y, width, height } })
  }
}
await setPose({ x: 0, z: 11.6, yaw: 0, pitch: 0.12 }) // pad seam: the farthest point the visitor can stand
await sleep(800)
await shot('pad-seam-entry-view')
await signCrops('seam')
await setPose({ x: 0, z: 10.2, yaw: 0, pitch: 0.08 })
await sleep(800)
await shot('pad-entry-view')
await signCrops('spawn')
metrics.pad = await measure('pad, facing the entry')
await setPose({ x: 0, z: 10.6, yaw: Math.PI, pitch: -0.42 })
await sleep(800)
await shot('pad-seam')
await setPose({ x: 1.6, z: 11.0, yaw: Math.PI, pitch: -0.75 })
await sleep(800)
await shot('pad-seam-close')
fs.writeFileSync(path.join(OUT, `cost-${TAG}.json`), JSON.stringify({ tag: TAG, params: PARAMS, ...metrics }, null, 2))

// 3. roof walk: rails / gate / shoulders stop the visitor on the forecourt
// Deterministic (as l2-terrace): the only assertions are that no 100 ms sample enters a COL_* box grown by the player radius
// (0.36 m, 1 cm tolerance) or leaves the forecourt. Where it stops and whether it still closes the last cm is only logged.
const R = 0.36, TOL = 0.01
const colBoxes = LABEL === 'before' ? [] : await page.evaluate(() => {
  const ext = window.__scene.getObjectByName('LabExterior'), inv = ext.matrixWorld.clone().invert(), out = []
  ext.traverse((o) => {
    if (!/^COL_/.test(o.name) || !o.isMesh) return
    o.geometry.computeBoundingBox()
    const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(inv)
    out.push({ name: o.name, x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z })
  })
  return out
})
if (LABEL !== 'before' && colBoxes.length !== 8) fails.push(`expected 8 COL_* boxes, found ${colBoxes.length}`)
const inside = (p) => colBoxes.find((b) => p.x > b.x0 - R + TOL && p.x < b.x1 + R - TOL && p.z > b.z0 - R + TOL && p.z < b.z1 + R - TOL)
const onForecourt = (p) => p.y > 40 && Math.abs(p.x) < 11.6 && p.z < 12.0 && p.z > 2.4
async function push(start, yaw, label) {
  await setPose({ ...start, yaw, pitch: 0 })
  await sleep(300)
  await page.keyboard.down('KeyW')
  const s = []
  for (let i = 0; i < 30; i++) { await sleep(100); s.push(await pose()) }
  await page.keyboard.up('KeyW')
  const end = s.at(-1), mid = s[19]
  const last = Math.hypot(end.x - mid.x, end.z - mid.z)
  const inBox = s.map((p) => [p, inside(p)]).find(([, b]) => b)
  const off = s.find((p) => !onForecourt(p))
  log(`push ${label}: end (${end.x.toFixed(2)}, ${end.z.toFixed(2)}) y=${end.y.toFixed(1)}, last-second movement ${last.toFixed(3)} m, entered a collider ${inBox ? inBox[1].name : 'no'}, left the forecourt ${off ? 'YES' : 'no'}`)
  if (inBox) fails.push(`push ${label}: entered ${inBox[1].name} at (${inBox[0].x.toFixed(2)}, ${inBox[0].z.toFixed(2)})`)
  if (off) fails.push(`push ${label}: left the forecourt at (${off.x.toFixed(2)}, ${off.z.toFixed(2)}) y=${off.y.toFixed(1)}`)
  return end
}
await push({ x: 6, z: 5 }, -Math.PI / 2, 'east side rail')
await push({ x: -6, z: 5 }, Math.PI / 2, 'west side rail')
await push({ x: 6, z: 9 }, Math.PI, 'front gate rail (east of the gate)')
await push({ x: 0, z: 9 }, Math.PI, 'pad walkway gate (bounds end)')
await push({ x: 6.5, z: 7 }, 0, 'east entry shoulder')
await push({ x: -6.5, z: 7 }, 0, 'west entry shoulder')
await setPose({ x: 0, z: 7.5, yaw: Math.PI / 2 + 0.5, pitch: -0.1 })
await sleep(700)
await shot('roof-walk')

// 4. walk into the entry
await setPose({ x: 0, z: 9.5, yaw: 0, pitch: 0.05 })
await sleep(300)
await page.keyboard.down('KeyW')
const entered = await waitFor(async () => (await pose()).y < 0, 12000, 'entered the lab')
await page.keyboard.up('KeyW')
await sleep(1500)
log('after entry', JSON.stringify(await pose()), 'floor', await S('s.floor'))
if (!entered) fails.push('walking into the entry did not reach the lab')
await shot('entered-lab')

log('CONSOLE', errors.length ? '\n' + errors.join('\n') : 'clean')
if (errors.length) fails.push(`${errors.length} console errors`)
await browser.close()
if (fails.length) { console.log('FAIL:', fails.join('; ')); process.exit(1) }
console.log('PASS')
