#!/usr/bin/env node
/**
 * Elevator landings test (desktop, Playwright, dev server): the real hall (public/models/landings.glb) behind the cab doors.
 * Usage: node tests/elevator-landings.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME, GL); QA_OUT (default .qa-shots/landings).
 * Rides L1 -> B1 -> L2 -> L1. For each stop: the origin hall while choosing a floor (select-<floor>.png), the car arrived with the
 * doors still shut (<floor>-before.png) and the doors open (<floor>-after.png); the ride clock is held at each moment so the
 * captures are exact. HUD location label (.nn-loc) checks are event-based: it must name the origin floor on the first frame the
 * doors are fully shut and at the pw:elevator-arrive event, and the destination one frame after it (and after stepping out).
 * Fails on console errors, a wrong HUD label at those events, a wrong or extra visible Landing_<floor> root, a visible COL_* box, the old
 * reveal backdrop showing while a hall is up, or the visitor not ending on the chosen floor.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'
import { holdSkip } from './lib/keys.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landings')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const gl = process.env.GL === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...gl, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' && !/502|Bad Gateway|\/api\//.test(m.text())) errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const S = (expr) => page.evaluate(`(() => { const s = window.__store.getState(); return ${expr} })()`)
async function waitFor(fn, ms, label) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(150) }
  log('TIMEOUT', label); return false
}
const fails = []

await enterLab(page, BASE)
await waitFor(async () => S('s.worldReady'), 60000, 'worldReady')
await page.click('.nn-btn--main')
await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
await sleep(800)
await page.click('.nn-dlg .nn-btn--main')
await waitFor(async () => (await page.evaluate(() => window.__opening?.state().mode)) === 'cine', 60000, 'cine')
await sleep(600)
await holdSkip(page)
await waitFor(async () => (await S('s.screen')) === 'play', 60000, 'play')
await sleep(1500)
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'skills' } })))
await sleep(1500)

// hold the ride clock at window.__holdT (seconds) while it is set
await page.evaluate(() => {
  const f = () => {
    const r = window.__ride?.current
    if (r && r.phase === 'ride' && window.__holdT != null && r.t >= window.__holdT) r.t = window.__holdT
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
})

/** which landing roots are visible, COL_* drawn, backdrop visible */
const hallState = () => page.evaluate(() => {
  const sc = window.__scene
  const l = sc.getObjectByName('pw-landings')
  if (!l) return { loaded: false }
  const shown = ['L2', 'L1', 'B1'].filter((c) => l.getObjectByName(`Landing_${c}`)?.visible)
  let colDrawn = 0
  l.traverse((o) => { if (/^COL_/.test(o.name) && o.visible) colDrawn++ })
  return { loaded: true, shown, colDrawn, backdrop: !!sc.getObjectByName('elevator-backdrop')?.visible }
})
function checkHall(st, want, label) {
  if (!st.loaded) { fails.push(`${label}: landings.glb not loaded`); return }
  if (st.shown.length !== 1 || st.shown[0] !== want) fails.push(`${label}: visible halls ${JSON.stringify(st.shown)}, want ${want}`)
  if (st.colDrawn) fails.push(`${label}: ${st.colDrawn} COL_* boxes visible`)
  if (st.backdrop) fails.push(`${label}: old backdrop visible over the hall`)
}

