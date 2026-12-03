#!/usr/bin/env node
/**
 * District 03 trial (?d03=1): the glazing emission follows the seated-view blend with no pop.
 * Plays flight_in live (pointer centred) from FROM s to TO s, samples window.__opening.seat() every frame-ish
 * (seatView, glazing emissiveIntensity) and screenshots a few frames while the blend is moving in and out.
 * Usage: node tests/d03-glazing-blend.mjs [baseUrl]   (dev server; dev-only __opening hooks)
 * Env: PW_CORE, CHROME as tests/v5-flow.mjs; QA_OUT (default .qa-shots/d03); DPR (default 2); CINE (flight_in); FROM / TO;
 *      FREEZE=t holds the camera at t and watches the seat-in ease there (the tower is out of frame at the live seat-in / seat-out).
 * Exit 1 on console errors, on glazing != 1 + 1.625 * seatView, or on a glazing slope above RATE_MAX per wall-clock second
 * (seatView eases at most 1.6 /s, so the glazing at most 1.625 * 1.6 = 2.6 /s; a pop would show as a far larger slope between samples).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'd03')
const DPR = Number(process.env.DPR ?? 2)
const CINE = process.env.CINE ?? 'flight_in'
const FROM = Number(process.env.FROM ?? 6)
const TO = Number(process.env.TO ?? 33)
/** FREEZE=t: hold the cinematic at t (camera fixed, e.g. 15.5 with the tower in view) and watch the blend ease 0 -> 1 there instead */
const FREEZE = process.env.FREEZE ? Number(process.env.FREEZE) : null
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const W = 1440, H = 900
const RATE_MAX = 1.625 * 1.6 * 1.05
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await enterLab(page, `${BASE}/?d03=1`)
await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
await page.waitForFunction(() => window.__opening.seat().glazing !== null, null, { timeout: 30000 })
await page.addStyleTag({ content: '.nn-title, .nn-hud, .nn-skip { visibility: hidden !important }' })
await page.mouse.move(W / 2, H / 2)
await sleep(1000)
await page.evaluate(([c, t, play]) => window.__opening.cine(c, t, play), [CINE, FREEZE ?? FROM, FREEZE === null])
const tag = FREEZE === null ? CINE : `${CINE}-frozen${FREEZE}s`
const w0 = Date.now()

const samples = []
const shots = []
let lastShotSv = -1, lastShotAt = 0
for (;;) {
  const s = await page.evaluate(() => ({ ct: window.__opening.state().ct, ...window.__opening.seat() }))
  s.wall = (Date.now() - w0) / 1000
  samples.push(s)
  const done = FREEZE === null ? s.ct >= TO : s.seatView > 0.995 || s.wall > 10
  if (done && FREEZE === null) break
  // a frame whenever the blend has moved >= 0.15 since the last one (and is mid-transition), at most every 250 ms
  // (frozen: also the very first frame, still standing-grade, and the settled one)
  const mid = (s.seatView > 0.01 && s.seatView < 0.99) || (FREEZE !== null && (samples.length === 1 || done))
  if (mid && (done || (Math.abs(s.seatView - lastShotSv) >= 0.15 && Date.now() - lastShotAt > 250))) {
    const file = `d03-blend-${tag}-${(FREEZE === null ? s.ct : s.wall).toFixed(2)}s-sv${s.seatView.toFixed(2)}.png`
    await page.screenshot({ path: path.join(OUT, file) })
    const after = await page.evaluate(() => window.__opening.seat())
    shots.push({ file, ct: s.ct, seatView: s.seatView, glazing: s.glazing, glazingAfterShot: after.glazing })
    lastShotSv = s.seatView
    lastShotAt = Date.now()
  }
  if (done) break
  await sleep(40)
}
await browser.close()

let maxStep = 0, maxRate = 0, maxFormulaErr = 0, maxSv = 0
for (let i = 0; i < samples.length; i++) {
  const s = samples[i]
  maxSv = Math.max(maxSv, s.seatView)
  // the hook reads seatView after this frame's grade update, so glazing and seatView come from the same frame
  maxFormulaErr = Math.max(maxFormulaErr, Math.abs(s.glazing - (1 + 1.625 * s.seatView)))
  if (i) {
    const step = Math.abs(s.glazing - samples[i - 1].glazing)
    maxStep = Math.max(maxStep, step)
    if (s.wall > samples[i - 1].wall) maxRate = Math.max(maxRate, step / (s.wall - samples[i - 1].wall))
  }
}
const summary = {
  cine: CINE, freeze: FREEZE, from: FROM, to: TO, dpr: DPR, samples: samples.length, maxSeatView: maxSv,
  glazingRange: [Math.min(...samples.map((s) => s.glazing)), Math.max(...samples.map((s) => s.glazing))],
  effectiveEmissionRange: [0.8 * Math.min(...samples.map((s) => s.glazing)), 0.8 * Math.max(...samples.map((s) => s.glazing))],
  maxFormulaErr, maxSampleStep: maxStep, maxRatePerS: maxRate, shots, errors,
}
fs.writeFileSync(path.join(OUT, `d03-blend-${tag}.json`), JSON.stringify({ ...summary, samples }, null, 2))
console.log(JSON.stringify(summary, null, 2))
process.exit(errors.length || maxFormulaErr > 1e-6 || maxRate > RATE_MAX ? 1 : 0)
