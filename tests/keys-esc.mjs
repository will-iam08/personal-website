#!/usr/bin/env node
/**
 * Key map test (2026-12-03): Esc only releases the mouse; hold Space skips; B (twice) flies back; arrows never look.
 * Usage: node tests/keys-esc.mjs [baseUrl]   Env as tests/look-and-board.mjs (PW_CORE, CHROME, GL, HEADED);
 *        QA_OUT (default .qa-shots/keys).
 * Checks:
 *  1. boarding cinematic (fly-in), pointer locked: Esc releases the mouse only — no skip (skipNonce unchanged), no screen
 *     change, the cinematic keeps playing; a late synthetic Esc keydown (Firefox/Safari deliver it) changes nothing either;
 *  2. a short Space tap does not skip; holding Space 0.6 s does (ring on SKIP, screenshot mid-hold); Space still held
 *     (auto-repeat) after the skip does not jump on landing; after one release Space jumps again;
 *  3. in the lab: "Click to look around" card first; arrow keys walk but never turn the view;
 *  4. locked → Esc: still in the lab, same position, "Click to resume" card;
 *  5. elevator panel: Esc does not step out, Q does;
 *  6. B once shows the confirm card and stays; it times out; B twice starts the return flight;
 *  7. return cinematic, pointer locked: Esc releases only (no skip, still 'leaving').
 * Exit 1 on any failed check or console error. Screenshots of the hints / HUD go to QA_OUT.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { enterLab } from './lib/enter-lab.mjs'
import { backToStation, holdSkip } from './lib/keys.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'keys')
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
const shot = (name) => page.screenshot({ path: path.join(OUT, name) }).then(() => log('shot', name))
const pose = () => page.evaluate(() => ({ ...window.__pose.current }))
const setPose = (p) => page.evaluate((p) => Object.assign(window.__pose.current, p), p)
const locked = () => page.evaluate(() => !!document.pointerLockElement)
const hintKind = () => page.evaluate(() => document.querySelector('[data-testid="look-hint"]')?.dataset.kind ?? '')
const mode = () => page.evaluate(() => window.__opening?.state().mode)

/** take the pointer lock on the canvas even while the world is frozen (cinematic): a real click gives the gesture */
async function forceLock() {
  await page.mouse.click(640, 120)
  await page.evaluate(() => { try { void Promise.resolve(document.querySelector('canvas').requestPointerLock()).catch(() => {}) } catch { /* */ } })
  await waitFor(locked, 2500, 'pointer lock')
  return locked()
}

/** Esc while locked during a cinematic: must release the mouse and do nothing else */
async function escDuringCinematic(label) {
  const before = { nonce: await S('s.skipNonce'), screen: await S('s.screen'), mode: await mode() }
  const gotLock = await forceLock()
  log(`${label}: pointer lock during the cinematic ${gotLock ? 'taken' : 'NOT available (Esc still checked unlocked)'}`)
  await page.keyboard.press('Escape')
  await sleep(400)
  if (await locked()) { log('note: headless Esc did not release the lock; releasing via exitPointerLock'); await page.evaluate(() => document.exitPointerLock()); await sleep(100) }
  // the keydown some browsers deliver after the lock ended
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })))
  await sleep(600)
  const after = { nonce: await S('s.skipNonce'), screen: await S('s.screen'), mode: await mode() }
  check(!(await locked()), `${label}: Esc leaves the mouse released`)
  check(after.nonce === before.nonce, `${label}: Esc does not skip (skipNonce ${before.nonce} → ${after.nonce})`)
  check(after.screen === before.screen && after.mode === before.mode, `${label}: Esc changes nothing else (${before.screen}/${before.mode} → ${after.screen}/${after.mode})`)
}

// ---------- 1. boarding cinematic ----------
await enterLab(page, BASE)
await waitFor(async () => S('s.worldReady'), 60000, 'worldReady')
await page.click('.nn-btn--main')
await waitFor(async () => (await S('s.screen')) === 'boarding', 60000, 'boarding')
await sleep(800)
await page.click('.nn-dlg .nn-btn--main')
await waitFor(async () => (await mode()) === 'cine', 60000, 'cine')
await sleep(800)
await escDuringCinematic('fly-in')

// ---------- 2. Space: tap does nothing, hold skips ----------
let n0 = await S('s.skipNonce')
await page.keyboard.press('Space')
await sleep(900)
check((await S('s.skipNonce')) === n0, 'a Space tap does not skip')
await page.keyboard.down('Space')
await sleep(330)
check((await page.evaluate(() => document.querySelector('[data-testid="skip-btn"]')?.dataset.hold)) === '1', 'holding Space fills the SKIP ring')
await shot('01-skip-hold-ring.png')
await sleep(450)
check((await S('s.skipNonce')) === n0 + 1, 'holding Space 0.6 s skips once')
// keep holding through the landing: Chrome auto-repeats keydown while a key is held, Playwright does not, so pump repeats
await page.evaluate(() => { window.__spacePump = setInterval(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: true, bubbles: true })), 50) })
await waitFor(async () => (await S('s.screen')) === 'play', 60000, 'play')
await waitFor(async () => (await S('s.floor')) === 'rooftop', 5000, 'rooftop')
await sleep(1200)
const ys = []
for (let i = 0; i < 20; i++) { ys.push((await pose()).y); await sleep(80) }
await page.evaluate(() => clearInterval(window.__spacePump))
check((await S('s.skipNonce')) === n0 + 1, 'Space held after the skip never skips a second time')
check(Math.max(...ys) - Math.min(...ys) < 0.05, `Space still held after the skip does not jump on landing (Δy ${(Math.max(...ys) - Math.min(...ys)).toFixed(3)} m)`)
await page.keyboard.up('Space')
await sleep(300)
const yGround = (await pose()).y
await page.keyboard.down('Space'); await sleep(120)
let yTop = yGround
for (let i = 0; i < 10; i++) { yTop = Math.max(yTop, (await pose()).y); await sleep(40) }
await page.keyboard.up('Space')
check(yTop - yGround > 0.1, `after releasing Space once, Space jumps again (+${(yTop - yGround).toFixed(2)} m)`)
await sleep(1500)

