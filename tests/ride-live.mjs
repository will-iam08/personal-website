#!/usr/bin/env node
/**
 * Both shuttle rides played live (no skips), desktop, Playwright, dev server (uses the dev hook window.__opening).
 * Usage: node tests/ride-live.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME); QA_OUT (default .qa-shots/ride-final).
 * Traces the camera every animation frame from YES to the rooftop hand-off and from the lab exit to the title view, and reports:
 * the largest per-frame eye jump and gaze turn, the walking speed once the ramp opens (0.25 s windows), and whether the
 * departing shuttle is still visible during the glide home. Screenshots at fixed cinematic times. Exit 1 on console errors
 * (offline /api/* excepted), an eye jump > 0.5 m in one frame, or a gaze turn > 6° in one frame.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'ride-final')
fs.mkdirSync(OUT, { recursive: true })
// opening space → world (src/world/opening/skyline.ts OPEN_OFFSET): the state's ship position is in opening space, the camera in world
const OPEN_OFFSET = [-62, -11.5, 300.8]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
const waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(100) } return false }

const startTrace = () => page.evaluate(() => {
  window.__trace = []
  const f = () => { if (!window.__trace) return; const s = window.__opening.state(); window.__trace.push({ t: performance.now(), screen: window.__store.getState().screen, ...s }); requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
const stopTrace = () => page.evaluate(() => { const t = window.__trace; window.__trace = null; return t })
async function shotsAt(name, times) {
  for (const t of times) {
    await waitFor(async () => { const s = await page.evaluate(() => window.__opening.state()); return s.cine === name && s.ct >= t }, 90000)
    await page.screenshot({ path: path.join(OUT, `${name}-${t.toFixed(1).padStart(4, '0')}s.png`) })
  }
}
function analyse(label, tr, rampOpen) {
  let jump = { d: 0, t: 0, at: '' }, turn = { d: 0, t: 0, at: '' }
  for (let i = 1; i < tr.length; i++) {
    const a = tr[i - 1], b = tr[i]
    // in flight the eye rides the moving shuttle: measure the eye's motion relative to the shuttle (raw when parked / not in a ride)
    const rel = a.cine && b.cine && a.shipVisible && b.shipVisible && Math.hypot(...[0, 1, 2].map((k) => a.cam[k] - a.ship[k] - OPEN_OFFSET[k])) < 15
    const d = Math.hypot(...[0, 1, 2].map((k) => (a.cam[k] - b.cam[k]) - (rel ? a.ship[k] - b.ship[k] : 0)))
    const g = Math.acos(Math.min(1, a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2])) * 180 / Math.PI
    const where = `${b.screen}/${b.mode}${b.ct != null ? ' ct=' + b.ct.toFixed(2) : ''}`
    if (d > jump.d) jump = { d, at: where }
    if (g > turn.d) turn = { d: g, at: where }
  }
  // walking speed after the ramp opens (eye in world space; the shuttle is parked)
  let walk = { v: 0, at: '' }
  const w = tr.filter((x) => x.cine && x.ct >= rampOpen)
  for (let i = 0, j = 0; i < w.length; i++) {
    while (j < w.length && w[j].t - w[i].t < 250) j++
    if (j >= w.length) break
    const a = w[i], b = w[j]
    const v = Math.hypot(a.cam[0] - b.cam[0], a.cam[2] - b.cam[2]) / ((b.t - a.t) / 1000)
    if (v > walk.v && a.cine === b.cine) walk = { v, at: `ct=${a.ct.toFixed(2)}` }
  }
  const fps = tr.length / ((tr.at(-1).t - tr[0].t) / 1000)
  console.log(`${label}: ${tr.length} frames (${fps.toFixed(0)} fps); max eye jump/frame (relative to the shuttle in flight) ${jump.d.toFixed(3)} m @${jump.at}; max gaze turn/frame ${turn.d.toFixed(2)}° @${turn.at}; max horizontal walk speed after ramp-open ${walk.v.toFixed(2)} m/s @${walk.at}`)
  return { jump: jump.d, turn: turn.d }
}

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
await sleep(2500)
await page.click('.nn-btn--main')
await page.waitForSelector('.nn-dlg', { timeout: 30000 })
await sleep(1000)
await startTrace()
await page.click('.nn-dlg .nn-btn--main') // YES
await sleep(3500); await page.screenshot({ path: path.join(OUT, 'board-0-platform-walk.png') })
await sleep(2200); await page.screenshot({ path: path.join(OUT, 'board-1-ramp.png') })
await shotsAt('flight_in', [1, 4, 8.8, 12, 16, 20, 24, 27.5, 29.5, 31, 32.2, 33.5, 36.5, 39.5, 41.5, 42.5, 43.1, 48, 51.8])
await waitFor(async () => (await S('s.screen')) === 'play', 20000)
await sleep(1500)
await page.screenshot({ path: path.join(OUT, 'flight_in-handoff-play.png') })
const tin = await stopTrace()
fs.writeFileSync(path.join(OUT, 'trace-in.json'), JSON.stringify(tin))
const rin = analyse('flight_in (YES walk → rooftop play)', tin, 29.04)

// return trip
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'exit' } })))
await sleep(2000)
await page.click('text=/back to station/i')
await waitFor(async () => (await S('s.screen')) === 'leaving', 15000)
await startTrace()
await shotsAt('flight_out', [1, 5, 11, 16, 22, 27, 29, 31, 32.5, 36, 40, 42.5, 44, 46, 49, 52, 53.8])
await waitFor(async () => (await page.evaluate(() => window.__opening.state().mode)) === 'title', 15000)
for (const ms of [300, 900, 1500]) { await sleep(ms === 300 ? 300 : 600); await page.screenshot({ path: path.join(OUT, `flight_out-home-${ms}ms.png`) }) }
await sleep(1500)
await page.screenshot({ path: path.join(OUT, 'flight_out-home-done.png') })
const tout = await stopTrace()
fs.writeFileSync(path.join(OUT, 'trace-out.json'), JSON.stringify(tout))
const rout = analyse('flight_out (lab exit → title glide)', tout, 28.79)
const ti = tout.findIndex((x) => x.mode === 'title')
const vis = tout.slice(ti).map((x) => x.shipVisible)
console.log(`  shuttle visible for the first ${vis.indexOf(false)} title frames (${((tout[ti + Math.max(0, vis.indexOf(false))].t - tout[ti].t) / 1000).toFixed(2)} s), hidden afterwards: ${vis.indexOf(false) >= 0 && vis.slice(vis.indexOf(false)).every((v) => !v)}; ship at hide ${JSON.stringify(tout[ti + vis.indexOf(false) - 1]?.ship?.map((v) => +v.toFixed(1)))}`)
console.log('console errors', errors.length, errors.slice(0, 5))
await browser.close()
process.exit(errors.length || rin.jump > 0.5 || rout.jump > 0.5 || rin.turn > 6 || rout.turn > 6 ? 1 : 0)
