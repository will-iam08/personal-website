#!/usr/bin/env node
/**
 * Model compression before/after measurements (scripts/compress-models.mjs). Run it against two `vite preview` servers of the
 * same commit: one normal build (compressed) and one built with MODELS_RAW=1 (uncompressed):
 *   npm run build && npx vite preview --port 4300
 *   MODELS_RAW=1 npx vite build --outDir dist-raw && npx vite preview --outDir dist-raw --port 4301 --bypass-lock
 *   node tests/compress-measure.mjs http://127.0.0.1:4301 http://127.0.0.1:4300
 * Env: PW_CORE, CHROME as tests/v5-flow.mjs; QA_OUT (default .qa-shots/compress); RUNS = network profiles (default "none,fast4g,20mbps");
 *      SKIP_FLOW=1 / SKIP_NET=1 / SKIP_BENCH=1 / SKIP_SHOTS=1 skip parts.
 *
 * For each server:
 *  1. network: About → Visit my lab → 3D title under each profile (CDP throttling, cache off). Transit time (click → title),
 *     bytes over the wire (encodedDataLength) of /models/ and /decoders/ at the title and after the lazy batch (title + 20 s).
 *  2. flow (no throttling): GPU texture memory (renderer.info + estimate per uploaded texture) at the title, in flight (flight_in
 *     15.5 s, live), at L1 and at L2; long tasks (> 50 ms) per phase (transit, title idle with the lazy loads, flight).
 *  3. bench: each glb loaded again with the site's own GLTFLoader setup (window.__gltf), wall time and main-thread long tasks.
 *  4. shots: seated flight_in 15.5 s (frozen), L1 hall + project screen, L2 arrival, telescope view, pilot + NPC close-ups.
 * Results → QA_OUT/measure.json (+ PNGs per server label).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const [RAW, KTX] = [process.argv[2] ?? 'http://127.0.0.1:4301', process.argv[3] ?? 'http://127.0.0.1:4300']
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'compress')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const W = 1440, H = 900

/** Chrome DevTools presets: Fast 4G = 9 Mbps down / 1.5 up × 0.9, RTT 60 ms × 2.75 */
const PROFILES = {
  none: null,
  fast4g: { latency: 165, downloadThroughput: (9e6 / 8) * 0.9, uploadThroughput: (1.5e6 / 8) * 0.9 },
  '20mbps': { latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8 },
}
const RUNS = (process.env.RUNS ?? 'none,fast4g,20mbps').split(',')
/** network runs per profile and build (alternating raw / ktx); the summary keeps every transit time and their median */
const REPEAT = +(process.env.REPEAT ?? 3)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !/api\/|502|Bad Gateway|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.addInitScript(() => {
    window.__lt = []
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
    } catch { /* no longtask API */ }
  })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  const urls = new Map()
  const files = new Map()
  cdp.on('Network.responseReceived', (e) => urls.set(e.requestId, e.response.url))
  cdp.on('Network.loadingFinished', (e) => {
    const u = urls.get(e.requestId)
    if (!u) return
    const p = new URL(u).pathname
    files.set(p, (files.get(p) ?? 0) + e.encodedDataLength)
  })
  return { ctx, page, cdp, errors, files }
}

const sum = (files, re) => [...files].filter(([p]) => re.test(p)).reduce((s, [, b]) => s + b, 0)
const mb = (b) => +(b / 1048576).toFixed(2)
const S = (page, expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
async function waitFor(fn, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(250) }
  return false
}

/** GPU texture memory: renderer.info.memory.textures + a byte estimate of every texture the renderer uploaded that the scene still references */
const gpuMem = (page) =>
  page.evaluate(() => {
    const r = window.__renderer, scene = window.__scene
    const seen = new Set()
    const add = (t) => { if (t && t.isTexture) seen.add(t) }
    scene.traverse((o) => {
      for (const m of [].concat(o.material ?? [])) for (const k in m) { const v = m[k]; if (v && v.isTexture) add(v); else if (v && v.value && v.value.isTexture) add(v.value) }
      if (o.material?.uniforms) for (const u of Object.values(o.material.uniforms)) add(u?.value)
    })
    add(scene.background); add(scene.environment)
    let bytes = 0, compressed = 0, compressedBytes = 0, n = 0
    const big = []
    const sources = new Set() // clones share one upload per Source
    for (const t of seen) {
      const p = r.properties.get(t)
      if (!p || !p.__webglTexture) continue // never uploaded
      const key = t.source?.uuid ?? t.uuid
      if (sources.has(key)) continue
      sources.add(key)
      n++
      let b = 0
      if (t.isCompressedTexture) {
        for (const m of t.mipmaps ?? []) b += m.data?.byteLength ?? 0
        compressed++
        compressedBytes += b
      } else {
        const im = t.image
        const w = im?.width ?? im?.videoWidth ?? 0, h = im?.height ?? im?.videoHeight ?? 0
        const bpp = t.type === 1015 ? 16 : t.type === 1016 ? 8 : 4 // Float / HalfFloat / bytes
        const mips = t.generateMipmaps && t.minFilter !== 1006 && t.minFilter !== 1003 ? 4 / 3 : 1
        b = w * h * bpp * mips * (t.isCubeTexture ? 6 : 1)
      }
      bytes += b
      if (b > 2 * 1048576) big.push(`${t.name || t.constructor.name}:${(b / 1048576).toFixed(1)}`)
    }
    return { infoTextures: r.info.memory.textures, uploaded: n, estMB: +(bytes / 1048576).toFixed(1), ktx2: compressed, ktx2MB: +(compressedBytes / 1048576).toFixed(1), over2MB: big.sort() }
  })

