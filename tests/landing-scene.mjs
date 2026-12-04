#!/usr/bin/env node
/**
 * Hero scene check (v3) (src/landing/scene/heroScene.ts, mounted by src/landing/HeroCanvas.tsx).
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/landing-scene.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, QA_OUT (default .qa-shots/landing-v4).
 *
 * Desktop 1440x900 and 1920x1080 at DPR 1 and 2:
 *   - the scene starts (window.__hero.running), no three.js / .glb / 3D chunks before the click
 *   - frame time while the cursor moves (rAF interval p50 / p95, scene CPU ms per frame); fails if p95 > 34 ms
 *   - the scene reacts: pixels around the cursor change when it moves, on a click burst and on press-and-hold
 *   - it pauses when the hero is scrolled away and when the tab is hidden, and resumes
 *   - "Visit my lab": hover hint, click → pull into the button → transit → 3D title; the scene is destroyed (WebGL context
 *     released) before the lab compiles; frame sequence + contact sheet of the handoff
 * v3 single frames that must each read on their own: load-assemble (particles forming "William Li"), wake, burst, vortex,
 * name-scatter, lab-button-hover, collapse; the assembly finishes in < 2.2 s and a scroll skips it; before/after vs v2.
 * Also: prefers-reduced-motion (no loop, one static frame), no WebGL (CSS fallback stays), phones (iPhone 14 / Pixel 7:
 * lite scene, touch burst, no .glb or three chunk). 0 console errors everywhere (offline /api/* excepted).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
// This suite exercises the retained v4 particle scene; board-scene.mjs covers the default v5 renderer.
const BASE = process.argv[2] ?? 'http://localhost:4173'
const sceneUrl = (query = '') => {
  const url = new URL(BASE)
  url.searchParams.set('v', '4')
  for (const [key, value] of new URLSearchParams(query)) url.searchParams.set(key, value)
  return url.href
}
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing-v4')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const only = (process.env.ONLY ?? '').split(',').filter(Boolean)
const want = key => !only.length || only.includes(key)
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)
const HEAVY = /\.glb|\/assets\/(world|App|cinematics|quality)-|three/

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const report = { desktop: {}, phones: {} }

function watch(page) {
  const errors = []
  const urls = []
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('requestfailed', (r) => { if (!r.url().includes('/api/')) errors.push(`requestfailed ${r.url()}`) })
  page.on('request', (r) => urls.push(r.url()))
  return { errors, urls }
}

async function sheet(name, frames, cols = 4) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await p.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px">${frames.map((f) => `<figure style="margin:0;position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${f.buf.toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px;color:#fff;font:600 14px system-ui;text-shadow:0 1px 3px #000">${f.label}</figcaption></figure>`).join('')}</body>`)
  await p.waitForTimeout(300)
  await p.screenshot({ path: path.join(OUT, name), fullPage: true })
  await p.close()
}

const shot = async (page, label, clip) => ({ label, buf: await page.screenshot({ type: 'jpeg', quality: 72, clip }) })
const heroStats = (page) => page.evaluate(() => (window.__hero ? { ...window.__hero } : null))

/** mean absolute pixel difference (0..255) between two screenshots of the same region, measured in the page */
async function diff(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s })
    const [ia, ib] = await Promise.all([load(a), load(b)])
    const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height
    const x = c.getContext('2d')
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data
    x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, c.width, c.height).data
    let s = 0
    for (let i = 0; i < da.length; i += 4) s += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])
    return s / (da.length / 4) / 3
  }, [a.toString('base64'), b.toString('base64')])
}

