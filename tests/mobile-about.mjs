#!/usr/bin/env node
/**
 * Phone check for the mobile About page (no 3D on phones).
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/mobile-about.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe.
 * For iPhone 14 and Pixel 7, portrait and landscape, EN and 中文: no console errors, no horizontal overflow, no three.js / .glb
 * requests, required facts present (Winter 2027), forbidden ones absent (summer, the Chinese name). Prints the bytes downloaded.
 * Screenshots → .qa-shots/mobile-about/
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = path.join(ROOT, '.qa-shots', 'mobile-about')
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
    await page.waitForSelector('.m-page')
    const tag = `${name}-${orient}`
    console.log(`${tag}: ${(bytes / 1024).toFixed(1)} KB transferred, ${urls.length} requests`)
    const heavy = urls.filter((u) => /\.glb|world-|cinematics-|App-/.test(u))
    if (heavy.length) fail(`3D assets requested: ${heavy.join(', ')}`)
    for (const locale of ['en', 'zh']) {
      const cur = await page.evaluate(() => document.documentElement.lang)
      if ((locale === 'zh') !== cur.startsWith('zh')) await page.click('[data-testid="m-lang"]')
      await page.waitForTimeout(150)
      const r = await page.evaluate(() => {
        const over = [...document.querySelectorAll('.m-page *')].filter((el) => {
          const b = el.getBoundingClientRect()
          return b.width > 0 && (b.right > window.innerWidth + 0.5 || b.left < -0.5)
        }).map((el) => el.className || el.tagName).slice(0, 5)
        return { sw: document.documentElement.scrollWidth, w: window.innerWidth, text: document.body.innerText, over }
      })
      if (r.sw > r.w) fail(`${tag} ${locale}: horizontal overflow ${r.sw} > ${r.w}`)
      if (r.over.length) fail(`${tag} ${locale}: elements outside the viewport: ${r.over.join(', ')}`)
      if (!/Winter 2027/.test(r.text)) fail(`${tag} ${locale}: "Winter 2027" missing`)
      if (/summer|夏季/i.test(r.text)) fail(`${tag} ${locale}: mentions summer`)
      if (r.text.includes('李南东')) fail(`${tag} ${locale}: Chinese name visible`)
      const foot = locale === 'zh' ? '完整 3D 体验请用电脑打开' : 'For the full 3D experience'
      if (!r.text.includes(foot)) fail(`${tag} ${locale}: desktop hint missing`)
      await page.screenshot({ path: path.join(OUT, `${tag}-${locale}.png`), fullPage: orient === 'portrait' })
    }
    if (errors.length) fail(`${tag}: console errors: ${errors.join(' | ')}`)
    await ctx.close()
  }
}
await browser.close()
console.log(failures ? `${failures} failure(s)` : 'mobile about: all checks passed')
process.exit(failures ? 1 : 0)
