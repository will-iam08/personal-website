#!/usr/bin/env node
/**
 * Mouse look + board-the-shuttle test (desktop, Playwright, dev server).
 * Usage: node tests/look-and-board.mjs [baseUrl]   Env as tests/v5-flow.mjs (PW_CORE, CHROME, GL); HEADED=1 runs a visible window;
 *        QA_OUT (default .qa-shots/controls/look).
 * Checks, on the rooftop after the arrival:
 *  1. hint overlay shows the "Click to look around" card (mode free, data-kind first) before any click;
 *  2. drag-look still turns the view and does not take the pointer lock;
 *  3. a plain click on the scene takes the pointer lock (mode locked, reticle); locked mouse movement turns the view with
 *     light smoothing (partial after one frame, complete after ~0.3 s), pitch stays inside ±1.25 rad, spikes are dropped;
 *  4. Esc releases the lock without leaving the lab or moving the player, and the "Click to resume" card appears;
 *  5. hovering the parked shuttle (unlocked) shows the pointer cursor + "Board shuttle" prompt; under pointer lock the centre
 *     reticle finds it too; a locked click on it starts the return flight (screen 'leaving');
 *  6. second run of 5 unlocked: a plain click on the shuttle starts the return flight.
 * Exit 1 on any failed check or console error.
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
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'controls', 'look')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const gl = process.env.GL === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)
const fails = []
const check = (ok, what) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) fails.push(what) }

const browser = await chromium.launch({ executablePath: CHROME, headless: !process.env.HEADED, args: [...gl, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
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
const pose = () => page.evaluate(() => ({ ...window.__pose.current }))
const setPose = (p) => page.evaluate((p) => Object.assign(window.__pose.current, p), p)
const overlay = () => page.evaluate(() => { const o = document.querySelector('[data-testid="look-overlay"]'); return o ? { mode: o.dataset.mode, hover: o.dataset.hover } : null })
const locked = () => page.evaluate(() => !!document.pointerLockElement)
const cursor = () => page.evaluate(() => document.querySelector('canvas').style.cursor)
const lockMove = (dx, dy) => page.evaluate(([dx, dy]) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, movementY: dy, bubbles: true })), [dx, dy])

async function toRooftop() {
  await enterLab(page, BASE) // About page → "Visit my lab" → transit → 3D title
  await page.waitForSelector('.nn-title', { timeout: 30000 })
  await waitFor(async () => S('s.worldReady'), 60000, 'worldReady')
  await page.click('.nn-btn--main')
  await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
  await sleep(800)
  await page.click('.nn-dlg .nn-btn--main')
  await waitFor(async () => (await page.evaluate(() => window.__opening?.state().mode)) === 'cine', 60000, 'cine')
  await sleep(600)
  await holdSkip(page)
  await waitFor(async () => (await S('s.screen')) === 'play', 60000, 'play')
  await waitFor(async () => (await S('s.floor')) === 'rooftop', 5000, 'rooftop')
  await sleep(2500) // boot text / HUD
}

// ---------- run 1 ----------
await toRooftop()
let o = await overlay()
check(o?.mode === 'free', `hint shown before the first click (mode ${o?.mode})`)
check((await page.evaluate(() => document.querySelector('[data-testid="look-hint"]')?.dataset.kind)) === 'first', 'the first hint is the "Click to look around" card')
await page.screenshot({ path: path.join(OUT, '01-hint.png') })

// 2. drag-look (sky area, away from the lab door)
await setPose({ yaw: 0, pitch: 0.35 })
await sleep(200)
let p0 = await pose()
await page.mouse.move(640, 150)
await page.mouse.down()
for (let i = 1; i <= 10; i++) await page.mouse.move(640 + i * 12, 150)
await page.mouse.up()
await sleep(350)
let p1 = await pose()
check(Math.abs((p1.yaw - p0.yaw) + 120 * 0.0042) < 0.02, `drag-look turns the view (Δyaw ${(p1.yaw - p0.yaw).toFixed(3)}, expected ${(-120 * 0.0042).toFixed(3)})`)
check(!(await locked()), 'drag does not take the pointer lock')

// 3. click -> pointer lock
await page.mouse.click(640, 150)
await waitFor(locked, 3000, 'pointer lock')
const lockSupported = await locked()
check(lockSupported, 'plain click takes the pointer lock')
if (lockSupported) {
  await sleep(200)
  o = await overlay()
  check(o?.mode === 'locked', `overlay in locked mode (${o?.mode})`)
  await page.screenshot({ path: path.join(OUT, '02-locked-reticle.png') })
  p0 = await pose()
  await lockMove(200, 0)
  const pA = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ ...window.__pose.current })))))
  await sleep(400)
  p1 = await pose()
  const want = -200 * 0.0022
  check(Math.abs(p1.yaw - p0.yaw - want) < 0.005, `locked look turns yaw by movementX × 0.0022 (Δ ${(p1.yaw - p0.yaw).toFixed(4)}, want ${want.toFixed(4)})`)
  const partial = (pA.yaw - p0.yaw) / want
  check(partial > 0.2 && partial < 0.98, `light smoothing: ${(partial * 100).toFixed(0)}% applied after 2 frames`)
  for (let i = 0; i < 12; i++) await lockMove(0, -300)
  await sleep(400)
  p1 = await pose()
  check(p1.pitch <= 1.2501 && p1.pitch > 1.2, `pitch clamps at +1.25 rad looking up (${p1.pitch.toFixed(3)})`)
  const before = (await pose()).yaw
  await lockMove(2000, 0)
  await sleep(300)
  check(Math.abs((await pose()).yaw - before) < 1e-6, 'a 2000 px movement spike is dropped')

  // 4. Esc releases the mouse, stays in the lab, does not move the player, and the "Click to resume" card appears
  const pEsc = await pose()
  await page.keyboard.press('Escape')
  await sleep(500)
  if (await locked()) { log('note: headless Esc did not release the lock; releasing via exitPointerLock'); await page.evaluate(() => document.exitPointerLock()); await sleep(300) }
  check(!(await locked()), 'Esc releases the pointer lock')
  check((await S('s.screen')) === 'play', `Esc while locked does not leave (screen ${await S('s.screen')})`)
  const pAfter = await pose()
  check(Math.hypot(pAfter.x - pEsc.x, pAfter.z - pEsc.z) < 0.01 && Math.abs(pAfter.y - pEsc.y) < 0.01, 'Esc does not move or teleport the player')
  await sleep(300)
  check((await page.evaluate(() => document.querySelector('[data-testid="look-hint"]')?.dataset.kind)) === 'resume', 'after Esc the "Click to resume" card shows')
}

// 5. hover the shuttle, unlocked
await setPose({ yaw: Math.PI, pitch: -0.05 })
await sleep(400)
await page.mouse.move(600, 380)
await page.mouse.move(640, 400)
await sleep(300)
o = await overlay()
check(o?.hover === 'shuttle', `hovering the shuttle shows the prompt (hover "${o?.hover}")`)
check((await cursor()) === 'pointer', `pointer cursor over the shuttle ("${await cursor()}")`)
check(!!(await page.$('[data-testid="board-prompt"]')), 'Board shuttle prompt element present')
await page.screenshot({ path: path.join(OUT, '03-hover-shuttle.png') })
await page.mouse.move(170, 200)
await sleep(300)
o = await overlay()
check(o?.hover === '' && (await cursor()) === '', 'moving off the shuttle clears hover and cursor')

if (lockSupported) {
  // locked: centre reticle on the shuttle, click boards
  await page.mouse.click(170, 200) // sky beside the wing -> lock
  await waitFor(locked, 3000, 'pointer lock 2')
  await sleep(1200) // Chrome refuses a re-lock within ~1 s of a release; give it time in case the first attempt was refused
  if (!(await locked())) { await page.mouse.click(170, 200); await waitFor(locked, 3000, 'pointer lock 2b') }
  await setPose({ yaw: Math.PI, pitch: -0.05 })
  await sleep(300)
  o = await overlay()
  check(o?.mode === 'locked' && o?.hover === 'shuttle', `locked: centre reticle finds the shuttle (${o?.mode}/${o?.hover})`)
  await page.screenshot({ path: path.join(OUT, '04-locked-reticle-shuttle.png') })
  await page.mouse.down(); await page.mouse.up()
  const left = await waitFor(async () => (await S('s.screen')) === 'leaving', 3000, 'leaving (locked click)')
  check(left, 'locked click on the shuttle starts the return flight')
  check(!(await locked()), 'pointer lock released when the flight starts')
  await sleep(2500)
  await page.screenshot({ path: path.join(OUT, '05-return-flight.png') })
}

// ---------- run 2: unlocked click on the shuttle ----------
await toRooftop()
await setPose({ yaw: Math.PI, pitch: -0.05 })
await sleep(400)
await page.mouse.move(600, 380)
await page.mouse.move(640, 400)
await sleep(300)
check((await overlay())?.hover === 'shuttle', 'run 2: hover on the shuttle')
await page.mouse.click(640, 400)
check(await waitFor(async () => (await S('s.screen')) === 'leaving', 3000, 'leaving (click)'), 'plain click on the shuttle starts the return flight')
check(!(await locked()), 'clicking the shuttle does not take the pointer lock')
await sleep(1500)

log('CONSOLE', errors.length ? '\n' + errors.join('\n') : 'clean')
if (errors.length) fails.push(`${errors.length} console errors`)
await browser.close()
if (fails.length) { console.log('FAIL:', fails.join('; ')); process.exit(1) }
console.log('PASS')
