#!/usr/bin/env node
/**
 * L2 terrace test (desktop, Playwright, dev server): walk from the observatory interior out onto the terrace and into its rails,
 * then look west at the city from the authored terrace eye and measure what the city costs.
 * Usage: node tests/l2-terrace.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME, GL); QA_OUT (default .qa-shots/landings);
 *        W, H (default 1440x900), DSF (default 2), PARAMS (extra query, default q=ultra so the canvas really renders at DSF).
 * Walks with the real controls (W held, heading set on the pose) along astra's sampled access route (TERRACE_HANDOFF.md):
 * lift landing (0,4.05) -> (-4.2575,3.8) -> (-4.2575,9.4) -> (-7.6,9.4), local to the observatory at (600,-30,0).
 * Then pushes into the west, south and east rails and the north void edge of the deck for 3 s each; each must stop the visitor
 * on the deck: no sample may cross an edge plane (x in [-10.8,-1.2], z in [7.3,12]); the exact stop point is only logged
 * (sliding along the rail is fine). Walks back indoors at the end.
 * The west view is measured with the city on and off: draw calls per frame (counted on the GL context), GPU ms (timer query)
 * and frame interval. Checks the roof is open (Ceiling raft / light_inset_sand hidden). Fails on console errors, a visible roof node, a route leg that stalls, or a push that leaves the deck.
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
const W = +(process.env.W ?? 1440), H = +(process.env.H ?? 900), DSF = +(process.env.DSF ?? 2)
const PARAMS = process.env.PARAMS ?? 'q=ultra'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landings')
const TAG = `${W}x${H}@${DSF}`
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const gl = process.env.GL === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...gl, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF })
// count draw calls per animation frame on every WebGL context (the page has one live renderer)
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
const OX = 600
const pose = () => page.evaluate(() => { const p = window.__pose.current; return { x: p.x, y: p.y, z: p.z, yaw: p.yaw } })
const local = (p) => ({ x: p.x - OX, z: p.z })
const fmt = (p) => `(${(p.x - OX).toFixed(2)}, ${p.z.toFixed(2)})`

await enterLab(page, `${BASE}/?${PARAMS}`)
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
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'skills' } })))
await sleep(1200)

// ride to L2
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride')))
await waitFor(async () => !!(await page.$('[data-testid="elevator-panel"]')), 5000, 'panel')
await sleep(1600)
await page.click('[data-floor-btn="l2"]')
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end')
await waitFor(async () => page.evaluate(() => window.__l2?.glb && !!window.__l2?.terrace && !!window.__scene?.getObjectByName('l2-city')?.children.length), 20000, 'observatory.glb + city')
await sleep(1500)
log('on L2 at', fmt(await pose()), 'terrace spawn', JSON.stringify(await page.evaluate(() => window.__l2.terrace)))

const setHeading = (yaw, pitch = 0) => page.evaluate(([y, p]) => { const q = window.__pose.current; q.yaw = y; q.pitch = p }, [yaw, pitch])
/** walk (W held) toward local (tx,tz); returns true when within 0.25 m, false if it stops making progress */
async function walkTo(tx, tz, label) {
  let last = await pose(), still = 0
  await page.keyboard.down('KeyW')
  try {
    for (let i = 0; i < 200; i++) {
      const p = await pose()
      const dx = tx + OX - p.x, dz = tz - p.z
      if (Math.hypot(dx, dz) < 0.25) return true
      await setHeading(Math.atan2(-dx, -dz))
      await sleep(60)
      const q = await pose()
      if (Math.hypot(q.x - last.x, q.z - last.z) < 0.01) { if (++still > 12) { fails.push(`${label}: stalled at ${fmt(q)}`); return false } } else still = 0
      last = q
    }
  } finally {
    await page.keyboard.up('KeyW')
  }
  fails.push(`${label}: did not arrive`)
  return false
}
/**
 * push into an edge for 3 s facing `yaw`. Deterministic: the only assertion is that no 100 ms sample ever crosses a deck
 * edge plane (x in [-10.8,-1.2], z in [7.3,12]). Where it ends up and whether it still slides or closes the last few cm
 * depend on frame timing, so the last-second progress into the rail and along it are only logged.
 * Returns the end local position.
 */
