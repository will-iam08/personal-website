#!/usr/bin/env node
/**
 * Desktop landing check: About page → "Visit my lab" → transit loader → 3D title → back to the About page.
 * Usage: node tests/landing.mjs [baseUrl]   (default http://127.0.0.1:5173; dev server or `vite preview` of a build)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, QA_OUT (default .qa-shots/landing).
 * At 1440x900 and 1920x1080: first-load bytes and no 3D code/models before the click; EN/中文 facts (Winter 2027, no summer,
 * no Chinese name); every scroll-reveal section ends visible; the loader's progress only goes up and ends at 100; the 3D title
 * appears; the title's About button and the browser Back button both return to the About page; 0 console errors
 * (offline /api/* excepted). Saves screenshots, a frame sequence of the transition and a contact sheet of it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const report = {}

for (const vp of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  const tag = `${vp.width}x${vp.height}`
  const ctx = await browser.newContext({ viewport: vp })
  const page = await ctx.newPage()
  const errors = []
  const urls = []
  let bytes = 0
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('requestfailed', (r) => { if (!r.url().includes('/api/')) errors.push(`requestfailed ${r.url()}`) })
  page.on('request', (r) => urls.push(r.url()))
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength })

  // ---- first load: the About page only ----
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="visit-lab"]')
  await sleep(1200)
  const firstBytes = bytes
  const heavy = urls.filter((u) => /\.glb|\/world|cinematics|\/App[-.]|three/.test(u))
  console.log(`${tag}: first load ${(firstBytes / 1024).toFixed(1)} KB, ${urls.length} requests`)
  if (heavy.length) fail(`${tag}: 3D code/models on first load: ${heavy.slice(0, 4).join(', ')}`)
  await page.screenshot({ path: path.join(OUT, `${tag}-01-hero.png`) })

  for (const locale of ['en', 'zh']) {
    const cur = await page.evaluate(() => document.documentElement.lang)
    if ((locale === 'zh') !== cur.startsWith('zh')) { await page.click('[data-testid="m-lang"]'); await sleep(450) }
    // scroll through so every reveal fires, then back to the top
    const h = await page.evaluate(() => document.documentElement.scrollHeight)
    for (let y = 0; y < h; y += Math.round(vp.height * 0.6)) { await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: 'instant' }), y); await sleep(160) }
    await sleep(900)
    const r = await page.evaluate(() => ({
      text: document.body.innerText,
      hidden: [...document.querySelectorAll('[data-reveal]:not([data-in])')].length,
      sw: document.documentElement.scrollWidth, w: window.innerWidth,
    }))
    if (r.hidden) fail(`${tag} ${locale}: ${r.hidden} reveal blocks never became visible`)
    if (r.sw > r.w) fail(`${tag} ${locale}: horizontal overflow ${r.sw} > ${r.w}`)
    if (!/Winter 2027/.test(r.text)) fail(`${tag} ${locale}: "Winter 2027" missing`)
    if (/summer|夏季/i.test(r.text)) fail(`${tag} ${locale}: mentions summer`)
    if (r.text.includes('李南东')) fail(`${tag} ${locale}: Chinese name visible`)
    if (/captain|队长/i.test(r.text)) fail(`${tag} ${locale}: says captain`)
    const ask = locale === 'zh' ? '想来参观我的实验室吗？' : 'Want to visit my lab?'
    if (!r.text.includes(ask)) fail(`${tag} ${locale}: lab question missing`)
    await page.screenshot({ path: path.join(OUT, `${tag}-02-full-${locale}.png`), fullPage: true })
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await sleep(300)
  }
  // hover state on the lab button (for the record)
  await page.hover('[data-testid="visit-lab"]')
  await sleep(400)
  await page.screenshot({ path: path.join(OUT, `${tag}-03-hover.png`) })
  await page.mouse.move(5, vp.height - 5)
  if ((await page.evaluate(() => document.documentElement.lang)) !== 'en') { await page.click('[data-testid="m-lang"]'); await sleep(450) }

  // ---- the transition: frames while it runs ----
  const frames = []
  let frameStop = false
  const grab = (async () => {
    // wait for the click, then grab frames: dense during the iris, sparse while loading, dense again on arrival
    await page.waitForSelector('[data-testid="lab-loader"]', { timeout: 15000 }).catch(() => {})
    const t0 = Date.now()
    while (!frameStop && Date.now() - t0 < 120000) {
      const t = Date.now() - t0
      const phase = await page.evaluate(() => document.querySelector('[data-testid="lab-loader"]')?.getAttribute('data-phase') ?? 'gone')
      if (phase === 'gone' && t > 1500) { frames.push({ t, buf: await page.screenshot({ type: 'jpeg', quality: 70 }) }); break }
      frames.push({ t, phase, buf: await page.screenshot({ type: 'jpeg', quality: 70 }) })
      await sleep(phase === 'load' && t > 1500 ? 900 : 60)
    }
  })()
  const bytesBefore = bytes
  const { progress, ms } = await enterLab(page, page.url())
  frameStop = true
  await grab
  await page.waitForSelector('[data-testid="lab-loader"]', { state: 'detached', timeout: 10000 }).catch(() => fail(`${tag}: loader never left`))
  const labBytes = bytes - bytesBefore
  const pcts = progress.map((p) => p[1])
  const mono = pcts.every((p, i) => i === 0 || p >= pcts[i - 1])
  if (!mono) fail(`${tag}: progress went backwards: ${pcts.join(',')}`)
  if (pcts.length && pcts.at(-1) < 99) fail(`${tag}: progress ended at ${pcts.at(-1)}`)
  const bootState = await page.evaluate(() => window.__boot?.get() ?? null)
  console.log(`${tag}: transit ${ms} ms, lab download ${(labBytes / 1048576).toFixed(1)} MB, progress ${pcts.filter((_, i) => i % 4 === 0).join(' ')}`)
  if (bootState) {
    console.log(`${tag}: boot`, JSON.stringify(bootState))
    if (!bootState.ready) fail(`${tag}: world never reported ready`)
    if (!bootState.prewarmDone) console.log(`  note ${tag}: loader finished on the prewarm grace timeout`)
  }
  frames.forEach((f, i) => fs.writeFileSync(path.join(OUT, `${tag}-transit-${String(i).padStart(2, '0')}-${String(f.t).padStart(5, '0')}ms.jpg`), f.buf))
  await sleep(2500)
  await page.screenshot({ path: path.join(OUT, `${tag}-04-lab-title.png`) })

  // contact sheet of the transition (up to 12 frames, evenly picked)
  const pick = frames.length <= 12 ? frames : Array.from({ length: 12 }, (_, i) => frames[Math.round((i * (frames.length - 1)) / 11)])
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await sheet.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(4,1fr);gap:4px">${pick.map((f) => `<figure style="margin:0;position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${f.buf.toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px;color:#fff;font:600 14px system-ui;text-shadow:0 1px 3px #000">${f.t} ms${f.phase ? ' · ' + f.phase : ''}</figcaption></figure>`).join('')}</body>`)
  await sheet.waitForTimeout(300)
  await sheet.screenshot({ path: path.join(OUT, `${tag}-transit-sheet.png`), fullPage: true })
  await sheet.close()

  // ---- way back: the title's About button ----
  await page.click('[data-testid="exit-lab"]')
  await page.waitForSelector('[data-testid="visit-lab"]', { timeout: 20000 }).catch(() => fail(`${tag}: About button did not return to the About page`))
  if (/view=3d/.test(page.url())) fail(`${tag}: URL still says view=3d after leaving`)
  await sleep(1000)
  await page.screenshot({ path: path.join(OUT, `${tag}-05-back.png`) })
  // ---- and the browser Back button ----
  if (vp.width === 1440) {
    await page.click('[data-testid="visit-lab"]')
    await page.waitForSelector('[data-testid="lab-loader"]')
    await sleep(2500)
    await page.goBack()
    await page.waitForSelector('[data-testid="visit-lab"]', { timeout: 20000 }).catch(() => fail(`${tag}: browser Back did not return to the About page`))
    const loaderLeft = !(await page.$('[data-testid="lab-loader"]'))
    if (!loaderLeft) fail(`${tag}: loader still up after Back`)
  }
  if (errors.length) fail(`${tag}: console errors: ${errors.slice(0, 6).join(' | ')}`)
  report[tag] = { firstLoadKB: +(firstBytes / 1024).toFixed(1), labMB: +(labBytes / 1048576).toFixed(2), transitMs: ms, frames: frames.length, errors }
  await ctx.close()
}
await browser.close()
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(failures ? `${failures} failure(s)` : 'landing: all checks passed')
process.exit(failures ? 1 : 0)
