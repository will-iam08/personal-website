#!/usr/bin/env node
/**
 * Project showcase check (v4: src/landing/Showcase.tsx, Model3D.tsx, ProjectDetail.tsx, outlines.ts).
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/landing-projects.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, QA_OUT (default .qa-shots/landing-v4).
 *
 * Desktop 1440x900: the outlines, detail and skill-demo chunks are not in the first load; each slide's pseudo-3D outline draws
 * in once in view; hovering explodes it (planes separate) and leaving reassembles; a drag rotates it; hotspots show their
 * labels (only facts from src/content); a click on the model opens the detail dialog (timeline, counters that end on the real
 * values, stack, repo link to github.com/will-iam08), Esc and a click outside close it and focus returns; next / prev
 * (disabled at the ends), ← → Home End on the focused track and the progress rail move; Electrium's bike model has the
 * OLEDHello hotspot; bench and award outlines draw on hover.
 * Phones (iPhone 14, Pixel 7; EN / 中文): the slide in view draws; a tap explodes; Details opens the dialog and its close
 * button closes it; a swipe moves to slide 2; no horizontal overflow. Reduced motion: drawn and static. 0 console errors.
 * Captures: .qa-shots/landing-v4/projects-*.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing-v4')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
function watch(page) {
  const errors = []
  const urls = []
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('request', (r) => urls.push(r.url()))
  return { errors, urls }
}
/** dashoffset of the first drawn path of the slide / block, 1 = undrawn, 0 = drawn */
const drawState = (page, sel) => page.evaluate((s) => {
  const p = document.querySelector(`${s} .ab-m3__draw path, ${s} .ab-ol__draw path`)
  return p ? parseFloat(getComputedStyle(p).strokeDashoffset) : null
}, sel)
const activeIdx = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="project-slide"]')].findIndex((e) => e.hasAttribute('data-active')))
const slideSel = (i) => `[data-testid="project-slide"][data-i="${i}"]`
const planeZ = (page, sel) => page.evaluate((s) => { const p = [...document.querySelectorAll(`${s} .ab-m3__plane`)].pop(); return p ? new DOMMatrix(getComputedStyle(p).transform).m43 : null }, sel)

