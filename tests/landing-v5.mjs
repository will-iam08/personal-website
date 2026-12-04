#!/usr/bin/env node
/**
 * Landing v5 "The Board" check (src/landing/board). Usage: npm run build && npx vite preview --port 4173 ;
 * node tests/landing-v5.mjs [baseUrl]   Env: PW_CORE (playwright-core install), CHROME, QA_OUT (default .qa-shots/landing-v5).
 *
 * Desktop 1440x900:
 *   power-on      fresh session: starts off (LED blinks), boots by itself in ~1.2 s, the console ends on "Seeking Winter 2027
 *                 co-op", a second load in the same session starts on; frame sequence + contact sheet
 *   probe         hovering a trace opens the scope readout with that net's label; the WebGL board is running in a worker
 *   navigation    clicking the memory chips pulses and scrolls to #experience; frames
 *   keyboard      Tab walks PWR → About → Experience → Projects → Skills → Contact → Resume → GitHub → LinkedIn → Enter the lab;
 *                 Enter on a component scrolls to its section and moves focus there
 *   plug-in       dragging the plug into J4 seats it and starts the lab transit (loader appears); frames + sheet
 *   cartridges    the first module flashes on view; Flash on another shows the hex progress and boots its wireframe; frames
 *   skills        hovering a chip powers it (demo on the OLED); hovering a used-in link draws the trace to its cartridge
 *   self-test     idle 20 s: the chase runs (data-selftest)
 *   lnd           typing lnd lifts the MCU and shows the hidden signature, which goes away again
 *   reduced       prefers-reduced-motion: starts on, no boot animation
 * Phones (iPhone 14, Pixel 7; EN/中文): tall board, no plug drag, tapping J4 shows the "needs a computer" line, tapping a trace
 * opens the scope, no horizontal overflow. Also a v4-vs-v5 still. Content rules (Winter 2027, no summer, no captain, no
 * Chinese name outside the egg). 0 console errors everywhere.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium, devices } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing-v5')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ok = (m) => console.log('  ok', m)
const check = (c, m) => (c ? ok(m) : fail(m))
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)
const only = (process.env.ONLY ?? '').split(',').filter(Boolean)
const want = (k) => !only.length || only.includes(k)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })

function watch(page) {
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('requestfailed', (r) => { if (!r.url().includes('/api/') && !/\.glb|\.ktx2|\.jpg/.test(r.url())) errors.push(`requestfailed ${r.url()}`) })
  return errors
}
async function sheet(name, frames, cols = 4) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await p.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px">${frames.map((f) => `<figure style="margin:0;position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${f.buf.toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px;color:#fff;font:600 14px system-ui;text-shadow:0 1px 3px #000">${f.label}</figcaption></figure>`).join('')}</body>`)
  await p.waitForTimeout(300)
  await p.screenshot({ path: path.join(OUT, name), fullPage: true })
  await p.close()
}
const grab = async (page, label, clip) => ({ label, buf: await page.screenshot({ type: 'jpeg', quality: 78, clip }) })
const power = (page) => page.evaluate(() => document.querySelector('[data-testid="board-hero"]')?.dataset.power)
const center = async (page, sel) => { const b = await (await page.$(sel)).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }

async function contentRules(page, tag) {
  const t = await page.evaluate(() => document.body.innerText)
  check(/Winter 2027/.test(t), `${tag}: says Winter 2027`)
  check(!/summer|夏季/i.test(t), `${tag}: never says summer`)
  check(!/captain|队长/i.test(t), `${tag}: never says captain`)
  check(!t.includes('李南东'), `${tag}: Chinese name hidden`)
}

// ---------------------------------------------------------------- desktop ----------------------------------------------------------------
const vp = { width: 1440, height: 900 }
{
  const ctx = await browser.newContext({ viewport: vp })
  const page = await ctx.newPage()
  const errors = watch(page)

  if (want('boot')) {
    console.log('power-on')
    const frames = []
    await page.goto(BASE, { waitUntil: 'commit' })
    const t0 = Date.now()
    await page.waitForSelector('[data-testid="board-hero"]')
    check((await power(page)) === 'off', 'fresh session starts off')
    for (const ms of [150, 700, 1250, 1450, 1650, 1850, 2100, 2400, 2800, 3300, 3900, 4600]) {
      const wait = ms - (Date.now() - t0)
      if (wait > 0) await sleep(wait)
      frames.push(await grab(page, `${Date.now() - t0} ms · ${await power(page)}`))
    }
    frames.forEach((f, i) => fs.writeFileSync(path.join(OUT, `power-on-${String(i).padStart(2, '0')}.jpg`), f.buf))
    await sheet('power-on-sheet.png', frames)
    check((await power(page)) === 'on', 'boots by itself and settles on')
    const log = await page.$eval('[data-testid="console"]', (e) => e.innerText)
    check(/Seeking Winter 2027 co-op\s*$/.test(log.trim()) && /William Li/.test(log), 'console ends with the name and "Seeking Winter 2027 co-op"')
    await page.reload()
    await page.waitForSelector('[data-testid="board-hero"]')
    check((await power(page)) === 'on', 'second load in the session starts on')
    // the PWR switch boots at once
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await page.waitForSelector('[data-testid="pwr"]')
    await sleep(200)
    await page.click('[data-testid="pwr"]')
    await sleep(80)
    check(['boot', 'on'].includes(await power(page)), 'PWR switch starts the boot')
  }

  await page.goto(BASE)
  await page.waitForSelector('[data-testid="board-hero"][data-scene]', { timeout: 10000 }).catch(() => fail('WebGL board never came up'))
  await page.waitForFunction(() => document.querySelector('[data-testid="board-hero"]')?.dataset.power === 'on', null, { timeout: 8000 })
  const st = await page.evaluate(() => window.__board)
  check(st?.webgl && st?.worker, `board renders in a worker (${JSON.stringify(st)})`)
  await page.screenshot({ path: path.join(OUT, 'desktop-hero.png') })
  await contentRules(page, 'desktop EN')

  if (want('probe')) {
    console.log('probe')
    const hit = await page.$('[data-net="i2c-sda"]')
    const b = await hit.boundingBox()
    // a point on the vertical run of the bus
    const pt = await page.evaluate(() => {
      const p = document.querySelector('[data-net="i2c-sda"]')
      const svg = p.ownerSVGElement
      const q = p.getPointAtLength(p.getTotalLength() * 0.08)
      const m = p.getScreenCTM()
      return { x: q.x * m.a + m.e, y: q.y * m.d + m.f, ok: !!svg }
    })
    await page.mouse.move(pt.x - 60, pt.y - 40)
    await page.mouse.move(pt.x, pt.y, { steps: 6 })
    await sleep(700)
    const label = await page.$eval('[data-testid="scope-label"]', (e) => e.textContent)
    const on = await page.$eval('[data-testid="scope"]', (e) => !!e.dataset.on)
    check(on && /I2C SDA/.test(label), `scope opens on a trace (${label})`)
    const box = { x: Math.max(0, pt.x - 420), y: Math.max(0, pt.y - 260), width: 760, height: 460 }
    await page.screenshot({ path: path.join(OUT, 'probe-scope.png'), clip: box })
    await page.screenshot({ path: path.join(OUT, 'probe-scope-full.png') })
    // hover a component: tooltip
    await page.hover('[data-testid="comp-mem"]')
    await sleep(400)
    const tipO = await page.$eval('[data-testid="comp-mem"] .bd-tip', (e) => parseFloat(getComputedStyle(e).opacity))
    check(tipO > 0.8, 'component hover shows its tooltip')
    await page.screenshot({ path: path.join(OUT, 'probe-component.png') })
    void b
  }

  if (want('nav')) {
    console.log('navigation')
    await page.evaluate(() => window.scrollTo(0, 0))
    await sleep(300)
    const frames = []
    const c = await center(page, '[data-testid="comp-mem"]')
    await page.mouse.click(c.x, c.y)
    const t0 = Date.now()
    for (let i = 0; i < 8; i++) { frames.push(await grab(page, `${Date.now() - t0} ms`)); await sleep(120) }
    await sleep(800)
    frames.push(await grab(page, 'arrived'))
    await sheet('nav-click-sheet.png', frames)
    const top = await page.evaluate(() => document.getElementById('experience').getBoundingClientRect().top)
    check(Math.abs(top) < 140, `memory chips scroll to Experience (top ${top.toFixed(0)})`)
  }

  if (want('keys')) {
    console.log('keyboard')
    await page.goto(BASE)
    await page.waitForSelector('[data-testid="board-hero"]')
    await sleep(500)
    await page.focus('[data-testid="m-lang"]')
    const order = []
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press('Tab')
      order.push(await page.evaluate(() => { const a = document.activeElement; return a?.dataset.testid ?? a?.textContent?.trim().slice(0, 20) }))
    }
    const want = ['pwr', 'comp-mcu', 'comp-mem', 'comp-hdr', 'comp-ics', 'comp-usb', 'comp-eeprom', 'comp-tp1', 'comp-tp2', 'visit-lab']
    const got = order.filter((o) => want.includes(o))
    check(JSON.stringify(got) === JSON.stringify(want), `Tab order ${got.join(' → ')}`)
    await page.focus('[data-testid="comp-hdr"]')
    await page.keyboard.press('Enter')
    await sleep(1600)
    const r = await page.evaluate(() => ({ top: document.getElementById('projects').getBoundingClientRect().top, focus: document.activeElement?.id }))
    check(Math.abs(r.top) < 140 && r.focus === 'projects', `Enter on J3 scrolls to Projects and focuses it (${JSON.stringify(r)})`)
  }

  if (want('egg')) {
    console.log('lnd')
    await page.evaluate(() => window.scrollTo(0, 0))
    await sleep(300)
    await page.keyboard.type('lnd')
    await sleep(500)
    check(!!(await page.$('[data-testid="egg"]')), 'lnd shows the hidden signature')
    await page.screenshot({ path: path.join(OUT, 'egg-lnd.png'), clip: await (async () => { const c = await center(page, '[data-testid="comp-mcu"]'); return { x: c.x - 300, y: c.y - 200, width: 600, height: 400 } })() })
    await sleep(2600)
    check(!(await page.$('[data-testid="egg"]')), 'the signature goes away again')
  }

  if (want('carts')) {
    console.log('cartridges')
    await page.evaluate(() => document.getElementById('projects').scrollIntoView({ behavior: 'instant' }))
    await page.waitForSelector('[data-testid="project-slide"]', { timeout: 5000 }).catch(() => fail('first module never flashed'))
    await sleep(600)
    // bring the slot and the module rack on screen together
    await page.evaluate(() => { const r = document.querySelector('[data-testid="slot"]').getBoundingClientRect(); window.scrollBy({ top: r.top - window.innerHeight * 0.45, behavior: 'instant' }) })
    await sleep(300)
    const carts = await page.$$('[data-testid="cartridge"]')
    // drag the second module into the slot
    const a = await carts[1].boundingBox()
    const s = await (await page.$('[data-testid="slot"]')).boundingBox()
    const frames = []
    await page.mouse.move(a.x + 30, a.y + 20)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) { await page.mouse.move(a.x + 30 + ((s.x + s.width / 2 - a.x - 30) * i) / 10, a.y + 20 + ((s.y - a.y - 20) * i) / 10); await sleep(25) }
    const sec = await (await page.$('.bd-carts')).boundingBox()
    const clip = { x: 0, y: Math.max(0, sec.y - 20), width: vp.width, height: Math.min(vp.height, 880) }
    frames.push(await grab(page, 'drag over slot'))
    await page.mouse.up()
    const t0 = Date.now()
    for (let i = 0; i < 7; i++) { frames.push(await grab(page, `${Date.now() - t0} ms`)); await sleep(170) }
    await sleep(700)
    frames.push(await grab(page, 'running'))
    await sheet('cartridge-flash-sheet.png', frames)
    const idx = await page.$eval('[data-testid="project-slide"]', (e) => e.dataset.i)
    check(idx === '1', `dragging module 2 into the slot flashes it (${idx})`)
    await page.click('[data-testid="cartridge"]:nth-child(3) [data-testid="flash"]')
    await sleep(350)
    check(!!(await page.$('[data-testid="flash-progress"]')), 'Flash shows the hex progress')
    await page.screenshot({ path: path.join(OUT, 'cartridge-flashing.png') })
    await page.waitForSelector('[data-testid="project-slide"][data-i="2"] .ab-m3[data-ready]', { timeout: 5000 }).catch(() => fail('module 3 wireframe never booted'))
    await sleep(900)
    await page.screenshot({ path: path.join(OUT, 'cartridge-running.png') })
    void clip
    await page.focus('[data-testid="show-track"]')
    await page.keyboard.press('ArrowLeft')
    await sleep(1500)
    check((await page.$eval('[data-testid="project-slide"]', (e) => e.dataset.i)) === '1', '← flashes the previous module')
    await page.click('[data-testid="project-details"]')
    await page.waitForSelector('[data-testid="project-dialog"]', { timeout: 4000 }).catch(() => fail('Details did not open'))
    await page.keyboard.press('Escape')
    await sleep(300)
  }

  if (want('skills')) {
    console.log('skills')
    await page.evaluate(() => document.getElementById('skills').scrollIntoView({ behavior: 'instant' }))
    await sleep(900)
    const chip = (await page.$$('[data-testid="skill-chip"]'))[1]
    await chip.hover()
    await sleep(700)
    check((await chip.getAttribute('aria-pressed')) === 'true', 'hovering an IC powers it')
    const g = await (await page.$('[data-testid="skill-group"]')).boundingBox()
    await page.screenshot({ path: path.join(OUT, 'skill-ic-powered.png'), clip: { x: Math.max(0, g.x - 20), y: Math.max(0, g.y - 20), width: Math.min(vp.width, g.width + 40), height: Math.min(vp.height, g.height + 40) } })
    const linkEl = await page.$('[data-testid="skill-link"]')
    if (linkEl) {
      await linkEl.hover()
      await sleep(700)
      check(!!(await page.$('[data-testid="skill-trace"][data-on] path')), 'a used-in link draws a trace to its cartridge')
      await page.screenshot({ path: path.join(OUT, 'skill-used-in-trace.png') })
      const id = await linkEl.getAttribute('data-id')
      await linkEl.click()
      await sleep(2000)
      check((await page.$eval('[data-testid="project-slide"]', (e) => e.id)) === `p-${id}`, `clicking it flashes ${id}`)
    } else fail('no used-in link')
  }

  if (want('idle')) {
    console.log('self-test (20 s idle)')
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.mouse.move(5, 5)
    await sleep(21500)
    check(await page.evaluate(() => document.querySelector('[data-testid="board-hero"]')?.hasAttribute('data-selftest')), 'idle 20 s starts the self-test')
    const frames = []
    for (let i = 0; i < 6; i++) { frames.push(await grab(page, `self-test +${i * 0.7}s`)); await sleep(700) }
    await sheet('idle-selftest-sheet.png', frames, 3)
    await page.mouse.move(600, 400)
    await sleep(300)
    check(!(await page.evaluate(() => document.querySelector('[data-testid="board-hero"]')?.hasAttribute('data-selftest'))), 'input stops it')
  }

  if (want('plug')) {
    console.log('plug-in drag')
    await page.goto(BASE)
    await page.waitForSelector('[data-testid="board-hero"][data-scene]', { timeout: 10000 })
    await page.waitForFunction(() => document.querySelector('[data-testid="board-hero"]')?.dataset.power === 'on')
    await sleep(500)
    const plug = await center(page, '[data-testid="plug"] rect')
    const port = await page.evaluate(() => {
      const t = document.querySelector('.bd-plug__target')
      const m = t.getScreenCTM()
      return { x: t.cx.baseVal.value * m.a + m.e, y: t.cy.baseVal.value * m.d + m.f }
    })
    const frames = []
    await page.mouse.move(plug.x, plug.y)
    await page.mouse.down()
    frames.push(await grab(page, 'grab'))
    // drag in a slight arc, stopping short once to show the "near" state
    for (let i = 1; i <= 12; i++) {
      const f = i / 12
      await page.mouse.move(plug.x + (port.x - 40 - plug.x) * f, plug.y + (port.y - plug.y) * f - Math.sin(f * Math.PI) * 40)
      await sleep(30)
      if (i === 6 || i === 10) frames.push(await grab(page, `drag ${Math.round(f * 100)}%`))
    }
    await page.mouse.move(port.x + 10, port.y, { steps: 3 })
    const t0 = Date.now()
    for (let i = 0; i < 6; i++) { frames.push(await grab(page, `seat +${Date.now() - t0} ms`)); await sleep(110) }
    await page.mouse.up()
    const loader = await page.waitForSelector('[data-testid="lab-loader"]', { timeout: 6000 }).catch(() => null)
    check(!!loader, 'seating the plug starts the lab transit')
    for (let i = 0; i < 4; i++) { frames.push(await grab(page, `transit +${Date.now() - t0} ms`)); await sleep(350) }
    await sheet('plug-in-sheet.png', frames)
    check(/view=3d/.test(page.url()), 'URL moved to the lab')
  }

  if (errors.length) fail(`desktop console errors: ${errors.slice(0, 5).join(' | ')}`)
  else ok('desktop: 0 console errors')
  await ctx.close()
}

// ---------------------------------------------------------------- reduced motion ----------------------------------------------------------------
if (want('reduced')) {
  console.log('reduced motion')
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const errors = watch(page)
  await page.goto(BASE)
  await page.waitForSelector('[data-testid="board-hero"]')
  check((await power(page)) === 'on', 'reduced motion: the board is on from the start')
  await sleep(2500)
  await page.screenshot({ path: path.join(OUT, 'reduced-motion.png') })
  if (errors.length) fail(`reduced: ${errors.join(' | ')}`)
  await ctx.close()
}

// ---------------------------------------------------------------- phones ----------------------------------------------------------------
if (want('phones')) {
  for (const [name, dev] of [['iphone14', devices['iPhone 14']], ['pixel7', devices['Pixel 7']]]) {
    for (const locale of ['en', 'zh']) {
      const ctx = await browser.newContext({ ...dev, defaultBrowserType: undefined })
      await ctx.addInitScript((l) => localStorage.setItem('pw.locale', l), locale)
      const page = await ctx.newPage()
      const errors = watch(page)
      const tag = `${name}-${locale}`
      await page.goto(BASE)
      await page.waitForSelector('[data-testid="board-hero"]')
      await sleep(2600)
      check((await page.evaluate(() => document.querySelector('[data-testid="board-hero"]').dataset.layout)) === 'tall', `${tag}: vertical board`)
      check(!(await page.$('[data-testid="visit-lab"], [data-testid="plug"]')), `${tag}: no lab button or plug drag`)
      await page.screenshot({ path: path.join(OUT, `phone-${tag}-hero.png`) })
      await page.tap('[data-testid="port-tap"]')
      await sleep(300)
      check(await page.$eval('[data-testid="phone-lab-note"]', (e) => e.hasAttribute('data-open')), `${tag}: tapping J4 shows the needs-a-computer line`)
      const pt = await page.evaluate(() => {
        const p = document.querySelector('[data-net="i2c-scl"]')
        const q = p.getPointAtLength(p.getTotalLength() * 0.5)
        const m = p.getScreenCTM()
        return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }
      })
      await page.touchscreen.tap(pt.x, pt.y)
      await sleep(400)
      check(await page.$eval('[data-testid="scope"]', (e) => !!e.dataset.on), `${tag}: tapping a trace opens the scope`)
      const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }))
      check(r.sw <= r.w, `${tag}: no horizontal overflow (${r.sw} > ${r.w})`)
      await contentRules(page, tag)
      await page.screenshot({ path: path.join(OUT, `phone-${tag}-full.png`), fullPage: true })
      if (errors.length) fail(`${tag}: console errors: ${errors.slice(0, 4).join(' | ')}`)
      await ctx.close()
    }
  }
}

// ---------------------------------------------------------------- v4 vs v5 ----------------------------------------------------------------
if (want('compare')) {
  const shots = []
  for (const [label, q] of [['v4 (?v=4)', '?v=4'], ['v5 · The Board', '']]) {
    const ctx = await browser.newContext({ viewport: vp })
    const page = await ctx.newPage()
    await page.goto(BASE + '/' + q)
    await sleep(4500)
    shots.push({ label, buf: await page.screenshot({ type: 'jpeg', quality: 80 }) })
    await ctx.close()
  }
  await sheet('v4-vs-v5.png', shots, 2)
}

await browser.close()
console.log(failures ? `${failures} failure(s)` : 'landing v5: all checks passed')
process.exit(failures ? 1 : 0)
