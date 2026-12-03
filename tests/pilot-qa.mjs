#!/usr/bin/env node
/**
 * Pilot QA: both rides played live, screenshots of the pilot (TurnToCabin, ThrottlePush at takeoff, seated look-left at 20 s)
 * and cockpit performance samples in the live seated flight_in (18-22 s looking left at the pilot, then ahead) at deviceScaleFactor 2.
 * Usage: node tests/pilot-qa.mjs [baseUrl] [tag]   Env as tests/v5-flow.mjs (PW_CORE, CHROME); QA_OUT (default .qa-shots/pilot);
 * PILOT_GLB=<path> serves that file as /models/pilot.glb (e.g. the previous pilot, for a before/after comparison); DSF (default 2).
 * Texture memory = bytes allocated through texStorage2D/texImage2D (level 0 + mip chain), tallied per live WebGL texture.
 * Exit 1 on console errors (offline /api/* excepted).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const TAG = process.argv[3] ?? 'pilot'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'pilot')
fs.mkdirSync(OUT, { recursive: true })
const DSF = Number(process.env.DSF ?? 2)
const W = 1440, H = 900
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DSF })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
if (process.env.PILOT_GLB) {
  const body = fs.readFileSync(process.env.PILOT_GLB)
  await page.route('**/models/pilot.glb', (r) => r.fulfill({ status: 200, contentType: 'model/gltf-binary', body }))
}

// texture memory tally (WebGL2): bytes per live texture object
await page.addInitScript(() => {
  const BPP = { 0x8058: 4, 0x8c43: 4, 0x8051: 3, 0x8c41: 3, 0x881a: 8, 0x8814: 16, 0x822b: 2, 0x8229: 1, 0x8d62: 2, 0x81a6: 3, 0x88f0: 4, 0x8cad: 8, 0x8c3a: 4, 0x8c3d: 4, 0x8816: 1 }
  const mem = new Map()
  const bound = new Map()
  let unit = 0
  window.__texMem = () => { let b = 0; for (const v of mem.values()) b += v; return { count: mem.size, bytes: b } }
  const P = WebGL2RenderingContext.prototype
  const key = (target) => `${unit}:${target === 0x8513 || (target >= 0x8515 && target <= 0x851a) ? 0x8513 : target}`
  const oActive = P.activeTexture
  P.activeTexture = function (u) { unit = u; return oActive.call(this, u) }
  const oBind = P.bindTexture
  P.bindTexture = function (t, tex) { bound.set(key(t), tex); return oBind.call(this, t, tex) }
  const oDel = P.deleteTexture
  P.deleteTexture = function (tex) { mem.delete(tex); return oDel.call(this, tex) }
  const oStore = P.texStorage2D
  P.texStorage2D = function (target, levels, fmt, w, h) {
    const tex = bound.get(key(target))
    let b = 0, ww = w, hh = h
    for (let i = 0; i < levels; i++) { b += ww * hh * (BPP[fmt] ?? 4); ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1) }
    if (target === 0x8513) b *= 6
    if (tex) mem.set(tex, b)
    return oStore.call(this, target, levels, fmt, w, h)
  }
  const oImg = P.texImage2D
  P.texImage2D = function (target, level, fmt, ...rest) {
    const tex = bound.get(key(target))
    let w = 0, h = 0
    if (typeof rest[0] === 'number' && rest.length >= 5) { w = rest[0]; h = rest[1] } else { const src = rest.at(-1); w = src?.width ?? src?.videoWidth ?? 0; h = src?.height ?? src?.videoHeight ?? 0 }
    if (tex && level === 0) mem.set(tex, (mem.get(tex) && target !== 0x0de1 ? mem.get(tex) : 0) + w * h * (BPP[fmt] ?? 4) * (4 / 3))
    return oImg.call(this, target, level, fmt, ...rest)
  }
})

