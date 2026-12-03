#!/usr/bin/env node
/**
 * v5 end-to-end click-through (desktop) with Playwright.
 * Usage: node tests/v5-flow.mjs [baseUrl]   (default http://127.0.0.1:5173, run `npm run dev` first)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, GL=swiftshader to force software GL,
 *      QA_VIEWPORT=1920x1080 (default 1440x900). Enters through the About page's "Visit my lab" button (tests/lib/enter-lab.mjs).
 * Screenshots → .qa-shots/ ; prints console errors and renderer.info samples.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const gl = process.env.GL === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)
const T0 = Date.now()

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...gl, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const [VW, VH] = (process.env.QA_VIEWPORT ?? '1440x900').split('x').map(Number) // e.g. QA_VIEWPORT=1920x1080
const page = await browser.newPage({ viewport: { width: VW, height: VH } })
const consoleMsgs = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleMsgs.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => consoleMsgs.push(`pageerror: ${e.message}`))
page.on('requestfailed', (r) => { if (!r.url().includes('/api/')) consoleMsgs.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`) })
page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/')) consoleMsgs.push(`http ${r.status()}: ${r.url()}`) })

// expose the renderer for draw-call stats
await page.addInitScript(() => {
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (t, o) {
    const c = orig.call(this, t, o)
    if (c && (t === 'webgl2' || t === 'webgl')) window.__gl = c
    return c
  }
  // count draw calls ourselves (renderer.info resets per frame)
  window.__fps = { frames: 0, t0: performance.now() }
  const tick = () => { window.__fps.frames++; requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
})

const shot = async (name) => { await page.screenshot({ path: path.join(OUT, name) }); log('shot', name) }
const S = async (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
const fps = async (label, ms = 3000) => {
  const r = await page.evaluate(async (ms) => {
    const info = window.__renderer?.info
    if (info) { info.autoReset = false; info.reset() }
    const f0 = window.__fps.frames, t0 = performance.now()
    await new Promise((r) => setTimeout(r, ms))
    const n = window.__fps.frames - f0
    const fps = (n * 1000) / (performance.now() - t0)
    const out = { fps: +fps.toFixed(1), callsPerFrame: info ? Math.round(info.render.calls / Math.max(1, n)) : null, trisPerFrame: info ? Math.round(info.render.triangles / Math.max(1, n)) : null, geoms: info?.memory?.geometries, tex: info?.memory?.textures, programs: window.__renderer?.info?.programs?.length }
    if (info) { info.autoReset = true; info.reset() }
    return out
  }, ms)
  log('PERF', label, JSON.stringify(r))
  perf.push({ label, ...r })
  return r
}
const perf = []
const teleport = (target) => page.evaluate((t) => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: t } })), target)
const mode = () => page.evaluate(() => window.__opening?.state().mode)
async function waitFor(fn, ms, label) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(250) }
  log('TIMEOUT', label); return false
}

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await waitFor(async () => (await S('s.worldReady')), 60000, 'worldReady')
await sleep(2500)
await fps('title/station')
await shot('01-title.png')

await page.click('.nn-btn--main')
log('clicked ENTER')
await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
await sleep(1500)
await shot('02-researcher-ask.png')
await page.click('.nn-dlg .nn-btn--main')
log('YES')
await waitFor(async () => (await mode()) === 'cine', 60000, 'cine start')
const tc = Date.now()
const at = async (t) => { const w = tc + t * 1000 - Date.now(); if (w > 0) await sleep(w) }
await at(4.4); await shot('03-pilot-caption.png')
log('caption', JSON.stringify(await S('s.caption')))
await at(7.5); await shot('04-wings-deployed.png')
await fps('flight', 3000)
await at(14); await shot('05-flight-late.png')
await at(18.2); await shot('05b-landing.png')
await at(20.3); await shot('06-walkoff.png')
await waitFor(async () => (await S('s.screen')) === 'play', 40000, 'play')
log('screen play', JSON.stringify(await page.evaluate(() => window.__pose?.current)))
await sleep(1500)
await shot('07-after-walkoff.png')

log('lab.glb in use', await page.evaluate(() => !!window.__lab), 'L2 glb', await page.evaluate(() => !!window.__l2?.glb))
// L1: walk in via teleport to lab stations
await teleport('skills'); await sleep(2500)
await shot('08-lab-hall.png')
await fps('L1 hall')
await teleport('project-screen'); await sleep(2500)
await shot('09-lab-project-screen.png')
log('near/focus', JSON.stringify(await S('[s.nearStation, s.focusedStation, s.floor]')))

// elevator
await teleport('trapdoor'); await sleep(1500)
const panel = await page.$('[data-testid="elevator-panel"]')
log('panel open', !!panel)
await shot('10-elevator-panel.png')
await page.click('[data-floor-btn="l2"]')
await sleep(2000); await shot('11-elevator-ride.png')
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end')
await sleep(1500)
log('L2 pose', JSON.stringify(await page.evaluate(() => window.__pose?.current)))
await shot('12-l2-arrive.png')
await fps('L2')
// look up
await page.evaluate(() => { const p = window.__pose.current; p.pitch = 1.35 })
await sleep(800); await shot('13-l2-sky-up.png')
await page.evaluate(() => { const p = window.__pose.current; p.pitch = 0.05 })
// telescope: move to stand point and press E
await page.evaluate(() => { const L = window.__l2, p = window.__pose.current; p.x = L.scopeStand[0]; p.z = L.scopeStand[2] + 0.3; p.yaw = 0 })
await sleep(800)
await page.mouse.click(720, 450).catch(() => {})
await page.keyboard.press('KeyE'); await sleep(3000)
await shot('14-telescope-1.png')
await page.keyboard.press('KeyE'); await sleep(2500)
await shot('15-telescope-2.png')
await page.keyboard.press('KeyE'); await sleep(2500)
await shot('16-telescope-3.png')
await page.keyboard.press('KeyQ'); await sleep(2000) // leave the telescope (Q; Esc only releases the mouse)
await shot('17-telescope-left.png')
// back to elevator via call button → B1
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride'))); await sleep(1500)
log('panel open (L2)', !!(await page.$('[data-testid="elevator-panel"]')))
await page.click('[data-floor-btn="basement"]').catch((e) => log('B1 click fail', e.message))
await sleep(2000); await shot('18-b1-elevator.png')
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end B1')
await sleep(1500); await shot('19-b1-server-room.png')
await fps('B1')
log('floor', await S('s.floor'))
// back up to L1 and exit
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride'))); await sleep(1500)
await page.click('[data-floor-btn="main"]').catch((e) => log('L1 click fail', e.message))
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end L1')
await sleep(1500); await shot('20-back-l1.png')
await teleport('exit'); await sleep(2000)
await shot('20b-exit-rooftop.png')
await page.click('text=/back to station/i')
await waitFor(async () => (await S('s.screen')) === 'leaving', 15000, 'leaving')
const tl = Date.now()
const atl = async (t) => { const w = tl + t * 1000 - Date.now(); if (w > 0) await sleep(w) }
await atl(8); await shot('21-return-flight.png')
await atl(19.6); await shot('22-return-walkoff.png')
// flight_out front-quarter exterior: wings fold → deploy (21.0–23.8 s) → deployed
await atl(20.8); await shot('22a-front-quarter-folded.png')
await atl(22.2); await shot('22b-wings-deploying.png')
await atl(23.7); await shot('22c-wings-deployed.png')
await waitFor(async () => (await S('s.screen')) === 'title', 40000, 'title again')
await sleep(1500); await shot('23-back-at-station.png')

fs.writeFileSync(path.join(OUT, 'flow-report.json'), JSON.stringify({ perf, console: consoleMsgs }, null, 2))
log('CONSOLE', consoleMsgs.length ? '\n' + consoleMsgs.join('\n') : 'clean')
await browser.close()
process.exit(consoleMsgs.some((m) => !m.startsWith('warning')) ? 1 : 0)
