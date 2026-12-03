#!/usr/bin/env node
/**
 * District 03 building trial: same build, ?d03=0 vs ?d03=1, flight_in frozen at t=8.0 s with the default seated gaze (pointer centred).
 * Usage: node tests/d03-trial.mjs [baseUrl] [extraQuery]   (dev server; needs the dev-only window.__opening / __renderer / __d03 hooks)
 * Env: PW_CORE, CHROME as tests/v5-flow.mjs; QA_OUT (default .qa-shots/d03); DPR (default 2); T (default 8.0).
 * Per toggle: screenshot, warmed frame time (median / p95 of rAF intervals over ~4 s, vsync off), draw calls and triangles per frame
 * (all passes, renderer.info with autoReset off), scene texture memory estimate, glb bytes and request count, and the neighbour hashes.
 * Writes <OUT>/d03-<dpr>x-metrics.json and a side-by-side PNG. Exit 1 on console errors (offline /api/* excepted) or neighbour mismatch.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const EXTRA = process.argv[3] ?? ''
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'd03')
const DPR = Number(process.env.DPR ?? 2)
const T = Number(process.env.T ?? 8.0)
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
let errorsTotal = 0
for (const d03 of ['0', '1']) {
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
  await page.goto(`${BASE}/?d03=${d03}${EXTRA ? '&' + EXTRA : ''}`)
  await page.waitForSelector('.nn-title', { timeout: 30000 })
  await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
  await sleep(3000) // let the lazy glb arrive
  await page.addStyleTag({ content: '.nn-title, .nn-hud, .nn-skip { visibility: hidden !important }' })
  await page.mouse.move(W / 2, H / 2)
  await sleep(1500)
  await page.evaluate((t) => window.__opening.cine('flight_in', t), T)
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
    return {
      frames: dts.length, frameMedianMs: med(dts), frameP95Ms: q(0.95),
      drawCalls: med(calls), triangles: med(tris),
      gpuTextures: gl.info.memory.textures, geometries: gl.info.memory.geometries,
      texMB: texBytes / 1048576, d03TexMB: d03TexBytes / 1048576, d03Tris, d03Meshes,
      d03: window.__d03 ?? null, dpr: gl.getPixelRatio(),
    }
  })
  const file = `d03-${DPR}x-${d03 === '1' ? 'on' : 'off'}.png`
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
    ${['0', '1'].map((k) => `<div style="flex:1"><div style="padding:6px 10px">d03=${k} ${k === '1' ? '(District 03 glb)' : '(baseline procedural)'} · flight_in t=${T}s · ${DPR}x</div>
    <img style="width:100%;display:block" src="data:image/png;base64,${b64(results[k].file)}"></div>`).join('')}</body>`)
  await page.screenshot({ path: path.join(OUT, `d03-${DPR}x-side-by-side.png`), fullPage: true })
}
await browser.close()

const a = results['0'], b = results['1']
const same = a.d03 && b.d03 && a.d03.neighbours.B === b.d03.neighbours.B && a.d03.neighbours.N === b.d03.neighbours.N
console.log('neighbours identical', same, a.d03?.neighbours, b.d03?.neighbours, 'cell', a.d03?.cell)
fs.writeFileSync(path.join(OUT, `d03-${DPR}x-metrics.json`), JSON.stringify({ T, DPR, viewport: [W, H], extra: EXTRA, off: a, on: b, neighboursIdentical: same }, null, 2))
console.log('console errors', errorsTotal)
process.exit(errorsTotal || !same ? 1 : 0)
