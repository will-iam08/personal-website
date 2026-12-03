#!/usr/bin/env node
/**
 * Real-user frame-time probe: HEADED Chrome/Edge (no forced GPU flags), the whole v5 flow, per-phase frame stats.
 *
 * Usage: node scripts/perf-probe.mjs [baseUrl]        (default http://127.0.0.1:4173 = `npm run build && npm run preview`)
 * The page is opened with `?qa` so a production build exposes the test hooks (src/state/qa.ts).
 * Env:
 *   PW_CORE   path to a playwright-core install (optional)
 *   CHROME    browser exe (default: installed Chrome)
 *   W, H      CSS viewport (default 1707x898 = a maximised window on a 2560x1440 display at 150 % scaling)
 *   DSF       device pixel ratio (default 1.5, as on that display)
 *   CPU       CDP CPU throttling rate (e.g. 4)
 *   GPU       comma list; 'unlock' = no vsync/frame cap (fps = real throughput); 'test' = the flags our headless tests use (--use-angle=d3d11 --ignore-gpu-blocklist); 'high' = --force_high_performance_gpu;
 *             'low' = --force_low_power_gpu (iGPU) ; default = no GPU flags (what a normal Chrome does)
 *   BROWSER   'webkit' = Playwright's WebKit (closest to Safari available on Windows; no CPU throttling/profiles)
 *   HEADLESS  1 = headless (to compare with our old test numbers)
 *   PARAMS    extra query string, e.g. 'q=high'
 *   OUT       JSON report path (default .qa-shots/perf/<label>.json); LABEL = report name
 *   SHOTS     1 = save screenshots per phase
 *   QUICK     1 = skip the return flight
 * Per phase: fps, frame interval p50/p95/p99/max, frames > 25/50 ms, main-thread rAF work p50/p95, GPU time (EXT_disjoint_timer_query) p50/p95,
 * draw calls/frame, long tasks, long animation frames, shader programs linked (and ms), texture uploads (and ms), React commits/s, heap drops (GC).
 * Every frame > 50 ms is listed with what happened in it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from '../tests/lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const PW = process.env.PW_CORE ?? 'C:/Users/willi/AppData/Local/Temp/pw/node_modules/playwright-core'
const require = createRequire(fs.existsSync(PW) ? path.join(PW, 'x.js') : import.meta.url)
const pw = require(fs.existsSync(PW) ? PW : 'playwright-core')
const WEBKIT = process.env.BROWSER === 'webkit'

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173'
const W = +(process.env.W ?? 1707), H = +(process.env.H ?? 898), DSF = +(process.env.DSF ?? 1.5)
const LABEL = process.env.LABEL ?? `probe-${W}x${H}@${DSF}${process.env.CPU ? `-cpu${process.env.CPU}` : ''}${process.env.GPU ? `-${process.env.GPU}` : ''}`
const OUTF = process.env.OUT ?? path.join(ROOT, '.qa-shots', 'perf', `${LABEL}.json`)
fs.mkdirSync(path.dirname(OUTF), { recursive: true })
const SHOTS = process.env.SHOTS === '1'
const GPU_FLAGS = {
  test: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  high: ['--force_high_performance_gpu'],
  low: ['--force_low_power_gpu'],
  // no vsync / frame cap: fps then measures what a frame really costs (GPU headroom)
  unlock: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
}
const gpuArgs = (process.env.GPU ?? '').split(',').filter(Boolean).flatMap((k) => GPU_FLAGS[k] ?? [])

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

const browser = WEBKIT ? await pw.webkit.launch({ headless: process.env.HEADLESS === '1' }) : await pw.chromium.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: process.env.HEADLESS === '1',
  args: [...gpuArgs, '--autoplay-policy=no-user-gesture-required', `--window-size=${W + 16},${H + 120}`],
})
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway|\/api\//.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => { errors.push(`pageerror: ${e.message}`); if (process.env.STACK) console.log('PAGEERROR', e.stack) })
const cdp = WEBKIT ? { send: async () => ({}) } : await ctx.newCDPSession(page)
if (process.env.CPU) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU })
// PROFILE=<startPhase>,<endPhase>: CPU-profile that span (use an unminified build: npx vite build --minify false --sourcemap --outDir dist-prof)
const [profA, profB] = (process.env.PROFILE ?? '').split(',')
let profiling = false
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 500 })

await page.addInitScript(() => {
  const P = (window.__perf = {
    phase: 'load', linkLog: [], frames: [], cur: null, longtasks: [], loafs: [], commits: 0, gl: null, renderer: null, timer: null, pendingQ: [],
  })
  const now = () => performance.now()
  const newFrame = () => ({ t: now(), phase: P.phase, cpu: 0, draws: 0, links: 0, linkMs: 0, tex: 0, texMs: 0, texBytes: 0, syncMs: 0, syncTop: '', gpu: null, commits: 0, heap: performance.memory?.usedJSHeapSize ?? 0 })
  // React commit counter via the DevTools hook (works on production builds)
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false, checkDCE() {}, inject() { return 1 }, on() {}, off() {}, sub() {},
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot() { P.commits++; if (P.cur) P.cur.commits++ },
  }
  // wrap rAF: per-frame main-thread work = time spent in all rAF callbacks of that frame
  const rAF = window.requestAnimationFrame.bind(window)
  let batch = null
  window.requestAnimationFrame = (cb) => rAF((ts) => {
    if (batch !== ts) {
      batch = ts
      if (P.cur) P.frames.push(P.cur)
      P.cur = newFrame()
      P.cur.t = ts
    }
    const a = now()
    try { cb(ts) } finally {
      if (P.cur) { P.cur.cpu += now() - a; const g = window.__frameGpu; if (g && g.ms != null) P.cur.gpu = g.ms; P.cur.tier = window.__quality?.tier }
    }
  })
  // keep our own rAF chain alive so every vsync is a frame even if the app idles
  rAF(function loop() { window.requestAnimationFrame(() => {}); rAF(loop) })
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (t, o) {
    const c = orig.call(this, t, o)
    if (c && t === 'webgl2' && !P.gl && this.width > 0 && this.isConnected !== undefined) {
      // the probe context in detectWebGLSupport() is created on a detached canvas; take the first one that gets drawn to
    }
    if (c && (t === 'webgl2' || t === 'webgl') && !c.__wrapped) {
      c.__wrapped = true
      const wrapCount = (name, field) => { const f = c[name]; if (!f) return; c[name] = function (...a) { if (!P.gl && this.canvas.isConnected) adopt(this); if (P.gl === this && P.cur) P.cur[field]++; return f.apply(this, a) } }
      for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrapCount(n, 'draws')
      const wrapTime = (name, cnt, ms, bytesArg) => { const f = c[name]; if (!f) return; c[name] = function (...a) { const s = now(); try { return f.apply(this, a) } finally { if (P.gl === this && P.cur) { P.cur[cnt]++; P.cur[ms] += now() - s; if (bytesArg) { const w = a.find((x) => x && (x.width || x.videoWidth)); if (w) P.cur.texBytes += (w.videoWidth || w.width) * (w.videoHeight || w.height) * 4 } } } } }
      wrapTime('linkProgram', 'links', 'linkMs')
      // which material each linked program belongs to (three writes SHADER_TYPE / SHADER_NAME defines)
      const ss = c.shaderSource, lp = c.linkProgram, att = c.attachShader
      c.shaderSource = function (sh, src) { sh.__src = src; return ss.call(this, sh, src) }
      c.attachShader = function (pr, sh) { (pr.__sh ??= []).push(sh); return att.call(this, pr, sh) }
      const lp2 = c.linkProgram
      c.linkProgram = function (pr) {
        const src = (pr.__sh ?? []).map((x) => x.__src ?? '').join('\n')
        const ty = (src.match(/#define SHADER_TYPE (\w+)/) ?? [])[1] ?? ''
        const nm = (src.match(/#define SHADER_NAME (.+)/) ?? [])[1] ?? ''
        const pl = (src.match(/#define NUM_POINT_LIGHTS (\d+)/) ?? [])[1] ?? '-'
        const tm = /toneMapping|ACESFilmic/.test(src) && /#define TONE_MAPPING/.test(src) ? 'TM' : ''
        let L = ''; if (window.__scene) { const c = { P: 0, H: 0, D: 0 }; window.__scene.traverseVisible((o) => { if (o.isPointLight) c.P++; else if (o.isHemisphereLight) c.H++; else if (o.isDirectionalLight) c.D++ }); L = ` ${c.P}p${c.H}h${c.D}d${window.__prewarming ? ' PREWARM' : ''}` }
        if (window.__scene && !window.__prewarming && !P.lightDump?.[P.phase]) { const out = []; window.__scene.traverse((o) => { if (!o.isLight) return; let v = true, q = o, path = []; while (q) { if (!q.visible) v = false; path.push(q.name || q.type); q = q.parent } if (v) out.push(path.slice(0, 6).join('<')) }); (P.lightDump ??= {})[P.phase] = { out, stack: new Error().stack.split('\n').slice(2, 9).join(' | ') } }
        P.linkLog.push({ t: now(), phase: P.phase, k: `${ty || nm || '?'}${L}` })
        return lp2.call(this, pr)
      }
      void lp
      // three checks link status right away; the driver blocks here, so count it as compile time
      const gpp = c.getProgramParameter
      c.getProgramParameter = function (p, n) { const s = now(); try { return gpp.call(this, p, n) } finally { if (P.gl === this && P.cur) P.cur.linkMs += now() - s } }
      // synchronous GL calls block the page until the GPU process answers (e.g. while it compiles a shader)
      for (const n of ['getProgramParameter', 'getShaderParameter', 'getUniformLocation', 'getAttribLocation', 'getActiveUniform', 'getActiveAttrib', 'getProgramInfoLog', 'getShaderInfoLog', 'getError', 'getParameter', 'readPixels', 'finish', 'getUniformBlockIndex', 'getExtension', 'checkFramebufferStatus']) {
        const f = c[n]; if (!f) continue
        c[n] = function (...a) { const s0 = now(); try { return f.apply(this, a) } finally { const d = now() - s0; if (P.gl === this && P.cur) { P.cur.syncMs += d; if (d > 20) P.cur.syncTop += `${n}:${d.toFixed(0)} ` } } }
      }
      for (const n of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'texImage3D', 'texStorage2D', 'generateMipmap']) wrapTime(n, 'tex', 'texMs', n === 'texImage2D' || n === 'texSubImage2D')
    }
    return c
  }
  function adopt(gl) {
    P.gl = gl
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    P.renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    P.vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : ''
    P.canvas = gl.canvas
  }
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) P.longtasks.push({ t: e.startTime, d: e.duration, phase: P.phase }) }).observe({ type: 'longtask', buffered: true })
  } catch {}
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        const scripts = [...(e.scripts ?? [])].sort((a, b) => b.duration - a.duration).slice(0, 3).map((s) => `${(s.sourceFunctionName || s.invoker || '?').slice(0, 60)} ${s.sourceURL?.split('/').pop()?.slice(0, 40) ?? ''}:${s.sourceCharPosition} ${s.duration.toFixed(0)}ms`)
        P.loafs.push({ t: e.startTime, d: e.duration, block: e.blockingDuration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, phase: P.phase, scripts })
      }
    }).observe({ type: 'long-animation-frame', buffered: true })
  } catch {}
})

const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
const memSnap = () => page.evaluate(() => {
  const r = window.__renderer, sc = window.__scene
  if (!sc) return null
  const tex = new Set(), geo = new Set()
  sc.traverse((o) => {
    if (o.geometry) geo.add(o.geometry)
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
    for (const m of ms) for (const k in m) { const v = m[k]; if (v && v.isTexture) tex.add(v) }
    if (o.material?.uniforms) for (const u of Object.values(o.material.uniforms)) if (u?.value?.isTexture) tex.add(u.value)
  })
  if (sc.background?.isTexture) tex.add(sc.background)
  if (sc.environment?.isTexture) tex.add(sc.environment)
  let tb = 0
  for (const t of tex) { const im = t.image; const w = im?.width ?? im?.videoWidth ?? 0, h = im?.height ?? im?.videoHeight ?? 0; tb += w * h * 4 * (t.generateMipmaps !== false && t.minFilter !== 1003 && t.minFilter !== 1006 ? 1.33 : 1) }
  let gb = 0
  for (const g of geo) { for (const a of Object.values(g.attributes ?? {})) gb += a.array?.byteLength ?? 0; gb += g.index?.array?.byteLength ?? 0 }
  const L = { P: 0, H: 0, D: 0, S: 0 }
  sc.traverseVisible((o) => { if (o.isPointLight) L.P++; else if (o.isHemisphereLight) L.H++; else if (o.isDirectionalLight) L.D++; else if (o.isSpotLight) L.S++ })
  const c = document.querySelector('canvas')
  return { lights: `${L.P}p${L.H}h${L.D}d${L.S}s`, heapMB: +((performance.memory?.usedJSHeapSize ?? 0) / 1e6).toFixed(0), texMB: +(tb / 1e6).toFixed(0), texCount: tex.size, geoMB: +(gb / 1e6).toFixed(0), glTextures: r?.info.memory.textures, glGeometries: r?.info.memory.geometries, programs: r?.info.programs?.length, canvas: c ? [c.width, c.height] : null, tier: window.__quality?.tier }
}).catch(() => null)
const mem = {}
let curPhase = 'load'
const phase = async (p) => {
  mem[curPhase] = await memSnap()
  curPhase = p
  if (profiling && p === profB) { const { profile } = await cdp.send('Profiler.stop'); profiling = false; fs.writeFileSync(OUTF.replace(/.json$/, '.cpuprofile'), JSON.stringify(profile)); topSelf(profile) }
  if (!profiling && p === profA) { await cdp.send('Profiler.start'); profiling = true }
  await page.evaluate((p) => { window.__perf.phase = p }, p)
  log('phase', p)
}
function topSelf(profile) {
  const dt = new Map(); const byId = new Map(profile.nodes.map((n) => [n.id, n]))
  for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0))
  const agg = new Map()
  for (const [id, us] of dt) { const n = byId.get(id); const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`; agg.set(k, (agg.get(k) ?? 0) + us) }
  const tot = [...agg.values()].reduce((a, b) => a + b, 0)
  console.log('CPU profile top self time (total', (tot / 1000).toFixed(0), 'ms):')
  for (const [k, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log('  ', (us / 1000).toFixed(0).padStart(6), 'ms', k)
}
const waitFor = async (fn, ms, label) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150) } log('TIMEOUT', label); return false }
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(path.dirname(OUTF), `${LABEL}-${n}.png`) }) }
const teleport = (target) => page.evaluate((t) => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: t } })), target)
const cineT = () => page.evaluate(() => window.__opening?.state())
/** walk: hold W while turning the view, so the camera really moves (a still camera hides vertex/overdraw costs) */
async function walk(ms, turn = 0.6) {
  await page.keyboard.down('KeyW')
  const end = Date.now() + ms
  while (Date.now() < end) {
    await page.evaluate((d) => { const p = window.__pose?.current; if (p) p.yaw += d }, turn * 0.1)
    await sleep(100)
  }
  await page.keyboard.up('KeyW')
}

