/** v5 project data, dialogs, keyboard focus and actual touch gestures. Env as landing-v5.mjs. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { projects } from '../src/content/projects.ts'
import { profile } from '../src/content/profile.ts'
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium, devices } = require('playwright-core')
const base = process.argv[2] ?? 'http://127.0.0.1:4185'
const out = process.env.QA_OUT ?? '.qa-shots/takeover/content'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const modules = projects.filter(p => p.status !== 'under-excavation' && p.id !== 'hardware-lab')
try {
  for (const phone of [false, true]) for (const locale of ['en', 'zh']) {
    const ctx = await browser.newContext({ ...(phone ? devices['iPhone 14'] : { viewport: { width: 1440, height: 900 } }), reducedMotion: 'reduce' })
    await ctx.addInitScript(l => localStorage.setItem('pw.locale', l), locale)
    const page = await ctx.newPage(), errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(base)
    if (phone) {
      const note = await page.locator('[data-testid="phone-lab-note"]').boundingBox()
      const port = await page.locator('[data-comp="port"] .bd-port__shell').boundingBox()
      const hero = await page.locator('[data-testid="board-hero"]').boundingBox()
      assert(note.x + note.width <= port.x, 'phone lab instruction must not overlap the port')
      assert(note.y + note.height <= hero.y + hero.height, 'phone lab instruction must fit the hero')
    }
    await page.locator('#projects').scrollIntoViewIfNeeded()
    assert.equal(await page.locator('[data-testid="cartridge"]').count(), modules.length)
    for (const p of modules) {
      const flash = page.locator(`[data-testid="cartridge"][data-id="${p.id}"] button`)
      if (phone) await flash.tap(); else { await flash.focus(); await page.keyboard.press('Enter') }
      const slide = page.locator('[data-testid="project-slide"]')
      assert.equal(await slide.getAttribute('id'), `p-${p.id}`)
      assert.equal(await slide.locator('h3').innerText(), p.title[locale])
      assert.deepEqual(await slide.locator('.ab-metrics dt').allTextContents(), p.metrics.slice(0, 3).map(m => m.value))
      await page.locator('[data-testid="project-details"]').click()
      const dialog = page.locator('[data-testid="project-dialog"]')
      await dialog.waitFor()
      assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'dialog-close')
      assert.deepEqual(await dialog.locator('.ab-dlg__nums b').allTextContents(), p.metrics.map(m => m.value))
      assert.equal(await dialog.locator('[data-testid="dialog-repo"]').getAttribute('href'), p.links.find(l => l.kind === 'github').href)
      await page.keyboard.press('Shift+Tab')
      assert(await page.evaluate(() => !!document.activeElement.closest('[data-testid="project-dialog"]')), 'focus stays in dialog')
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'project-details')
    }
    // Home / End must work even though only the current cartridge is mounted.
    await page.locator('[data-testid="show-track"]').focus()
    await page.keyboard.press('Home')
    assert.equal(await page.locator('[data-testid="project-slide"]').getAttribute('data-i'), '0')
    if (phone) {
      const cdp = await ctx.newCDPSession(page)
      await page.locator('.bd-bench__bar').scrollIntoViewIfNeeded()
      const b = await page.locator('.bd-bench__bar').boundingBox()
      const x = b.x + b.width * .75, y = b.y + b.height / 2
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 100, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForFunction(() => document.querySelector('[data-testid="project-slide"]').dataset.i === '1')
    } else {
      await page.keyboard.press('End')
      assert.equal(await page.locator('[data-testid="project-slide"]').getAttribute('data-i'), String(modules.length - 1))
    }
    for (const href of [profile.resumePdf, '/projects/hardware-lab/mini-smart-factory-sorting-plan.pdf']) {
      const response = await page.request.get(new URL(href, base).href)
      assert(response.ok() && response.headers()['content-type'].includes('pdf'), `${href} must serve a PDF`)
    }
    await page.screenshot({ path: path.join(out, `${phone ? 'phone' : 'desktop'}-${locale}.png`) })
    assert.deepEqual(errors, [])
    console.log(`${phone ? 'phone' : 'desktop'} ${locale}: source content, PDFs, module controls, dialog focus passed`)
    await ctx.close()
  }
} finally { await browser.close() }
