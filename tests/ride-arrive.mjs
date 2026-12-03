#!/usr/bin/env node
/**
 * Station arrival hover-turn + "No" departure (code-driven parts of the shuttle ride), desktop, Playwright.
 * Usage: node tests/ride-arrive.mjs [baseUrl]   (run `npm run dev` first). Env as tests/v5-flow.mjs (PW_CORE, CHROME, QA_OUT).
 * Freezes the arrival at fractions of its 5.6 s timeline (dev hook window.__opening.jump) and screenshots each, then plays
 * the "No" answer live. Screenshots → $QA_OUT (default .qa-shots/ride); exits 1 on any console error other than offline /api/*.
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
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
const apiLoads = new Set()
page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/api/')) apiLoads.add(r.url()) })
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await page.waitForFunction(() => !!window.__opening, null, { timeout: 60000 })
await sleep(2500)
await page.click('.nn-btn--main')
await sleep(400)
for (const f of [0.3, 0.45, 0.55, 0.65, 0.75, 0.82, 0.9, 1]) {
  await page.evaluate((fr) => window.__opening.jump('arrive', fr), f)
  await sleep(350)
  const s = await page.evaluate(() => window.__opening.state())
  await page.screenshot({ path: path.join(OUT, `arrive-${String(Math.round(f * 100)).padStart(3, '0')}.png`) })
  console.log('arrive', f, 'ship', s.ship.map((v) => v.toFixed(1)).join(','))
}
// let the arrival finish live, then answer NO and watch the liftoff
await page.evaluate(() => window.__opening.jump('arrive', null))
await page.waitForSelector('.nn-dlg', { timeout: 30000 })
await sleep(800)
const buttons = await page.$$('.nn-dlg button')
await buttons[buttons.length - 1].click()
const t0 = Date.now()
for (const t of [3.4, 3.7, 4.0, 4.4]) {
  await sleep(Math.max(0, t0 + t * 1000 - Date.now()))
  await page.screenshot({ path: path.join(OUT, `no-depart-${t.toFixed(1)}s.png`) })
}
await sleep(1500)
const bad = errors.filter((e) => !(e.includes('502') || e.includes('Bad Gateway')) || apiLoads.size === 0)
console.log('api offline responses (expected in vite dev):', apiLoads.size, ' other console errors:', bad.length)
for (const e of bad) console.log('  ', e)
await browser.close()
process.exit(bad.length ? 1 : 0)
