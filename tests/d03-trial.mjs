#!/usr/bin/env node
/**
 * District 03 building trial: same build, ?d03=0 vs ?d03=1, flight_in frozen at t=8.0 s with the default seated gaze (pointer centred).
 * Usage: node tests/d03-trial.mjs [baseUrl] [extraQuery]   (dev server; needs the dev-only window.__opening / __renderer / __d03 hooks)
 * Env: PW_CORE, CHROME as tests/v5-flow.mjs; QA_OUT (default .qa-shots/d03); DPR (default 2); T (default 8.0).
 * Per toggle: screenshot, warmed frame time (median / p95 of rAF intervals over ~4 s, vsync off), draw calls and triangles per frame
 * (all passes, renderer.info with autoReset off), scene texture memory estimate, glb bytes and request count, and the neighbour hashes.
 * Env ON: query for the "on" run (default d03=1; ON= measures the no-parameter default). PREFIX: output file prefix (default d03).
 * Writes <OUT>/<PREFIX>-<dpr>x-metrics.json and a side-by-side PNG. Exit 1 on console errors (offline /api/* excepted) or neighbour mismatch.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const EXTRA = process.argv[3] ?? ''
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'd03')
const DPR = Number(process.env.DPR ?? 2)
const T = Number(process.env.T ?? 8.0)
const REPS = Number(process.env.REPS ?? 3)
const CINE = process.env.CINE ?? 'flight_in'
// ON = the query string for the "on" run: default `d03=1`; ON= (empty) measures the build's default (no d03 parameter, on since 2026-12-03)
const ON = process.env.ON ?? 'd03=1'
// PREFIX for the output files (default d03; e.g. PREFIX=default writes default-*.png)
const PREFIX = process.env.PREFIX ?? 'd03'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const W = 1440, H = 900
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})

const results = {}
const pooled = { '0': [], '1': [] }
const pooledGpu = { '0': [], '1': [] }
const runs = { '0': [], '1': [] }
let errorsTotal = 0
for (let rep = 0; rep < REPS; rep++) for (const d03 of rep % 2 ? ['1', '0'] : ['0', '1']) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
  const page = await ctx.newPage()
  const errors = []
  const glbs = []
  page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('requestfinished', async (req) => {
    const u = req.url()
    if (!/\.glb(\?|$)/.test(u)) return
    const s = await req.sizes().catch(() => null)
    glbs.push({ url: u.replace(/^https?:\/\/[^/]+/, ''), method: req.method(), bytes: s ? s.responseBodySize : -1 })
  })
  const q = [d03 === '1' ? ON : 'd03=0', EXTRA].filter(Boolean).join('&')
  await enterLab(page, `${BASE}/${q ? '?' + q : ''}`) // About → Visit my lab → 3D
  await page.waitForSelector('.nn-title', { timeout: 30000 })
  await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
  await sleep(3000) // let the lazy glb arrive
  await page.addStyleTag({ content: '.nn-title, .nn-hud, .nn-skip { visibility: hidden !important }' })
  await page.mouse.move(W / 2, H / 2)
  await sleep(1500)
  await page.evaluate(([c, t]) => window.__opening.cine(c, t), [CINE, T])
  await sleep(4000) // warm-up: shader compile, texture upload, exposure easing
  const m = await page.evaluate(async () => {
    const gl = window.__renderer
    const raf = () => new Promise((r) => requestAnimationFrame(r))
    // frame time over ~4 s
    const dts = []
    let last = await raf()
    const end = last + 4000
    while (last < end) { const now = await raf(); dts.push(now - last); last = now }
    dts.sort((a, b) => a - b)
    const q = (p) => dts[Math.min(dts.length - 1, Math.floor(p * dts.length))]
    // GPU time per frame (EXT_disjoint_timer_query_webgl2), robust against CPU load from other processes:
    // a query spans from just after one R3F frame to just after the next, so it covers exactly one frame's GPU work
    const gpu = []
    {
      const ctx = gl.getContext()
      const ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2')
      if (ext) {
        const pending = []
        let active = null
        const t1 = performance.now() + 4000
        while (performance.now() < t1) {
          await raf()
          if (active) { ctx.endQuery(ext.TIME_ELAPSED_EXT); pending.push(active) }
          active = ctx.createQuery(); ctx.beginQuery(ext.TIME_ELAPSED_EXT, active)
          while (pending.length && ctx.getQueryParameter(pending[0], ctx.QUERY_RESULT_AVAILABLE)) {
            const q = pending.shift()
            if (!ctx.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(ctx.getQueryParameter(q, ctx.QUERY_RESULT) / 1e6)
            ctx.deleteQuery(q)
          }
        }
        if (active) { ctx.endQuery(ext.TIME_ELAPSED_EXT); ctx.deleteQuery(active) }
      }
    }
    // per-frame draw calls / triangles over all passes
    gl.info.autoReset = false
    const calls = [], tris = []
    for (let i = 0; i < 20; i++) {
      await raf(); gl.info.reset(); await raf()
      calls.push(gl.info.render.calls); tris.push(gl.info.render.triangles)
    }
    gl.info.autoReset = true
    const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
    // texture memory estimate over every texture the renderer has uploaded and the scene references
    const scene = window.__opening.scene?.() ?? null
    const seen = new Set()
    let texBytes = 0, d03TexBytes = 0
    const addTex = (t, own) => {
      if (!t || seen.has(t) || !t.image) return
      seen.add(t)
      const im = t.image, w = im.width ?? im.videoWidth ?? 0, h = im.height ?? im.videoHeight ?? 0
      const b = w * h * 4 * (t.generateMipmaps && t.minFilter !== 1006 && t.minFilter !== 1003 ? 4 / 3 : 1)
      texBytes += b
      if (own) d03TexBytes += b
    }
    let d03Tris = 0, d03Meshes = 0
    scene?.traverse((o) => {
      let own = false
      for (let p = o; p; p = p.parent) if (p.name === 'district03-building') { own = true; break }
      if (o.isMesh && own) {
        d03Meshes++
        const g = o.geometry
        d03Tris += (g.index ? g.index.count : g.attributes.position.count) / 3
      }
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
      for (const mat of mats) for (const k of Object.keys(mat)) if (mat[k]?.isTexture) addTex(mat[k], own)
    })
    if (scene?.background?.isTexture) addTex(scene.background, false)
    if (scene?.environment?.isTexture) addTex(scene.environment, false)
    // projected screen rectangle (CSS px) of the District 03 footprint box, same in both modes; header doc: CINE env picks the flight (default flight_in)
    const cam = window.__opening.camera()
    const V = cam.position.constructor
    const wb = [-79.80845911512545, -11.5, 198.0276520865167], fx = 17.722927128767097 / 2, fz = 17.236253188567353 / 2, hh = 137.94749998349613
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) {
      const v = new V(wb[0] + sx * fx, wb[1] + sy * hh, wb[2] + sz * fz).project(cam)
      const px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py)
    }
    return {
      rect: [x0, y0, x1, y1], dts, gpu,
      frames: dts.length, frameMedianMs: med(dts), frameP95Ms: q(0.95),
      drawCalls: med(calls), triangles: med(tris),
      gpuTextures: gl.info.memory.textures, geometries: gl.info.memory.geometries,
      texMB: texBytes / 1048576, d03TexMB: d03TexBytes / 1048576, d03Tris, d03Meshes,
      d03: window.__d03 ?? null, dpr: gl.getPixelRatio(),
    }
  })
  pooled[d03].push(...m.dts)
  pooledGpu[d03].push(...m.gpu)
  runs[d03].push({ median: m.frameMedianMs, p95: m.frameP95Ms, frames: m.frames })
  delete m.dts
  delete m.gpu
  const file = `${PREFIX}-${CINE}-${T}s-${DPR}x-${d03 === '1' ? 'on' : 'off'}.png`
  if (rep > 0) { await ctx.close(); errorsTotal += errors.length; if (errors.length) console.log('errors', errors); continue }
  await page.screenshot({ path: path.join(OUT, file) })
  const gets = glbs.filter((g) => g.method === 'GET')
  results[d03] = { ...m, file, glbRequests: gets.length, glbBytes: gets.reduce((s, g) => s + Math.max(0, g.bytes), 0), glbs, errors }
  errorsTotal += errors.length
  console.log(`d03=${d03}`, JSON.stringify({ ...results[d03], glbs: undefined }))
  await ctx.close()
}

// side-by-side image (rendered in a blank page)
{
  const page = await browser.newPage({ viewport: { width: W, height: H / 2 + 40 }, deviceScaleFactor: 1 })
  const b64 = (f) => fs.readFileSync(path.join(OUT, f)).toString('base64')
  await page.setContent(`<body style="margin:0;background:#000;color:#ddd;font:14px sans-serif;display:flex">
    ${['0', '1'].map((k) => `<div style="flex:1"><div style="padding:6px 10px">d03=${k} ${k === '1' ? '(District 03 glb)' : '(baseline procedural)'} · ${CINE} t=${T}s · ${DPR}x</div>
    <img style="width:100%;display:block" src="data:image/png;base64,${b64(results[k].file)}"></div>`).join('')}</body>`)
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-${CINE}-${T}s-${DPR}x-side-by-side.png`), fullPage: true })
  // zoomed crop around the projected footprint box (clamped to the frame), 3x
  const [rx0, ry0, rx1, ry1] = results['1'].rect
  const pad = 40, cx0 = Math.max(0, rx0 - pad), cy0 = Math.max(0, ry0 - pad), cx1 = Math.min(W, rx1 + pad), cy1 = Math.min(H, ry1 + pad)
  const cw = cx1 - cx0, ch = cy1 - cy0, Z = Math.min(3, 700 / cw, 800 / ch)
  await page.setViewportSize({ width: Math.ceil(cw * Z * 2 + 20), height: Math.ceil(ch * Z + 40) })
  await page.setContent(`<body style="margin:0;background:#000;color:#ddd;font:13px sans-serif;display:flex;gap:20px">
    ${['0', '1'].map((k) => `<div><div style="padding:4px 6px">d03=${k} crop ×${Z.toFixed(1)}</div><div style="width:${cw * Z}px;height:${ch * Z}px;overflow:hidden;position:relative">
    <img style="position:absolute;left:${-cx0 * Z}px;top:${-cy0 * Z}px;width:${W * Z}px" src="data:image/png;base64,${b64(results[k].file)}"></div></div>`).join('')}</body>`)
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-${CINE}-${T}s-${DPR}x-crop.png`), fullPage: true })
}
await browser.close()

const stat = (arr) => { const d = [...arr].sort((x, y) => x - y); return { frames: d.length, medianMs: d[d.length >> 1], p95Ms: d[Math.floor(0.95 * d.length)] } }
for (const k of ['0', '1']) { results[k].pooled = stat(pooled[k]); results[k].gpu = pooledGpu[k].length ? stat(pooledGpu[k]) : null; results[k].runs = runs[k] }
console.log('pooled frame time off', results['0'].pooled, 'on', results['1'].pooled, 'gpu off', results['0'].gpu, 'on', results['1'].gpu)
const a = results['0'], b = results['1']
const same = a.d03 && b.d03 && a.d03.neighbours.B === b.d03.neighbours.B && a.d03.neighbours.N === b.d03.neighbours.N
console.log('neighbours identical', same, a.d03?.neighbours, b.d03?.neighbours, 'cell', a.d03?.cell)
fs.writeFileSync(path.join(OUT, `${PREFIX}-${CINE}-${T}s-${DPR}x-metrics.json`), JSON.stringify({ T, DPR, viewport: [W, H], extra: EXTRA, off: a, on: b, neighboursIdentical: same }, null, 2))
console.log('console errors', errorsTotal)
process.exit(errorsTotal || !same ? 1 : 0)
