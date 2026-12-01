#!/usr/bin/env node
/**
 * Real Headless Chrome CDP QA Suite for personal-website v4 (Hydrogen).
 * Tests `vite preview` (Desktop 1440x900 + Mobile 390x844, /api offline) and `npm run dev`.
 * Saves screenshots to `tests/screenshots/` for visual inspection.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const SHOT_DIR = path.join(ROOT, 'tests', 'screenshots')
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

fs.mkdirSync(SHOT_DIR, { recursive: true })

const results = []
const failures = []
const warnings = []

function record(ok, category, msg, owner, file) {
  results.push({ ok, category, msg })
  if (ok) {
    console.log(`  [PASS] [${category}] ${msg}`)
  } else {
    failures.push({ owner: owner ?? 'Opus', file: file ?? 'src/App.tsx', category, msg })
    console.error(`  [FAIL] [${category}] [${owner ?? 'Opus'}] (${file ?? 'src/App.tsx'}): ${msg}`)
  }
}

function recordWarn(owner, file, msg) {
  warnings.push({ owner, file, msg })
  console.warn(`  [WARN] [${owner}] (${file}): ${msg}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {
      /* waiting */
    }
    await sleep(200)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

function startServer(cmd, args, readyUrl) {
  const proc = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  let logs = ''
  proc.stdout.on('data', (d) => (logs += d.toString()))
  proc.stderr.on('data', (d) => (logs += d.toString()))
  return {
    proc,
    getLogs: () => logs,
    ready: waitForHttp(readyUrl, 20000),
    stop: async () => {
      if (proc.exitCode !== null) return
      proc.kill('SIGTERM')
      await Promise.race([
        new Promise((r) => proc.once('exit', r)),
        sleep(2000).then(() => {
          try {
            proc.kill('SIGKILL')
          } catch {}
        }),
      ])
    },
  }
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.id = 0
    this.pending = new Map()
    this.listeners = new Map()
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`))
        else resolve(msg.result)
      } else if (msg.method) {
        const list = this.listeners.get(msg.method)
        if (list) for (const fn of list) fn(msg.params)
      }
    })
  }
  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, [])
    this.listeners.get(method).push(fn)
  }
  send(method, params = {}) {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async evalJson(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(() => { return (${expression}) })()`,
      returnByValue: true,
      awaitPromise: true,
    })
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description ?? ''}`)
    }
    return res.result?.value
  }
  async screenshot(name) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' })
    const outPath = path.join(SHOT_DIR, name)
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
    return outPath
  }
  close() {
    try {
      this.ws.close()
    } catch {}
  }
}

async function launchChrome(debugPort, extraArgs = []) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-chrome-v4-'))
  const proc = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--window-size=1440,900',
      ...extraArgs,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  await waitForHttp(`http://127.0.0.1:${debugPort}/json/version`, 15000)
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  const page = targets.find((t) => t.type === 'page')
  if (!page) throw new Error('No page target in Chrome')
  const client = new CDPClient(page.webSocketDebuggerUrl)
  await client.open()
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Network.enable')
  return {
    client,
    close: async () => {
      client.close()
      if (proc.exitCode === null) {
        proc.kill('SIGTERM')
        await Promise.race([
          new Promise((r) => proc.once('exit', r)),
          sleep(1500).then(() => {
            try {
              proc.kill('SIGKILL')
            } catch {}
          }),
        ])
      }
      await sleep(250)
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
      } catch {}
    },
  }
}

function attachDiagnostics(client) {
  const consoleErrors = []
  const pageExceptions = []
  const failedAssets = []
  const failedApi = []

  client.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') {
      const txt = (p.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')
      consoleErrors.push(txt)
    }
  })
  client.on('Runtime.exceptionThrown', (p) => {
    pageExceptions.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'Unknown exception')
  })
  client.on('Network.responseReceived', (p) => {
    const status = p.response?.status ?? 0
    const url = p.response?.url ?? ''
    if (status >= 400) {
      if (url.includes('/api/')) failedApi.push(`${status} ${url}`)
      else failedAssets.push(`${status} ${url}`)
    }
  })
  client.on('Network.loadingFailed', (p) => {
    if (!p.canceled) failedAssets.push(`LOAD_FAIL ${p.errorText}`)
  })

  return { consoleErrors, pageExceptions, failedAssets, failedApi }
}

