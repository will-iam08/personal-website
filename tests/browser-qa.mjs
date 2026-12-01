#!/usr/bin/env node
/**
 * Real Headless Chrome CDP QA Suite for personal-website (Hydrogen).
 * Tests both `vite preview` (static offline `/api/*`) and `npm run dev`,
 * covering:
 *  - No white screen / runtime errors on initial load
 *  - Under-30s Recruiter Book Mode path (HUD Open 目录, tabs 00–05, media load)
 *  - EN / 中文 bilingual parity across HUD, Book, and 3D world
 *  - Real WASD + E movement/focus + all stations (lectern, resume-chest, sign-wall, contact-desk, trapdoor main<->basement, bays 01-04, tunnel 05)
 *  - WebGL draw-call budget & frame timing
 *  - Offline API fallback (Guestbook starter signs + submit, Contact error + mailto, stats)
 *  - Mobile phone viewport (390x844, touch emulation, joystick, mobile book & close button bounds, prompt text)
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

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

async function waitForHttp(url, timeoutMs = 15000) {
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
  close() {
    try {
      this.ws.close()
    } catch {}
  }
}

async function launchChrome(debugPort, extraArgs = []) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-chrome-'))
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
      } catch {
        /* ignore temp lock cleanup on macOS */
      }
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
  // Force deterministic English initial locale unless toggled explicitly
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

async function waitForSelector(client, sel, timeoutMs = 10000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const found = await client.evalJson(`!!document.querySelector(${JSON.stringify(sel)})`)
    if (found) return true
    await sleep(100)
  }
  return false
}