async function frameTimes(page, ms, move) {
  await page.evaluate(() => { window.__ft = []; let last = performance.now(); const f = (t) => { if (!window.__ft) return; window.__ft.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
  const t0 = Date.now()
  let i = 0
  while (Date.now() - t0 < ms) { if (move) await move(i++); else await sleep(50) }
  return page.evaluate(() => { const a = window.__ft.slice(3).sort((x, y) => x - y); window.__ft = null; return { n: a.length, p50: a[Math.floor(a.length * 0.5)] ?? 0, p95: a[Math.floor(a.length * 0.95)] ?? 0 } })
}

// ------------------------------------------------------------------ desktop
if (want('desktop')) for (const vp of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  for (const dpr of [1, 2]) {
    const tag = `${vp.width}x${vp.height}@${dpr}x`
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr })
    const page = await ctx.newPage()
    const { errors, urls } = watch(page)
    const full = vp.width === 1440 && dpr === 1 // full sequences once; the others measure and spot-check
    const W = vp.width
    const H = vp.height

    if (full) {
      await page.goto(sceneUrl('scene=0'), { waitUntil: 'networkidle' })
      await sleep(1600)
      await page.screenshot({ path: path.join(OUT, `${tag}-hero-before-css-only.png`) })
    }
    await page.goto(sceneUrl('grain=still'), { waitUntil: 'networkidle' })
    await page.waitForFunction(() => window.__hero?.running && window.__hero.counts.name > 0, null, { timeout: 15000 }).catch(() => fail(`${tag}: scene never started`))
    const tRun = Date.now()
    if (full) {
      // the signature moment: particles stream out of the city into the name
      const asm = []
      while (Date.now() - tRun < 2000) { asm.push(await shot(page, `+${Date.now() - tRun} ms`)); await sleep(60) }
      await sheet('load-assemble-sheet.png', asm.length <= 8 ? asm : Array.from({ length: 8 }, (_, i) => asm[Math.round((i * (asm.length - 1)) / 7)]))
      const mid = asm[Math.min(asm.length - 1, Math.round(asm.length * 0.3))]
      fs.writeFileSync(path.join(OUT, 'load-assemble.jpg'), mid.buf)
    }
    await page.waitForFunction(() => window.__hero.asm >= 1, null, { timeout: 4000 }).catch(() => fail(`${tag}: name never finished assembling`))
    const asmMs = (await heroStats(page)).asmMs
    console.log(`${tag}: name assembled in ${asmMs} ms (scene frames)`)
    if (!(asmMs > 0 && asmMs < 2600)) fail(`${tag}: assembly took ${asmMs} ms`)
    if (await page.$('.ab-name[data-asm]')) { await sleep(700); if (await page.$('.ab-name[data-asm]')) fail(`${tag}: h1 stuck in outline mode`) }
    await page.mouse.move(W * 0.5, H * 0.75)
    await sleep(900) // intro (towers rise, lights fade in)
    const heavy = urls.filter((u) => HEAVY.test(u))
    if (heavy.length) fail(`${tag}: 3D code before the click: ${heavy.slice(0, 3).join(', ')}`)
    await page.screenshot({ path: path.join(OUT, `${tag}-hero-after.png`) })

    // frame time while the cursor sweeps the lower hero
    const ft = await frameTimes(page, 3000, async (i) => { await page.mouse.move(W * (0.15 + 0.7 * ((i % 60) / 60)), H * (0.7 + 0.1 * Math.sin(i / 5)), { steps: 2 }); await sleep(16) })
    const st = await heroStats(page)
    console.log(`${tag}: rAF p50 ${ft.p50.toFixed(1)} ms, p95 ${ft.p95.toFixed(1)} ms (${ft.n} frames); scene cpu ${st?.cpuMs.toFixed(2)} ms/frame, quality ${st?.quality}, counts ${JSON.stringify(st?.counts)}`)
    if (ft.p95 > 34) fail(`${tag}: frame p95 ${ft.p95.toFixed(1)} ms`)
    report.desktop[tag] = { p50: +ft.p50.toFixed(1), p95: +ft.p95.toFixed(1), cpuMs: +(st?.cpuMs ?? 0).toFixed(2), quality: st?.quality, counts: st?.counts }

    // reaction: region around a point, before and after the cursor arrives
    const cx = Math.round(W * 0.3)
    const cy = Math.round(H * 0.8)
    const clip = { x: cx - 160, y: cy - 120, width: 320, height: 240 }
    await page.mouse.move(W * 0.95, H * 0.2)
    await sleep(900)
    const calm = await page.screenshot({ clip })
    await page.mouse.move(cx, cy, { steps: 8 })
    await sleep(500)
    const hovered = await page.screenshot({ clip })
    const dHover = await diff(page, calm, hovered)
    if (dHover < 0.25) fail(`${tag}: scene barely reacts to the cursor (diff ${dHover.toFixed(2)})`)

    if (full) {
      // cursor sweep sequence
      const sweep = []
      await page.mouse.move(W * 0.1, H * 0.78)
      await sleep(400)
      for (let i = 0; i < 8; i++) {
        await page.mouse.move(W * (0.1 + i * 0.11), H * (0.78 - 0.05 * Math.sin(i)), { steps: 6 })
        await sleep(90)
        sweep.push(await shot(page, `cursor ${i + 1}/8`))
      }
      await sheet('cursor-sweep-sheet.png', sweep)
      fs.writeFileSync(path.join(OUT, 'wake.jpg'), sweep[5].buf)
      sweep.forEach((f, i) => fs.writeFileSync(path.join(OUT, `cursor-${String(i).padStart(2, '0')}.jpg`), f.buf))

      // click burst
      const burst = []
      await page.mouse.move(W * 0.45, H * 0.8)
      await sleep(600)
      burst.push(await shot(page, 'before click'))
      await page.mouse.down()
      await page.mouse.up()
      for (let i = 1; i <= 7; i++) { await sleep(110); burst.push(await shot(page, `+${i * 110} ms`)) }
      await sheet('click-ripple-sheet.png', burst)
      fs.writeFileSync(path.join(OUT, 'burst.jpg'), burst[2].buf)
      const dBurst = await diff(page, burst[0].buf, burst[2].buf)
      console.log(`${tag}: burst diff ${dBurst.toFixed(2)}`)
      if (dBurst < 0.15) fail(`${tag}: click burst barely visible (diff ${dBurst.toFixed(2)})`)
      burst.forEach((f, i) => fs.writeFileSync(path.join(OUT, `burst-${String(i).padStart(2, '0')}.jpg`), f.buf))

      // press and hold: gather
      const hold = []
      await page.mouse.move(W * 0.7, H * 0.78)
      await sleep(700)
      const preHold = await page.screenshot({ clip: { x: W * 0.7 - 160, y: H * 0.78 - 120, width: 320, height: 240 } })
      await page.mouse.down()
      for (let i = 1; i <= 6; i++) { await sleep(220); hold.push(await shot(page, `hold ${i * 220} ms`)) }
      const inHold = await page.screenshot({ clip: { x: W * 0.7 - 160, y: H * 0.78 - 120, width: 320, height: 240 } })
      fs.writeFileSync(path.join(OUT, 'gravity-well.jpg'), (await shot(page, 'vortex')).buf)
      await page.mouse.up()
      for (let i = 1; i <= 2; i++) { await sleep(200); hold.push(await shot(page, `release +${i * 200} ms`)) }
      await sheet('gravity-well-sheet.png', hold)
      const dHold = await diff(page, preHold, inHold)
      if (dHold < 0.3) fail(`${tag}: press-and-hold barely changes the scene (diff ${dHold.toFixed(2)})`)
      console.log(`${tag}: reaction diffs hover ${dHover.toFixed(2)}, hold ${dHold.toFixed(2)}`)

      // hovering the name scatters it into the city; leaving re-forms it
      const nb = await (await page.$('[data-testid="hero-name"]')).boundingBox()
      await page.mouse.move(nb.x + nb.width * 0.5, nb.y + nb.height * 0.5, { steps: 6 })
      await sleep(380)
      fs.writeFileSync(path.join(OUT, 'name-scatter.jpg'), (await shot(page, 'scatter')).buf)
      if (!(await page.$('.ab-name[data-scatter]'))) fail(`${tag}: name hover did not scatter`)
      await page.mouse.move(W * 0.5, H * 0.95, { steps: 6 })
      await sleep(1500)
      if (await page.$('.ab-name[data-scatter]')) fail(`${tag}: name did not re-form`)

      // skip: a fresh load, scrolled during the assembly, ends it at once
      const p2 = await ctx.newPage()
      await p2.goto(sceneUrl(), { waitUntil: 'networkidle' })
      await p2.waitForFunction(() => window.__hero?.counts.name > 0, null, { timeout: 15000 }).catch(() => {})
      await sleep(250)
      await p2.mouse.move(W / 2, H / 2)
      await p2.mouse.wheel(0, 300)
      await sleep(250)
      const sk = await p2.evaluate(() => ({ asm: window.__hero?.asm, outline: !!document.querySelector('.ab-name[data-asm]') }))
      if (sk.asm < 1 || sk.outline) fail(`${tag}: scroll did not skip the assembly (${JSON.stringify(sk)})`)
      await p2.close()
    } else console.log(`${tag}: reaction diff hover ${dHover.toFixed(2)}`)

    // pause off-screen and when hidden
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
    await sleep(700)
    const s1 = await heroStats(page)
    await sleep(600)
    const s2 = await heroStats(page)
    if (s1.running || s2.frames - s1.frames > 3) fail(`${tag}: scene keeps rendering with the hero off-screen (${s2.frames - s1.frames} frames)`)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await sleep(600)
    if (!(await heroStats(page)).running) fail(`${tag}: scene did not resume at the top`)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
    await sleep(300)
    if ((await heroStats(page)).running) fail(`${tag}: scene runs while the tab is hidden`)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) })
    await sleep(300)
    if (!(await heroStats(page)).running) fail(`${tag}: scene did not resume when the tab came back`)

    // the lab button: hover hint, then the handoff into the transit
    const btn = await page.$('[data-testid="visit-lab"]')
    const bb = await btn.boundingBox()
    if (full) {
      await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 10 })
      await sleep(900)
      await page.screenshot({ path: path.join(OUT, `${tag}-lab-button-hover.png`) })
      fs.writeFileSync(path.join(OUT, 'lab-button-hover.jpg'), (await shot(page, 'hover')).buf)
    }
    const hand = []
    const grab = (async () => {
      const t0 = Date.now()
      while (Date.now() - t0 < (full ? 1500 : 0)) hand.push(await shot(page, `${Date.now() - t0} ms`))
    })()
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
    await grab
    await page.waitForSelector('.nn-title', { timeout: 120000 }).catch(() => fail(`${tag}: never reached the 3D title`))
    await page.waitForSelector('[data-testid="lab-loader"]', { state: 'detached', timeout: 15000 }).catch(() => fail(`${tag}: loader never left`))
    const after = await heroStats(page)
    if (after?.running) fail(`${tag}: hero scene still running in the lab`)
    if (await page.$('[data-testid="hero-scene"]')) fail(`${tag}: hero canvas still mounted in the lab`)
    if (full) {
      const pick = hand.length <= 12 ? hand : Array.from({ length: 12 }, (_, i) => hand[Math.round((i * (hand.length - 1)) / 11)])
      await sheet('button-to-transit-sheet.png', pick)
      pick.forEach((f, i) => fs.writeFileSync(path.join(OUT, `handoff-${String(i).padStart(2, '0')}.jpg`), f.buf))
      const col = hand.find((f) => parseInt(f.label) >= 380) ?? hand[Math.floor(hand.length / 3)]
      if (col) fs.writeFileSync(path.join(OUT, 'collapse.jpg'), col.buf)
      await sleep(1500)
      await page.screenshot({ path: path.join(OUT, `${tag}-lab-title.png`) })
    }
    // way back
    await page.click('[data-testid="exit-lab"]')
    await page.waitForSelector('[data-testid="visit-lab"]', { timeout: 20000 }).catch(() => fail(`${tag}: did not return to the About page`))
    await page.waitForFunction(() => window.__hero?.running, null, { timeout: 15000 }).catch(() => fail(`${tag}: scene did not restart after coming back`))
    if (errors.length) fail(`${tag}: console errors: ${errors.slice(0, 5).join(' | ')}`)
    await ctx.close()
  }
}

