#!/usr/bin/env node
/**
 * Elevator ride motion test (desktop, Playwright, dev server).
 * Usage: node tests/elevator-ride.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME, GL); QA_OUT (default .qa-shots/controls/elevator-<LABEL>),
 *        LABEL (default "after"), CLIP=0 skips the screenshot clip.
 * 1. L1 -> B1 ride, traced every animation frame with no mouse input: ride time, eye offset from the cab eye, gaze direction,
 *    ShaftLoopNear position (unwrapped -> shaft speed). Writes profile.csv and profile.svg (position and speed against time).
 * 2. B1 -> L1 ride as a screenshot clip (frame-NN-<t>.png).
 * Fails (exit 1) on console errors, a gaze change > 0.5° during the ride without input (the camera must not swing by itself),
 * an eye offset > 3 cm, or a shaft speed profile that is not ease-in / constant / ease-out (only checked when LABEL=after).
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
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'controls', `elevator-${LABEL}`)
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const gl = process.env.GL === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...gl, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway|\/api\//.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
async function waitFor(fn, ms, label) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(150) }
  log('TIMEOUT', label); return false
}
const teleport = (target) => page.evaluate((t) => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: t } })), target)

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await waitFor(async () => S('s.worldReady'), 60000, 'worldReady')
await page.click('.nn-btn--main')
await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
await sleep(800)
await page.click('.nn-dlg .nn-btn--main')
await waitFor(async () => (await page.evaluate(() => window.__opening?.state().mode)) === 'cine', 60000, 'cine')
await sleep(600)
await holdSkip(page)
await waitFor(async () => (await S('s.screen')) === 'play', 60000, 'play')
await sleep(1500)
await teleport('skills'); await sleep(1500)

async function enterCab() {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride')))
  await waitFor(async () => !!(await page.$('[data-testid="elevator-panel"]')), 5000, 'panel')
  await sleep(1600) // walk-in finishes
  // wait for the elevator glb (procedural fallback otherwise)
  await waitFor(async () => page.evaluate(() => !!window.__scene?.getObjectByName('ShaftLoopNear')), 15000, 'elevator.glb')
}

// ---------- ride 1: trace ----------
await enterCab()
await page.evaluate(() => {
  window.__etrace = []
  const sc = window.__scene
  const near = sc.getObjectByName('ShaftLoopNear')
  const f = () => {
    if (!window.__etrace) return
    const r = window.__ride?.current
    const o = window.__opening.state()
    if (r && r.phase === 'ride') window.__etrace.push({ t: r.t, vt: r.vt, cam: o.cam, dir: o.dir, shaft: near ? near.position.y : null, dirSign: r.dir })
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
})
await page.click('[data-floor-btn="basement"]')
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end')
const tr = await page.evaluate(() => { const t = window.__etrace; window.__etrace = null; return t })
await sleep(800)
log('floor after ride 1', await S('s.floor'), 'samples', tr.length)

// analyse
const cab0 = tr[0]
let maxGaze = 0, maxOff = 0
for (const s of tr) {
  const d = Math.min(1, s.dir[0] * cab0.dir[0] + s.dir[1] * cab0.dir[1] + s.dir[2] * cab0.dir[2])
  maxGaze = Math.max(maxGaze, Math.acos(d) * 180 / Math.PI)
}
// eye offset relative to the median eye during the ride
const med = [0, 1, 2].map((k) => tr.map((s) => s.cam[k]).sort((a, b) => a - b)[tr.length >> 1])
for (const s of tr) maxOff = Math.max(maxOff, Math.hypot(...[0, 1, 2].map((k) => s.cam[k] - med[k])))
// unwrap the shaft loop position (mod 8 m) -> travelled distance and speed
const rows = []
let unwrap = 0
for (let i = 0; i < tr.length; i++) {
  if (i > 0 && tr[i].shaft != null && tr[i - 1].shaft != null) {
    let d = tr[i].shaft - tr[i - 1].shaft
    if (d > 4) d -= 8
    if (d < -4) d += 8
    unwrap += d
  }
  rows.push({ t: tr[i].t, pos: Math.abs(unwrap), eyeY: tr[i].cam[1] - med[1], gaze: 0 })
}
// speed from a centred 0.1 s window
for (let i = 0; i < rows.length; i++) {
  let a = i, b = i
  while (a > 0 && rows[i].t - rows[a].t < 0.05) a--
  while (b < rows.length - 1 && rows[b].t - rows[i].t < 0.05) b++
  rows[i].v = rows[b].t > rows[a].t ? (rows[b].pos - rows[a].pos) / (rows[b].t - rows[a].t) : 0
}
fs.writeFileSync(path.join(OUT, 'profile.csv'), 't,shaft_pos_m,shaft_speed_mps,eye_dy_m\n' + rows.map((r) => `${r.t.toFixed(4)},${r.pos.toFixed(4)},${r.v.toFixed(3)},${r.eyeY.toFixed(5)}`).join('\n'))

// svg plot
{
  const W = 900, H = 420, pad = 50
  const tMax = Math.max(...rows.map((r) => r.t), 1)
  const pMax = Math.max(...rows.map((r) => r.pos), 1)
  const vMax = Math.max(...rows.map((r) => r.v), 1)
  const eMax = Math.max(0.02, ...rows.map((r) => Math.abs(r.eyeY)))
  const X = (t) => pad + (t / tMax) * (W - 2 * pad)
  const line = (f, max, base = H - pad, span = H - 2 * pad) => rows.map((r, i) => `${i ? 'L' : 'M'}${X(r.t).toFixed(1)},${(base - (f(r) / max) * span).toFixed(1)}`).join(' ')
  const eyeLine = rows.map((r, i) => `${i ? 'L' : 'M'}${X(r.t).toFixed(1)},${(H / 2 - (r.eyeY / eMax) * 60).toFixed(1)}`).join(' ')
  const ticks = Array.from({ length: Math.floor(tMax) + 1 }, (_, i) => `<line x1="${X(i)}" y1="${pad}" x2="${X(i)}" y2="${H - pad}" stroke="#ddd"/><text x="${X(i)}" y="${H - pad + 16}" font-size="11" text-anchor="middle">${i}s</text>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="sans-serif"><rect width="100%" height="100%" fill="#fff"/>${ticks}
<path d="${line((r) => r.pos, pMax)}" fill="none" stroke="#1f6feb" stroke-width="2"/>
<path d="${line((r) => r.v, vMax)}" fill="none" stroke="#d1242f" stroke-width="2"/>
<path d="${eyeLine}" fill="none" stroke="#2da44e" stroke-width="1.5"/>
<text x="${pad}" y="20" font-size="13">Elevator ride (${LABEL}): blue = shaft travel (max ${pMax.toFixed(1)} m), red = speed (max ${vMax.toFixed(1)} m/s), green = eye dy (±${(eMax * 100).toFixed(1)} cm)</text></svg>`
  fs.writeFileSync(path.join(OUT, 'profile.svg'), svg)
}

// profile checks: speed rises monotonically to a plateau, holds, falls
const vmax = Math.max(...rows.map((r) => r.v))
const plateau = rows.filter((r) => r.v > 0.97 * vmax)
const plateauDur = plateau.length ? plateau.at(-1).t - plateau[0].t : 0
const firstMove = rows.find((r) => r.v > 0.05 * vmax)?.t ?? 0
const lastMove = [...rows].reverse().find((r) => r.v > 0.05 * vmax)?.t ?? 0
log(`ride 1: ${tr.length} frames over ${(tr.at(-1).t).toFixed(2)} s; gaze change without input ${maxGaze.toFixed(2)}°; max eye offset ${(maxOff * 100).toFixed(2)} cm`)
log(`shaft: travel ${rows.at(-1).pos.toFixed(2)} m, top speed ${vmax.toFixed(2)} m/s, moving ${firstMove.toFixed(2)}–${lastMove.toFixed(2)} s, at top speed for ${plateauDur.toFixed(2)} s`)
const fails = []
if (LABEL === 'after') {
  if (maxGaze > 0.5) fails.push(`camera swung ${maxGaze.toFixed(2)}° by itself`)
  if (maxOff > 0.03) fails.push(`eye offset ${(maxOff * 100).toFixed(1)} cm`)
  if (plateauDur < 0.6) fails.push(`no constant-speed phase (${plateauDur.toFixed(2)} s)`)
  if (firstMove < 1.2) fails.push(`car moved before the doors closed (${firstMove.toFixed(2)} s)`)
}

// ---------- ride 2: screenshot clip ----------
if (process.env.CLIP !== '0') {
  await enterCab()
  await page.click('[data-floor-btn="main"]')
  let n = 0
  const t0 = Date.now()
  while (Date.now() - t0 < 7000) {
    const r = await page.evaluate(() => { const r = window.__ride?.current; return r ? { t: r.t, phase: r.phase } : null })
    if (!r) break
    await page.screenshot({ path: path.join(OUT, `frame-${String(n++).padStart(2, '0')}-${r.t.toFixed(2)}s.png`) })
  }
  log('clip frames', n)
  await sleep(800)
  log('floor after ride 2', await S('s.floor'))
}

log('CONSOLE', errors.length ? '\n' + errors.join('\n') : 'clean')
if (errors.length) fails.push(`${errors.length} console errors`)
await browser.close()
if (fails.length) { console.log('FAIL:', fails.join('; ')); process.exit(1) }
console.log('PASS')