async function runPreviewTests() {
  console.log('\n=== Suite A: vite preview (Offline /api/*, Desktop 1440x900) ===')
  const port = 4179
  const baseUrl = `http://127.0.0.1:${port}`
  const server = startServer('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], baseUrl)
  await server.ready

  const chrome = await launchChrome(9231)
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
    const worldMounted = await waitForSelector(client, '[data-testid="voxel-world"]', 12000)
    await sleep(800)

    const initial = await client.evalJson(`({
      ready: document.querySelector('.pw-loading')?.getAttribute('data-done'),
      hudVisible: !!document.querySelector('.pw-hud'),
      canvasCount: document.querySelectorAll('canvas').length,
      canvasRect: (() => {
        const c = document.querySelector('canvas');
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { w: r.width, h: r.height };
      })(),
      fallback: !!document.querySelector('[data-testid="voxel-world-fallback"]'),
      rootTextLen: (document.getElementById('root')?.innerText || '').trim().length,
      lang: document.documentElement.lang,
    })`)

    record(
      worldMounted && initial.hudVisible && initial.ready === '1' && (initial.canvasRect?.w > 0 || initial.fallback),
      'Load',
      `Initial render ok (ready=${initial.ready}, canvas=${initial.canvasRect ? `${initial.canvasRect.w}x${initial.canvasRect.h}` : 'fallback'}, lang=${initial.lang})`,
    )
    record(diag.pageExceptions.length === 0, 'Errors', `Zero uncaught JS exceptions on preview load (${diag.pageExceptions.join('; ')})`)
    record(diag.failedAssets.length === 0, 'Assets', `Zero non-API 404/failed asset requests (${diag.failedAssets.join('; ')})`)
    const nonApiConsoleErrs = diag.consoleErrors.filter((e) => !e.includes('404') && !e.includes('/api/'))
    record(nonApiConsoleErrs.length === 0, 'Console', `Zero unexpected console errors (${nonApiConsoleErrs.join('; ')})`)

    // 2. Under-30s Recruiter Book Mode Path
    const t0 = Date.now()
    await client.evalJson(`document.querySelector('.pw-hud button')?.click()`)
    const bookOpened = await waitForSelector(client, '.pw-book', 3000)
    const tabCount = await client.evalJson(`document.querySelectorAll('.pw-tab').length`)
    const tocCount = await client.evalJson(`document.querySelectorAll('.pw-toc-item').length`)

    const chapterCheck = []
    for (let i = 0; i < tabCount; i++) {
      await client.evalJson(`document.querySelectorAll('.pw-tab')[${i}]?.click()`)
      await sleep(180)
      const info = await client.evalJson(`(async () => {
        const h = document.querySelector('.pw-page-right h2')?.textContent || '';
        const imgs = [...document.querySelectorAll('.pw-page-right img')];
        for (const img of imgs) {
          if (!img.complete) {
            await new Promise((res) => { img.onload = res; img.onerror = res; setTimeout(res, 2500); });
          }
        }
        const broken = imgs.filter((img) => img.naturalWidth === 0).map((img) => img.getAttribute('src'));
        return { h, broken, hasConstruction: !!document.querySelector('.pw-construction') };
      })()`)
      chapterCheck.push(info)
    }
    const elapsedBook = Date.now() - t0
    const brokenImgs = chapterCheck.flatMap((c) => c.broken)
    record(
      bookOpened && tabCount === 6 && tocCount === 6 && elapsedBook < 30000 && brokenImgs.length === 0,
      'BookMode',
      `Book Mode 00–05 traversed in ${elapsedBook}ms (<30s), tabs=${tabCount}, toc=${tocCount}, brokenImgs=${brokenImgs.length}, ch05Construction=${chapterCheck[5]?.hasConstruction}`,
      'Sonnet',
      'src/ui/Book.tsx',
    )

    // Verify both MP4 videos (Chapter 01 Motion Track & Chapter 02 Internship Notebook) load and play
    const videoChecks = []
    for (const tabIdx of [1, 2]) {
      await client.evalJson(`document.querySelectorAll('.pw-tab')[${tabIdx}]?.click()`)
      await sleep(150)
      const thumbCount = await client.evalJson(`document.querySelectorAll('.pw-thumb').length`)
      for (let ti = 0; ti < thumbCount; ti++) {
        await client.evalJson(`document.querySelectorAll('.pw-thumb')[${ti}]?.click()`)
        await sleep(100)
        const vInfo = await client.evalJson(`(async () => {
          const v = document.querySelector('.pw-page-right video');
          if (!v) return null;
          if (v.readyState < 2) {
            await new Promise((res) => {
              v.addEventListener('canplay', res, { once: true });
              v.addEventListener('error', res, { once: true });
              setTimeout(res, 5000);
            });
          }
          let playErr = null;
          try { await v.play(); } catch (e) { playErr = String(e); }
          await new Promise((r) => setTimeout(r, 250));
          const pausedAfterPlay = v.paused;
          v.pause();
          return {
            src: v.getAttribute('src'),
            poster: v.getAttribute('poster'),
            readyState: v.readyState,
            videoWidth: v.videoWidth,
            videoHeight: v.videoHeight,
            error: v.error ? v.error.code : null,
            playErr,
            played: !pausedAfterPlay,
          };
        })()`)
        if (vInfo) videoChecks.push(vInfo)
      }
    }
    const expectedVideos = ['/projects/motion-track/motion-track-demo.mp4', '/projects/internship-notebook/demo-tour.mp4']
    const okVideos = videoChecks.filter((v) => v.readyState >= 2 && v.videoWidth > 0 && !v.error && !v.playErr && v.played)
    record(
      expectedVideos.every((src) => okVideos.some((v) => v.src === src)),
      'MediaVideos',
      `Both videos loaded & played (${videoChecks.map((v) => `${v.src}: ready=${v.readyState}, ${v.videoWidth}x${v.videoHeight}, played=${v.played}, err=${v.error ?? v.playErr ?? 'none'}`).join(' | ')})`,
      'Neon',
      'src/content/projects.ts',
    )

    // Verify book.visitBay button closes book and teleports to bay:motion-track in basement
    await client.evalJson(`document.querySelectorAll('.pw-tab')[1]?.click()`)
    await sleep(150)
    await client.evalJson(`(() => {
      const btns = [...document.querySelectorAll('.pw-page-right button')];
      const visitBtn = btns.find((b) => b.textContent && (b.textContent.includes('Visit Basement Bay') || b.textContent.includes('前往地下室展台')));
      visitBtn?.click();
    })()`)
    {
      const deadline = Date.now() + 2500
      while (Date.now() < deadline) {
        const st = await client.evalJson(`({
          floor: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor'),
          focused: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-focused-station'),
        })`)
        if (st.floor === 'basement' && st.focused === 'bay:motion-track') break
        await sleep(100)
      }
    }
    const visitBayResult = await client.evalJson(`({
      bookClosed: !document.querySelector('.pw-book'),
      floor: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor'),
      focused: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-focused-station'),
    })`)
    record(
      visitBayResult.bookClosed && visitBayResult.floor === 'basement' && visitBayResult.focused === 'bay:motion-track',
      'VisitBayButton',
      `Book visitBay button closed book & teleported to bay:motion-track (floor='${visitBayResult.floor}', focused='${visitBayResult.focused}')`,
      'Sonnet/Carbon',
      'src/ui/Book.tsx',
    )
    // Return upstairs & reopen Book Mode for i18n check
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: '00' } }))`)
    await sleep(300)
    await client.evalJson(`document.querySelector('.pw-hud button')?.click()`)
    await sleep(200)

    // 3. EN / 中文 Bilingual Parity
    const enTitle = await client.evalJson(`(document.querySelector('.pw-hud button')?.textContent || '').trim()`)
    await client.evalJson(`document.querySelectorAll('.pw-tab')[1]?.click()`)
    await sleep(120)
    const enCh1 = await client.evalJson(`(document.querySelector('.pw-page-right h2')?.textContent || '').trim()`)
    await client.evalJson(`document.querySelectorAll('.pw-hud button')[1]?.click()`)
    await sleep(150)
    const zhState = await client.evalJson(`({
      lang: document.documentElement.lang,
      hudBook: (document.querySelector('.pw-hud button')?.textContent || '').trim(),
      hudResume: (document.querySelectorAll('.pw-hud button')[2]?.textContent || '').trim(),
      ch1Title: (document.querySelector('.pw-page-right h2')?.textContent || '').trim(),
      tocHeading: (document.querySelector('.pw-page-left h3')?.textContent || '').trim(),
    })`)
    // Toggle back to EN and close book
    await client.evalJson(`document.querySelectorAll('.pw-hud button')[1]?.click()`)
    await sleep(120)
    await client.evalJson(`document.querySelector('.pw-book-close')?.click()`)
    await sleep(150)
    record(
      zhState.lang === 'zh-CN' &&
        zhState.hudBook !== enTitle &&
        zhState.ch1Title !== enCh1 &&
        /[\u4e00-\u9fff]/.test(zhState.hudBook + zhState.hudResume + zhState.ch1Title),
      'i18n',
      `EN/中文 switch verified: '${enTitle}'/'${enCh1}' <-> '${zhState.hudBook}'/'${zhState.ch1Title}' (lang=${zhState.lang})`,
      'Neon/Sonnet',
      'src/content/ui.ts',
    )

    // 4. Real WASD Movement + Focus + E Interaction on Lectern & Performance Sample
    await client.evalJson(`window.__qa.frames = []`)
    // Press KeyW for 900ms to walk forward from z=4.5 toward lectern at z=-0.65
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w' })
    await sleep(950)
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w' })
    await sleep(250)

    const afterWalk = await client.evalJson(`({
      focused: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-focused-station'),
      prompt: (document.querySelector('.pw-prompt')?.textContent || '').trim(),
      frames: window.__qa.frames.slice(),
    })`)
    record(
      afterWalk.focused === 'lectern',
      '3DWalk',
      `WASD walk focused lectern (focused='${afterWalk.focused}', prompt='${afterWalk.prompt}')`,
      'Carbon',
      'src/world/PlayerController.tsx',
    )

    // Press KeyE to open Lectern book
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyE', key: 'e' })
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyE', key: 'e' })
    await sleep(200)
    const eOpenedBook = await client.evalJson(`!!document.querySelector('.pw-book')`)
    record(eOpenedBook, '3DInteract', `KeyE opened Book Mode at lectern`, 'Carbon', 'src/world/PlayerController.tsx')
    await client.evalJson(`document.querySelector('.pw-book-close')?.click()`)
    await sleep(150)

    // Performance metrics (WebGL draw calls + rAF frame times under SwiftShader)
    if (afterWalk.frames.length > 0) {
      const avgDt = afterWalk.frames.reduce((a, b) => a + b.dt, 0) / afterWalk.frames.length
      const avgCalls = afterWalk.frames.reduce((a, b) => a + b.calls, 0) / afterWalk.frames.length
      const maxCalls = Math.max(...afterWalk.frames.map((f) => f.calls))
      const fps = 1000 / avgDt
      console.log(
        `  [INFO] [Perf] SwiftShader headless: ${afterWalk.frames.length} frames, avg dt=${avgDt.toFixed(1)}ms (~${fps.toFixed(1)} fps in software GL), WebGL drawCalls/frame avg=${avgCalls.toFixed(1)}, max=${maxCalls}`,
      )
      if (maxCalls > 250) {
        recordWarn('Carbon', 'src/world/FortressCabin.tsx', `High WebGL draw calls per frame (${maxCalls} max; aim <= 250 for 60fps mobile)`)
      } else {
        record(true, 'Perf', `WebGL draw-call budget healthy (avg=${avgCalls.toFixed(1)}, max=${maxCalls} <= 250 calls/frame)`)
      }
    }

    // 5. All Station Interactions & Trapdoor (via teleport + E)
    const waitForFocus = async (targetId, timeoutMs = 2000) => {
      const start = Date.now()
      while (Date.now() - start < timeoutMs) {
        const cur = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-focused-station')`)
        if (cur === targetId) return cur
        await sleep(80)
      }
      return await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-focused-station')`)
    }

    const stationsToTest = [
      { id: 'resume-chest', expect: () => document.querySelector('.pw-resume-frame')?.getAttribute('src') },
      { id: 'sign-wall', expect: () => document.querySelectorAll('.pw-sign').length },
      { id: 'contact-desk', expect: () => document.querySelector('input[type="email"]') !== null },
    ]
    for (const st of stationsToTest) {
      await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: ${JSON.stringify(st.id)} } }))`)
      const focused = await waitForFocus(st.id)
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyE', key: 'e' })
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyE', key: 'e' })
      await sleep(300)
      const checkVal = await client.evalJson(`(${st.expect.toString()})()`)
      record(Boolean(checkVal) && focused === st.id, 'Stations', `Station '${st.id}' focused='${focused}' & interacted (check=${JSON.stringify(checkVal)})`, 'Carbon/Sonnet', 'src/world/layout.ts')

      // Test offline fallback inside sign-wall and contact-desk modals!
      if (st.id === 'sign-wall' && checkVal) {
        const offlineState = await client.evalJson(`({
          signs: document.querySelectorAll('.pw-sign').length,
          statusKind: document.querySelector('.pw-status-line')?.getAttribute('data-kind'),
          statusText: (document.querySelector('.pw-status-line')?.textContent || '').trim(),
        })`)
        record(
          offlineState.signs >= 2 && offlineState.statusKind === 'warn',
          'OfflineAPI',
          `Guestbook offline fallback shows ${offlineState.signs} starter signs & warn banner ('${offlineState.statusText}')`,
          'Sol/Sonnet',
          'src/api/client.ts',
        )
        // Attempt offline sign submit -> expect graceful error (visitUnconfirmed/signUnconfirmed) without crash
        await client.evalJson(`(() => {
          const setVal = (el, val) => {
            const d = Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value');
            d.set.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          };
          const inp = document.querySelector('.pw-modal input');
          const ta = document.querySelector('.pw-modal textarea');
          if (inp && ta) {
            setVal(inp, 'QA Tester');
            setVal(ta, 'Offline sign test');
            document.querySelector('.pw-modal button[type="submit"]')?.click();
          }
        })()`)
        await sleep(300)
        const postSignOffline = await client.evalJson(`({
          kind: document.querySelector('.pw-status-line')?.getAttribute('data-kind'),
          text: (document.querySelector('.pw-status-line')?.textContent || '').trim(),
        })`)
        record(
          postSignOffline.kind === 'err' && postSignOffline.text.length > 0,
          'OfflineAPI',
          `Guestbook offline POST degrades gracefully without throwing (kind='${postSignOffline.kind}', msg='${postSignOffline.text}')`,
          'Sol/Sonnet',
          'src/api/client.ts',
        )
      }
      if (st.id === 'contact-desk' && checkVal) {
        await client.evalJson(`(() => {
          const setVal = (el, val) => {
            const d = Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value');
            d.set.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          };
          const inputs = document.querySelectorAll('.pw-modal input');
          const ta = document.querySelector('.pw-modal textarea');
          if (inputs.length >= 2 && ta) {
            setVal(inputs[0], 'Recruiter QA');
            setVal(inputs[1], 'qa@example.com');
            setVal(ta, 'Testing offline contact fallback');
            document.querySelector('.pw-modal button[type="submit"]')?.click();
          }
        })()`)
        await sleep(350)
        const contactRes = await client.evalJson(`({
          kind: document.querySelector('.pw-status-line')?.getAttribute('data-kind'),
          hasMailto: !!document.querySelector('.pw-status-line a[href^="mailto:"]'),
        })`)
        record(
          contactRes.kind === 'err' && contactRes.hasMailto,
          'OfflineAPI',
          `Contact offline submit degrades gracefully with mailto fallback`,
          'Sol/Sonnet',
          'src/ui/Modals.tsx',
        )
      }

      await client.evalJson(`document.querySelector('.pw-modal__close')?.click()`)
      await sleep(200)
    }

    // Trapdoor down to basement, inspect bays & tunnel, then trapdoor back up!
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'trapdoor' } }))`)
    await sleep(400)
    const floorBasement = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor')`)
    record(floorBasement === 'basement', 'Trapdoor', `Trapdoor teleport enters basement (floor='${floorBasement}')`, 'Carbon', 'src/world/layout.ts')

    // Test all basement bays 01-04 + tunnel 05
    for (const target of ['bay:motion-track', 'bay:internship-notebook', 'bay:pebble', 'bay:hardware-lab', 'tunnel']) {
      await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: ${JSON.stringify(target)} } }))`)
      const focused = await waitForFocus(target)
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyE', key: 'e' })
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyE', key: 'e' })
      await sleep(300)
      const bookChTitle = await client.evalJson(`(document.querySelector('.pw-page-right h2')?.textContent || '').trim()`)
      record(
        focused === target && bookChTitle.length > 0,
        'BasementBays',
        `Station '${target}' focused='${focused}' & KeyE opened '${bookChTitle}'`,
        'Carbon/Sonnet',
        'src/world/RedstoneBasement.tsx',
      )
      await client.evalJson(`document.querySelector('.pw-book-close')?.click()`)
      await sleep(150)
    }

    // Return upstairs via trapdoor
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'trapdoor' } }))`)
    await sleep(400)
    const floorMain = await client.evalJson(`document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-floor')`)
    record(floorMain === 'main', 'Trapdoor', `Trapdoor teleport returns upstairs (floor='${floorMain}')`, 'Carbon', 'src/world/layout.ts')
  } finally {
    await chrome.close()
    await server.stop()
  }
}