const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
const waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(50) } return false }
const ct = () => page.evaluate(() => window.__opening.state())
async function shotAt(name, t, file) {
  await waitFor(async () => { const s = await ct(); return s.cine === name && s.ct >= t }, 90000)
  await page.screenshot({ path: path.join(OUT, `${TAG}-${file}.png`) })
  console.log('shot', file)
}
async function perf(label, ms = 5000) {
  const r = await page.evaluate(async (ms) => {
    const info = window.__renderer?.info
    if (info) { info.autoReset = false; info.reset() }
    const dts = []
    let last = performance.now()
    const end = last + ms
    await new Promise((res) => { const f = (t) => { dts.push(t - last); last = t; if (t < end) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
    const n = dts.length
    const sorted = [...dts].sort((a, b) => a - b)
    const out = {
      frames: n, meanMs: +(dts.reduce((a, b) => a + b, 0) / n).toFixed(2), p95Ms: +sorted[Math.floor(n * 0.95)].toFixed(2),
      calls: info ? Math.round(info.render.calls / n) : null, tris: info ? Math.round(info.render.triangles / n) : null,
      geoms: info?.memory.geometries, textures: info?.memory.textures, programs: window.__renderer?.info?.programs?.length,
      texMB: +(window.__texMem().bytes / 1048576).toFixed(1), glTextures: window.__texMem().count,
      canvas: `${window.__renderer?.domElement.width}x${window.__renderer?.domElement.height}`,
    }
    if (info) { info.autoReset = true; info.reset() }
    return out
  }, ms)
  console.log('PERF', label, JSON.stringify(r))
  return r
}

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
await sleep(2500)
await page.click('.nn-btn--main')
await page.waitForSelector('.nn-dlg', { timeout: 30000 })
await sleep(1000)
await page.mouse.move(W / 2, H / 2)
await page.click('.nn-dlg .nn-btn--main') // YES
// flight_in: TurnToCabin 12.58 s, TurnBack 14.67 s, ThrottlePush 15.75 s (design/cinematics/flight_in.json)
await waitFor(async () => { const s = await ct(); return s.cine === 'flight_in' && s.ct >= 10 }, 90000)
await page.mouse.move(2, H / 2, { steps: 10 }) // look left at the pilot
await shotAt('flight_in', 13.4, 'in-13.4s-turn-to-cabin-left')
await shotAt('flight_in', 16.6, 'in-16.6s-throttle-push-left')
await shotAt('flight_in', 18, 'in-18s-seated-left')
// cockpit perf in the live seated flight (pilot in view): 18-22 s looking left, then ~23-27 s straight ahead
const left = await perf('flight_in-18-22s-look-left', 4000)
await page.screenshot({ path: path.join(OUT, `${TAG}-in-22s-seated-left.png`) })
await page.mouse.move(W / 2, H / 2, { steps: 10 })
await sleep(600)
const centre = await perf('flight_in-23-27s-centre', 4000)
await page.screenshot({ path: path.join(OUT, `${TAG}-in-27s-seated-centre.png`) })
await waitFor(async () => (await S('s.screen')) === 'play', 90000)
await sleep(1500)

// return trip: TurnToCabin 12.0 s, ThrottlePush 15.17 s (flight_out.json)
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'exit' } })))
await sleep(2000)
await page.click('text=/back to station/i')
await waitFor(async () => (await S('s.screen')) === 'leaving', 15000)
await page.mouse.move(W / 2, H / 2) // the seated look is relative to the pointer when the visitor sits down
await waitFor(async () => { const s = await ct(); return s.cine === 'flight_out' && s.ct >= 11.3 }, 90000)
await page.mouse.move(2, H / 2, { steps: 10 })
await shotAt('flight_out', 12.8, 'out-12.8s-turn-to-cabin-left')
await shotAt('flight_out', 16.0, 'out-16s-throttle-push-left')
await shotAt('flight_out', 20, 'out-20s-seated-left')
await waitFor(async () => (await page.evaluate(() => window.__opening.state().mode)) === 'title', 90000)
await sleep(1000)
fs.writeFileSync(path.join(OUT, `${TAG}-perf.json`), JSON.stringify({ dsf: DSF, left, centre }, null, 2))
console.log('console errors', errors.length, errors.slice(0, 5))
await browser.close()
process.exit(errors.length ? 1 : 0)
