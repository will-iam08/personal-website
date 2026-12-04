import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouseEvent } from 'react'
import type { Locale } from '@/types/portfolio'
import { profile } from '@/content/profile'
import { projects } from '@/content/projects'
import { awards } from '@/content/awards'
import { T } from '../strings'
import { prefersReducedMotion } from '../detect'
import { THEMES, themeId } from '../theme'
import { B, fill } from './strings'
import { LAYOUTS, NAV, SPEED, netD, pickLayout, type Built, type CompId, type LayoutId, type Net, type Rect } from './layout'
import { icChips, memChips } from './scene/paint'
import type { BoardScene } from './scene/pcbScene'
import type { BoardMsg } from './scene/pcbRenderer'
import { Probe } from './Probe'
import { Plug, mouth, type PlugHandle } from './Plug'
import { sfx } from './sfx'

/**
 * The hero of landing v5, "The Board": William's circuit board on the lab bench. A WebGL pass (./scene) paints and lights
 * the PCB; everything readable or clickable is real DOM placed at the same board coordinates (./layout.ts): the silkscreen
 * name and headline, a serial console, and one component per section (MCU → About, memory → Experience, expansion header →
 * Projects, ICs → Skills, USB-C → Contact, EEPROM → Resume, test points → GitHub / LinkedIn, J4 → the 3D lab).
 *
 * Power-on (once per session, skippable): the board starts dark with a blinking power LED; the PWR switch or ~1.2 s boots
 * it, current runs out of the regulator, chips light in order, the console types its log and the name glows in.
 * The cursor is a probe on desktop (./Probe.tsx); hovering a trace shows its signal; the board tilts a few degrees toward
 * the cursor. Clicking a component pulses its trace, then scrolls to the section. Idle 20 s: a self-test chase.
 * Without WebGL the board is drawn by the SVG layer (copper traces, CSS boot); reduced motion: lit and still.
 */

const SESSION = 'pw.on'
const AUTO_MS = 1200
const AUTO_MS_PHONE = 450
const IDLE_MS = 20000

const pct = (r: Rect, L: Built): CSSProperties => ({ left: `${(r.x / L.W) * 100}%`, top: `${(r.y / L.H) * 100}%`, width: `${(r.w / L.W) * 100}%`, height: `${(r.h / L.H) * 100}%` })
const at = (s: number) => ({ ['--at' as string]: `${s.toFixed(2)}s` }) as CSSProperties

function sessionOn() {
  try {
    return sessionStorage.getItem(SESSION) === '1'
  } catch {
    return false
  }
}
function markOn() {
  try {
    sessionStorage.setItem(SESSION, '1')
  } catch {
    /* storage blocked */
  }
}
const finePointer = () => typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

/** short date labels for the memory chips, from the data (Electrium period start, then the award years) */
function memLabels(l: Locale): string[] {
  const el = projects.find((p) => p.id === 'hardware-lab')
  const first = el?.period.en.split('–')[0].trim().toUpperCase() ?? ''
  const years = awards.map((a) => a.en.match(/\b(20\d\d)\b/)?.[1]).filter(Boolean) as string[]
  const uniq = [...new Set(years)].sort().reverse()
  return [first, ...uniq].slice(0, 3).map((s) => (l === 'zh' ? s.replace(/^([A-Z]{3}) (\d{4})$/, '$2') : s))
}

export interface BoardHeroProps {
  l: Locale
  phone: boolean
  /** null on phones: J4 shows the "needs a computer" line instead */
  onVisitLab: ((from: { x: number; y: number }) => void) | null
  /** "Enter the lab" in the header asks the hero to plug in (when visible) */
  plugRef: React.RefObject<{ plug: () => boolean } | null>
}

