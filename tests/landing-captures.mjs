/**
 * Landing v4 review captures + WCAG contrast of each theme's tokens.
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/landing-captures.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, QA_OUT (default .qa-shots/landing-v4).
 *
 * Writes:
 *   theme-{a,b,c}-{1440x900,1920x1080}@2x.png   hero per palette (?theme=), still grain so frames compare
 *   themes-sheet.png                            the three palettes side by side
 *   bg-option-a-atrium.png, bg-option-b-grid.png, bg-options.png   the two lab-themed hero backgrounds (?bg=grid)
 *   lab-palette.png                             lab renders (.qa-shots/08, 09) beside the landing and the shared swatches
 *   hero-phone-{iphone14,pixel7}-{en,zh}.png    phone heroes (no WebGL scene on phones by design)
 *   contrast.json                               text / accent contrast per theme; fails if any body text pair is < 4.5
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '')
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing-v4')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)
const b64 = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const errors = []
const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) errors.push(`${tag}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${tag}: pageerror ${e.message}`))
}
async function hero(url, vp, file, dpr = 2) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr })
  const page = await ctx.newPage()
  watch(page, file)
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.mouse.move(vp.width * 0.62, vp.height * 0.4)
  await sleep(3600)
  await page.screenshot({ path: path.join(OUT, file) })
  await ctx.close()
}

// ---------------------------------------------------------------- themes
for (const t of ['a', 'b', 'c']) for (const vp of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  const file = `theme-${t}-${vp.width}x${vp.height}@2x.png`
  await hero(`${BASE}/?theme=${t}&grain=still`, vp, file)
  console.log(`captured ${file}`)
}
await hero(`${BASE}/?theme=a&grain=still`, { width: 1440, height: 900 }, 'bg-option-a-atrium.png')
await hero(`${BASE}/?theme=a&bg=grid&grain=still`, { width: 1440, height: 900 }, 'bg-option-b-grid.png')
console.log('captured bg options')

// ---------------------------------------------------------------- contrast
const lum = ([r, g, b]) => { const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const contrast = {}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  for (const t of ['a', 'b', 'c']) {
    await page.goto(`${BASE}/?theme=${t}`, { waitUntil: 'networkidle' })
    const tok = await page.evaluate(() => {
      const el = document.querySelector('.ab') ?? document.body
      const cs = getComputedStyle(el)
      const probe = document.createElement('i')
      el.appendChild(probe)
      const rgb = (v) => { probe.style.color = v; const m = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number); return [m[0] / 255, m[1] / 255, m[2] / 255] }
      const o = {}
      for (const k of ['bg', 'bg2', 'surface', 'ink', 'ink2', 'mute', 'acc', 'on-acc']) o[k] = rgb(cs.getPropertyValue(`--${k}`).trim() || 'black')
      probe.remove()
      return o
    })
    const pairs = { 'ink/bg': ['ink', 'bg'], 'ink2/bg': ['ink2', 'bg'], 'mute/bg': ['mute', 'bg'], 'acc/bg': ['acc', 'bg'], 'ink2/surface': ['ink2', 'surface'], 'mute/surface': ['mute', 'surface'], 'acc/surface': ['acc', 'surface'], 'on-acc/acc': ['on-acc', 'acc'] }
    contrast[t] = {}
    for (const [k, [f, b]] of Object.entries(pairs)) {
      const r = +ratio(tok[f], tok[b]).toFixed(2)
      contrast[t][k] = r
      if (r < 4.5) fail(`theme ${t}: ${k} contrast ${r} < 4.5 (AA body text)`)
    }
    console.log(`theme ${t}: ${Object.entries(contrast[t]).map(([k, v]) => `${k} ${v}`).join(', ')}`)
  }
  await ctx.close()
}
fs.writeFileSync(path.join(OUT, 'contrast.json'), JSON.stringify(contrast, null, 2))

// ---------------------------------------------------------------- sheets
async function sheet(html, file, vp = { width: 1800, height: 1000 }) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#07090c;color:#d9dee3;font:14px/1.4 system-ui,sans-serif;padding:28px}
    h1{font-weight:400;font-size:20px;margin:0 0 18px;letter-spacing:.01em}
    .row{display:flex;gap:18px}.row>figure{flex:1;margin:0}
    img{width:100%;display:block;border-radius:6px;border:1px solid #1d232b}
    figcaption{margin-top:8px;color:#8b95a0;font-size:13px}
    .sw{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}.sw span{display:flex;align-items:center;gap:6px;font:12px ui-monospace,monospace;color:#9aa4ae}
    .sw b{width:22px;height:22px;border-radius:4px;border:1px solid #ffffff22;display:inline-block}
  </style>${html}`)
  await page.waitForFunction(() => [...document.images].every((i) => i.complete))
  const h = await page.evaluate(() => document.body.scrollHeight)
  await page.setViewportSize({ width: vp.width, height: h })
  await page.screenshot({ path: path.join(OUT, file), fullPage: true })
  await ctx.close()
  console.log(`captured ${file}`)
}
const sw = (list) => `<div class="sw">${list.map(([c, n]) => `<span><b style="background:${c}"></b>${n} ${c}</span>`).join('')}</div>`
const P = (f) => path.join(OUT, f)
await sheet(`<h1>Landing v4 · palettes (all refinements of the lab palette) · 1440×900 @2x</h1><div class="row">
  <figure><img src="${b64(P('theme-a-1440x900@2x.png'))}"><figcaption>a · Door strip (default): lab door / pad tungsten amber → champagne</figcaption>${sw([['#0b0e12', 'bg'], ['#d6a66e', 'accent']])}</figure>
  <figure><img src="${b64(P('theme-b-1440x900@2x.png'))}"><figcaption>b · Screen: lab cyan screens → steel-cyan</figcaption>${sw([['#0a0e12', 'bg'], ['#8cc6d4', 'accent']])}</figure>
  <figure><img src="${b64(P('theme-c-1440x900@2x.png'))}"><figcaption>c · Titanium: no colour accent, satin titanium / steel-blue</figcaption>${sw([['#0c0d10', 'bg'], ['#a9b7c6', 'accent']])}</figure></div>`, 'themes-sheet.png', { width: 2400, height: 800 })
await sheet(`<h1>Hero background options (both lab-themed; the 3D city is gone from the landing)</h1><div class="row">
  <figure><img src="${b64(P('bg-option-a-atrium.png'))}"><figcaption>A · Lab atrium (default): defocused ceiling panels, oculus light shaft, floor pool, door-strip accents, as seen from the lab floor</figcaption></figure>
  <figure><img src="${b64(P('bg-option-b-grid.png'))}"><figcaption>B · Blueprint bench (?bg=grid): engineering grid lensed toward the cursor, three oscilloscope traces</figcaption></figure></div>`, 'bg-options.png', { width: 2000, height: 800 })
const lab = ['08-lab-hall.png', '09-lab-project-screen.png'].map((f) => path.join(ROOT, '.qa-shots', f)).filter((f) => fs.existsSync(f))
await sheet(`<h1>Lab → landing: palette, light and type taken from the 3D lab (ART_DIRECTION §6)</h1><div class="row">
  ${lab.map((f) => `<figure><img src="${b64(f)}"><figcaption>3D lab · ${path.basename(f)}</figcaption></figure>`).join('')}
  <figure><img src="${b64(P('theme-a-1440x900@2x.png'))}"><figcaption>Landing v4 · theme a (default) · lab atrium background</figcaption></figure></div>
  <div class="row" style="margin-top:22px"><figure><figcaption>Lab swatches (art direction)</figcaption>${sw([['#1C222B', 'charcoal'], ['#6E757B', 'titanium'], ['#FFA048', 'tungsten'], ['#E87A14', 'amber strip'], ['#19C8F0', 'screen cyan']])}</figure>
  <figure><figcaption>Landing tokens (refined)</figcaption>${sw([['#0b0e12', 'bg'], ['#eceff2', 'ink'], ['#b8c0c9', 'ink2'], ['#8b95a0', 'mute'], ['#d6a66e', 'a acc'], ['#8cc6d4', 'b acc'], ['#a9b7c6', 'c acc']])}</figure>
  <figure><figcaption>Type: Inter (the lab HUD face), self-hosted subset 26 KB, weights 300–600, desktop only; phones use the system sans</figcaption></figure></div>`, 'lab-palette.png', { width: 2400, height: 900 })

// ---------------------------------------------------------------- phones
const PHONES = {
  iphone14: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  pixel7: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
}
for (const [name, dev] of Object.entries(PHONES)) {
  const ctx = await browser.newContext(dev)
  const page = await ctx.newPage()
  watch(page, name)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  for (const locale of ['en', 'zh']) {
    const cur = await page.evaluate(() => document.documentElement.lang)
    if ((locale === 'zh') !== cur.startsWith('zh')) { await page.click('[data-testid="m-lang"]'); await sleep(600) }
    await page.evaluate(() => window.scrollTo(0, 0))
    await sleep(1800)
    await page.screenshot({ path: path.join(OUT, `hero-phone-${name}-${locale}.png`) })
  }
  await ctx.close()
}
console.log('captured phone heroes')

await browser.close()
if (errors.length) fail(`console errors: ${errors.join(' | ')}`)
console.log(failures ? `${failures} failure(s)` : 'landing captures: done')
process.exit(failures ? 1 : 0)
