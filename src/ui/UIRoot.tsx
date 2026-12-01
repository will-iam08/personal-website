import { useEffect } from 'react'
import { sfx } from '@/audio'
import { useAppStore } from '@/state'
import { Book } from './Book'
import { Hud } from './Hud'
import { ContactModal, GuestbookModal, ResumeModal } from './Modals'
import { CrosshairPrompt } from './Prompt'
import { useS } from './hooks'

/** Entire 2D layer: HUD, crosshair/prompt, Lectern book, modals, loading screen. */
export const UIRoot: React.FC = () => {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const muted = useAppStore((st) => st.muted)
  const bookOpen = useAppStore((st) => st.bookOpen)
  const modal = useAppStore((st) => st.modal)
  const ready = useAppStore((st) => st.worldReady)

  // keep <html lang> in sync (drives CJK font fallbacks)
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

  return (
    <div className={`pw-ui${locale === 'zh' ? ' pw-zh' : ''}`}>
      <CrosshairPrompt />
      <Hud />
      {bookOpen && <Book />}
      {modal === 'guestbook' && <GuestbookModal />}
      {modal === 'contact' && <ContactModal />}
      {modal === 'resume' && <ResumeModal />}
      <div className="pw-loading" data-done={ready ? 1 : 0} aria-hidden={ready}>
        <div>
          <div className="pw-pixel" style={{ fontSize: 12 }}>{s('loading')}</div>
          <div className="pw-loading__bar"><i /></div>
        </div>
      </div>
    </div>
  )
}
