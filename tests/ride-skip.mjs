#!/usr/bin/env node
/**
 * Skip (Esc) during the return flight must glide to the title view, not cut. Desktop, Playwright, dev server.
 * Usage: node tests/ride-skip.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME, QA_OUT).
 * Logs the camera's per-frame jump after the skip and exits 1 on a jump > 3 m in one frame or on console errors (offline /api/* excepted).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'ride')
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
const waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(200) } return false }

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await page.waitForFunction(() => !!window.__opening, null, { timeout: 60000 })
await sleep(2000)
await page.click('.nn-btn--main')
await sleep(500)
await page.keyboard.press('Escape') // fast-forward to the question
await page.waitForSelector('.nn-dlg', { timeout: 30000 })
await page.click('.nn-dlg .nn-btn--main')
await sleep(500)
await page.keyboard.press('Escape') // skip the fly-in
await waitFor(async () => (await page.evaluate(() => window.__opening.state().mode)) === 'landed', 30000)
await sleep(3000)
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'exit' } })))
await sleep(2000)
await page.click('text=/back to station/i')
if (!(await waitFor(async () => (await S('s.screen')) === 'leaving', 15000))) throw new Error('never left')
await sleep(6000)
// sample the camera every animation frame for 3 s around the skip
const trace = page.evaluate(() => new Promise((res) => {
  const out = []; const t0 = performance.now()
  const f = () => { const s = window.__opening.state(); out.push({ t: performance.now() - t0, mode: s.mode, cam: s.cam }); if (performance.now() - t0 < 4500) requestAnimationFrame(f); else res(out) }
  requestAnimationFrame(f)
}))
await sleep(150)
await page.keyboard.press('Escape')
for (const ms of [200, 700, 1400, 2600]) { await sleep(ms === 200 ? 200 : ms - [200, 700, 1400, 2600][[200, 700, 1400, 2600].indexOf(ms) - 1]); await page.screenshot({ path: path.join(OUT, `skip-return-${ms}ms.png`) }) }
const tr = await trace
// the skip itself is a deliberate cut to the flight's last 2.5 s; measure only after that first jump
const cut = tr.findIndex((x, i) => i > 0 && Math.hypot(...x.cam.map((v, k) => v - tr[i - 1].cam[k])) > 5)
let maxJump = 0, at = 0
for (let i = Math.max(1, cut + 1); i < tr.length; i++) {
  const a = tr[i - 1].cam, b = tr[i].cam
  const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  if (d > maxJump) { maxJump = d; at = tr[i].t }
}
for (let i = 0; i < tr.length; i += 10) console.log(tr[i].t.toFixed(0), tr[i].mode, tr[i].cam.map((v) => v.toFixed(1)).join(','))
console.log('skip cut at', cut >= 0 ? tr[cut].t.toFixed(0) + ' ms' : 'none')
console.log('modes', [...new Set(tr.map((x) => x.mode))].join(' -> '), ' max camera jump per frame', maxJump.toFixed(2), 'm @', at.toFixed(0), 'ms', ' screen', await S('s.screen'))
console.log('console errors', errors.length, errors.slice(0, 3))
await browser.close()
process.exit(errors.length || maxJump > 3 ? 1 : 0)
