#!/usr/bin/env node
/**
 * Project showcase check (src/landing/Showcase.tsx + outlines.ts).
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/landing-projects.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, QA_OUT (default .qa-shots/landing-v3).
 *
 * Desktop 1440x900: the outlines chunk is not part of the first load (it loads when the section nears the viewport); hovering a
 * slide draws its outline (stroke-dashoffset reaches 0); next / prev buttons, ← → on the focused track and the dots move one
 * slide; each slide has a repo link from GitHub; Electrium bench / experience and the Raider award have their outlines.
 * Phones (iPhone 14, Pixel 7; EN / 中文): a swipe (track scroll) moves to the next slide and that slide draws its outline;
 * no horizontal page overflow. Reduced motion: outlines static and fully drawn. 0 console errors.
 * Captures: .qa-shots/landing-v3/projects-*.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing-v3')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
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
  const p = document.querySelector(`${s} .ab-ol__draw path`)
  return p ? parseFloat(getComputedStyle(p).strokeDashoffset) : null
}, sel)
const activeIdx = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="project-slide"]')].findIndex((e) => e.hasAttribute('data-active')))
const slideSel = (i) => `[data-testid="project-slide"][data-i="${i}"]`

// ---------------------------------------------------------------- desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const { errors, urls } = watch(page)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await sleep(800)
  if (urls.some((u) => /outlines-/.test(u))) fail('desktop: outlines chunk in the first load (should be lazy)')
  await page.evaluate(() => document.getElementById('projects').scrollIntoView({ behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelector('[data-testid="project-slide"] .ab-ol[data-ready]'), null, { timeout: 5000 }).catch(() => fail('desktop: outline never loaded'))
  await sleep(600)
  const n = await page.$$eval('[data-testid="project-slide"]', (e) => e.length)
  const repos = await page.$$eval('[data-testid="project-slide"] .ab-repo a', (a) => a.map((x) => x.href))
  console.log(`desktop: ${n} slides, repos ${repos.join(', ')}`)
  if (repos.length !== n) fail(`desktop: ${repos.length} repo links for ${n} slides`)
  if (repos.some((h) => !/^https:\/\/github\.com\/will-iam08\//.test(h))) fail(`desktop: repo link outside github.com/will-iam08: ${repos}`)
  await page.screenshot({ path: path.join(OUT, 'projects-01-rest.png') })

  for (let i = 0; i < n; i++) {
    if ((await activeIdx(page)) !== i) fail(`desktop: expected slide ${i} active, got ${await activeIdx(page)}`)
    const box = await (await page.$(`${slideSel(i)} .ab-slide__stage`)).boundingBox()
    const before = await drawState(page, slideSel(i))
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
    await sleep(450)
    await page.screenshot({ path: path.join(OUT, `projects-0${i + 2}-slide${i + 1}-drawing.png`) })
    await sleep(1500)
    const after = await drawState(page, slideSel(i))
    await page.screenshot({ path: path.join(OUT, `projects-0${i + 2}-slide${i + 1}-drawn.png`) })
    console.log(`  slide ${i + 1}: dashoffset ${before} → ${after}`)
    if (!(before > 0.9 && after < 0.05)) fail(`desktop: slide ${i + 1} outline did not draw on hover (${before} → ${after})`)
    if (i < n - 1) {
      await page.click('[data-testid="show-next"]')
      await sleep(900)
    }
  }
  // wrap, prev, keys, dots
  await page.click('[data-testid="show-next"]')
  await sleep(900)
  if ((await activeIdx(page)) !== 0) fail('desktop: next on the last slide did not wrap to the first')
  await page.click('[data-testid="show-prev"]')
  await sleep(900)
  if ((await activeIdx(page)) !== n - 1) fail('desktop: prev did not go back')
  await page.focus('[data-testid="show-track"]')
  await page.keyboard.press('ArrowLeft')
  await sleep(900)
  if ((await activeIdx(page)) !== n - 2) fail('desktop: ← did not move')
  await page.keyboard.press('ArrowRight')
  await sleep(900)
  if ((await activeIdx(page)) !== n - 1) fail('desktop: → did not move')
  await page.click('.ab-show__dots button:first-child')
  await sleep(900)
  if ((await activeIdx(page)) !== 0) fail('desktop: dot did not jump')
  // experience (Electrium bike), bench (schematic), Raider award (robot)
  for (const [sel, name] of [['.ab-exp', 'experience-ebike'], ['.ab-bench', 'bench-circuit'], ['.ab-awards li:has(.ab-art--award)', 'award-robot']]) {
    const el = await page.$(sel)
    if (!el) { fail(`desktop: ${sel} missing`); continue }
    await el.scrollIntoViewIfNeeded()
    await page.waitForFunction((s) => document.querySelector(`${s} .ab-ol[data-ready]`), sel, { timeout: 5000 }).catch(() => fail(`desktop: ${name} outline never loaded`))
    await el.hover()
    await sleep(1800)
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
  await page.waitForFunction(() => document.querySelector('[data-testid="project-slide"] .ab-ol[data-ready]'), null, { timeout: 5000 }).catch(() => {})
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
      await sleep(1700)
      const d0 = await drawState(page, slideSel(0))
      if (!(d0 < 0.05)) fail(`${tag} ${locale}: slide in view did not draw (${d0})`)
      if (orient === 'portrait') await page.screenshot({ path: path.join(OUT, `projects-phone-${name}-${locale}-1.png`) })
      // swipe: scroll the track by one slide (what a finger swipe does through scroll-snap)
      await page.evaluate(() => { const t = document.querySelector('[data-testid="show-track"]'); t.scrollBy({ left: t.clientWidth, behavior: 'instant' }) })
      await sleep(1800)
      const idx = await activeIdx(page)
      const d1 = await drawState(page, slideSel(1))
      if (idx !== 1) fail(`${tag} ${locale}: swipe did not move to slide 2 (${idx})`)
      if (!(d1 < 0.05)) fail(`${tag} ${locale}: slide 2 did not draw after the swipe (${d1})`)
      if (orient === 'portrait') await page.screenshot({ path: path.join(OUT, `projects-phone-${name}-${locale}-2.png`) })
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
