import { useEffect, useRef, useState } from 'react'
import { sfx } from '@/audio'
import { requestWorldTeleport, useAppStore } from '@/state'
import type { StationId } from '@/types/portfolio'
import { Boot } from './Boot'
import { Boarding } from './Boarding'
import { Book } from './Book'
import { Caption, Letterbox } from './Caption'
import { Egg } from './Egg'
import { Hud } from './Hud'
import { InfoPanel } from './Info'
import { ContactModal, GuestbookModal, MovieModal, ResumeModal } from './Modals'
import { TitleScreen as Title } from './Title'
import { takePendingTeleport } from './pending'
import { useX } from './hooks'

const SKIP_HOLD_MS = 600

/** Entire 2D layer: neon title, transitions (skip/boot), HUD, data-shard book, modals, loading, easter egg. */
export const UIRoot: React.FC = () => {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const muted = useAppStore((st) => st.muted)
  const screen = useAppStore((st) => st.screen)
  const bookOpen = useAppStore((st) => st.bookOpen)
  const modal = useAppStore((st) => st.modal)
  const ready = useAppStore((st) => st.worldReady)
  const skipTransition = useAppStore((st) => st.skipTransition)
  const isTouch = useAppStore((st) => st.isTouch)

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  }, [locale])

  useEffect(() => {
    try {
      sfx.setMuted(muted)
    } catch {
      /* audio optional */
    }
  }, [muted])

  // unlock WebAudio on the first trusted gesture (touch needs pointerup/click on iOS/Android)
  useEffect(() => {
    let done = false
    const events = ['pointerdown', 'pointerup', 'click', 'keydown'] as const
    const cleanup = () => events.forEach((n) => window.removeEventListener(n, onGesture, true))
    function onGesture(e: Event) {
      if (done || !e.isTrusted) return
      if (e.type === 'pointerup') {
        const pt = (e as PointerEvent).pointerType
        if (pt !== 'touch' && pt !== 'pen') return
      }
      const touchDown = e.type === 'pointerdown' && (e as PointerEvent).pointerType !== 'mouse'
      if (!touchDown) done = true
      try {
        sfx.unlock()
      } catch {
        /* ignore */
      }
      if (done) cleanup()
    }
    events.forEach((n) => window.addEventListener(n, onGesture, true))
    return cleanup
  }, [])

  // Skip a transition: HOLD Space for 0.6 s (a ring fills on the SKIP button), or click SKIP. A tap does nothing, so a
  // stray key press (or the Esc that releases the mouse) can never cut a flight short. Esc is never bound here.
  const [skipHold, setSkipHold] = useState(false)
  const holdTimer = useRef<number | null>(null)
  useEffect(() => {
    const cancel = () => {
      if (holdTimer.current !== null) window.clearTimeout(holdTimer.current)
      holdTimer.current = null
      setSkipHold(false)
    }
    const canSkip = () => {
      const st = useAppStore.getState()
      return st.screen === 'entering' || st.screen === 'leaving' || (st.screen === 'boarding' && st.boardingChoice !== null)
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (!canSkip()) return
      e.preventDefault() // no page scroll, no click on a focused button
      if (e.repeat || holdTimer.current !== null) return
      setSkipHold(true)
      holdTimer.current = window.setTimeout(() => {
        holdTimer.current = null
        setSkipHold(false)
        if (canSkip()) useAppStore.getState().skipTransition()
      }, SKIP_HOLD_MS)
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      if (canSkip()) e.preventDefault()
      cancel()
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', cancel)
    return () => {
      cancel()
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', cancel)
    }
  }, [])

  // title visibility + "came from" memory
  const prev = useRef(screen)
  const [outShown, setOutShown] = useState(false)
  const [bootDone, setBootDone] = useState(true)
  useEffect(() => {
    const from = prev.current
    prev.current = screen
    if (screen === 'entering' && from === 'title') {
      setOutShown(true)
      const id = window.setTimeout(() => setOutShown(false), 650)
      return () => window.clearTimeout(id)
    }
    if (screen === 'entering' || screen === 'boarding') setBootDone(false) // boot text runs once the flight lands
    return undefined
  }, [screen])

  // run the boot text only when play follows a fly-in
  const [bootActive, setBootActive] = useState(false)
  const lastScreen = useRef(screen)
  useEffect(() => {
    if (screen === 'play' && (lastScreen.current === 'entering' || lastScreen.current === 'boarding') && !bootDone) setBootActive(true)
    else if (screen === 'play') setBootDone(true)
    lastScreen.current = screen
  }, [screen, bootDone])

  // teleport requested before the fly-in (e.g. "visit bay" from Recruiter Mode)
  useEffect(() => {
    if (screen !== 'play' || !bootDone) return
    const target = takePendingTeleport()
    if (!target) return
    const id = window.setTimeout(() => requestWorldTeleport(target as StationId), 300)
    return () => window.clearTimeout(id)
  }, [screen, bootDone])

  const showTitle = screen === 'title' || (screen === 'entering' && outShown)
  const titlePhase = screen === 'entering' ? 'out' : prev.current === 'leaving' ? 'in' : 'idle'
  const choice = useAppStore((st) => st.boardingChoice)
  // SKIP is available during flights, but not while the researcher's question waits for an answer
  const inTransition = screen === 'entering' || screen === 'leaving' || (screen === 'boarding' && choice !== null)
  const showHud = (screen === 'play' && bootDone) || screen === 'leaving'

  return (
    <div className={`nn-ui${isTouch ? ' nn-touch' : ''}`} data-lb={inTransition ? 1 : 0} data-screen={screen}>
      <div className="nn-fx" aria-hidden />
      <Letterbox on={inTransition} />
      {screen === 'title' && !ready && <div className="nn-loading" aria-hidden />}
      {showTitle && <Title phase={titlePhase} />}
      {inTransition && (
        <button className="nn-skip" onClick={skipTransition} data-testid="skip-btn" data-hold={skipHold ? 1 : 0} style={{ ['--hold-ms' as string]: `${SKIP_HOLD_MS}ms` }}>
          <svg className="nn-skip__ring" viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="8" pathLength="1" /></svg>
          {x('skip')}<small>{x('skipHold')}</small>
        </button>
      )}
      {bootActive && screen === 'play' && !bootDone && <Boot onDone={() => { setBootDone(true); setBootActive(false) }} />}
      {screen === 'boarding' && <Boarding />}
      {showHud && <Hud leaving={screen === 'leaving'} />}
      {screen === 'play' && <InfoPanel />}
      {bookOpen && <Book />}
      {modal === 'guestbook' && <GuestbookModal />}
      {modal === 'contact' && <ContactModal />}
      {modal === 'resume' && <ResumeModal />}
      {modal === 'movie' && <MovieModal />}
      {screen !== 'title' && <LoadingCover ready={ready} label={x('bootLoading')} />}
      <Caption />
      <Egg />
    </div>
  )
}

/** Covers the screen only while the world is still booting after the player left the title. */
function LoadingCover({ ready, label }: { ready: boolean; label: string }) {
  const [pct, setPct] = useState(8)
  useEffect(() => {
    if (ready) return
    const id = window.setInterval(() => setPct((p) => Math.min(92, p + Math.max(1, (92 - p) * 0.12))), 200)
    return () => window.clearInterval(id)
  }, [ready])
  if (ready) return null
  return (
    <div className="nn-loading nn-loading--cover" aria-live="polite">
      <div style={{ textAlign: 'center' }}>
        <div style={{ color: 'var(--cy)', fontSize: 22 }}>{label}</div>
        <div className="nn-bar2"><i style={{ width: `${pct}%` }} /></div>
      </div>
    </div>
  )
}