async function runMobileTests() {
  console.log('\n=== Suite B: Mobile Phone Viewport (390x844, Touch Emulation) ===')
  const port = 4180
  const baseUrl = `http://127.0.0.1:${port}`
  const server = startServer('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], baseUrl)
  await server.ready

  const chrome = await launchChrome(9232)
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
    await waitForSelector(client, '[data-testid="voxel-world"]', 12000)
    await waitForSelector(client, '.pw-loading[data-done="1"]', 12000)
    await sleep(400)

    // Dispatch touchstart on voxel-world to activate mobile touch controls
    await client.evalJson(`(() => {
      const el = document.querySelector('[data-testid="voxel-world"]');
      el?.dispatchEvent(new Event('touchstart', { bubbles: true }));
    })()`)
    await sleep(250)

    const mobileState = await client.evalJson(`({
      hasControls: !!document.querySelector('[data-testid="mobile-world-controls"]'),
      hasJoystick: !!document.querySelector('[data-testid="mobile-joystick"]'),
      hasJump: !!document.querySelector('[data-testid="mobile-jump-btn"]'),
      hudOverflow: (() => {
        const hud = document.querySelector('.pw-hud');
        if (!hud) return true;
        const r = hud.getBoundingClientRect();
        return r.left < 0 || r.right > window.innerWidth || hud.scrollWidth > hud.clientWidth + 2;
      })(),
      docOverflow: document.documentElement.scrollWidth > window.innerWidth,
    })`)

    record(
      mobileState.hasControls && mobileState.hasJoystick && mobileState.hasJump,
      'MobileControls',
      `Mobile controls rendered (joystick=${mobileState.hasJoystick}, jump=${mobileState.hasJump})`,
      'Carbon',
      'src/world/MobileControls.tsx',
    )
    record(
      !mobileState.hudOverflow && !mobileState.docOverflow,
      'MobileLayout',
      `No horizontal overflow on 390x844 (hudOverflow=${mobileState.hudOverflow}, docOverflow=${mobileState.docOverflow})`,
      'Sonnet',
      'src/styles/index.css',
    )

    // Focus lectern on mobile and inspect mobile interact button + prompt text!
    await client.evalJson(`window.dispatchEvent(new CustomEvent('pw:world-teleport', { detail: { target: 'lectern' } }))`)
    await sleep(600)
    const focusMobile = await client.evalJson(`({
      focused: document.querySelector('[data-testid="voxel-world"]')?.getAttribute('data-focused-station'),
      interactBtnText: (document.querySelector('[data-testid="mobile-interact-btn"]')?.textContent || '').trim(),
      promptText: (document.querySelector('.pw-prompt')?.textContent || '').trim(),
      exceptions: ${JSON.stringify(diag.pageExceptions)},
    })`)
    record(
      Boolean(focusMobile.interactBtnText) && !focusMobile.interactBtnText.includes('{action}'),
      'MobilePrompt',
      `Mobile interact button text: '${focusMobile.interactBtnText}' (focused='${focusMobile.focused}', must not contain raw '{action}')`,
      'Carbon',
      'src/world/MobileControls.tsx',
    )
    record(
      Boolean(focusMobile.promptText) && !focusMobile.promptText.includes('{action}'),
      'MobilePrompt',
      `CrosshairPrompt touch text: '${focusMobile.promptText}' (must not contain raw '{action}')`,
      'Sonnet',
      'src/ui/Prompt.tsx',
    )

    // Open Book Mode on mobile & check TOC toggle + close button bounds
    await client.evalJson(`document.querySelector('.pw-hud button')?.click()`)
    await sleep(350)
    const mobileBook = await client.evalJson(`(() => {
      const book = document.querySelector('.pw-book');
      const closeBtn = document.querySelector('.pw-book-close');
      const tocToggle = document.querySelector('.pw-toc-toggle');
      const r = closeBtn ? closeBtn.getBoundingClientRect() : null;
      const closeRect = r ? { top: r.top, right: r.right, bottom: r.bottom, left: r.left } : null;
      const tocDisplay = tocToggle ? getComputedStyle(tocToggle).display : null;
      return {
        open: !!book,
        tocDisplay,
        closeClipped: closeRect ? (closeRect.top < 0 || closeRect.right > window.innerWidth) : true,
        closeRect,
        exceptions: ${JSON.stringify(diag.pageExceptions)},
      };
    })()`)
    if (diag.pageExceptions.length > 0) {
      record(false, 'MobileErrors', `Mobile page exceptions: ${diag.pageExceptions.join('; ')}`)
    }
    record(
      mobileBook.open && mobileBook.tocDisplay !== 'none',
      'MobileBook',
      `Mobile Book opens with TOC toggle visible (display=${mobileBook.tocDisplay})`,
      'Sonnet',
      'src/styles/index.css',
    )
    record(
      !mobileBook.closeClipped,
      'MobileBookClose',
      `Mobile .pw-book-close inside 390x844 viewport (top=${mobileBook.closeRect?.top?.toFixed(1)}px, right=${mobileBook.closeRect?.right?.toFixed(1)}px)`,
      'Sonnet',
      'src/styles/index.css',
    )
  } finally {
    await chrome.close()
    await server.stop()
  }
}