async function push(yaw, label) {
  await setHeading(yaw)
  await page.keyboard.down('KeyW')
  const samples = []
  for (let i = 0; i < 30; i++) { await sleep(100); samples.push(local(await pose())) }
  await page.keyboard.up('KeyW')
  const end = samples.at(-1), mid = samples[19]
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
  const into = (end.x - mid.x) * fx + (end.z - mid.z) * fz
  const slide = Math.hypot(end.x - mid.x, end.z - mid.z)
  const crossed = samples.find((s) => !(s.x >= -10.8 && s.x <= -1.2 && s.z >= 7.3 && s.z <= 12))
  log(`push ${label}: end (${end.x.toFixed(2)}, ${end.z.toFixed(2)}), last-second progress into the rail ${into.toFixed(3)} m, slide ${slide.toFixed(3)} m, crossed ${crossed ? 'YES' : 'no'}`)
  // progress into the rail is logged only: arriving a frame late leaves a few cm still closing at the end (timing-dependent)
  if (crossed) fails.push(`push ${label}: crossed the deck edge at (${crossed.x.toFixed(2)}, ${crossed.z.toFixed(2)})`)
  return end
}
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}-${TAG}.png`) })

// 0. roof toggle: the ceiling raft and its warm strips are hidden so the sky shows overhead (ObservatoryL2 roof-open rule)
{
  const roof = await page.evaluate(() => {
    const out = []
    window.__scene.getObjectByName('pw-l2-deck').traverse((o) => { if (/^Ceiling[ _]+raft|^PressureShell[ _]+light_inset_sand/i.test(o.name)) out.push([o.name, o.visible]) })
    return out
  })
  log('roof nodes', JSON.stringify(roof))
  if (!roof.some(([n]) => /raft/i.test(n))) fails.push('roof: no Ceiling raft node')
  if (!roof.some(([n]) => /inset_sand/i.test(n))) fails.push('roof: no light_inset_sand node')
  if (roof.some(([, v]) => v)) fails.push('roof: a roof node is still visible')
  await setHeading(0, 0.75)
  await sleep(500)
  await shot('terrace-00-roof-up')
}
// 1. indoor -> deck along the access route, capturing the way out
await setHeading(Math.PI / 2 + 0.6, -0.05)
await sleep(400)
await shot('terrace-01-indoor')
await walkTo(-4.2575, 3.8, 'leg 1 lift -> neck line')
await setHeading(Math.PI, -0.05) // face +Z: through the opened rear wall toward the deck
await sleep(400)
await shot('terrace-02-neck')
await walkTo(-4.2575, 6.6, 'leg 2a into the neck')
await walkTo(-4.2575, 9.4, 'leg 2b neck -> deck')
await setHeading(Math.PI / 2, -0.05)
await sleep(400)
await shot('terrace-03-on-deck')
await walkTo(-7.6, 9.4, 'leg 3 to the terrace spawn')
log('at terrace spawn', fmt(await pose()))

// 2. the rails and the void stop the visitor
const west = await push(Math.PI / 2, 'west rail')
await setHeading(Math.PI / 2, -0.35)
await sleep(400)
await shot('terrace-04-west-rail')
await push(Math.PI, 'south rail')
await setHeading(Math.PI, -0.35)
await sleep(300)
await shot('terrace-05-south-rail')
await walkTo(-9.6, 9.4, 'back to mid deck')
await push(0, 'north edge (void / rear wall)')
await walkTo(-3.0, 10.0, 'to the east side')
await push(-Math.PI / 2, 'east rail')
log('west rail stop x =', west.x.toFixed(2))

// 3. west view from the authored eye (CamTerraceCity = spawn + 1.65 m), with and without the city, + cost
await page.evaluate(() => { const t = window.__l2.terrace; Object.assign(window.__pose.current, { x: t.x, z: t.z, yaw: t.yaw, pitch: 0 }) })
await sleep(1500)
const camInfo = await page.evaluate(() => window.__opening.state())
log('west view cam', camInfo.cam.map((v) => v.toFixed(2)).join(','), 'dir', camInfo.dir.map((v) => v.toFixed(2)).join(','))
await shot('terrace-06-west-view')
async function measure(label) {
  await page.evaluate(() => { const d = window.__draws; d.frames = []; d.rec = true; window.__gpuS = []; const f = () => { if (!window.__draws.rec) return; const g = window.__frameGpu; if (g && g.ms != null) window.__gpuS.push(g.ms); requestAnimationFrame(f) }; requestAnimationFrame(f) })
  await sleep(4000)
  const r = await page.evaluate(() => { const d = window.__draws; d.rec = false; return { frames: d.frames, gpu: window.__gpuS, tier: window.__quality?.tier, canvas: [window.__renderer.domElement.width, window.__renderer.domElement.height], prog: window.__renderer.info.programs?.length } })
  const fr = r.frames.slice(5)
  const draws = fr.map((f) => f.n).filter((n) => n > 0).sort((a, b) => a - b)
  const dts = fr.slice(1).map((f, i) => f.ts - fr[i].ts).sort((a, b) => a - b)
  const gpu = r.gpu.slice(5).sort((a, b) => a - b)
  const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null)
  const res = { label, draws_p50: q(draws, 0.5), draws_max: draws.at(-1), frame_ms_p50: +q(dts, 0.5)?.toFixed(2), frame_ms_p95: +q(dts, 0.95)?.toFixed(2), gpu_ms_p50: gpu.length ? +q(gpu, 0.5).toFixed(2) : null, gpu_ms_p95: gpu.length ? +q(gpu, 0.95).toFixed(2) : null, frames: fr.length, tier: r.tier, canvas: r.canvas }
  log('measure', JSON.stringify(res))
  return res
}
const withCity = await measure('city on')
await page.evaluate(() => { window.__scene.getObjectByName('l2-city').visible = false })
await sleep(500)
await shot('terrace-07-west-view-no-city')
const noCity = await measure('city off')
await page.evaluate(() => { window.__scene.getObjectByName('l2-city').visible = true })
fs.writeFileSync(path.join(OUT, `terrace-cost-${TAG}.json`), JSON.stringify({ tag: TAG, params: PARAMS, withCity, noCity }, null, 2))

// 4. back indoors
await page.evaluate(() => { const t = window.__l2.terrace; Object.assign(window.__pose.current, { x: t.x, z: t.z }) })
await sleep(300)
await walkTo(-4.2575, 9.4, 'return 1')
await walkTo(-4.2575, 3.8, 'return 2 through the neck')
await walkTo(0, 3.0, 'return 3 to the lift')
log('back inside at', fmt(await pose()))

log('CONSOLE', errors.length ? '\n' + errors.join('\n') : 'clean')
if (errors.length) fails.push(`${errors.length} console errors`)
await browser.close()
if (fails.length) { console.log('FAIL:', fails.join('; ')); process.exit(1) }
console.log('PASS')