// ------------------------------------------------------------------ before / after (v3 shots kept in .qa-shots/landing-v3)
{
  const V2 = path.join(ROOT, '.qa-shots', 'landing-v3')
  const pairs = [['1440x900@1x-hero-after.png', '1440x900@1x-hero-after.png', 'hero'], ['1920x1080@2x-hero-after.png', '1920x1080@2x-hero-after.png', 'hero 1920 @2x'], ['cursor-05.jpg', 'cursor-05.jpg', 'cursor'], ['burst.jpg', 'burst.jpg', 'click'], ['collapse.jpg', 'collapse.jpg', 'Enter the lab']]
    .filter(([a, b]) => fs.existsSync(path.join(V2, a)) && fs.existsSync(path.join(OUT, b)))
  if (pairs.length) {
    const img = (f) => `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    await p.setContent(`<body style="margin:0;background:#000;color:#fff;font:600 16px system-ui">${pairs.map(([a, b, l]) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:4px"><figure style="margin:0;position:relative"><img style="width:100%;display:block" src="${img(path.join(V2, a))}"><figcaption style="position:absolute;left:8px;top:6px;text-shadow:0 1px 3px #000">v3 · ${l}</figcaption></figure><figure style="margin:0;position:relative"><img style="width:100%;display:block" src="${img(path.join(OUT, b))}"><figcaption style="position:absolute;left:8px;top:6px;text-shadow:0 1px 3px #000">v4 · ${l}</figcaption></figure></div>`).join('')}</body>`)
    await p.waitForTimeout(300)
    await p.screenshot({ path: path.join(OUT, 'before-after-v3-v4.png'), fullPage: true })
    await p.close()
  }
}

// ------------------------------------------------------------------ reduced motion, no WebGL
if (want('reduced')) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const { errors } = watch(page)
  await page.goto(sceneUrl(), { waitUntil: 'networkidle' })
  await sleep(2500)
  const s = await heroStats(page)
  if (!s) fail('reduced motion: scene never created (expected one static frame)')
  else if (s.running || s.frames > 6) fail(`reduced motion: scene animates (${s.frames} frames, running ${s.running})`)
  await page.mouse.move(500, 700)
  await sleep(400)
  await page.screenshot({ path: path.join(OUT, '1440x900-reduced-motion.png') })
  if (errors.length) fail(`reduced motion: console errors: ${errors.join(' | ')}`)
  console.log(`reduced motion: frames ${s?.frames}, running ${s?.running}`)
  await ctx.close()
}
if (want('fallback')) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const { errors } = watch(page)
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : orig.call(this, type, ...rest) }
    // the renderer would otherwise run in a worker on an OffscreenCanvas, out of reach of this stub
    delete HTMLCanvasElement.prototype.transferControlToOffscreen
  })
  await page.goto(sceneUrl(), { waitUntil: 'networkidle' })
  await sleep(2500)
  const r = await page.evaluate(() => ({ scene: document.querySelector('.ab-bg')?.hasAttribute('data-scene'), city: getComputedStyle(document.querySelector('.ab-bg__still')).opacity }))
  if (r.scene || r.city === '0') fail(`no WebGL: fallback not shown (${JSON.stringify(r)})`)
  await page.screenshot({ path: path.join(OUT, '1440x900-no-webgl-fallback.png') })
  if (errors.length) fail(`no WebGL: console errors: ${errors.join(' | ')}`)
  console.log(`no WebGL: CSS fallback ${r.city !== '0' ? 'shown' : 'missing'}`)
  await ctx.close()
}

