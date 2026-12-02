/**
 * App shell. OWNED BY OPUS. Wires World (Carbon) + UIRoot (Sonnet) + api/sfx (Sol) + content (Neon)
 * through the shared store in src/state.
 */
import { Component, lazy, Suspense, useCallback, useEffect, useRef, type ReactNode } from 'react'
import type { Caption, Floor, NpcDef, SfxName, StationId } from '@/types/portfolio'
import { selectPaused, useAppStore } from '@/state'
import { content } from '@/content'
import { api } from '@/api/client'
import { sfx } from '@/audio'
import { UIRoot, handleStationInteract } from '@/ui'
import './styles/index.css'

/** Authored flight length in seconds (design/cinematics/*.json), read from the world chunk so the JSON stays out of the main bundle. */
const flightSeconds = (name: 'flight_in' | 'flight_out') =>
  import('@/world/opening/cinematics').then((m) => m.loadCinematic(name).duration).catch(() => 30)

// The 3D world (three.js) loads in its own chunk so the HUD and Book Mode are usable immediately.
const World = lazy(() => import('@/world').then((m) => ({ default: m.World })))

/** Keeps the title screen, HUD and book usable if the 3D world throws (e.g. a WebGL or texture error). */
class WorldBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: unknown) {
    console.error('[World] crashed; UI continues without 3D', err)
    useAppStore.getState().setWorldReady(true)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default function App() {
  const locale = useAppStore((s) => s.locale)
  const signs = useAppStore((s) => s.signs)
  const paused = useAppStore(selectPaused)
  const screen = useAppStore((s) => s.screen)
  const skipNonce = useAppStore((s) => s.skipNonce)
  const cinematic = screen !== 'play'
  const setFocusedStation = useAppStore((s) => s.setFocusedStation)
  const setFloor = useAppStore((s) => s.setFloor)
  const setWorldReady = useAppStore((s) => s.setWorldReady)

  // Initial data: signs for the Sign Wall, visitor count + GitHub stats for the HUD. Never throws.
  useEffect(() => {
    const st = useAppStore.getState()
    document.documentElement.lang = st.locale === 'zh' ? 'zh-CN' : 'en'
    let cancelled = false
    ;(async () => {
      const [signsRes, statsRes] = await Promise.all([api.getSigns(), api.getStats()])
      if (cancelled) return
      if (signsRes.ok) st.setSigns(signsRes.data)
      if (statsRes.ok) st.setStats(statsRes.data)
      st.setApiOffline(signsRes.offline || statsRes.offline)
      const visit = await api.recordVisit()
      if (cancelled || !visit.ok) return
      const cur = useAppStore.getState().stats
      if (cur) useAppStore.getState().setStats({ ...cur, visitors: visit.data.visitors })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Footsteps from the world → audio engine.
  useEffect(() => {
    const onSfx = (e: Event) => {
      const d = (e as CustomEvent<string>).detail
      if (typeof d !== 'string') return
      if (d.startsWith('scene:')) {
        const sc = d.slice(6)
        sfx.setScene?.(sc === 'off' ? null : (sc as 'station' | 'flight' | 'lab'))
      } else sfx.play(d as SfxName)
    }
    window.addEventListener('pw:sfx', onSfx)
    return () => window.removeEventListener('pw:sfx', onSfx)
  }, [])

  const onFloorChange = useCallback(
    (floor: Floor) => {
      setFloor(floor)
      sfx.setAmbience(floor)
    },
    [setFloor],
  )
  const onFocusStation = useCallback((id: StationId | null) => setFocusedStation(id), [setFocusedStation])
  const onNearStation = useCallback((id: StationId | null) => useAppStore.getState().setNearStation(id), [])
  const onNearNpc = useCallback((npc: NpcDef | null) => useAppStore.getState().setNpcLine(npc), [])
  const onCaption = useCallback((c: Caption | null) => useAppStore.getState().setCaption(c), [])
  const onReady = useCallback(() => setWorldReady(true), [setWorldReady])
  const onTransitionEnd = useCallback((to: 'play' | 'title') => {
    const cur = useAppStore.getState().screen
    const ok =
      (to === 'play' && (cur === 'entering' || cur === 'boarding')) ||
      (to === 'title' && (cur === 'leaving' || cur === 'boarding'))
    if (ok) useAppStore.getState().setScreen(to)
  }, [])
  const onBoardingAsk = useCallback(() => {
    if (useAppStore.getState().screen === 'entering') useAppStore.getState().setScreen('boarding')
  }, [])
  const boardingChoice = useAppStore((s) => s.boardingChoice)

  // Safety net: if the world never reports the end of a fly-in/out (no WebGL, older world build), finish it anyway.
  // v4: 'entering' ends in the boarding question (never skip past it); after a choice, finish toward play/title.
  // The timeouts must outlast the real cinematics (boarding walk ~2.6 s + flight_in; flight_out), or they cut the walk-off short,
  // so they follow the authored durations (design/cinematics/*.json) plus a margin.
  useEffect(() => {
    let id = 0
    let live = true
    const after = (seconds: Promise<number>, extra: number, fn: () => void) =>
      void seconds.then((s) => {
        if (live) id = window.setTimeout(fn, (s + extra) * 1000)
      })
    if (screen === 'entering') id = window.setTimeout(onBoardingAsk, 20000)
    else if (screen === 'leaving') after(flightSeconds('flight_out'), 15, () => onTransitionEnd('title'))
    else if (screen === 'boarding' && boardingChoice)
      after(flightSeconds('flight_in'), 2.6 + 15, () => onTransitionEnd(boardingChoice === 'yes' ? 'play' : 'title'))
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [screen, boardingChoice, onTransitionEnd, onBoardingAsk])
  const lastSkip = useRef(skipNonce)
  useEffect(() => {
    if (skipNonce === lastSkip.current) return
    lastSkip.current = skipNonce
    // Only the fly-out is finished from here; the world fast-forwards 'entering' to the question and handles skips after a choice.
    if (useAppStore.getState().screen !== 'leaving') return
    const id = window.setTimeout(() => onTransitionEnd('title'), 400)
    return () => window.clearTimeout(id)
  }, [skipNonce, onTransitionEnd])

  return (
    <>
      <WorldBoundary>
      <Suspense fallback={null}>
        <World
          content={content}
          locale={locale}
          paused={paused}
          signs={signs}
          onFocusStation={onFocusStation}
          onNearStation={onNearStation}
          onNearNpc={onNearNpc}
          onCaption={onCaption}
          onInteract={handleStationInteract}
          onFloorChange={onFloorChange}
          onReady={onReady}
          cinematic={cinematic}
          screen={screen}
          skipNonce={skipNonce}
          onTransitionEnd={onTransitionEnd}
          onBoardingAsk={onBoardingAsk}
          boardingChoice={boardingChoice}
        />
      </Suspense>
      </WorldBoundary>
      <UIRoot />
    </>
  )
}