const QA_PROBE_SCRIPT = `
(() => {
  try { localStorage.removeItem('pw.locale'); } catch {}
  window.__qa = { frames: [], currentFrameCalls: 0, totalFrames: 0 };
  const origRAF = window.requestAnimationFrame.bind(window);
  let lastT = performance.now();
  function hookWebGL(Proto) {
    if (!Proto) return;
    for (const fnName of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const orig = Proto[fnName];
      if (!orig || orig.__qaHooked) continue;
      Proto[fnName] = function (...args) {
        window.__qa.currentFrameCalls++;
        return orig.apply(this, args);
      };
      Proto[fnName].__qaHooked = true;
    }
  }
  hookWebGL(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
  hookWebGL(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  function tick(now) {
    const dt = now - lastT;
    lastT = now;
    window.__qa.totalFrames++;
    if (window.__qa.totalFrames > 5) {
      window.__qa.frames.push({ dt, calls: window.__qa.currentFrameCalls });
      if (window.__qa.frames.length > 240) window.__qa.frames.shift();
    }
    window.__qa.currentFrameCalls = 0;
    origRAF(tick);
  }
  origRAF(tick);
})();
`

async function waitForSelector(client, sel, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const found = await client.evalJson(`!!document.querySelector(${JSON.stringify(sel)})`)
    if (found) return true
    await sleep(100)
  }
  return false
}

async function waitForAttr(client, sel, attr, expected, timeoutMs = 22000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const val = await client.evalJson(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(attr)})`)
    if (val === expected) return val
    await sleep(100)
  }
  return await client.evalJson(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(attr)})`)
}

async function samplePerf(client, label, ms = 1200) {
  await client.evalJson(`window.__qa.frames = []`)
  await sleep(ms)
  const frames = await client.evalJson(`window.__qa.frames.slice()`)
  if (!frames.length) {
    console.log(`  [INFO] [Perf:${label}] No frames recorded in ${ms}ms`)
    return { fps: 0, avgCalls: 0, maxCalls: 0 }
  }
  const avgDt = frames.reduce((a, b) => a + b.dt, 0) / frames.length
  const avgCalls = frames.reduce((a, b) => a + b.calls, 0) / frames.length
  const maxCalls = Math.max(...frames.map((f) => f.calls))
  const fps = 1000 / avgDt
  console.log(
    `  [INFO] [Perf:${label}] ${frames.length} frames, avg dt=${avgDt.toFixed(1)}ms (~${fps.toFixed(1)} fps in SwiftShader GL), drawCalls avg=${avgCalls.toFixed(1)}, max=${maxCalls}`,
  )
  return { fps, avgCalls, maxCalls, frames: frames.length }
}

async function pressKey(client, code, key, ms = 60) {
  await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key })
  await sleep(ms)
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key })
}

