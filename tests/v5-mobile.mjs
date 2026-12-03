#!/usr/bin/env node
/**
 * v5 phone QA with Playwright device emulation (touch on): iPhone 14 + Pixel 7, portrait + landscape.
 * Usage: node tests/v5-mobile.mjs [baseUrl]   (default http://127.0.0.1:5173, run `npm run dev` first)
 * Env: PW_CORE = path to a playwright-core install's node_modules (optional), CHROME = browser exe.
 * Checks: touch mode, book mode < 30 s with every chapter, EN/中文 overflow + leftover-English scan,
 * joystick walking (real touch events), elevator panel taps, telescope enter/next/leave by tap.
 * Screenshots → .qa-shots/mobile/ ; summary → .qa-shots/mobile/report.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium, devices } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.join(path.resolve(process.env.QA_OUT), 'mobile') : path.join(ROOT, '.qa-shots', 'mobile')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const CONFIGS = [
  ['iphone14-portrait', devices['iPhone 14']],
  ['iphone14-landscape', devices['iPhone 14 landscape']],
  ['pixel7-portrait', devices['Pixel 7']],
  ['pixel7-landscape', devices['Pixel 7 landscape']],
]
const only = process.env.ONLY
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const report = {}

/** elements whose text overflows its box (clipped or spilling), ignoring intentional scrollers */
const OVERFLOW_JS = `(() => {
  const out = []
  const vw = innerWidth, vh = innerHeight
  for (const el of document.querySelectorAll('.nn-ui *, [data-testid] *, [data-testid]')) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!hasText) continue
    const scrollX = /(auto|scroll)/.test(cs.overflowX), scrollY = /(auto|scroll)/.test(cs.overflowY)
    const clipX = !scrollX && el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis'
    const offscreen = r.right > vw + 1 || r.left < -1 || r.bottom > vh + 1
    if (clipX || offscreen) out.push({ text: el.textContent.trim().slice(0, 60), tag: el.tagName, cls: String(el.className).slice(0, 40), clipX, offscreen, r: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] })
  }
  return out.slice(0, 25)
})()`
/** in zh mode: visible text runs that are 3+ English words and no CJK (candidate missed translations) */
const ENGLISH_JS = `(() => {
  const out = new Set()
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (w.nextNode()) {
    const t = w.currentNode.textContent.trim()
    const el = w.currentNode.parentElement
    if (!t || !el || !el.offsetParent) continue
    if (el.closest('.en, [lang=en], code, .nn-corner')) continue
    if (/[\\u4e00-\\u9fff]/.test(t)) continue
    if ((t.match(/[A-Za-z]{2,}/g) || []).length >= 3) out.add(t.slice(0, 80))
  }
  return [...out].slice(0, 40)
})()`