// ---------------------------------------------------------------- desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const { errors, urls } = watch(page)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await sleep(800)
  const lazyEarly = urls.filter((u) => /outlines-|ProjectDetail-|skillDemos-/.test(u))
  if (lazyEarly.length) fail(`desktop: lazy chunks in the first load: ${lazyEarly.join(', ')}`)
  await page.evaluate(() => document.getElementById('projects').scrollIntoView({ behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelector('[data-testid="project-slide"] .ab-m3[data-ready]'), null, { timeout: 5000 }).catch(() => fail('desktop: outline never loaded'))
  await page.mouse.move(5, 5)
  await sleep(3200)
  const n = await page.$$eval('[data-testid="project-slide"]', (e) => e.length)
  const repos = await page.$$eval('[data-testid="project-slide"] .ab-repo a', (a) => a.map((x) => x.href))
  console.log(`desktop: ${n} slides, repos ${repos.join(', ')}`)
  if (repos.length !== n) fail(`desktop: ${repos.length} repo links for ${n} slides`)
  if (repos.some((h) => !/^https:\/\/github\.com\/will-iam08\//.test(h))) fail(`desktop: repo link outside github.com/will-iam08: ${repos}`)
  await page.screenshot({ path: path.join(OUT, 'projects-01-rest.png') })

  for (let i = 0; i < n; i++) {
    const S = slideSel(i)
    if ((await activeIdx(page)) !== i) fail(`desktop: expected slide ${i} active, got ${await activeIdx(page)}`)
    await sleep(2600)
    const drawn = await drawState(page, S)
    if (!(drawn < 0.05)) fail(`desktop: slide ${i + 1} outline did not draw in view (${drawn})`)
    const box = await (await page.$(`${S} [data-testid="model3d"]`)).boundingBox()
    const z0 = await planeZ(page, S)
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 6 })
    await sleep(1700)
    const z1 = await planeZ(page, S)
    const ex = await page.$eval(`${S} [data-testid="model3d"]`, (e) => e.hasAttribute('data-ex'))
    await page.screenshot({ path: path.join(OUT, `projects-0${i + 2}-slide${i + 1}-exploded.png`) })
    console.log(`  slide ${i + 1}: drawn ${drawn}, front plane z ${z0?.toFixed(1)} → ${z1?.toFixed(1)} on hover`)
    if (!ex || !(z1 > z0 + 10)) fail(`desktop: slide ${i + 1} did not explode on hover (${z0} → ${z1})`)
    // drag rotates
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.3 + 140, box.y + box.height * 0.5 - 30, { steps: 8 })
    const rot = await page.$eval(`${S} .ab-m3__rig`, (e) => e.style.transform)
    await page.screenshot({ path: path.join(OUT, `projects-0${i + 2}-slide${i + 1}-dragged.png`) })
    await page.mouse.up()
    if (!/rotateY\((?!0\.00)/.test(rot)) fail(`desktop: slide ${i + 1} drag did not rotate (${rot})`)
    if (await page.$('[data-testid="project-dialog"]')) fail(`desktop: a drag opened the dialog`)
    // hotspots
    const hs = await page.$$(`${S} [data-testid="hotspot"]`)
    if (!hs.length) fail(`desktop: slide ${i + 1} has no hotspots`)
    else {
      await hs[0].hover()
      await sleep(500)
      const tip = await hs[0].evaluate((b) => ({ o: getComputedStyle(b.querySelector('.ab-hs__tip')).opacity, t: b.getAttribute('aria-label') }))
      if (!(parseFloat(tip.o) > 0.8)) fail(`desktop: slide ${i + 1} hotspot label hidden on hover`)
      console.log(`    hotspots: ${(await Promise.all(hs.map((h) => h.getAttribute('aria-label')))).join(' | ')}`)
      await page.screenshot({ path: path.join(OUT, `projects-0${i + 2}-slide${i + 1}-hotspot.png`) })
    }
    // leaving reassembles
    await page.mouse.move(5, 5)
    await sleep(1600)
    const z2 = await planeZ(page, S)
    if (!(z2 < z1 - 10)) fail(`desktop: slide ${i + 1} did not reassemble (${z1} → ${z2})`)
    if (i < n - 1) {
      await page.click('[data-testid="show-next"]')
      await sleep(1000)
    }
  }
  if (!(await page.$eval('[data-testid="show-next"]', (b) => b.disabled))) fail('desktop: next not disabled on the last slide')
  await page.click('[data-testid="show-prev"]')
  await sleep(1000)
  if ((await activeIdx(page)) !== n - 2) fail('desktop: prev did not go back')
  await page.focus('[data-testid="show-track"]')
  await page.keyboard.press('Home')
  await sleep(1000)
  if ((await activeIdx(page)) !== 0) fail('desktop: Home did not go to the first slide')
  await page.keyboard.press('ArrowRight')
  await sleep(1000)
  if ((await activeIdx(page)) !== 1) fail('desktop: → did not move')
  await page.keyboard.press('End')
  await sleep(1000)
  if ((await activeIdx(page)) !== n - 1) fail('desktop: End did not go to the last slide')
  await page.keyboard.press('ArrowLeft')
  await sleep(1000)
  if ((await activeIdx(page)) !== n - 2) fail('desktop: ← did not move')
  await page.click('[data-testid="show-progress"] button:first-child')
  await sleep(1000)
  if ((await activeIdx(page)) !== 0) fail('desktop: progress rail did not jump')
  await page.screenshot({ path: path.join(OUT, 'projects-progress.png') })

  // detail dialog: a click on the model (no drag)
  const mb = await (await page.$(`${slideSel(0)} [data-testid="model3d"]`)).boundingBox()
  const cx = mb.x + mb.width * 0.5
  const cy = mb.y + mb.height * 0.5
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return `${e?.tagName}.${e?.getAttribute('class')}` }, [cx, cy])
  await page.mouse.click(cx, cy)
  await page.waitForSelector('[data-testid="project-dialog"]', { timeout: 4000 }).catch(() => {})
  if (!(await page.$('[data-testid="project-dialog"]'))) {
    fail(`desktop: click on the model did not open the details (hit ${hit}, box ${JSON.stringify(mb)})`)
    await page.click(`${slideSel(0)} [data-testid="project-details"]`)
    await page.waitForSelector('[data-testid="project-dialog"]', { timeout: 4000 })
  }
  await sleep(400)
  await page.screenshot({ path: path.join(OUT, 'projects-detail-counting.png') })
  await sleep(1600)
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('[data-testid="project-dialog"]')
    return { tl: d.querySelectorAll('.ab-tl li').length, nums: [...d.querySelectorAll('.ab-dlg__nums b')].map((b) => b.textContent), repo: d.querySelector('[data-testid="dialog-repo"]')?.href, focus: document.activeElement?.getAttribute('data-testid') }
  })
  const truth = await page.$$eval(`${slideSel(0)} .ab-metrics dt`, (d) => d.map((x) => x.textContent))
  console.log(`  dialog: timeline ${dlg.tl}, numbers ${dlg.nums.join(' | ')}, repo ${dlg.repo}, focus ${dlg.focus}`)
  if (dlg.tl < 2) fail('desktop: dialog timeline has fewer than 2 entries')
  if (truth.some((v, k) => dlg.nums[k] !== v)) fail(`desktop: counters did not end on the real values (${dlg.nums} vs ${truth})`)
  if (!/^https:\/\/github\.com\/will-iam08\//.test(dlg.repo ?? '')) fail(`desktop: dialog repo link ${dlg.repo}`)
  if (dlg.focus !== 'dialog-close') fail('desktop: focus did not move into the dialog')
  await page.screenshot({ path: path.join(OUT, 'projects-detail.png') })
  await page.keyboard.press('Escape')
  await sleep(300)
  if (await page.$('[data-testid="project-dialog"]')) fail('desktop: Esc did not close the dialog')
  await page.click(`${slideSel(0)} [data-testid="project-details"]`)
  await page.waitForSelector('[data-testid="project-dialog"]', { timeout: 4000 })
  await sleep(500)
  await page.mouse.click(12, 450)
  await sleep(300)
  if (await page.$('[data-testid="project-dialog"]')) fail('desktop: a click outside did not close the dialog')
  if ((await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) !== 'project-details') fail('desktop: focus did not return to Details')

  // experience (Electrium bike model), bench (schematic), Raider award (robot)
  const exp = await page.$('.ab-exp')
  await exp.scrollIntoViewIfNeeded()
  await page.waitForFunction(() => document.querySelector('.ab-exp .ab-m3[data-ready]'), null, { timeout: 5000 }).catch(() => fail('desktop: bike model never loaded'))
  await sleep(2800)
  const expHs = await page.$$eval('.ab-exp [data-testid="hotspot"]', (b) => b.map((x) => x.getAttribute('aria-label')))
  if (!expHs.some((t) => /OLEDHello/.test(t))) fail(`desktop: bike hotspots miss OLEDHello (${expHs})`)
  if (expHs.some((t) => /captain|report/i.test(t))) fail('desktop: bike hotspot wording')
  const eb = await (await page.$('.ab-exp [data-testid="model3d"]')).boundingBox()
  await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2, { steps: 5 })
  await sleep(1600)
  await exp.screenshot({ path: path.join(OUT, 'projects-experience-ebike.png') })
  for (const [sel, name] of [['.ab-bench', 'bench-circuit'], ['.ab-awards li:has(.ab-art--award)', 'award-robot']]) {
    const el = await page.$(sel)
    if (!el) { fail(`desktop: ${sel} missing`); continue }
    await el.scrollIntoViewIfNeeded()
    await page.waitForFunction((s) => document.querySelector(`${s} .ab-ol[data-ready]`), sel, { timeout: 5000 }).catch(() => fail(`desktop: ${name} outline never loaded`))
    await el.hover()
    await sleep(2800)
    const d = await drawState(page, sel)
    if (!(d < 0.05)) fail(`desktop: ${name} outline did not draw on hover (${d})`)
    await el.screenshot({ path: path.join(OUT, `projects-${name}.png`) })
  }
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (sw > 0) fail(`desktop: horizontal overflow ${sw}px`)
  if (errors.length) fail(`desktop: console errors: ${errors.join(' | ')}`)
  await ctx.close()
}