const longTasks = (page, from, to) =>
  page.evaluate(([a, b]) => {
    const l = window.__lt.filter(([s]) => s >= a && s < b)
    return { n: l.length, over100: l.filter(([, d]) => d > 100).length, max: Math.max(0, ...l.map(([, d]) => d)), totalBlocked: l.reduce((s, [, d]) => s + d - 50, 0) }
  }, [from, to])
const now = (page) => page.evaluate(() => Math.round(performance.now()))

const result = { when: new Date().toISOString(), servers: { raw: RAW, ktx: KTX }, network: {}, flow: {}, bench: {} }

/* 1. network */
if (!process.env.SKIP_NET)
  for (const prof of RUNS)
    for (let rep = 0; rep < REPEAT; rep++)
    for (const [label, base] of [['raw', RAW], ['ktx', KTX]]) {
      const { ctx, page, cdp, errors, files } = await newPage()
      if (PROFILES[prof]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...PROFILES[prof] })
      const r = await enterLab(page, `${base}/?qa`, { timeout: 240000 })
      const atTitle = { models: sum(files, /^\/models\//), decoders: sum(files, /^\/decoders\//), all: sum(files, /./) }
      await sleep(rep > 0 ? 1000 : prof === 'none' ? 20000 : 40000) // lazy batch (elevator, landings, L2, NPCs, sky) starts 4 s after the title
      const full = { models: sum(files, /^\/models\//), decoders: sum(files, /^\/decoders\//), all: sum(files, /./) }
      const perFile = Object.fromEntries([...files].filter(([p]) => /^\/(models|decoders)\//.test(p)).sort().map(([p, b]) => [p, b]))
      const prev = result.network[`${prof}/${label}`]
      const runs = [...(prev?.runsMs ?? []), r.ms].sort((x, y) => x - y)
      result.network[`${prof}/${label}`] = { transitMs: runs[Math.floor(runs.length / 2)], runsMs: runs, atTitleMB: { models: mb(atTitle.models), decoders: mb(atTitle.decoders), all: mb(atTitle.all) }, fullMB: { models: mb(full.models), decoders: mb(full.decoders), all: mb(full.all) }, perFile, errors }
      console.log(`[net] ${prof.padEnd(7)} ${label}: transit ${(r.ms / 1000).toFixed(1)} s; at title models ${mb(atTitle.models)} MB + decoders ${mb(atTitle.decoders)} MB; full flow models ${mb(full.models)} MB + decoders ${mb(full.decoders)} MB (all ${mb(full.all)} MB); errors ${errors.length}`)
      await ctx.close()
    }

/* 2. flow + 4. shots (same session) + 3. bench */
for (const [label, base] of [['raw', RAW], ['ktx', KTX]]) {
  if (process.env.SKIP_FLOW) break
  const { ctx, page, errors } = await newPage()
  const shot = async (name) => { if (!process.env.SKIP_SHOTS) await page.screenshot({ path: path.join(OUT, `${label}-${name}.png`) }) }
  const t0 = await now(page)
  await enterLab(page, `${base}/?qa`)
  await waitFor(() => S(page, 's.worldReady'), 60000)
  const tTitle = await now(page)
  await sleep(2500)
  const flow = { gpu: {}, longTasks: {} }
  flow.gpu.title = await gpuMem(page)
  await sleep(18000) // lazy batch decodes during the title idle
  const tIdle = await now(page)
  flow.gpu.titleLazy = await gpuMem(page)
  flow.longTasks.transit = await longTasks(page, t0, tTitle)
  flow.longTasks.titleIdle = await longTasks(page, tTitle, tIdle)
  await page.addStyleTag({ content: '.nn-hud, .nn-skip, .nn-caption, [data-testid="caption"] { visibility: hidden !important }' })
  await page.mouse.move(W / 2, H / 2)
  await page.click('.nn-btn--main')
  await waitFor(async () => (await S(page, 's.screen')) === 'boarding', 60000)
  await sleep(1500)
  await page.click('.nn-dlg .nn-btn--main')
  await waitFor(() => page.evaluate(() => window.__opening?.state().mode === 'cine'), 60000)
  const tCine = await now(page)
  const tc = Date.now()
  await sleep(15500 - (Date.now() - tc))
  flow.gpu.flight = await gpuMem(page)
  await waitFor(async () => (await S(page, 's.screen')) === 'play', 60000)
  const tPlay = await now(page)
  flow.longTasks.flight = await longTasks(page, tCine, tPlay)
  await sleep(2000)
  const teleport = (t) => page.evaluate((x) => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: x } })), t)
  await teleport('skills'); await sleep(2500)
  flow.gpu.L1 = await gpuMem(page)
  await shot('l1-hall')
  await teleport('project-screen'); await sleep(2500)
  await shot('l1-project-screen')
  await teleport('trapdoor'); await sleep(1500)
  await page.click('[data-floor-btn="l2"]')
  await sleep(1800)
  await shot('elevator-ride')
  await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 15000)
  await sleep(1500)
  flow.gpu.L2 = await gpuMem(page)
  await shot('l2-arrive')
  await page.evaluate(() => { window.__pose.current.pitch = 1.2 })
  await sleep(1000)
  await shot('l2-sky-up')
  await page.evaluate(() => { window.__pose.current.pitch = 0.05 })
  flow.errors = errors
  result.flow[label] = flow
  console.log(`[flow] ${label}: gpu ${JSON.stringify(flow.gpu)}\n        long tasks ${JSON.stringify(flow.longTasks)}; errors ${errors.length}`)

  /* 3. bench: reload each model with the site's loaders (decoders already warm) */
  if (!process.env.SKIP_BENCH) {
    const bench = await page.evaluate(async () => {
      const files = ['station', 'shuttle', 'labpad', 'researcher', 'pilot', 'lab', 'lab_exterior', 'district03-building', 'elevator', 'landings', 'observatory', 'npc-aria', 'npc-byte', 'npc-courier', 'npc-pongbot']
      const out = {}
      for (const f of files) {
        const url = `/models/${f}.glb?bench=${Math.random()}`
        const buf = await (await fetch(url)).arrayBuffer() // network excluded: parse only
        const a = performance.now()
        const g = await window.__gltf.createGLTFLoader().parseAsync(buf, '/models/')
        const ms = performance.now() - a
        const lt = window.__lt.filter(([s]) => s >= a - 1)
        out[f] = { parseMs: Math.round(ms), mainLong: lt.reduce((m, [, d]) => Math.max(m, d), 0) }
        g.scene.traverse((o) => { o.geometry?.dispose?.(); for (const m of [].concat(o.material ?? [])) { for (const k in m) m[k]?.isTexture && m[k].dispose(); m.dispose?.() } })
        await new Promise((r) => setTimeout(r, 300))
        window.__lt = window.__lt.filter(([s]) => s < a - 1) // keep later rows per file only
      }
      return out
    })
    result.bench[label] = bench
    console.log(`[bench] ${label}: ${Object.entries(bench).map(([f, b]) => `${f} ${b.parseMs}ms/${b.mainLong}`).join(', ')}`)
  }
  await ctx.close()

  /* seated flight_in 15.5 s, frozen (same frame for both builds), plus the pilot close (looking left) */
  if (!process.env.SKIP_SHOTS) {
    const { ctx: c2, page: p2 } = await newPage()
    await enterLab(p2, `${base}/?qa`)
    await p2.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
    await sleep(2000)
    await p2.addStyleTag({ content: '.nn-title, .nn-hud, .nn-skip { visibility: hidden !important }' })
    for (const [name, mx] of [['flight_in-15.5s', W / 2], ['flight_in-15.5s-look-left', 2]]) {
      await p2.mouse.move(W / 2, H / 2)
      await sleep(1500)
      await p2.evaluate(() => window.__opening.cine('flight_in', 15.5))
      await sleep(1200)
      await p2.mouse.move(mx, H / 2, { steps: 8 })
      await sleep(2500)
      await p2.screenshot({ path: path.join(OUT, `${label}-${name}.png`) })
    }
    await c2.close()
  }
}

fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(result, null, 2))
console.log('→', path.join(OUT, 'measure.json'))
await browser.close()