for (const [name, dev] of CONFIGS) {
  if (only && !name.includes(only)) continue
  const R = (report[name] = { errors: [] })
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => R.errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway/.test(m.text())) R.errors.push(m.text()) })
  const cdp = await ctx.newCDPSession(page)
  const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) })
  const log = (...a) => console.log(`[${name}]`, ...a)
  const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  const tapAt = async (x, y) => { await touch('touchStart', x, y); await sleep(60); await touch('touchEnd') }
  const tapSel = async (sel) => { const b = await page.$(sel); if (!b) return false; const bb = await b.boundingBox(); if (!bb) return false; await tapAt(bb.x + bb.width / 2, bb.y + bb.height / 2); return true }

  await page.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}view=3d`) // phones get the About page; ?view=3d opens the 3D site directly
  await page.waitForSelector('.nn-title', { timeout: 30000 })
  await page.waitForFunction(() => window.__store?.getState().worldReady, null, { timeout: 60000 })
  await sleep(1500)
  R.isTouch = await S('s.isTouch')
  await shot('01-title')

  // ---- book mode (recruiter): time from tap to every chapter seen ----
  for (const lang of ['en', 'zh']) {
    await page.evaluate((l) => window.__store.getState().setLocale(l), lang)
    await sleep(200)
    const t0 = Date.now()
    await tapSel('.nn-menu > .nn-btn:nth-child(2)')
    await page.waitForSelector('.nn-book', { timeout: 5000 }).catch(() => {})
    const tabs = await page.$$('.nn-tab')
    const chapters = []
    const overflow = []
    const english = []
    for (let i = 0; i < tabs.length; i++) {
      await tapSel(`.nn-tab >> nth=${i}`)
      await sleep(250)
      chapters.push(await page.evaluate(() => (document.querySelector('.nn-page h2')?.textContent || '').trim()))
      overflow.push(...(await page.evaluate(OVERFLOW_JS)))
      if (lang === 'zh') english.push(...(await page.evaluate(ENGLISH_JS)))
      if (i === 0 || i === 2) await shot(`02-book-${lang}-${i}`)
    }
    R[`book_${lang}`] = { seconds: +((Date.now() - t0) / 1000).toFixed(1), tabs: tabs.length, chapters, overflow: dedupe(overflow), english: [...new Set(english)] }
    log('book', lang, JSON.stringify({ s: R[`book_${lang}`].seconds, tabs: tabs.length, overflow: R[`book_${lang}`].overflow.length }))
    await page.evaluate(() => window.__store.getState().closeBook())
    await sleep(200)
  }
  R.title_overflow_zh = await page.evaluate(OVERFLOW_JS)
  await shot('03-title-zh')
  await page.evaluate(() => window.__store.getState().setLocale('en'))

  // ---- into the world: call the shuttle, YES, skip the flight ----
  await tapSel('.nn-btn--main')
  await page.waitForFunction(() => window.__store.getState().screen === 'boarding', null, { timeout: 60000 })
  await sleep(800)
  await shot('04-ask')
  await tapSel('.nn-dlg .nn-btn--main')
  await sleep(4000)
  await shot('05-flight')
  await page.evaluate(() => window.__store.getState().skipTransition())
  await page.waitForFunction(() => window.__store.getState().screen === 'play', null, { timeout: 40000 })
  await sleep(1500)
  await shot('06-rooftop')
  R.hud_overflow_en = await page.evaluate(OVERFLOW_JS)

  // ---- joystick walk ----
  const joy = await (await page.$('[data-testid="mobile-joystick"]'))?.boundingBox()
  R.joystick = !!joy
  if (joy) {
    const p0 = await page.evaluate(() => ({ ...window.__pose.current }))
    const cx = joy.x + joy.width / 2, cy = joy.y + joy.height / 2
    await touch('touchStart', cx, cy)
    for (let i = 1; i <= 8; i++) { await touch('touchMove', cx, cy - i * 5); await sleep(40) }
    await sleep(1500)
    await touch('touchEnd')
    const p1 = await page.evaluate(() => ({ ...window.__pose.current }))
    R.joystick_moved_m = +Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)
    log('joystick moved', R.joystick_moved_m, 'm')
  }
  // walk into the lab by teleport, screenshot
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'skills' } })))
  await sleep(2500)
  await shot('07-lab')
  // lab joystick too
  if (joy) {
    const p0 = await page.evaluate(() => ({ ...window.__pose.current }))
    const cx = joy.x + joy.width / 2, cy = joy.y + joy.height / 2
    await touch('touchStart', cx, cy); for (let i = 1; i <= 8; i++) { await touch('touchMove', cx + i * 5, cy); await sleep(40) }
    await sleep(1200); await touch('touchEnd')
    const p1 = await page.evaluate(() => ({ ...window.__pose.current }))
    R.joystick_lab_moved_m = +Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)
  }

  // ---- elevator: tap the panel ----
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'trapdoor' } })))
  await page.waitForSelector('[data-testid="elevator-panel"]', { timeout: 5000 }).catch(() => {})
  await sleep(600)
  await shot('08-elevator-panel')
  R.panel_overflow = await page.evaluate(OVERFLOW_JS)
  R.panel_tap_l2 = await tapSel('[data-floor-btn="l2"]')
  await sleep(1800)
  await shot('09-elevator-ride')
  await page.waitForFunction(() => !window.__ride?.current, null, { timeout: 15000 }).catch(() => {})
  await sleep(1200)
  R.at_l2 = await page.evaluate(() => window.__pose.current.x > 300)
  await shot('10-l2')

  // ---- telescope by touch ----
  await page.evaluate(() => { const L = window.__l2, p = window.__pose.current; p.x = L.scopeStand[0]; p.z = L.scopeStand[2] + 0.3; p.yaw = 0 })
  await sleep(1000)
  R.l2_prompt_visible = !!(await page.$('[data-testid="l2-prompt"]'))
  await shot('11-l2-prompt')
  // a phone user can only tap: try the prompt, then the generic interact button
  const tappedPrompt = await tapSel('[data-testid="l2-prompt"]')
  await sleep(1500)
  if (!(await page.$('[data-testid="telescope-view"]'))) await tapSel('[data-testid="mobile-interact-btn"]')
  await sleep(1500)
  R.scope_enter_by_tap = !!(await page.$('[data-testid="telescope-view"]'))
  log('scope via tap', R.scope_enter_by_tap, 'prompt tapped', tappedPrompt)
  if (R.scope_enter_by_tap) {
    await sleep(1500)
    await shot('12-telescope')
    R.scope_overflow = await page.evaluate(OVERFLOW_JS)
    await tapSel('[data-testid="telescope-view"] .nn-chip >> nth=1')
    await sleep(2500)
    await shot('13-telescope-next')
    await tapSel('[data-testid="telescope-view"] .nn-chip >> nth=2')
    await sleep(1500)
    R.scope_leave_by_tap = !(await page.$('[data-testid="telescope-view"]'))
    await shot('14-telescope-left')
  }
  // ---- call the elevator back by tap → B1 ----
  await page.evaluate(() => { const L = window.__l2, p = window.__pose.current; p.x = L.callAnchor[0]; p.z = L.callAnchor[2] - 1.0; p.yaw = Math.PI })
  await sleep(1000)
  await tapSel('[data-testid="l2-prompt"]')
  await sleep(1200)
  if (!(await page.$('[data-testid="elevator-panel"]'))) await tapSel('[data-testid="mobile-interact-btn"]')
  await sleep(800)
  R.call_elevator_by_tap = !!(await page.$('[data-testid="elevator-panel"]'))
  if (R.call_elevator_by_tap) {
    R.panel_tap_b1 = await tapSel('[data-floor-btn="basement"]')
    await page.waitForFunction(() => !window.__ride?.current, null, { timeout: 15000 }).catch(() => {})
    await sleep(1500)
    R.floor_after_b1 = await S('s.floor')
    await shot('15-b1')
  }
  // zh HUD in the world
  await page.evaluate(() => window.__store.getState().setLocale('zh'))
  await sleep(500)
  await shot('16-world-zh')
  R.hud_overflow_zh = await page.evaluate(OVERFLOW_JS)
  R.hud_english_zh = await page.evaluate(ENGLISH_JS)
  await ctx.close()
}

function dedupe(a) {
  const seen = new Set()
  return a.filter((o) => { const k = o.text + o.cls; if (seen.has(k)) return false; seen.add(k); return true })
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
for (const [n, r] of Object.entries(report)) {
  console.log(n, JSON.stringify({ isTouch: r.isTouch, bookEN: r.book_en?.seconds, bookZH: r.book_zh?.seconds, tabs: r.book_en?.tabs, joy: r.joystick_moved_m, joyLab: r.joystick_lab_moved_m, l2: r.at_l2, scope: r.scope_enter_by_tap, scopeLeave: r.scope_leave_by_tap, call: r.call_elevator_by_tap, b1: r.floor_after_b1, ovf: [r.book_en?.overflow.length, r.book_zh?.overflow.length, r.hud_overflow_en?.length, r.hud_overflow_zh?.length, r.panel_overflow?.length], errors: r.errors.length }))
}
await browser.close()