export function BoardHero({ l, phone, onVisitLab, plugRef }: BoardHeroProps) {
  const reduced = useMemo(() => prefersReducedMotion(), [])
  const [lid, setLid] = useState<LayoutId>(() => pickLayout(window.innerWidth, window.innerHeight))
  const L = LAYOUTS[lid]
  const netIdx = useMemo(() => Object.fromEntries(L.nets.map((n) => [n.key, n.id])) as Record<string, number>, [L])
  const [power, setPower] = useState<'off' | 'boot' | 'on'>(() => (reduced || sessionOn() ? 'on' : 'off'))
  const bootAt = useRef(0)
  const [net, setNet] = useState<{ n: Net; x: number; y: number; touch: boolean } | null>(null)
  const [probe, setProbe] = useState(false)
  const [selftest, setSelftest] = useState(false)
  const [egg, setEgg] = useState(false)
  const [plugged, setPlugged] = useState(false)
  const [phoneNote, setPhoneNote] = useState(false)
  const [grab, setGrab] = useState(false)
  const hero = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<BoardScene | null>(null)
  const plug = useRef<PlugHandle>(null)
  const inView = useRef(true)
  const send = useCallback((m: BoardMsg) => sceneRef.current?.send(m), [])

  // ---- sizing: the board keeps its layout's aspect and fits the first screen ----
  const [size, setSize] = useState({ bw: 0, bh: 0, top: 0, hh: 0 })
  useLayoutEffect(() => {
    const fit = () => {
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      const id = pickLayout(vw, vh)
      setLid(id)
      const head = vw < 760 ? 58 : 68
      if (id === 'wide') {
        const side = Math.max(20, vw * 0.035)
        // the header sits above the hero (sticky, in flow): the hero is the rest of the first screen
        const bw = Math.min(vw - side * 2, (vh - head - 64) * 2, 1760)
        const bh = bw / 2
        const hh = Math.max(vh - head, bh + 64)
        setSize({ bw, bh, top: Math.max(10, (hh - bh) / 2 - 8), hh })
      } else {
        const bw = Math.min(vw - 20, 560)
        const bh = bw * 2
        setSize({ bw, bh, top: 8, hh: bh + 26 })
      }
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  // a tapped trace (touch) shows its scope for a moment
  useEffect(() => {
    if (!net?.touch) return
    const id = window.setTimeout(() => setNet(null), 2600)
    return () => window.clearTimeout(id)
  }, [net])

  // ---- power-on ----
  const skip = useCallback(() => {
    setPower((p) => {
      if (p === 'on') return p
      send({ t: 'on' })
      markOn()
      return 'on'
    })
  }, [send])
  const boot = useCallback(() => {
    setPower((p) => {
      if (p !== 'off') return p
      bootAt.current = performance.now()
      send({ t: 'boot', ago: 0 })
      sfx('hum')
      return 'boot'
    })
  }, [send])
  useEffect(() => {
    if (power === 'off') {
      const id = window.setTimeout(boot, phone ? AUTO_MS_PHONE : AUTO_MS)
      return () => window.clearTimeout(id)
    }
    if (power === 'boot') {
      const id = window.setTimeout(skip, (L.bootS + 0.45) * 1000)
      return () => window.clearTimeout(id)
    }
  }, [power, boot, skip, phone, L.bootS])
  // any key (except moving focus), the wheel or a scroll skips the boot
  useEffect(() => {
    if (power === 'on') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' && e.key !== 'Shift' && !(e.target instanceof Element && e.target.closest('[data-testid="pwr"]'))) skip()
    }
    const onScroll = () => window.scrollY > 24 && skip()
    window.addEventListener('keydown', onKey)
    window.addEventListener('wheel', skip, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('wheel', skip)
      window.removeEventListener('scroll', onScroll)
    }
  }, [power, skip])

  // ---- the WebGL board (its own chunk, started after the first paint has settled) ----
  useEffect(() => {
    const canvas = canvasRef.current
    const root = hero.current
    if (!canvas || !root || new URLSearchParams(window.location.search).get('scene') === '0') return
    let dead = false
    let scene: BoardScene | null = null
    const start = async () => {
      try {
        const { createBoardScene } = await import('./scene/pcbScene')
        if (dead) return
        const pal = THEMES[themeId()].scene
        scene = await createBoardScene(
          canvas,
          { lite: phone, reduced, w: canvas.clientWidth, h: canvas.clientHeight, dpr: window.devicePixelRatio || 1, layout: pickLayout(document.documentElement.clientWidth, window.innerHeight), pal, on: sessionOn() || reduced },
          () => root.removeAttribute('data-scene'),
        )
      } catch (e) {
        console.warn('[board] scene failed', e)
        scene = null
      }
      if (dead) return scene?.destroy()
      if (!scene) return
      sceneRef.current = scene
      root.setAttribute('data-scene', '')
      window.dispatchEvent(new Event('bd-scene'))
    }
    const go = () => {
      if (dead) return
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => void start(), { timeout: 600 })
      else window.setTimeout(() => void start(), 60)
    }
    let t = 0
    const kick = () => (t = window.setTimeout(go, phone ? 500 : 150))
    if (document.readyState === 'complete') kick()
    else window.addEventListener('load', kick, { once: true })
    return () => {
      dead = true
      window.clearTimeout(t)
      window.removeEventListener('load', kick)
      sceneRef.current = null
      scene?.destroy()
      root.removeAttribute('data-scene')
    }
  }, [phone, reduced])

  // keep the renderer in sync: size, layout, board rect, power state, running only while the hero is on screen
  const sync = useCallback(() => {
    const c = canvasRef.current
    const b = board.current
    if (!c || !b || !sceneRef.current) return
    send({ t: 'resize', w: c.clientWidth, h: c.clientHeight, dpr: window.devicePixelRatio || 1 })
    send({ t: 'layout', id: lid })
    send({ t: 'rect', x: b.offsetLeft - c.offsetLeft, y: b.offsetTop - c.offsetTop, w: b.offsetWidth, h: b.offsetHeight })
  }, [send, lid])
  const powerRef = useRef(power)
  powerRef.current = power
  useEffect(() => {
    const onReady = () => {
      sync()
      const p = powerRef.current
      if (p === 'on') send({ t: 'on' })
      else if (p === 'boot') send({ t: 'boot', ago: (performance.now() - bootAt.current) / 1000 })
      send({ t: 'active', on: inView.current && !document.hidden })
    }
    window.addEventListener('bd-scene', onReady)
    return () => window.removeEventListener('bd-scene', onReady)
  }, [sync, send])
  useLayoutEffect(() => {
    sync()
  }, [sync, size])
  useEffect(() => {
    const el = hero.current
    if (!el) return
    const update = () => send({ t: 'active', on: inView.current && !document.hidden })
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((en) => ((inView.current = en.some((e) => e.isIntersecting)), update())) : null
    io?.observe(el)
    document.addEventListener('visibilitychange', update)
    return () => {
      io?.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [send])

  // ---- tilt toward the cursor, the probe light, the probe cursor ----
  useEffect(() => {
    const el = hero.current
    const st = stage.current
    if (!el || !st || reduced || phone) return
    const fine = finePointer()
    setProbe(fine)
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
    let raf = 0
    const loop = () => {
      tilt.x += (tilt.tx - tilt.x) * 0.09
      tilt.y += (tilt.ty - tilt.y) * 0.09
      st.style.transform = `perspective(1800px) rotateX(${(-tilt.y * 2.2).toFixed(3)}deg) rotateY(${(tilt.x * 3).toFixed(3)}deg)`
      send({ t: 'tilt', x: tilt.x, y: tilt.y })
      raf = Math.abs(tilt.tx - tilt.x) + Math.abs(tilt.ty - tilt.y) > 0.001 ? requestAnimationFrame(loop) : 0
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const r = el.getBoundingClientRect()
      const c = canvasRef.current
      tilt.tx = grabbing.current ? 0 : Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      tilt.ty = grabbing.current ? 0 : Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      if (c) send({ t: 'pointer', x: e.clientX - r.left - c.offsetLeft, y: e.clientY - r.top - c.offsetTop, on: true })
      if (!raf) raf = requestAnimationFrame(loop)
    }
    const onLeave = () => {
      tilt.tx = 0
      tilt.ty = 0
      send({ t: 'pointer', x: -9999, y: -9999, on: false })
      if (!raf) raf = requestAnimationFrame(loop)
    }
    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [send, reduced, phone])
  const grabbing = useRef(false)
  grabbing.current = grab

  // ---- idle self-test ----
  useEffect(() => {
    if (power !== 'on' || reduced) return
    let id = 0
    let on = false
    const arm = () => {
      window.clearTimeout(id)
      if (on) {
        on = false
        setSelftest(false)
        send({ t: 'chase', on: false })
      }
      id = window.setTimeout(() => {
        if (!inView.current || document.hidden) return arm()
        on = true
        setSelftest(true)
        send({ t: 'chase', on: true })
      }, IDLE_MS)
    }
    const evs = ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'] as const
    evs.forEach((e) => window.addEventListener(e, arm, { passive: true }))
    arm()
    return () => {
      window.clearTimeout(id)
      evs.forEach((e) => window.removeEventListener(e, arm))
      send({ t: 'chase', on: false })
    }
  }, [power, reduced, send])

  // ---- `lnd`: a hidden silkscreen signature under the MCU (the only place the Chinese name appears) ----
  useEffect(() => {
    let buf = ''
    let timer = 0
    const onKey = (e: KeyboardEvent) => {
      if (e.key.length !== 1) return
      buf = (buf + e.key.toLowerCase()).slice(-3)
      if (buf !== 'lnd') return
      buf = ''
      setEgg(true)
      send({ t: 'pulse', nets: [netIdx['3v3-mcu']], dir: 1 })
      sfx('click')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setEgg(false), 2600)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
    }
  }, [send, netIdx])

  // ---- navigation by components ----
  const pulse = useCallback(
    (id: CompId) => {
      const nav = NAV[id]
      if (!nav) return
      send({ t: 'pulse', nets: nav.nets.map((k) => netIdx[k]).filter((n) => n >= 0), dir: 1 })
      const el = board.current?.querySelector<HTMLElement>(`[data-comp="${id}"]`)
      if (el && !reduced) {
        el.removeAttribute('data-zap')
        void el.offsetWidth
        el.setAttribute('data-zap', '')
        window.setTimeout(() => el.removeAttribute('data-zap'), 900)
      }
      sfx('click')
    },
    [send, netIdx, reduced],
  )
  const goSection = (id: CompId) => (e: RMouseEvent<HTMLAnchorElement>) => {
    const target = NAV[id]?.target
    if (!target) return
    skip()
    pulse(id)
    const sec = document.getElementById(target)
    if (!sec) return
    e.preventDefault()
    const keyboard = e.detail === 0
    window.setTimeout(
      () => {
        sec.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
        if (window.location.hash !== `#${target}`) window.history.replaceState(null, '', `#${target}`)
        // keyboard users continue from the section they opened
        if (keyboard) {
          if (!sec.hasAttribute('tabindex')) sec.setAttribute('tabindex', '-1')
          sec.focus({ preventScroll: true })
        }
      },
      reduced ? 0 : 420,
    )
  }
  const link = (id: CompId) => () => {
    skip()
    pulse(id)
  }

  // ---- the lab link ----
  const plugged_ = useCallback(() => {
    const b = board.current
    if (!b) return
    const [mx, my] = mouth(L)
    const r = b.getBoundingClientRect()
    const x = r.left + (mx / L.W) * r.width
    const y = r.top + (my / L.H) * r.height
    const c = canvasRef.current
    const hr = hero.current?.getBoundingClientRect()
    if (c && hr) send({ t: 'surge', x: x - hr.left - c.offsetLeft, y: y - hr.top - c.offsetTop })
    setPlugged(true)
    sfx('snap')
    window.setTimeout(() => onVisitLab?.({ x, y }), reduced ? 0 : 750)
  }, [L, send, onVisitLab, reduced])
  const enterLab = () => {
    skip()
    if (reduced) return plugged_()
    plug.current?.insert()
  }
  useEffect(() => {
    plugRef.current = {
      plug: () => {
        if (!inView.current || !onVisitLab) return false
        enterLab()
        return true
      },
    }
  })

  const seek = l === 'zh' ? B.bootSeek.zh : B.bootSeek.en
  const projectCount = projects.filter((p) => p.status !== 'under-excavation' && p.id !== 'hardware-lab').length
  const lines = [
    { t: '0.000', s: B.bootPg[l] },
    { t: '0.012', s: B.bootClk[l] },
    { t: '0.031', s: B.bootBus[l] },
    { t: '0.048', s: fill(B.bootMods[l], { n: projectCount }) },
    { t: '0.060', s: fill(B.bootHello[l], { name: profile.name[l] }) },
    { t: '0.061', s: seek, hot: true },
  ]
  const conAt = L.lightAt.console
  const C = L.comps
  const mem = memChips(C.mem)
  const ics = icChips(C.ics, profile.skills.length)
  const icText = B.icShort[l].split('|')
  const memText = memLabels(l)
  const tip = (id: string) => `bd-tip-${id}`

  return (
    <section
      className="bd-hero"
      id="top"
      ref={hero}
      data-power={power}
      data-layout={lid}
      data-probe={probe ? '' : undefined}
      data-selftest={selftest ? '' : undefined}
      data-plugged={plugged ? '' : undefined}
      data-grab={grab ? '' : undefined}
      style={{ height: size.hh || undefined, ['--bw' as string]: `${size.bw}px`, ['--bh' as string]: `${size.bh}px` } as CSSProperties}
      aria-label={B.boardLabel[l]}
      data-testid="board-hero"
    >
      <div className="bd-stage" ref={stage}>
        <canvas className="bd-canvas" ref={canvasRef} aria-hidden data-testid="hero-scene" />
        <div className="bd-board" ref={board} style={{ left: `calc(50% - ${size.bw / 2}px)`, top: size.top, width: size.bw, height: size.bh }} data-testid="board">
          {/* copper (drawn when there is no WebGL) and the trace hit paths for the probe */}
          <svg className="bd-nets" viewBox={`0 0 ${L.W} ${L.H}`} preserveAspectRatio="none" aria-hidden>
            {L.nets.map((n) => {
              const d = netD(n)
              return (
                <g key={n.key} style={{ ['--d' as string]: `${n.delay.toFixed(2)}s`, ['--dur' as string]: `${(n.length / SPEED).toFixed(2)}s` } as CSSProperties}>
                  <path className="bd-net" d={d} strokeWidth={n.w} />
                  <path className="bd-net__live" d={d} strokeWidth={n.w} pathLength={1} />
                  <path
                    className="bd-net__hit"
                    d={d}
                    data-net={n.key}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'touch') return
                      setNet({ n, x: e.clientX, y: e.clientY, touch: false })
                      send({ t: 'hover', net: n.id })
                      sfx('tick')
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'touch') return
                      setNet(null)
                      send({ t: 'hover', net: -1 })
                    }}
                    onPointerDown={(e) => {
                      if (e.pointerType !== 'touch') return
                      setNet({ n, x: e.clientX, y: e.clientY, touch: true })
                      send({ t: 'pulse', nets: [n.id], dir: 1 })
                    }}
                  />
                </g>
              )
            })}
          </svg>

          {/* ---- silkscreen: name block ---- */}
          <div className="bd-name" style={{ ...pct(C.name, L), ...at(L.lightAt.name) }}>
            <p className="bd-kicker">
              <span className="bd-silk">WL-01 · REV B</span> {profile.school[l]}
            </p>
            <h1 className="bd-h1" data-testid="hero-name">
              {profile.name[l]}
            </h1>
            <p className="bd-headline">{profile.headline[l]}</p>
            <p className="bd-meta">
              {profile.program[l]}
              {profile.location && (
                <>
                  <br />
                  {profile.location[l]}
                </>
              )}
            </p>
            <p className="bd-status">
              <i className="bd-led bd-led--status" aria-hidden />
              {T.seeking[l]}
              {profile.email && (
                <a className="bd-mail" href={`mailto:${profile.email}`}>
                  {T.emailMe[l]}
                </a>
              )}
            </p>
          </div>

          {/* ---- power: switch, LED, regulator ---- */}
          <div className="bd-c bd-pwr" style={{ ...pct(C.pwr, L), ...at(0) }} data-comp="pwr">
            <button
              type="button"
              className="bd-sw"
              aria-pressed={power !== 'off'}
              aria-label={B.pwrOn[l]}
              onClick={() => (power === 'off' ? boot() : power === 'boot' ? skip() : pulse('mcu'))}
              data-testid="pwr"
            >
              <span className="bd-sw__lever" aria-hidden />
            </button>
            <span className="bd-silk bd-pwr__l" aria-hidden>
              SW1 PWR
            </span>
            <i className="bd-led bd-led--pwr" aria-hidden data-testid="pwr-led" />
            <span className="bd-silk bd-pwr__d" aria-hidden>
              D1
            </span>
            <span className="bd-chip bd-reg" aria-hidden>
              <span className="bd-chip__mark">LR33-3V3</span>
            </span>
            <span className="bd-silk bd-pwr__u" aria-hidden>
              U9 · 3V3
            </span>
          </div>

          {/* ---- components (DOM order = Tab order) ---- */}
          <a className="bd-c bd-mcu" href="#about" style={{ ...pct(C.mcu, L), ...at(L.lightAt.mcu) }} data-comp="mcu" onClick={goSection('mcu')} aria-describedby={tip('mcu')} data-testid="comp-mcu">
            <span className="bd-chip bd-chip--qfn" aria-hidden>
              <i className="bd-chip__pin1" />
              <span className="bd-chip__mark">
                WLC-32 R2
                <br />
                2609 · TW
              </span>
            </span>
            {egg && (
              <span className="bd-egg" aria-hidden data-testid="egg">
                李南东
              </span>
            )}
            <span className="bd-lbl">
              <span className="bd-ref">U1</span> {B.cMcu[l]}
            </span>
            <span className="bd-tip" role="tooltip" id={tip('mcu')}>
              {B.tMcu[l]}
            </span>
          </a>

          <a className="bd-c bd-mem" href="#experience" style={{ ...pct(C.mem, L), ...at(L.lightAt.mem) }} data-comp="mem" onClick={goSection('mem')} aria-describedby={tip('mem')} data-testid="comp-mem">
            {mem.map((r, i) => (
              <span key={i} className="bd-chip bd-chip--soic" style={pct({ x: r.x - C.mem.x, y: r.y - C.mem.y, w: r.w, h: r.h }, { ...L, W: C.mem.w, H: C.mem.h })} aria-hidden>
                <i className="bd-chip__pin1" />
                <span className="bd-chip__mark">
                  WLM25 · <b>{memText[i] ?? ''}</b>
                </span>
              </span>
            ))}
            <span className="bd-lbl">
              <span className="bd-ref">U2–4</span> {B.cMem[l]}
            </span>
            <span className="bd-tip" role="tooltip" id={tip('mem')}>
              {B.tMem[l]}
            </span>
          </a>

          <a className="bd-c bd-hdr" href="#projects" style={{ ...pct(C.hdr, L), ...at(L.lightAt.hdr) }} data-comp="hdr" onClick={goSection('hdr')} aria-describedby={tip('hdr')} data-testid="comp-hdr">
            <span className="bd-header" aria-hidden />
            <span className="bd-lbl">
              <span className="bd-ref">J3</span> {B.cHdr[l]}
            </span>
            <span className="bd-tip" role="tooltip" id={tip('hdr')}>
              {B.tHdr[l]}
            </span>
          </a>

          <a className="bd-c bd-ics" href="#skills" style={{ ...pct(C.ics, L), ...at(L.lightAt.ics) }} data-comp="ics" onClick={goSection('ics')} aria-describedby={tip('ics')} data-testid="comp-ics">
            {ics.map((r, i) => (
              <span key={i} className="bd-chip bd-chip--ic" style={{ ...pct({ x: r.x - C.ics.x, y: r.y - C.ics.y, w: r.w, h: r.h }, { ...L, W: C.ics.w, H: C.ics.h }), ['--i' as string]: i } as CSSProperties} aria-hidden>
                <i className="bd-chip__pin1" />
                <span className="bd-chip__mark">{icText[i] ?? ''}</span>
              </span>
            ))}
            <span className="bd-lbl">
              <span className="bd-ref">U5–8</span> {B.cIcs[l]}
            </span>
            <span className="bd-tip" role="tooltip" id={tip('ics')}>
              {B.tIcs[l]}
            </span>
          </a>

          <a className="bd-c bd-usb" href="#contact" style={{ ...pct(C.usb, L), ...at(L.lightAt.usb) }} data-comp="usb" onClick={goSection('usb')} aria-describedby={tip('usb')} data-testid="comp-usb">
            <span className="bd-usbc" aria-hidden>
              <i />
            </span>
            <span className="bd-lbl">
              <span className="bd-ref">J1</span> {B.cUsb[l]}
            </span>
            <span className="bd-tip" role="tooltip" id={tip('usb')}>
              {B.tUsb[l]}
            </span>
          </a>

          <a
            className="bd-c bd-eeprom"
            href={profile.resumePdf}
            target="_blank"
            rel="noreferrer"
            style={{ ...pct(C.eeprom, L), ...at(L.lightAt.eeprom) }}
            data-comp="eeprom"
            onClick={link('eeprom')}
            aria-describedby={tip('eeprom')}
            data-testid="comp-eeprom"
          >
            <span className="bd-chip bd-chip--soic" aria-hidden>
              <i className="bd-chip__pin1" />
              <span className="bd-chip__mark">WL24C · {B.eepromDump[l]}</span>
            </span>
            <span className="bd-lbl">
              <span className="bd-ref">U10</span> {B.cEeprom[l]}
            </span>
            <span className="bd-tip" role="tooltip" id={tip('eeprom')}>
              {B.tEeprom[l]}
            </span>
          </a>

          {(
            [
              ['tp1', profile.githubUrl, 'GitHub', B.tTp1[l]],
              ['tp2', profile.linkedinUrl, 'LinkedIn', B.tTp2[l]],
            ] as const
          ).map(([id, href, name, t]) =>
            href ? (
              <a key={id} className="bd-c bd-tp" href={href} target="_blank" rel="noreferrer" style={{ ...pct(C[id], L), ...at(L.lightAt[id]) }} data-comp={id} onClick={link(id)} aria-describedby={tip(id)} data-testid={`comp-${id}`}>
                <span className="bd-tp__ring" aria-hidden />
                <span className="bd-lbl">
                  <span className="bd-ref">{id.toUpperCase()}</span> {name}
                </span>
                <span className="bd-tip" role="tooltip" id={tip(id)}>
                  {t}
                </span>
              </a>
            ) : null,
          )}

          {/* ---- serial console ---- */}
          <div className="bd-c bd-console" style={{ ...pct(C.console, L), ...at(conAt) }} data-comp="console">
            <p className="bd-console__h" aria-hidden>
              <span>{B.conTitle[l]}</span>
              <i className="bd-led bd-led--rx" />
            </p>
            <ol className="bd-console__log" aria-label={B.conTitle[l]} data-testid="console">
              {lines.map((ln, i) => (
                <li key={i} className={ln.hot ? 'bd-console__hot' : undefined} style={{ ['--i' as string]: i, ['--n' as string]: ln.s.length + 10 } as CSSProperties}>
                  <span className="bd-console__t" aria-hidden>
                    [{ln.t}]
                  </span>{' '}
                  <span>{ln.s}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* ---- J4: the lab link ---- */}
          <div className="bd-c bd-port" style={{ ...pct(C.port, L), ...at(L.lightAt.port) }} data-comp="port">
            <span className="bd-port__shell" aria-hidden>
              <i />
            </span>
            <span className="bd-lbl" aria-hidden>
              <span className="bd-ref">J4</span> {B.cPort[l]}
            </span>
            {!onVisitLab && (
              <button type="button" className="bd-port__tap" onClick={() => (setPhoneNote((v) => !v), pulse('port'))} aria-expanded={phoneNote} aria-controls="bd-phone-note" data-testid="port-tap">
                <span className="bd-vh">{B.tPortPhone[l]}</span>
              </button>
            )}
          </div>
          <div className="bd-lab" data-testid="lab-cta" style={pct(lid === 'wide' ? { x: 1300, y: 790, w: 400, h: 200 } : { x: 70, y: 1820, w: 560, h: 150 }, L)}>
            <p className="bd-lab__q" id="bd-lab-q">
              {T.labAsk[l]}
            </p>
            {onVisitLab ? (
              <>
                <button type="button" className="bd-lab__go" onClick={enterLab} aria-describedby="bd-lab-q" data-testid="visit-lab">
                  <span>{T.labGo[l]}</span>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                    <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <p className="bd-lab__hint" aria-hidden>
                  {B.dragHint[l]}
                </p>
              </>
            ) : (
              <p className="bd-lab__note" id="bd-phone-note" data-testid="phone-lab-note" data-open={phoneNote ? '' : undefined}>
                {B.phoneLab[l]}
              </p>
            )}
          </div>
          {onVisitLab && <Plug L={L} enabled={!reduced} onPlugged={plugged_} onGrab={setGrab} handle={plug} />}
        </div>
      </div>
      <Probe net={net} enabled={probe} reduced={reduced} l={l} />
      <a className="bd-cue" href="#about" aria-label={T.about[l]}>
        <span aria-hidden />
      </a>
    </section>
  )
}