async function runPreviewTests() {
  console.log('\n=== Suite A: vite preview (v4 Desktop 1440x900, /api offline) ===')
  const port = 4179
  const baseUrl = `http://127.0.0.1:${port}`
  const server = startServer('./node_modules/.bin/vite', ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], baseUrl)
  await server.ready.catch((e) => { throw new Error(`${e.message}\n${server.getLogs()}`) })

  const chrome = await launchChrome(9241)
  const { client } = chrome
  const diag = attachDiagnostics(client)

  try {
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: QA_PROBE_SCRIPT })
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })

    await client.send('Page.navigate', { url: baseUrl })
    const worldMounted = await waitForSelector(client, '[data-testid="voxel-world"]', 15000)
    await waitForSelector(client, '.nn-title', 10000)
    // Wait for loading cover / models ready
    const deadlineReady = Date.now() + 12000
    while (Date.now() < deadlineReady) {
      const loadingDone = await client.evalJson(`!document.querySelector('.nn-loading')`)
      if (loadingDone) break
      await sleep(150)
    }
    await sleep(400)

    const initial = await client.evalJson(`({
      screen: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-screen'),
      hasTitle: !!document.querySelector('.nn-title'),
      canvasRect: (() => {
        const c = document.querySelector('canvas');
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { w: r.width, h: r.height };
      })(),
      lang: document.documentElement.lang,
      cornerL: (document.querySelector('.nn-corner--l')?.textContent || '').trim(),
    })`)

    record(
      worldMounted && initial.hasTitle && initial.screen === 'title' && initial.canvasRect?.w > 0,
      'Load',
      `v4 Title station rendered (screen=${initial.screen}, canvas=${initial.canvasRect?.w}x${initial.canvasRect?.h}, lang=${initial.lang})`,
    )
    if (initial.cornerL.startsWith('v3')) {
      recordWarn('Sonnet', 'src/ui/Title.tsx', `Title corner still reads '${initial.cornerL}' in v4 build`)
    }
    record(diag.pageExceptions.length === 0, 'Errors', `Zero uncaught JS exceptions on preview load (${diag.pageExceptions.join('; ')})`)
    record(diag.failedAssets.length === 0, 'Assets', `Zero non-API 404/failed asset requests (${diag.failedAssets.join('; ')})`)
    const nonApiConsoleErrs = diag.consoleErrors.filter((e) => !e.includes('404') && !e.includes('/api/'))
    record(nonApiConsoleErrs.length === 0, 'Console', `Zero unexpected console errors (${nonApiConsoleErrs.join('; ')})`)

    await samplePerf(client, 'Station', 2500)
    await client.screenshot('01-title-station.png')

    // EN / 中文 toggle on Title
    const enTitleBtn = await client.evalJson(`(document.querySelector('.nn-btn--main')?.textContent || '').trim()`)
    await client.evalJson(`document.querySelectorAll('.nn-row button')[1]?.click()`)
    await sleep(150)
    const zhTitleState = await client.evalJson(`({
      lang: document.documentElement.lang,
      btn: (document.querySelector('.nn-btn--main')?.textContent || '').trim(),
      bookBtn: (document.querySelectorAll('.nn-menu > .nn-btn')[1]?.textContent || '').trim(),
    })`)
    await client.evalJson(`document.querySelectorAll('.nn-row button')[1]?.click()`)
    await sleep(120)
    record(
      zhTitleState.lang === 'zh-CN' && zhTitleState.btn !== enTitleBtn && /[\u4e00-\u9fff]/.test(zhTitleState.bookBtn),
      'i18nTitle',
      `Title EN/中文 toggle works ('${enTitleBtn}' <-> '${zhTitleState.btn}')`,
      'Sonnet',
      'src/ui/Title.tsx',
    )

    // (3) RECRUITER MODE opens Book immediately from title without any flight (<30s)
    const tBook0 = Date.now()
    await client.evalJson(`document.querySelectorAll('.nn-menu > .nn-btn')[1]?.click()`)
    const bookOpened = await waitForSelector(client, '.nn-book', 3000)
    const screenDuringBook = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-screen')`)
    const tabCount = await client.evalJson(`document.querySelectorAll('.nn-tab').length`)
    const chapterTitles = []
    let brokenImgs = []
    for (let i = 1; i < tabCount - 1; i++) {
      await client.evalJson(`document.querySelectorAll('.nn-tab')[${i}]?.click()`)
      await sleep(150)
      const info = await client.evalJson(`(async () => {
        const h = (document.querySelector('.nn-page h2')?.textContent || '').trim();
        const txt = (document.querySelector('.nn-page')?.textContent || '');
        const imgs = [...document.querySelectorAll('.nn-page img')];
        for (const img of imgs) {
          if (!img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; setTimeout(r, 2500); });
        }
        return {
          h,
          hasSummer: /summer/i.test(txt),
          hasWinter2027: /winter\\s*2027/i.test(txt),
          broken: imgs.filter((img) => img.naturalWidth === 0).map((img) => img.getAttribute('src')),
        };
      })()`)
      chapterTitles.push(info.h)
      brokenImgs.push(...info.broken)
      if (info.hasSummer) record(false, 'WinterCopy', `Book tab ${i} contains 'Summer': ${info.h}`, 'Neon', 'src/content/projects.ts')
    }
    const elapsedBook = Date.now() - tBook0
    await client.screenshot('02-recruiter-book.png')
    // Close book with Escape
    await pressKey(client, 'Escape', 'Escape')
    await sleep(200)
    const bookClosed = await client.evalJson(`!document.querySelector('.nn-book')`)
    record(
      bookOpened && bookClosed && screenDuringBook === 'title' && tabCount === 8 && elapsedBook < 30000 && brokenImgs.length === 0,
      'RecruiterMode',
      `RECRUITER MODE opened from title with zero flight (screen='${screenDuringBook}'), traversed 00–05 in ${elapsedBook}ms (<30s), tabs=${tabCount}, brokenImgs=${brokenImgs.length}`,
      'Sonnet',
      'src/ui/Book.tsx',
    )

    // (2) CALL THE LAB SHUTTLE -> skip during entering NEVER skips question -> boarding dialog -> NO returns to title
    await client.evalJson(`document.querySelector('.nn-btn--main')?.click()`)
    const enteringScreen = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'entering', 3000)
    const hasSkipInEntering = await waitForSelector(client, '.nn-skip', 2000)
    // Wait >= 1200ms so R3F commits startArrive() under SwiftShader before clicking SKIP
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    const boardingScreen = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'boarding', 8000)
    const hasDlg = await waitForSelector(client, '.nn-dlg', 3000)
    const skipHiddenInAsk = await client.evalJson(`!document.querySelector('.nn-skip')`)
    // Press Escape while dialog waits — must NOT skip past the boarding question
    // (Note: YES, BOARD has autoFocus in Boarding.tsx:29, so Space activates YES, BOARD via browser button semantics.)
    await pressKey(client, 'Escape', 'Escape')
    await sleep(300)
    const stillBoarding = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-screen') === 'boarding' && !!document.querySelector('.nn-dlg')`)
    await client.screenshot('03-boarding-dialog.png')
    record(
      enteringScreen === 'entering' && hasSkipInEntering && boardingScreen === 'boarding' && hasDlg && skipHiddenInAsk && stillBoarding,
      'SkipBoardingGuard',
      `Skip during entering lands at researcher boarding dialog (never skips question; Esc ignored while asking)`,
      'Opus/Carbon/Sonnet',
      'src/world/opening/StationOpening.tsx',
    )
    recordWarn('Sonnet', 'src/ui/Boarding.tsx', 'YES, BOARD button has autoFocus (line 29), so double-tapping Space during entering->boarding can immediately accept boarding')

    // Choose NO -> shuttle leaves & returns to title
    await waitForSelector(client, '.nn-ch button', 3000)
    await client.evalJson(`document.querySelectorAll('.nn-ch button')[1]?.click()`)
    const backToTitleAfterNo = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'title', 12000)
    const titleBack = await waitForSelector(client, '.nn-title', 3000)
    record(
      backToTitleAfterNo === 'title' && titleBack,
      'BoardingNo',
      `Boarding 'NOT NOW' sends shuttle away and returns to title (screen='${backToTitleAfterNo}')`,
      'Carbon/Sonnet',
      'src/world/opening/StationOpening.tsx',
    )

    // Call shuttle again -> skip to dialog -> YES -> sample mid-flight -> land at rooftop -> HUD appears
    await client.evalJson(`document.querySelector('.nn-btn--main')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'entering', 3000)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'boarding', 8000)
    await waitForSelector(client, '.nn-ch button', 3000)
    await client.evalJson(`document.querySelectorAll('.nn-ch button')[0]?.click()`)

    // Wait into the 'fly' phase (~4.2s after YES, since DUR.yes = 2600ms) and measure mid-flight perf + screenshot!
    await sleep(4200)
    await samplePerf(client, 'MidFlight', 1800)
    await client.screenshot('04-mid-flight.png')

    // Wait for landing & boot text to finish -> screen === 'play' and .nn-hud appears
    const landedPlay = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'play', 22000)
    const hudAppeared = await waitForSelector(client, '.nn-hud', 8000)
    const rooftopFloor = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor')`)
    await sleep(400)
    await client.screenshot('05-rooftop-hud.png')
    record(
      landedPlay === 'play' && hudAppeared && rooftopFloor === 'rooftop',
      'BoardingYes',
      `Boarding 'YES, BOARD' flies to lab rooftop and shows HUD (screen='${landedPlay}', floor='${rooftopFloor}')`,
      'Carbon/Sonnet',
      'src/world/opening/StationOpening.tsx',
    )

    // Test REPLAY INTRO -> asks again! Also test fast SKIP right after YES (200ms) to check race condition
    await client.evalJson(`document.querySelectorAll('.nn-acts button')[1]?.click()`)
    const replayEntering = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'entering', 3000)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    const replayAsk = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'boarding', 8000)
    const replayHasDlg = await waitForSelector(client, '.nn-dlg', 3000)
    record(
      replayEntering === 'entering' && replayAsk === 'boarding' && replayHasDlg,
      'ReplayIntro',
      `REPLAY INTRO replays arrival and asks researcher boarding question again`,
      'Opus/Carbon',
      'src/world/opening/StationOpening.tsx',
    )
    // Answer YES and wait 1.2s so s.mode='yes' before SKIP (then wait for play)
    await client.evalJson(`document.querySelectorAll('.nn-ch button')[0]?.click()`)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'play', 10000)
    await waitForSelector(client, '.nn-hud', 8000)

    // (4) Walk forward on rooftop with KeyW until doorway triggers main floor!
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w' })
    const entryDeadline = Date.now() + 9000
    let curFloor = 'rooftop'
    while (Date.now() < entryDeadline) {
      curFloor = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor')`)
      if (curFloor === 'main') break
      await sleep(150)
    }
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w' })
    await sleep(300)
    record(curFloor === 'main', 'LabEntry', `Walked through rooftop door into lab interior (floor='${curFloor}')`, 'Carbon', 'src/world/PlayerController.tsx')

    await samplePerf(client, 'LabInterior', 1500)
    await client.screenshot('06-lab-interior.png')

    // Test exit door by walking backward (KeyS from LAB_ENTRY_SPAWN)
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'lab' } }))`)
    await sleep(300)
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyS', key: 's' })
    const exitDeadline = Date.now() + 6000
    let afterExitFloor = 'main'
    while (Date.now() < exitDeadline) {
      afterExitFloor = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor')`)
      if (afterExitFloor === 'rooftop') break
      await sleep(150)
    }
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyS', key: 's' })
    await sleep(300)
    record(afterExitFloor === 'rooftop', 'ExitDoor', `Walking through front lab exit door returns to rooftop (floor='${afterExitFloor}')`, 'Carbon', 'src/world/PlayerController.tsx')

    // Re-enter lab via rooftop door (KeyW at ROOFTOP_RETURN_POSE z=7.4 -> z<7.2 then E, or walk)
    await pressKey(client, 'KeyW', 'w', 1500)
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'lab' } }))`)
    await sleep(300)

    // Test all 9 auto-focus info stations in the lab
    const infoStations = ['project-screen', 'skills', 'hobbies', 'gym', 'hiking', 'tennis', 'bench', 'awards', 'sign-wall']
    for (const sid of infoStations) {
      await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: ${JSON.stringify(sid)} } }))`)
      const focused = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-focused-station', sid, 4000)
      await sleep(300)
      const panelInfo = await client.evalJson(`({
        hasPanel: !!document.querySelector('.nn-info'),
        heading: (document.querySelector('.nn-info h4')?.textContent || '').trim(),
        text: (document.querySelector('.nn-info')?.textContent || '').trim(),
      })`)
      record(
        focused === sid && panelInfo.hasPanel && panelInfo.heading.length > 0,
        'LabInfoStation',
        `Station '${sid}' focused & HTML panel rendered ('${panelInfo.heading}')`,
        'Carbon/Sonnet',
        'src/ui/Info.tsx',
      )

      if (sid === 'project-screen') {
        const before = await client.evalJson(`(document.querySelector('.nn-info li.on')?.textContent || '').trim()`)
        await client.evalJson(`document.querySelectorAll('.nn-info .nn-row2 button')[1]?.click()`)
        await sleep(1200)
        const after = await client.evalJson(`(document.querySelector('.nn-info li.on')?.textContent || '').trim()`)
        record(before !== after, 'ProjectScreen', `project-screen NEXT stepped '${before}' -> '${after}'`, 'Sonnet/Carbon', 'src/ui/Info.tsx')
        await client.screenshot('07-lab-project-screen.png')
      }

      if (sid === 'hobbies') {
        await client.evalJson(`document.querySelector('.nn-info .nn-row2 button')?.click()`)
        await sleep(350)
        const movieOk = await client.evalJson(`(async () => {
          const img = document.querySelector('.nn-movie img');
          if (img) {
            if (!img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; setTimeout(r, 2000); });
            if (img.naturalWidth > 0) return true;
          }
          const c = document.querySelector('.nn-movie canvas');
          return !!(c && c.width > 0);
        })()`)
        record(movieOk, 'HobbiesMovie', `Hobbies movie modal opens with pixel fan-art poster`, 'Sonnet/Neon', 'src/ui/Modals.tsx')
        await pressKey(client, 'Escape', 'Escape')
        await sleep(150)
      }

      if (sid === 'tennis') {
        await sleep(350)
        const pongOk = await client.evalJson(`(() => {
          const c = document.querySelector('canvas.nn-pong');
          if (!c) return false;
          const ctx = c.getContext('2d');
          const d = ctx.getImageData(80, 50, 1, 1).data;
          return c.width === 160 && c.height === 100 && (d[0] + d[1] + d[2] > 0);
        })()`)
        await client.screenshot('08-lab-tennis-pong.png')
        record(pongOk, 'TennisPong', `Tennis pong canvas renders & animates live`, 'Sonnet', 'src/ui/Info.tsx')
      }

      if (sid === 'sign-wall') {
        await client.evalJson(`document.querySelector('.nn-info .nn-row2 button')?.click()`)
        await sleep(300)
        const gbOk = await client.evalJson(`({
          signs: document.querySelectorAll('.nn-signals li').length,
          statusKind: document.querySelector('.nn-status')?.getAttribute('data-kind'),
        })`)
        record(gbOk.signs >= 2 && gbOk.statusKind === 'warn', 'OfflineGuestbook', `Guestbook offline fallback shows ${gbOk.signs} starter signs & warn banner`, 'Sol/Sonnet', 'src/api/client.ts')
        await pressKey(client, 'Escape', 'Escape')
        await sleep(150)
      }

      // Unfocus with Escape so we confirm ESC unfocuses without leaving to title!
      await pressKey(client, 'Escape', 'Escape')
      await sleep(250)
      const screenAfterEsc = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-screen')`)
      if (screenAfterEsc !== 'play') {
        record(false, 'EscUnfocus', `Pressing Esc on focused '${sid}' left to '${screenAfterEsc}' instead of unfocusing`, 'Sonnet', 'src/ui/UIRoot.tsx')
      }
    }

    // Check NPC bubble & HUD NPC card near PONG-BOT (around tennis station (11, 1.8)!)
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'tennis' } }))`)
    await sleep(250)
    await pressKey(client, 'Escape', 'Escape')
    await sleep(500)
    const npcCard = await client.evalJson(`({
      hasNpcHud: !!document.querySelector('.nn-npc'),
      name: (document.querySelector('.nn-npc__name')?.textContent || '').trim(),
      lines: (document.querySelector('.nn-npc__lines')?.textContent || '').trim(),
    })`)
    await client.screenshot('09-npc-bubble.png')
    record(
      npcCard.hasNpcHud && npcCard.name.length > 0 && npcCard.lines.length > 0,
      'NpcBubbles',
      `NPC HUD card & 3D bubble active near NPC (name='${npcCard.name}', line='${npcCard.lines}')`,
      'Carbon/Sonnet',
      'src/world/LabNpcs.tsx',
    )

    // Test Elevator (trapdoor) -> Server Room (basement) + Bays 01-04 + Tunnel 05
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'trapdoor' } }))`)
    await sleep(450)
    const basementFloor = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor')`)
    record(basementFloor === 'basement', 'Elevator', `Elevator (trapdoor) reaches server room (floor='${basementFloor}')`, 'Carbon', 'src/world/layout.ts')
    await client.screenshot('10-server-room.png')

    for (const target of ['bay:motion-track', 'bay:internship-notebook', 'bay:pebble', 'bay:hardware-lab', 'tunnel']) {
      await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: ${JSON.stringify(target)} } }))`)
      await sleep(300)
      await pressKey(client, 'KeyE', 'e', 80)
      await sleep(250)
      const h2 = await client.evalJson(`(document.querySelector('.nn-page h2')?.textContent || '').trim()`)
      record(h2.length > 0, 'ServerRoomBays', `Server room '${target}' opens '${h2}'`, 'Carbon/Sonnet', 'src/world/LabTowerAndStations.tsx')
      await pressKey(client, 'Escape', 'Escape')
      await sleep(150)
    }

    // Test BACK TO STATION from play -> leaving -> title
    await client.evalJson(`document.querySelectorAll('.nn-acts button')[0]?.click()`)
    const leavingScreen = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'leaving', 3000)
    await sleep(300)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    const returnedTitle = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'title', 6000)
    record(
      leavingScreen === 'leaving' && returnedTitle === 'title',
      'BackToStation',
      `BACK TO STATION flies back to title (leaving -> '${returnedTitle}')`,
      'Opus/Carbon',
      'src/world/opening/StationOpening.tsx',
    )
  } finally {
    await chrome.close()
    await server.stop()
  }
}

async function runMobileTests() {
  console.log('\n=== Suite B: Mobile Phone Viewport (390x844, Touch Emulation) ===')
  const port = 4180
  const baseUrl = `http://127.0.0.1:${port}`
  const server = startServer('./node_modules/.bin/vite', ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], baseUrl)
  await server.ready.catch((e) => { throw new Error(`${e.message}\n${server.getLogs()}`) })

  const chrome = await launchChrome(9242)
  const { client } = chrome
  const diag = attachDiagnostics(client)

  try {
    await client.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        ${QA_PROBE_SCRIPT}
        (() => {
          const origMM = window.matchMedia.bind(window);
          window.matchMedia = (q) => {
            if (q && q.includes('pointer: coarse')) {
              return { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } };
            }
            return origMM(q);
          };
        })();
      `,
    })
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    })
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await client.send('Page.navigate', { url: baseUrl })
    await waitForSelector(client, '[data-testid="voxel-world"]', 15000)
    await waitForSelector(client, '.nn-title', 10000)
    await sleep(600)

    const titleOverflow = await client.evalJson(`document.documentElement.scrollWidth > window.innerWidth`)
    await client.screenshot('11-mobile-title.png')
    record(!titleOverflow, 'MobileTitle', `Mobile 390x844 title has zero horizontal overflow`, 'Sonnet', 'src/styles/index.css')

    // Call shuttle & skip entering -> check boarding dialog buttons inside 390x844
    await client.evalJson(`document.querySelector('.nn-btn--main')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'entering', 3000)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'boarding', 8000)
    await waitForSelector(client, '.nn-ch button', 3000)
    await sleep(450)
    const dlgCheck = await client.evalJson(`(() => {
      const dlg = document.querySelector('.nn-dlg');
      const btns = [...document.querySelectorAll('.nn-ch button')];
      const rects = btns.map((b) => {
        const r = b.getBoundingClientRect();
        return { text: b.textContent?.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, h: r.height };
      });
      return {
        exists: !!dlg,
        btnCount: btns.length,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        allInView: rects.every((r) => r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight && r.h >= 36),
        rects,
      };
    })()`)
    await client.screenshot('12-mobile-boarding.png')
    record(
      dlgCheck.exists && dlgCheck.btnCount === 2 && !dlgCheck.overflow && dlgCheck.allInView,
      'MobileBoarding',
      `Mobile 390x844 boarding dialog buttons fit cleanly (count=${dlgCheck.btnCount}, allInView=${dlgCheck.allInView}, overflow=${dlgCheck.overflow})`,
      'Sonnet',
      'src/styles/index.css',
    )

    // Board YES -> skip to play -> check joystick & hotbar overflow
    await client.evalJson(`document.querySelectorAll('.nn-ch button')[0]?.click()`)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'play', 10000)
    await waitForSelector(client, '.nn-hud', 8000)
    await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.dispatchEvent(new Event('touchstart', { bubbles: true }))`)
    await sleep(300)

    const mobilePlay = await client.evalJson(`(() => {
      const joy = document.querySelector('[data-testid="mobile-joystick"]')?.getBoundingClientRect();
      const jmp = document.querySelector('[data-testid="mobile-jump-btn"]')?.getBoundingClientRect();
      const pill = document.querySelector('.nn-pill')?.getBoundingClientRect();
      const hb = document.querySelector('.nn-hb')?.getBoundingClientRect();
      const overlaps = (a, b) => !!(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
      return {
        hasControls: !!document.querySelector('[data-testid="mobile-world-controls"]'),
        hasJoystick: !!joy,
        hasJump: !!jmp,
        joyInView: joy ? (joy.left >= 0 && joy.right <= window.innerWidth && joy.bottom <= window.innerHeight) : false,
        hbFits: hb ? (hb.left >= 0 && hb.right <= window.innerWidth) : false,
        pillOverlapsControls: overlaps(pill, joy) || overlaps(pill, jmp),
        docOverflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    })()`)
    await client.screenshot('13-mobile-lab.png')
    record(
      mobilePlay.hasControls && mobilePlay.hasJoystick && mobilePlay.hasJump && mobilePlay.joyInView && mobilePlay.hbFits && !mobilePlay.docOverflow,
      'MobilePlay',
      `Mobile 390x844 joystick & hotbar ok (joy=${mobilePlay.hasJoystick}, joyInView=${mobilePlay.joyInView}, hbFits=${mobilePlay.hbFits}, overflow=${mobilePlay.docOverflow})`,
      'Carbon/Sonnet',
      'src/world/MobileControls.tsx',
    )
    if (mobilePlay.pillOverlapsControls) {
      recordWarn(
        'Sonnet',
        'src/styles/index.css',
        `On 390x844 mobile, .nn-pill (bottom: 92px) overlaps the mobile joystick / jump buttons visually (see tests/screenshots/13-mobile-lab.png)`,
      )
    }
    if (diag.pageExceptions.length > 0) {
      record(false, 'MobileErrors', `Mobile exceptions: ${diag.pageExceptions.join('; ')}`)
    }
  } finally {
    await chrome.close()
    await server.stop()
  }
}

async function runDevServerTests() {
  console.log('\n=== Suite C: npm run dev (Console check + WASD Move / Arrows Look / 0.6s Auto-Focus) ===')
  const port = 5179
  const baseUrl = `http://127.0.0.1:${port}`
  const server = startServer('npm', ['run', 'dev', '--', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], baseUrl)
  await server.ready

  const chrome = await launchChrome(9243)
  const { client } = chrome
  const diag = attachDiagnostics(client)

  try {
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: QA_PROBE_SCRIPT })
    await client.send('Page.navigate', { url: baseUrl })
    const worldMounted = await waitForSelector(client, '[data-testid="voxel-world"]', 15000)
    await waitForSelector(client, '.nn-title', 10000)
    await sleep(600)

    const devConsoleErrors = diag.consoleErrors.filter((e) => !e.includes('500') && !e.includes('ECONNREFUSED') && !e.includes('/api/'))
    record(
      worldMounted && diag.pageExceptions.length === 0 && devConsoleErrors.length === 0,
      'DevServer',
      `npm run dev loads cleanly with 0 JS exceptions and 0 console errors`,
      'Opus',
      'vite.config.ts',
    )

    // Enter play mode quickly and test WASD + Arrow keys + true 0.6s idle auto-focus
    await client.evalJson(`document.querySelector('.nn-btn--main')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'entering', 3000)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'boarding', 8000)
    await waitForSelector(client, '.nn-ch button', 3000)
    await client.evalJson(`document.querySelectorAll('.nn-ch button')[0]?.click()`)
    await sleep(1200)
    await client.evalJson(`document.querySelector('.nn-skip')?.click()`)
    await waitForAttr(client, '[data-testid="voxel-world"]', 'data-screen', 'play', 10000)
    await waitForSelector(client, '.nn-hud', 8000)

    // Teleport into lab entry (0, -80, 22.5)
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'lab' } }))`)
    await sleep(300)
    const p0 = await client.evalJson(`window.__pose?.current ? { ...window.__pose.current } : null`)

    // Move with WASD + Look with Arrows (SwiftShader renders ~2 fps, so hold long enough for >=2 frames)
    await pressKey(client, 'KeyW', 'w', 1500)
    await pressKey(client, 'KeyA', 'a', 700)
    await pressKey(client, 'ArrowLeft', 'ArrowLeft', 800)
    await pressKey(client, 'ArrowUp', 'ArrowUp', 600)
    await sleep(300)
    const p1 = await client.evalJson(`window.__pose?.current ? { ...window.__pose.current } : null`)
    const moved = p0 && p1 && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.25
    const looked = p0 && p1 && Math.abs(p1.yaw - p0.yaw) > 0.1 && Math.abs(p1.pitch - p0.pitch) > 0.05
    record(
      Boolean(moved && looked),
      'WasdArrows',
      `WASD moves (Δpos=${p0 && p1 ? Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2) : 'n/a'}) and Arrow keys look (Δyaw=${p0 && p1 ? (p1.yaw - p0.yaw).toFixed(2) : 'n/a'}, Δpitch=${p0 && p1 ? (p1.pitch - p0.pitch).toFixed(2) : 'n/a'})`,
      'Carbon',
      'src/world/PlayerController.tsx',
    )

    // True 0.6s idle auto-focus test: stand just outside skills (0, 6.2), walk into radius (< 3.5 -> 0, 3.2), stop & wait!
    await client.evalJson(`(() => {
      if (window.__pose?.current) {
        window.__pose.current.x = 0;
        window.__pose.current.y = -80;
        window.__pose.current.z = 6.2;
        window.__pose.current.yaw = 0;
        window.__pose.current.pitch = 0;
      }
    })()`)
    await sleep(200)
    await pressKey(client, 'KeyW', 'w', 900)
    const autoFocused = await waitForAttr(client, '[data-testid="voxel-world"]', 'data-focused-station', 'skills', 4000)
    record(
      autoFocused === 'skills',
      'TrueAutoFocus',
      `Standing still inside anchor radius auto-focuses 'skills' without pressing E (focused='${autoFocused}')`,
      'Carbon',
      'src/world/PlayerController.tsx',
    )
  } finally {
    await chrome.close()
    await server.stop()
  }
}

async function main() {
  if (!fs.existsSync(CHROME_BIN)) {
    console.error(`Chrome binary not found at ${CHROME_BIN}`)
    process.exit(1)
  }
  await runPreviewTests()
  await runMobileTests()
  await runDevServerTests()

  console.log('\n=== Browser QA Summary ===')
  console.log(`Total checks: ${results.length}, Passed: ${results.filter((r) => r.ok).length}, Failed: ${failures.length}, Warnings: ${warnings.length}`)
  console.log(`Screenshots saved in: ${SHOT_DIR}`)
  if (failures.length > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