// ---------------------------------------------------------------- reduced motion
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const { errors } = watch(page)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.getElementById('projects').scrollIntoView({ behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelector('[data-testid="project-slide"] .ab-m3[data-ready]'), null, { timeout: 5000 }).catch(() => {})
  await sleep(300)
  const d = await drawState(page, slideSel(0))
  if (!(d < 0.05)) fail(`reduced motion: outline not shown statically (${d})`)
  await page.screenshot({ path: path.join(OUT, 'projects-reduced-motion.png') })
  if (errors.length) fail(`reduced motion: console errors: ${errors.join(' | ')}`)
  await ctx.close()
}

// ---------------------------------------------------------------- phones
const PHONES = {
  iphone14: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  pixel7: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
}
for (const [name, dev] of Object.entries(PHONES)) {
  for (const orient of ['portrait', 'landscape']) {
    const vp = orient === 'portrait' ? dev.viewport : { width: dev.viewport.height, height: dev.viewport.width }
    const tag = `${name}-${orient}`
    const ctx = await browser.newContext({ ...dev, viewport: vp })
    const page = await ctx.newPage()
    const { errors } = watch(page)
    await page.goto(BASE, { waitUntil: 'networkidle' })
    for (const locale of ['en', 'zh']) {
      const cur = await page.evaluate(() => document.documentElement.lang)
      if ((locale === 'zh') !== cur.startsWith('zh')) { await page.click('[data-testid="m-lang"]'); await sleep(500) }
      await page.evaluate(() => document.querySelector('.ab-show').scrollIntoView({ behavior: 'instant', block: 'start' }))
      await page.evaluate(() => document.querySelector('[data-testid="show-track"]').scrollTo({ left: 0, behavior: 'instant' }))
      await sleep(3000)
      const d0 = await drawState(page, slideSel(0))
      if (!(d0 < 0.05)) fail(`${tag} ${locale}: slide in view did not draw (${d0})`)
      if (orient === 'portrait') await page.screenshot({ path: path.join(OUT, `projects-phone-${name}-${locale}-1.png`) })
      // swipe: scroll the track by one slide (what a finger swipe does through scroll-snap)
      await page.evaluate(() => { const t = document.querySelector('[data-testid="show-track"]'); t.scrollBy({ left: t.clientWidth, behavior: 'instant' }) })
      await sleep(3000)
      const idx = await activeIdx(page)
      const d1 = await drawState(page, slideSel(1))
      if (idx !== 1) fail(`${tag} ${locale}: swipe did not move to slide 2 (${idx})`)
      if (!(d1 < 0.05)) fail(`${tag} ${locale}: slide 2 did not draw after the swipe (${d1})`)
      if (orient === 'portrait') await page.screenshot({ path: path.join(OUT, `projects-phone-${name}-${locale}-2.png`) })
      // tap explodes; Details opens the dialog, its close button closes it
      const st = await (await page.$(`${slideSel(1)} [data-testid="model3d"]`)).boundingBox()
      const ex0 = await page.$eval(`${slideSel(1)} [data-testid="model3d"]`, (e) => e.hasAttribute('data-ex'))
      await page.touchscreen.tap(st.x + st.width * 0.5, st.y + st.height * 0.3)
      await sleep(1600)
      if ((await page.$eval(`${slideSel(1)} [data-testid="model3d"]`, (e) => e.hasAttribute('data-ex'))) === ex0) fail(`${tag} ${locale}: tap did not toggle the exploded view`)
      if (orient === 'portrait') await page.screenshot({ path: path.join(OUT, `projects-phone-${name}-${locale}-exploded.png`) })
      await page.tap(`${slideSel(1)} [data-testid="project-details"]`)
      await page.waitForSelector('[data-testid="project-dialog"]', { timeout: 4000 }).catch(() => fail(`${tag} ${locale}: Details did not open`))
      await sleep(1800)
      if (orient === 'portrait') await page.screenshot({ path: path.join(OUT, `projects-phone-${name}-${locale}-detail.png`) })
      const dsw = await page.evaluate(() => { const b = document.querySelector('.ab-dlg__box'); return b ? b.scrollWidth - b.clientWidth : 0 })
      if (dsw > 0) fail(`${tag} ${locale}: dialog overflows sideways ${dsw}px`)
      await page.tap('[data-testid="dialog-close"]')
      await sleep(400)
      if (await page.$('[data-testid="project-dialog"]')) fail(`${tag} ${locale}: close did not close the dialog`)
      const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (sw > 0) fail(`${tag} ${locale}: horizontal overflow ${sw}px`)
    }
    console.log(`${tag}: ok`)
    if (errors.length) fail(`${tag}: console errors: ${errors.join(' | ')}`)
    await ctx.close()
  }
}

await browser.close()
console.log(failures ? `${failures} failure(s)` : 'landing projects: all checks passed')
process.exit(failures ? 1 : 0)