const CODE = { main: 'L1', basement: 'B1', l2: 'L2' }
// HUD label at defined ride events, recorded in the page (not at a sampled time, which a long frame can skip past):
//  'closed' = first frame the doors are fully shut (ride.vt >= RIDE_T.closeEnd 1.2); 'arrive' = inside the pw:elevator-arrive
//  listener, synchronously, so the label is still the one shown up to that event (the HUD re-renders after it);
//  'arrived' = one frame after the arrive event (the HUD must have switched by then).
await page.evaluate(() => {
  const ev = (window.__elv = { log: [], ride: null, closed: false })
  const txt = () => document.querySelector('.nn-loc')?.textContent ?? ''
  const f = () => {
    const r = window.__ride?.current
    if (r !== ev.ride) { ev.ride = r; ev.closed = false }
    if (r && r.phase === 'ride' && !ev.closed && r.vt >= 1.2) { ev.closed = true; ev.log.push({ ev: 'closed', txt: txt() }) }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
  window.addEventListener('pw:elevator-arrive', (e) => {
    const floor = e.detail?.floor ?? null
    if (floor == null) return
    ev.log.push({ ev: 'arrive', floor, txt: txt() })
    requestAnimationFrame(() => requestAnimationFrame(() => ev.log.push({ ev: 'arrived', floor, txt: txt() })))
  })
})
const takeEvents = () => page.evaluate(() => window.__elv.log.splice(0))
/** HUD location label (.nn-loc) for each floor: it must name the floor whose doors are open (and stay right after stepping out) */
const LOC = { L1: /main.floor|主楼层/, B1: /basement.map|地下层/, L2: /observatory|观星台/ }
async function checkLoc(code, label) {
  const txt = await page.evaluate(() => document.querySelector('.nn-loc')?.textContent ?? '')
  log(`HUD ${label}: "${txt}"`)
  if (!LOC[code].test(txt)) fails.push(`${label}: HUD says "${txt}", want ${code}`)
}
const FLOOR_AFTER = { main: 'main', basement: 'basement', l2: 'main' } // L2 is part of the main floor's world space
async function ride(from, to) {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-elevator-ride')))
  await waitFor(async () => !!(await page.$('[data-testid="elevator-panel"]')), 5000, 'panel')
  await waitFor(async () => page.evaluate(() => !!window.__scene?.getObjectByName('ShaftLoopNear') && !!window.__scene?.getObjectByName('pw-landings')), 20000, 'glbs')
  await sleep(1700) // walk-in done
  const sel = await hallState()
  checkHall(sel, CODE[from], `select ${CODE[from]}`)
  await page.screenshot({ path: path.join(OUT, `select-${CODE[from]}.png`) })
  await page.evaluate(() => { window.__holdT = 4.2 }) // arrived, doors still shut
  await page.click(`[data-floor-btn="${to}"]`)
  await waitFor(async () => page.evaluate(() => (window.__ride?.current?.t ?? 0) >= 4.2), 10000, 'arrive')
  await sleep(400)
  checkHall(await hallState(), CODE[to], `${CODE[from]}->${CODE[to]} doors shut`)
  await page.screenshot({ path: path.join(OUT, `${CODE[to]}-before.png`) })
  await page.evaluate(() => { window.__holdT = 5.15 }) // doors fully open (clip 4.25-5.45), before the hand-off veil
  await waitFor(async () => page.evaluate(() => (window.__ride?.current?.t ?? 0) >= 5.15), 10000, 'open')
  await sleep(400)
  checkHall(await hallState(), CODE[to], `${CODE[from]}->${CODE[to]} doors open`)
  await page.screenshot({ path: path.join(OUT, `${CODE[to]}-after.png`) })
  await checkLoc(CODE[to], `${CODE[from]}->${CODE[to]} doors open`)
  // look down at the sill / landing floor seam (drag-look), then back up
  await page.mouse.move(640, 200)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(640, 200 + i * 13)
  await page.mouse.up()
  await sleep(500)
  await page.screenshot({ path: path.join(OUT, `${CODE[to]}-threshold.png`) })
  await page.mouse.move(640, 420)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(640, 420 - i * 13)
  await page.mouse.up()
  await page.evaluate(() => { window.__holdT = null })
  await waitFor(async () => !(await page.evaluate(() => window.__ride?.current)), 10000, 'ride end')
  // event-based HUD checks: origin label when the doors are fully shut and right up to the arrive event, destination after it
  const evs = await takeEvents()
  log(`HUD events ${CODE[from]}->${CODE[to]}: ${JSON.stringify(evs)}`)
  const closed = evs.find((e) => e.ev === 'closed'), arrive = evs.find((e) => e.ev === 'arrive'), arrived = evs.find((e) => e.ev === 'arrived')
  const tag = `${CODE[from]}->${CODE[to]}`
  if (!closed) fails.push(`${tag}: no doors-closed frame recorded`)
  else if (!LOC[CODE[from]].test(closed.txt)) fails.push(`${tag} doors closed: HUD says "${closed.txt}", want ${CODE[from]}`)
  if (!arrive) fails.push(`${tag}: no pw:elevator-arrive event`)
  else {
    if (arrive.floor !== CODE[to]) fails.push(`${tag}: pw:elevator-arrive floor ${arrive.floor}, want ${CODE[to]}`)
    if (!LOC[CODE[from]].test(arrive.txt)) fails.push(`${tag} up to the arrive event: HUD says "${arrive.txt}", want ${CODE[from]}`)
  }
  if (!arrived) fails.push(`${tag}: no frame recorded after pw:elevator-arrive`)
  else if (!LOC[CODE[to]].test(arrived.txt)) fails.push(`${tag} after the arrive event: HUD says "${arrived.txt}", want ${CODE[to]}`)
  await sleep(1200)
  const floor = await S('s.floor')
  const pose = await page.evaluate(() => window.__pose?.current)
  log(`${CODE[from]} -> ${CODE[to]}: floor ${floor}, pose x=${pose?.x?.toFixed(1)} y=${pose?.y?.toFixed?.(1)} z=${pose?.z?.toFixed(1)}`)
  if (floor !== FLOOR_AFTER[to]) fails.push(`${CODE[from]}->${CODE[to]}: ended on floor ${floor}`)
  await checkLoc(CODE[to], `${CODE[from]}->${CODE[to]} stepped out`)
  const after = await hallState()
  if (after.shown?.length) fails.push(`after ${CODE[to]}: halls still visible ${JSON.stringify(after.shown)}`)
}

await ride('main', 'basement')
await ride('basement', 'l2')
await ride('l2', 'main')

log('CONSOLE', errors.length ? '\n' + errors.join('\n') : 'clean')
if (errors.length) fails.push(`${errors.length} console errors`)
await browser.close()
if (fails.length) { console.log('FAIL:', fails.join('; ')); process.exit(1) }
console.log('PASS')