const tNav = Date.now()
await enterLab(page, `${BASE}${BASE.includes('?') ? '&' : '?'}qa${process.env.PARAMS ? `&${process.env.PARAMS}` : ''}`) // About → Visit my lab → 3D
await page.waitForSelector('.nn-title', { timeout: 60000 })
await waitFor(() => S('s.worldReady'), 90000, 'worldReady')
const loadMs = Date.now() - tNav
log('worldReady after', loadMs, 'ms')
await page.evaluate(() => { const c = document.querySelector('canvas'); window.__perf.dpr = c ? c.width / c.clientWidth : null })
await phase('title-settle'); await sleep(3000)
await phase('title'); await sleep(5000); await shot('title')

await page.click('.nn-btn--main')
await phase('station-walkout')
await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
await phase('station-ask'); await sleep(2500); await shot('station')
await page.click('.nn-dlg .nn-btn--main')
await waitFor(async () => (await cineT())?.mode === 'cine', 60000, 'cine start')
const cinePhases = async (name, cuts) => {
  for (const [t, p] of cuts) {
    await phase(p)
    if (t == null) break
    await waitFor(async () => { const s = await cineT(); return !s || s.cine !== name || s.ct >= t }, 90000, `${name}@${t}`)
    if (p.includes('flight')) await shot(p)
  }
}
// flight_in: board 0–11.3, lift+flight 11.3–28.8, land/walk 28.8–52
await cinePhases('flight_in', [[11.3, 'in-board'], [20, 'in-flight-a'], [28.8, 'in-flight-b'], [null, 'in-land-walk']])
await waitFor(async () => (await S('s.screen')) === 'play', 60000, 'play')
await phase('L1-arrive'); await sleep(2000)
await teleport('skills'); await sleep(1000)
await phase('L1-walk'); await walk(6000); await shot('L1')
await teleport('project-screen'); await sleep(800)
await phase('L1-still'); await sleep(3000)
await teleport('trapdoor'); await sleep(1200)
await phase('elevator-to-L2')
await page.click('[data-floor-btn="l2"]').catch((e) => log('L2 click', e.message))
await sleep(500)
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end')
await phase('L2'); await sleep(1000); await walk(4000, 0.4); await shot('L2')
await page.evaluate(() => { const p = window.__pose.current; p.pitch = 1.2 }); await sleep(1500)
await page.evaluate(() => { const p = window.__pose.current; p.pitch = 0.05 })
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride'))); await sleep(1200)
await phase('elevator-to-B1')
await page.click('[data-floor-btn="basement"]').catch((e) => log('B1 click', e.message))
await sleep(500)
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end B1')
await phase('B1'); await sleep(800); await walk(5000, 0.5); await shot('B1')
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride'))); await sleep(1200)
await phase('elevator-to-L1')
await page.click('[data-floor-btn="main"]').catch((e) => log('L1 click', e.message))
await sleep(500)
await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000, 'ride end L1')
if (process.env.QUICK !== '1') {
  await teleport('exit'); await sleep(1500)
  await page.click('text=/back to station/i').catch((e) => log('exit click', e.message))
  await waitFor(async () => (await S('s.screen')) === 'leaving', 15000, 'leaving')
  await waitFor(async () => (await cineT())?.cine === 'flight_out', 15000, 'flight_out')
  await cinePhases('flight_out', [[11.0, 'out-board'], [28.5, 'out-flight'], [null, 'out-land-walk']])
  await waitFor(async () => (await S('s.screen')) === 'title', 70000, 'title again')
  await phase('title-again'); await sleep(3000)
}
await phase('end')