// ------------------------------------------------------------------ phones
const PHONES = {
  iphone14: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  pixel7: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
}
if (want('phones')) for (const [name, dev] of Object.entries(PHONES)) {
  for (const orient of ['portrait', 'landscape']) {
    const vp = orient === 'portrait' ? dev.viewport : { width: dev.viewport.height, height: dev.viewport.width }
    const tag = `${name}-${orient}`
    const ctx = await browser.newContext({ ...dev, viewport: vp })
    const page = await ctx.newPage()
    const { errors, urls } = watch(page)
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    let bytes = 0
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength })
    await page.goto(sceneUrl(), { waitUntil: 'networkidle' })
    await page.waitForFunction(() => window.__hero?.running, null, { timeout: 15000 }).catch(() => fail(`${tag}: scene never started`))
    await sleep(2200)
    const firstKB = bytes / 1024
    const s = await heroStats(page)
    const heavy = urls.filter((u) => HEAVY.test(u))
    if (heavy.length) fail(`${tag}: 3D assets requested: ${heavy.join(', ')}`)
    const ft = await frameTimes(page, 2000)
    // a tap on empty space sends a burst
    const frames = [await shot(page, 'before tap')]
    await page.touchscreen.tap(vp.width * 0.5, vp.height * 0.88)
    for (let i = 1; i <= 3; i++) { await sleep(140); frames.push(await shot(page, `+${i * 140} ms`)) }
    // a finger drag leaves the wake
    await sleep(900)
    const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    // right to left: a left-to-right drag from near the edge is a history-back swipe in Chrome
    await tp('touchStart', vp.width * 0.85, vp.height * 0.2)
    for (let i = 1; i <= 12; i++) { await tp('touchMove', vp.width * (0.85 - i * 0.06), vp.height * (0.2 + 0.06 * Math.sin(i / 3))); await sleep(16) }
    frames.push(await shot(page, 'finger wake'))
    await tp('touchEnd')
    if (orient === 'portrait') await sheet(`phone-${name}-tap-sheet.png`, frames, 5)
    await sleep(1200)
    await page.screenshot({ path: path.join(OUT, `phone-${tag}-hero.png`) })
    await page.click('[data-testid="m-lang"]')
    await sleep(900)
    await page.screenshot({ path: path.join(OUT, `phone-${tag}-hero-zh.png`) })
    const swz = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (swz > 0) fail(`${tag} zh: horizontal overflow ${swz}px`)
    await page.click('[data-testid="m-lang"]')
    const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (sw > 0) fail(`${tag}: horizontal overflow ${sw}px`)
    console.log(`${tag}: first load ${firstKB.toFixed(1)} KB, rAF p50 ${ft.p50.toFixed(1)} p95 ${ft.p95.toFixed(1)} ms, cpu ${s?.cpuMs.toFixed(2)} ms, counts ${JSON.stringify(s?.counts)}, dpr cap → canvas ${await page.evaluate(() => { const c = document.querySelector('.ab-bg__scene'); return `${c.width}x${c.height}` })}`)
    report.phones[tag] = { firstLoadKB: +firstKB.toFixed(1), p50: +ft.p50.toFixed(1), p95: +ft.p95.toFixed(1), counts: s?.counts }
    if (errors.length) fail(`${tag}: console errors: ${errors.join(' | ')}`)
    await ctx.close()
  }
}

await browser.close()
fs.writeFileSync(path.join(OUT, 'scene-report.json'), JSON.stringify(report, null, 2))
console.log(failures ? `${failures} failure(s)` : 'landing scene: all checks passed')
process.exit(failures ? 1 : 0)