// ---------- 3. first hint, HUD, arrows ----------
check((await hintKind()) === 'first', `"Click to look around" card before the first click (${await hintKind()})`)
await shot('02-click-to-look.png')
const hudText = await page.evaluate(() => document.querySelector('.nn-hud')?.innerText ?? '')
check(/BACK TO STATION\s*B/i.test(hudText) && !/esc/i.test(hudText), 'HUD chip reads "BACK TO STATION B" (no Esc)')
check(!/←|↑|↓|→/.test(hudText), 'no arrow-key look chip in the HUD')
await setPose({ yaw: 0, pitch: 0 })
await sleep(200)
let p0 = await pose()
await page.keyboard.down('ArrowLeft'); await sleep(700); await page.keyboard.up('ArrowLeft')
await page.keyboard.down('ArrowUp'); await sleep(500); await page.keyboard.up('ArrowUp')
await sleep(300)
let p1 = await pose()
check(Math.abs(p1.yaw - p0.yaw) < 1e-6 && Math.abs(p1.pitch - p0.pitch) < 1e-6, `arrow keys do not turn the view (Δyaw ${(p1.yaw - p0.yaw).toFixed(3)}, Δpitch ${(p1.pitch - p0.pitch).toFixed(3)})`)
check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.3, `arrow keys walk like WASD (moved ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)} m)`)

// ---------- 4. lock, Esc → resume card ----------
await setPose({ yaw: 0, pitch: 0.35 })
await sleep(300)
await page.mouse.click(640, 150)
const gotLock = await waitFor(locked, 3000, 'lock in play')
check(gotLock, 'a click on the scene takes the mouse (mouse look by default)')
if (gotLock) {
  await sleep(300)
  check((await hintKind()) === 'release', 'locked: short "Esc frees the cursor" note')
  await shot('03-locked-esc-note.png')
  const pe = await pose()
  await page.keyboard.press('Escape')
  await sleep(500)
  if (await locked()) { await page.evaluate(() => document.exitPointerLock()); await sleep(200) }
  check((await S('s.screen')) === 'play', 'Esc in the lab does not fly back')
  const pa = await pose()
  check(Math.hypot(pa.x - pe.x, pa.z - pe.z) < 0.01 && Math.abs(pa.y - pe.y) < 0.01, 'Esc does not move or teleport the player')
  await sleep(300)
  check((await hintKind()) === 'resume', `"Click to resume" card after Esc (${await hintKind()})`)
  await shot('04-click-to-resume.png')
  await page.evaluate(() => window.__store.getState().toggleLocale())
  await sleep(400)
  await shot('04b-click-to-resume-zh.png')
  await page.evaluate(() => window.__store.getState().toggleLocale())
}

// ---------- 5. elevator panel: Esc stays, Q steps out ----------
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'trapdoor' } })))
const panel = await waitFor(async () => !!(await page.$('[data-testid="elevator-panel"]')), 8000, 'elevator panel')
if (panel) {
  await sleep(600)
  await shot('05-elevator-panel.png')
  const panelText = await page.evaluate(() => document.querySelector('[data-testid="elevator-panel"]')?.innerText ?? '')
  check(/Q step out/i.test(panelText) && !/Esc/.test(panelText), 'elevator panel hint says "Q step out"')
  await page.keyboard.press('Escape')
  await sleep(600)
  check(!!(await page.$('[data-testid="elevator-panel"]')), 'Esc does not step out of the elevator')
  await page.keyboard.press('KeyQ')
  check(await waitFor(async () => !(await page.$('[data-testid="elevator-panel"]')), 6000, 'panel closed'), 'Q steps out of the elevator')
  await sleep(1500)
} else check(false, 'elevator panel opened')

// ---------- 6. B: confirm, time out, confirm again ----------
await page.evaluate(() => window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'exit' } })))
await sleep(2200)
await page.keyboard.press('KeyB')
await sleep(300)
check(!!(await page.$('[data-testid="back-confirm"]')) && (await S('s.screen')) === 'play', 'B once asks first (confirm card, still in the lab)')
await shot('06-back-confirm.png')
await sleep(3300)
check(!(await page.$('[data-testid="back-confirm"]')) && (await S('s.screen')) === 'play', 'the confirm times out after 3 s')
await backToStation(page)
check(await waitFor(async () => (await S('s.screen')) === 'leaving', 3000, 'leaving'), 'B, B flies back to the station')

// ---------- 7. return cinematic: Esc with the mouse locked ----------
await waitFor(async () => (await mode()) === 'cine', 20000, 'return cine')
await sleep(1500)
await escDuringCinematic('return flight')
await shot('07-return-flight.png')
await holdSkip(page)
check(await waitFor(async () => (await S('s.screen')) === 'title', 40000, 'title'), 'hold Space skips the return flight to the station')

log('CONSOLE', errors.length ? '\n' + errors.join('\n') : 'clean')
if (errors.length) fails.push(`${errors.length} console errors`)
await browser.close()
log(fails.length ? `FAILED ${fails.length}:\n - ${fails.join('\n - ')}` : 'ALL PASS')
process.exit(fails.length ? 1 : 0)