const raw = await page.evaluate(() => {
  const P = window.__perf
  if (P.cur) P.frames.push(P.cur)
  return { prewarm: window.__prewarmLog, lightDump: P.lightDump, linkLog: P.linkLog, frames: P.frames.map(({ _q, ...f }) => f), longtasks: P.longtasks, loafs: P.loafs, renderer: P.renderer, vendor: P.vendor, timer: !!P.timer, dpr: P.dpr, canvas: P.canvas ? [P.canvas.width, P.canvas.height] : null }
})
await browser.close()

// ---------------------------------------------------------------- analysis
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) }
const fr = raw.frames
for (let i = 1; i < fr.length; i++) fr[i].dt = fr[i].t - fr[i - 1].t
const phases = [...new Set(fr.map((f) => f.phase))]
const report = { label: LABEL, base: BASE, viewport: [W, H], dsf: DSF, cpuThrottle: process.env.CPU ?? null, gpuFlags: process.env.GPU ?? 'none', headless: process.env.HEADLESS === '1', renderer: raw.renderer, vendor: raw.vendor, canvasPx: raw.canvas, dpr: raw.dpr, gpuTimer: raw.timer, loadMs, phases: {}, hitches: [], errors }
for (const p of phases) {
  if (p === 'load' || p === 'end') continue
  const fs_ = fr.filter((f) => f.phase === p && f.dt != null)
  if (fs_.length < 2) continue
  const dts = fs_.map((f) => f.dt), dur = dts.reduce((a, b) => a + b, 0)
  const gpu = fs_.map((f) => f.gpu).filter((x) => x != null)
  const heapDrops = fs_.filter((f, i) => i > 0 && fs_[i - 1].heap - f.heap > 2e6).length
  const lt = raw.longtasks.filter((l) => l.phase === p)
  report.phases[p] = {
    sec: +(dur / 1000).toFixed(1), fps: +((fs_.length * 1000) / dur).toFixed(1),
    dt: { p50: q(dts, 0.5), p95: q(dts, 0.95), p99: q(dts, 0.99), max: q(dts, 1) },
    over25: dts.filter((d) => d > 25).length, over50: dts.filter((d) => d > 50).length,
    cpu: { p50: q(fs_.map((f) => f.cpu), 0.5), p95: q(fs_.map((f) => f.cpu), 0.95) },
    gpu: gpu.length ? { p50: q(gpu, 0.5), p95: q(gpu, 0.95), n: gpu.length } : null,
    draws: Math.round(fs_.reduce((a, f) => a + f.draws, 0) / fs_.length),
    links: fs_.reduce((a, f) => a + f.links, 0), linkMs: Math.round(fs_.reduce((a, f) => a + f.linkMs, 0)),
    texUploads: fs_.reduce((a, f) => a + f.tex, 0), texMs: Math.round(fs_.reduce((a, f) => a + f.texMs, 0)),
    commitsPerSec: +((fs_.reduce((a, f) => a + f.commits, 0) * 1000) / dur).toFixed(1),
    heapDrops, tier: fs_.map((f) => f.tier).filter((x) => x != null).pop() ?? null, longtasks: lt.length, longtaskMs: Math.round(lt.reduce((a, l) => a + l.d, 0)),
  }
}
for (let i = 1; i < fr.length; i++) {
  const f = fr[i]
  const g = fr[i - 1] // the frame whose work took f.dt
  if (f.dt > 50 && f.phase !== 'load') report.hitches.push({ phase: f.phase, dt: +f.dt.toFixed(0), sync: +g.syncMs.toFixed(0), syncTop: g.syncTop, cpu: +g.cpu.toFixed(0), gpu: g.gpu != null ? +g.gpu.toFixed(1) : null, links: g.links, linkMs: +g.linkMs.toFixed(0), tex: g.tex, texMs: +g.texMs.toFixed(0), commits: g.commits, heapMB: +(g.heap / 1e6).toFixed(0) })
  if (false) report.hitches.push({ cpu: +f.cpu.toFixed(0), gpu: f.gpu != null ? +f.gpu.toFixed(1) : null, links: f.links, linkMs: +f.linkMs.toFixed(0), tex: f.tex, texMs: +f.texMs.toFixed(0), commits: f.commits, heapMB: +(f.heap / 1e6).toFixed(0) })
}
report.mem = mem
report.links = {}
for (const l of raw.linkLog) { const o = (report.links[l.phase] ??= {}); o[l.k] = (o[l.k] ?? 0) + 1 }
report.loafsTop = raw.loafs.filter((l) => l.d > 80).sort((a, b) => b.d - a.d).slice(0, 15)
fs.writeFileSync(OUTF, JSON.stringify(report, null, 1))
console.log(`\n${LABEL}  renderer=${raw.renderer}  canvas=${raw.canvas}  dpr=${raw.dpr}  gpuTimer=${raw.timer}  load=${loadMs}ms`)
console.log('phase'.padEnd(16), 'fps'.padStart(6), ' dt p50/p95/p99/max', '  >25 >50', '  cpu p50/p95', '  gpu p50/p95', ' draws', ' links(ms)', ' tex(ms)', ' commits/s', ' tier')
for (const [p, r] of Object.entries(report.phases)) {
  console.log(p.padEnd(16), String(r.fps).padStart(6), `  ${r.dt.p50}/${r.dt.p95}/${r.dt.p99}/${r.dt.max}`.padEnd(22), `${r.over25}`.padStart(4), `${r.over50}`.padStart(3), `   ${r.cpu.p50}/${r.cpu.p95}`.padEnd(14), `  ${r.gpu ? `${r.gpu.p50}/${r.gpu.p95}` : '-'}`.padEnd(13), String(r.draws).padStart(6), `  ${r.links}(${r.linkMs})`.padEnd(11), `${r.texUploads}(${r.texMs})`.padEnd(9), String(r.commitsPerSec).padStart(5), r.tier)
}
if (process.env.LINKS) console.log('lightDump', JSON.stringify(raw.lightDump, null, 1))
if (process.env.LINKS) for (const [ph, o] of Object.entries(report.links)) console.log('links', ph, JSON.stringify(o))
console.log('prewarm runs:', JSON.stringify(raw.prewarm))
console.log('memory at phase end:'); for (const [k, v] of Object.entries(mem)) if (v) console.log('  ', k.padEnd(16), JSON.stringify(v))
console.log(`hitches >50ms: ${report.hitches.length}`, report.hitches.slice(0, 25).map((h) => `${h.phase}:${h.dt}ms sync${h.sync}[${h.syncTop}] cpu${h.cpu} link${h.links}/${h.linkMs}ms tex${h.tex}/${h.texMs}ms`).join(' | '))
console.log('errors:', errors.length ? errors.slice(0, 5) : 'none')
console.log('report →', OUTF)