async function runDevServerSmokeTest() {
  console.log('\n=== Suite C: npm run dev Smoke Test ===')
  const port = 5179
  const baseUrl = `http://127.0.0.1:${port}`
  const server = startServer('npm', ['run', 'dev', '--', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], baseUrl)
  await server.ready

  const chrome = await launchChrome(9233)
  const { client } = chrome
  const diag = attachDiagnostics(client)

  try {
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: QA_PROBE_SCRIPT })
    await client.send('Page.navigate', { url: baseUrl })
    const worldMounted = await waitForSelector(client, '[data-testid="voxel-world"]', 15000)
    await sleep(900)
    const ready = await client.evalJson(`document.querySelector('.pw-loading')?.getAttribute('data-done')`)
    const devConsoleErrors = diag.consoleErrors.filter((e) => !e.includes('500') && !e.includes('ECONNREFUSED') && !e.includes('/api/'))
    record(
      worldMounted && ready === '1' && diag.pageExceptions.length === 0 && devConsoleErrors.length === 0,
      'DevServer',
      `npm run dev loads cleanly without white screen or JS exceptions (ready=${ready}, exceptions=${diag.pageExceptions.length})`,
      'Opus',
      'vite.config.ts',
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
  await runDevServerSmokeTest()

  console.log('\n=== Browser QA Summary ===')
  console.log(`Total checks: ${results.length}, Passed: ${results.filter((r) => r.ok).length}, Failed: ${failures.length}, Warnings: ${warnings.length}`)
  if (failures.length > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
