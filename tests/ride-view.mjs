#!/usr/bin/env node
/**
 * Seated co-pilot view frames for both flights (dev server; freezes cinematics with window.__opening.cine).
 * Usage: node tests/ride-view.mjs [baseUrl] [tag]   e.g. tag=before|after. Env as tests/v5-flow.mjs (PW_CORE, CHROME); QA_OUT (default .qa-shots/ride-view).
 * Frames at 12, 20 and 27.5 s with the mouse centred, plus 20 s looking left (pilot) and right. Also prints the mean luminance
 * of the upper (canopy/city) part of each frame. Exit 1 on console errors (offline /api/* excepted).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const TAG = process.argv[3] ?? 'shot'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'ride-view')
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const W = 1440, H = 900
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: W, height: H } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
await page.waitForSelector('.nn-title', { timeout: 30000 })
await page.waitForFunction(() => !!window.__opening && window.__store?.getState().worldReady, null, { timeout: 60000 })
await sleep(2000)
// hide the title UI so only the 3D view is captured
await page.addStyleTag({ content: '.nn-title, .nn-hud, .nn-skip { visibility: hidden !important }' })
const luma = (png) => page.evaluate(async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
  const k = document.createElement('canvas'); k.width = 144; k.height = 90
  const g = k.getContext('2d'); g.drawImage(img, 0, 0, 144, 90)
  const d = g.getImageData(0, 8, 144, 36).data // upper part (canopy view), below the letterbox
  let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  return s / (d.length / 4)
}, png.toString('base64'))
async function frame(name, t, mx, file) {
  // sit down with the pointer centred (the seated look is relative to the pointer at that moment), then look
  await page.mouse.move(W / 2, H / 2)
  await sleep(1500) // the pointer is smoothed: let it settle at the centre first
  await page.evaluate(([n, tt]) => window.__opening.cine(n, tt), [name, t])
  await sleep(1200)
  await page.mouse.move(mx, H / 2, { steps: 8 })
  await sleep(2500) // let mouse smoothing / exposure easing settle
  const png = await page.screenshot({ path: path.join(OUT, file) })
  console.log(file, `upper-frame luminance ${(await luma(png)).toFixed(1)}`)
}
for (const name of ['flight_in', 'flight_out']) {
  for (const t of [12, 20, 27.5]) await frame(name, t, W / 2, `${TAG}-${name}-${t}s.png`)
  await frame(name, 20, 2, `${TAG}-${name}-20s-look-left.png`)
  await frame(name, 20, W - 2, `${TAG}-${name}-20s-look-right.png`)
}
console.log('console errors', errors.length, errors.slice(0, 3))
await browser.close()
process.exit(errors.length ? 1 : 0)
