#!/usr/bin/env node
/**
 * Phone check for the mobile About page (no 3D on phones).
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/mobile-about.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe.
 * For iPhone 14 and Pixel 7, portrait and landscape, EN and 中文: no console errors, no horizontal overflow, no three.js / .glb / .ktx2
 * / Draco-Basis decoder requests, no lab button (the "needs a computer" line instead), every scroll-reveal block ends visible, required facts present
 * (Winter 2027), forbidden ones absent (summer, the Chinese name). Prints the bytes downloaded.
 * Screenshots → .qa-shots/landing/ (phone-*)
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const DEVICES = {
  'iphone14': {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
  'pixel7': {
    viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  },
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }

for (const [name, dev] of Object.entries(DEVICES)) {
  for (const orient of ['portrait', 'landscape']) {
    const vp = orient === 'portrait' ? dev.viewport : { width: dev.viewport.height, height: dev.viewport.width }
    const ctx = await browser.newContext({ ...dev, viewport: vp })
    const page = await ctx.newPage()
    const errors = []
    const urls = []
    let bytes = 0
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`))
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength })
    page.on('request', (r) => urls.push(r.url()))
    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.waitForSelector('.ab')
    // Include the deferred board worker/renderer, rather than measuring before its post-load timer fires.
    await page.waitForTimeout(2600)
    if (await page.$('[data-testid="visit-lab"], [data-testid="visit-lab-nav"]')) fail(`${name}-${orient}: lab button shown on a phone`)
    const tag = `${name}-${orient}`
    console.log(`${tag}: ${(bytes / 1024).toFixed(1)} KB transferred, ${urls.length} requests`)
    const heavy = urls.filter((u) => /\.glb|\.ktx2|\/decoders\/|world-|cinematics-|App-/.test(u)) // no models, no Draco/Basis decoders
    if (heavy.length) fail(`3D assets requested: ${heavy.join(', ')}`)
    for (const locale of ['en', 'zh']) {
      const cur = await page.evaluate(() => document.documentElement.lang)
      if ((locale === 'zh') !== cur.startsWith('zh')) await page.click('[data-testid="m-lang"]')
      await page.waitForTimeout(450) // language cross-fade
      // scroll through so every reveal fires (and the full-page shot shows them), then back to the top
      await page.evaluate(() => { window.__fr = []; let last = performance.now(); const f = (t) => { if (!window.__fr) return; window.__fr.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
      const h = await page.evaluate(() => document.documentElement.scrollHeight)
      for (let y = 0; y < h; y += Math.round(vp.height * 0.6)) { await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: 'instant' }), y); await page.waitForTimeout(120) }
      await page.waitForTimeout(900)
      const fr = await page.evaluate(() => { const a = window.__fr.slice(2).sort((x, y) => x - y); window.__fr = null; return { n: a.length, p95: a[Math.floor(a.length * 0.95)] ?? 0, long: a.filter((x) => x > 50).length } })
      console.log(`  ${tag} ${locale}: scroll frames ${fr.n}, p95 ${fr.p95.toFixed(1)} ms, >50 ms: ${fr.long}`)
      if (fr.long > 3) fail(`${tag} ${locale}: ${fr.long} long frames (>50 ms) while scrolling`)
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      const r = await page.evaluate(() => {
        // slides parked inside a horizontal scroller (the project showcase) are off-screen on purpose
        // (v5: the board canvas is oversized under a clipping hero for the tilt; the scope and tooltips are parked hidden)
        const inScroller = (el) => !!el.closest('.ab-show__track, .bd-canvas, .bd-scope, .bd-tip')
        const over = [...document.querySelectorAll('.ab *:not(.ab-bg *):not(.ab-bg)')].filter((el) => {
          if (inScroller(el)) return false
          const b = el.getBoundingClientRect()
          return b.width > 0 && (b.right > window.innerWidth + 0.5 || b.left < -0.5)
        }).map((el) => el.className || el.tagName).slice(0, 5)
        const hidden = document.querySelectorAll('[data-reveal]:not([data-in])').length
        return { sw: document.documentElement.scrollWidth, w: window.innerWidth, text: document.body.innerText, over, hidden }
      })
      if (r.sw > r.w) fail(`${tag} ${locale}: horizontal overflow ${r.sw} > ${r.w}`)
      if (r.over.length) fail(`${tag} ${locale}: elements outside the viewport: ${r.over.join(', ')}`)
      if (!/Winter 2027/.test(r.text)) fail(`${tag} ${locale}: "Winter 2027" missing`)
      if (/summer|夏季/i.test(r.text)) fail(`${tag} ${locale}: mentions summer`)
      if (r.text.includes('李南东')) fail(`${tag} ${locale}: Chinese name visible`)
      const foot = locale === 'zh' ? '3D 实验室参观需要用电脑打开' : 'The 3D lab tour needs a computer'
      if (!r.text.includes(foot)) fail(`${tag} ${locale}: "needs a computer" line missing`)
      if (r.hidden) fail(`${tag} ${locale}: ${r.hidden} reveal blocks never became visible`)
      await page.screenshot({ path: path.join(OUT, `phone-${tag}-${locale}.png`), fullPage: orient === 'portrait' })
    }
    if (errors.length) fail(`${tag}: console errors: ${errors.join(' | ')}`)
    await ctx.close()
  }
}
await browser.close()
console.log(failures ? `${failures} failure(s)` : 'mobile about: all checks passed')
process.exit(failures ? 1 : 0)
