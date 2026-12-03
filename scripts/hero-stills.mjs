#!/usr/bin/env node
/**
 * Single-frame stills of the hero collapse after a click on "Enter the lab" (src/landing/scene), at 150–750 ms.
 * Each delay is its own page load and click, so screenshot latency never skips the short window.
 * Usage: node scripts/hero-stills.mjs [baseUrl] → .qa-shots/landing-v3/collapse-*.jpg + collapse-sheet.png. Env: PW_CORE, CHROME.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = path.join(ROOT, '.qa-shots', 'landing-v3')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const frames = []
for (const ms of [150, 300, 450, 600, 750]) {
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__hero?.running && window.__hero.asm >= 1, null, { timeout: 15000 })
  const bb = await (await page.$('[data-testid="visit-lab"]')).boundingBox()
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 6 })
  await page.waitForTimeout(900)
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.waitForTimeout(ms)
  const buf = await page.screenshot({ type: 'jpeg', quality: 80 })
  fs.writeFileSync(path.join(OUT, `collapse-${ms}ms.jpg`), buf)
  frames.push({ ms, buf })
  await page.close()
}
fs.copyFileSync(path.join(OUT, 'collapse-450ms.jpg'), path.join(OUT, 'collapse.jpg'))
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
await p.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(3,1fr);gap:4px">${frames.map((f) => `<figure style="margin:0;position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${f.buf.toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px;color:#fff;font:600 14px system-ui;text-shadow:0 1px 3px #000">click +${f.ms} ms</figcaption></figure>`).join('')}</body>`)
await p.waitForTimeout(300)
await p.screenshot({ path: path.join(OUT, 'collapse-sheet.png'), fullPage: true })
await b.close()
console.log('collapse stills written')
