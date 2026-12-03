#!/usr/bin/env node
/**
 * Seated co-pilot view + exterior shuttle frames, ceiling-glare metric, draw calls and frame time (dev server or `?qa` preview).
 * Usage: node tests/cockpit-view.mjs [baseUrl] [tag]
 * Env: PW_CORE, CHROME as tests/v5-flow.mjs; DSF device pixel ratio (default 2); Q = quality URL tier (high|ultra|medium|low) or 'auto'
 *      (default high); PERF=1 also measures frame time per pose (vsync unlocked); SHOTS=0 skips screenshots;
 *      QA_OUT (default .qa-shots/cockpit). Writes <tag>.json next to the PNGs.
 * Poses: flight_in / flight_out at 12 and 27.5 s looking ahead, 20 s looking left / right / up (free look while seated), and the
 * parked shuttle on the lab pad from outside (after the arrival). Per frame: green-dominant pixels in the ceiling band (G exceeds R and
 * B by > 12 in the top 0–24 % × 17–56 % of the frame, as astra's REPORT), mean luminance of that band and of the whole frame,
 * WebGL draw calls of one frame (all passes), the active tier, pixel ratio and MSAA samples.
 * Exit 1 on console errors (offline /api/* excepted).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'
import { holdSkip } from './lib/keys.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const PW = process.env.PW_CORE ?? 'C:/Users/willi/AppData/Local/Temp/pw/node_modules/playwright-core'
const require = createRequire(fs.existsSync(PW) ? path.join(PW, 'x.js') : import.meta.url)
const { chromium } = require(fs.existsSync(PW) ? PW : 'playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const TAG = process.argv[3] ?? 'shot'
const DSF = +(process.env.DSF ?? 2)
const Q = process.env.Q ?? 'high'
const PERF = process.env.PERF === '1'
const SHOTS = process.env.SHOTS !== '0'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'cockpit')
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const W = 1440, H = 900
const args = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding']
if (PERF) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit')
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DSF })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway|\/api\//.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

const url = new URL(BASE)
if (Q !== 'auto') url.searchParams.set('q', Q)
url.searchParams.set('qa', '') // test hooks in production builds too (src/state/qa.ts); no effect in dev
await enterLab(page, url.toString())
await page.waitForSelector('.nn-title', { timeout: 30000 })
await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
await sleep(2500)
await page.addStyleTag({ content: '.nn-title, .nn-hud, .nn-skip, .nn-cap, .nn-lb { visibility: hidden !important }' })

// count real GL draws of one frame (scene + every postprocessing pass)
await page.evaluate(() => {
  const gl = window.__renderer.getContext()
  const P = (window.__draws = { n: 0, on: false })
  for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const o = gl[f].bind(gl)
    gl[f] = (...a) => { if (P.on) P.n++; return o(...a) }
  }
})
const drawsOneFrame = () => page.evaluate(() => new Promise((res) => {
  const P = window.__draws
  requestAnimationFrame(() => { P.n = 0; P.on = true; requestAnimationFrame(() => { P.on = false; res(P.n) }) })
}))
const glInfo = () => page.evaluate(() => {
  const r = window.__renderer, q = window.__quality
  const tierSpec = q ? (q.spec ?? null) : null
  return { tier: q?.tier, tierName: tierSpec?.name, msaa: tierSpec?.msaa, pixelRatio: r.getPixelRatio(), canvas: [r.domElement.width, r.domElement.height] }
})
const metrics = (png) => page.evaluate(async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
  const w = 480, h = 300
  const k = document.createElement('canvas'); k.width = w; k.height = h
  const g = k.getContext('2d'); g.drawImage(img, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h).data
  const x0 = Math.round(w * 250 / 1440), x1 = Math.round(w * 800 / 1440), y1 = Math.round(h * 220 / 900)
  let green = 0, n = 0, lb = 0, la = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, R = d[i], G = d[i + 1], B = d[i + 2]
    const L = 0.2126 * R + 0.7152 * G + 0.0722 * B
    la += L
    if (x >= x0 && x < x1 && y < y1) { n++; lb += L; if (G - R > 12 && G - B > 12) green++ }
  }
  return { greenPct: +(100 * green / n).toFixed(2), bandLuma: +(lb / n).toFixed(1), frameLuma: +(la / (w * h)).toFixed(1) }
}, png.toString('base64'))
async function frameTimes(ms = 5000) {
  return page.evaluate((ms) => new Promise((res) => {
    const dts = [], gpu = []
    let last = performance.now()
    const end = last + ms
    const tick = (t) => {
      dts.push(t - last); last = t
      const g = window.__frameGpu?.ms; if (g != null) gpu.push(g)
      if (t < end) requestAnimationFrame(tick); else res({ dts: dts.slice(3), gpu: gpu.slice(3) })
    }
    requestAnimationFrame(tick)
  }), ms)
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null }

const results = []
async function record(name, file) {
  await sleep(2500) // mouse smoothing / exposure easing
  const r = { name, ...(await glInfo()), draws: await drawsOneFrame() }
  if (SHOTS) {
    const png = await page.screenshot({ path: path.join(OUT, file) })
    Object.assign(r, await metrics(png))
    r.file = path.relative(ROOT, path.join(OUT, file)).replaceAll('\\', '/')
  }
  if (PERF) {
    const f = await frameTimes()
    Object.assign(r, { frames: f.dts.length, dtP50: pct(f.dts, 0.5), dtP95: pct(f.dts, 0.95), gpuP50: pct(f.gpu, 0.5), gpuP95: pct(f.gpu, 0.95) })
  }
  results.push(r)
  console.log(JSON.stringify(r))
}
async function seat(name, t, mx, my, file) {
  await page.mouse.move(W / 2, H / 2)
  await sleep(1500)
  await page.evaluate(([n, tt]) => window.__opening.cine(n, tt), [name, t])
  await sleep(1200)
  await page.mouse.move(mx, my, { steps: 8 })
  await record(`${name}@${t}${mx !== W / 2 || my !== H / 2 ? ` look(${mx},${my})` : ''}`, file)
}
for (const name of ['flight_in', 'flight_out']) {
  for (const t of [12, 27.5]) await seat(name, t, W / 2, H / 2, `${TAG}-${name}-${t}s.png`)
  await seat(name, 20, 2, H / 2, `${TAG}-${name}-20s-look-left.png`)
  await seat(name, 20, W - 2, H / 2, `${TAG}-${name}-20s-look-right.png`)
  await seat(name, 20, W / 2, 2, `${TAG}-${name}-20s-look-up.png`)
}

// exterior: run the arrival to the lab pad, then look back at the parked shuttle from the rooftop
const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
const waitS = async (expr, want, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await S(expr)) === want) return; await sleep(200) } throw new Error(`timeout ${expr} → ${want}`) }
await enterLab(page, url.toString())
await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
await page.click('.nn-btn--main')
await waitS('s.screen', 'boarding')
await sleep(800)
await page.click('.nn-dlg .nn-btn--main')
await page.waitForFunction(() => window.__opening?.state().mode === 'cine', null, { timeout: 60000 })
await sleep(600)
await holdSkip(page)
await waitS('s.screen', 'play')
await waitS('s.floor', 'rooftop', 5000)
await page.addStyleTag({ content: '.nn-hud, .nn-cap, .nn-lb, [data-testid="look-overlay"] { visibility: hidden !important }' })
await page.evaluate(() => {
  const gl = window.__renderer.getContext()
  if (window.__draws && gl.__wrapped) return
  const P = (window.__draws = { n: 0, on: false }); gl.__wrapped = true
  for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const o = gl[f].bind(gl)
    gl[f] = (...a) => { if (P.on) P.n++; return o(...a) }
  }
})
await sleep(3000)
for (const [i, p] of [{ yaw: Math.PI, pitch: -0.05 }, { yaw: Math.PI - 0.5, pitch: -0.1 }].entries()) {
  await page.evaluate((p) => Object.assign(window.__pose.current, p), p)
  await record(`pad exterior ${i + 1} (screen ${await S('s.screen')}, floor ${await S('s.floor')})`, `${TAG}-pad-exterior-${i + 1}.png`)
}

fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ tag: TAG, base: url.toString(), dsf: DSF, q: Q, perf: PERF, results, errors }, null, 2))
console.log('console errors', errors.length, errors.slice(0, 3))
await browser.close()
process.exit(errors.length ? 1 : 0)
