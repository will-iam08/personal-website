import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { sfx } from '@/audio'
import { useAppStore } from '@/state'
import { Book } from './Book'
import { CrosshairTooltip, DebugText, Hotbar } from './Hotbar'
import { ContactModal, GuestbookModal, ResumeModal } from './Modals'
import { dirtTile, parchmentTile, planksTile } from './pixel'
import { TitleScreen } from './Title'
import { useS } from './hooks'

/** Entire 2D layer: title screen, hotbar HUD, crosshair/tooltip, book GUI, container-GUI modals, loading. */
export const UIRoot: React.FC = () => {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const muted = useAppStore((st) => st.muted)
  const screen = useAppStore((st) => st.screen)
  const bookOpen = useAppStore((st) => st.bookOpen)
  const modal = useAppStore((st) => st.modal)
  const ready = useAppStore((st) => st.worldReady)

  // original procedural textures, exposed to CSS as complete url(...) values
  const texVars = useMemo(
    () =>
      ({
        '--tex-dirt': `url("${dirtTile()}")`,
        '--tex-planks': `url("${planksTile()}")`,
        '--tex-parchment': `url("${parchmentTile()}")`,
      }) as CSSProperties,
    [],
  )

  // keep <html lang> in sync (drives font fallbacks)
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
      // iOS/Android don't count touch pointerdown as activation: keep listening until pointerup/click/keydown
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

  const playing = screen === 'play'

  return (
    <div className="mc-ui" style={texVars}>
      {/* dirt backdrop under the title until the world is ready (also the no-WebGL fallback) */}
      {!playing && <div className="mc-loading mc-dirt" data-done={ready ? 1 : 0} aria-hidden />}
      {!playing && <TitleScreen />}
      {playing && (
        <>
          <CrosshairTooltip />
          <DebugText />
          <Hotbar />
        </>
      )}
      {bookOpen && <Book />}
      {modal === 'guestbook' && <GuestbookModal />}
      {modal === 'contact' && <ContactModal />}
      {modal === 'resume' && <ResumeModal />}
      {playing && <LoadingCover ready={ready} label={s('loading')} />}
    </div>
  )
}

/** Shown only after "Play" while the world is still generating. */
function LoadingCover({ ready, label }: { ready: boolean; label: string }) {
  const [pct, setPct] = useState(8)
  useEffect(() => {
    if (ready) return
    const id = window.setInterval(() => setPct((p) => Math.min(92, p + Math.max(1, (92 - p) * 0.12))), 200)
    return () => window.clearInterval(id)
  }, [ready])
  return (
    <div className="mc-loading mc-loading--cover mc-dirt" data-done={ready ? 1 : 0} aria-hidden={ready}>
      <div>
        <div className="mc-text" style={{ fontSize: 24 }}>{label}</div>
        <div className="mc-bar"><i style={{ width: `${ready ? 100 : pct}%` }} /></div>
      </div>
    </div>
  )
}
