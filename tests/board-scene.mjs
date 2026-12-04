/** Board renderer regressions; runs against a production build. PW_CORE and CHROME as landing-v5.mjs. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const base = process.argv[2] ?? 'http://127.0.0.1:4185'
const out = process.env.QA_OUT ?? '.qa-shots/takeover/scene'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const results = []
try {
  for (const variant of ['worker', 'inline', 'fallback', 'reduced']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: variant === 'reduced' ? 'reduce' : 'no-preference' })
    const page = await ctx.newPage()
    const errors = [], requests = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('request', r => requests.push(r.url()))
    const url = new URL(base)
    if (variant === 'inline') url.searchParams.set('heroWorker', '0')
    if (variant === 'fallback') {
      url.searchParams.set('heroWorker', '0')
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return /webgl/.test(type) ? null : getContext.call(this, type, ...args)
        }
      })
    }
    await page.goto(url.href)
    await page.waitForSelector('[data-testid="board-hero"][data-power="on"]')
    if (variant !== 'fallback') await page.waitForFunction(() => window.__board?.frames > 0)
    await page.waitForTimeout(800)
    assert(!requests.some(u => /\.glb|\.ktx2|\/decoders\/|\/assets\/(world|App|cinematics)-/.test(u)), `${variant}: lab must stay lazy`)
    if (variant === 'fallback') {
      assert(await page.locator('[data-testid="comp-mcu"]').isVisible())
      assert(!(await page.locator('[data-testid="board-hero"]').evaluate(e => e.hasAttribute('data-scene'))))
      await page.locator('[data-testid="comp-mem"]').focus()
      await page.keyboard.press('Enter')
      await page.waitForTimeout(700)
      assert.equal(await page.evaluate(() => document.activeElement.id), 'experience')
    } else {
      const before = await page.evaluate(() => ({ ...window.__board }))
      assert.equal(before.worker, variant !== 'inline')
      if (variant === 'reduced') {
        await page.locator('[data-net="i2c-sda"]').dispatchEvent('pointerenter', { pointerType: 'mouse', clientX: 400, clientY: 350 })
        await page.waitForTimeout(900)
        const a = await page.evaluate(() => window.__board.frames)
        await page.waitForTimeout(900)
        assert.equal(await page.evaluate(() => window.__board.frames), a, 'reduced motion: a hovered net must settle to a still')
      }
      await page.evaluate(() => document.getElementById('contact').scrollIntoView({ behavior: 'instant' }))
      await page.waitForFunction(() => !window.__board.running)
      const stopped = await page.evaluate(() => window.__board.frames)
      await page.waitForTimeout(600)
      assert.equal(await page.evaluate(() => window.__board.frames), stopped, 'offscreen renderer pauses')
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await page.waitForFunction(() => window.__board.running)
      results.push({ variant, ...before })
    }
    // Hardware is Experience, while every software module can be selected through Skills.
    await page.evaluate(() => document.getElementById('skills').scrollIntoView({ behavior: 'instant' }))
    await page.locator('[data-testid="skill-link"][data-id="hardware-lab"]').click()
    assert.equal(await page.evaluate(() => document.activeElement.id), 'p-hardware-lab')
    await page.waitForTimeout(700)
    assert((await page.locator('#experience').boundingBox()).y < 140)
    await page.screenshot({ path: path.join(out, `${variant}.png`) })
    assert.deepEqual(errors, [], `${variant}: page errors`)
    await ctx.close()
    console.log(`${variant}: passed`)
  }
  fs.writeFileSync(path.join(out, 'stats.json'), JSON.stringify(results, null, 2))
} finally { await browser.close() }
