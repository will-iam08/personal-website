import { useAppStore } from '@/state'
import { play, useS } from './hooks'

export function Hud() {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const toggleLocale = useAppStore((st) => st.toggleLocale)
  const bookOpen = useAppStore((st) => st.bookOpen)
  const openBook = useAppStore((st) => st.openBook)
  const closeBook = useAppStore((st) => st.closeBook)
  const openModal = useAppStore((st) => st.openModal)
  const viewMode = useAppStore((st) => st.viewMode)
  const toggleViewMode = useAppStore((st) => st.toggleViewMode)
  const muted = useAppStore((st) => st.muted)
  const toggleMuted = useAppStore((st) => st.toggleMuted)
  const stats = useAppStore((st) => st.stats)

  return (
    <>
      <nav className="pw-hud pw-bevel" aria-label="HUD">
        <button
          className="pw-btn pw-btn--primary"
          aria-pressed={bookOpen}
          onClick={() => {
            if (bookOpen) {
              play('book-close')
              closeBook()
            } else {
              play('book-open')
              openBook()
            }
          }}
        >
          <span className="pw-btn__icon" aria-hidden>📖</span>
          <span className="pw-btn__label--hide-xs">{bookOpen ? s('hud.closeBook') : s('hud.openBook')}</span>
        </button>

        <button
          className="pw-btn"
          aria-label={s('hud.language')}
          title={s('hud.language')}
          onClick={() => {
            play('click')
            toggleLocale()
          }}
        >
          <span className="pw-hud__lang">
            <span data-on={locale === 'en' ? 1 : 0}>EN</span>/<span data-on={locale === 'zh' ? 1 : 0}>中文</span>
          </span>
        </button>

        <button
          className="pw-btn"
          onClick={() => {
            play('click')
            openModal('resume')
          }}
        >
          <span className="pw-btn__icon" aria-hidden>📄</span>
          <span className="pw-btn__label--hide-sm">{s('hud.resume')}</span>
        </button>

        <button
          className="pw-btn"
          aria-pressed={viewMode === 'third'}
          onClick={() => {
            play('click')
            toggleViewMode()
          }}
        >
          <span className="pw-btn__icon" aria-hidden>{viewMode === 'first' ? '👁' : '🧍'}</span>
          <span className="pw-btn__label--hide-sm">{viewMode === 'first' ? s('hud.view.first') : s('hud.view.third')}</span>
        </button>

        <button
          className="pw-btn"
          aria-pressed={muted}
          aria-label={muted ? s('hud.unmute') : s('hud.mute')}
          title={muted ? s('hud.unmute') : s('hud.mute')}
          onClick={() => {
            toggleMuted()
            if (muted) play('click') // unmuting: confirm with a click
          }}
        >
          <span className="pw-btn__icon" aria-hidden>{muted ? '🔇' : '🔊'}</span>
          <span className="pw-btn__label--hide-sm">{muted ? s('hud.unmute') : s('hud.mute')}</span>
        </button>
      </nav>

      {stats && (
        <div className="pw-statbar" aria-live="off">
          <span>👣 {s('stats.visitors')}: {stats.visitors.toLocaleString()}</span>
          <span>⭐ {s('stats.stars')}: {stats.totalStars.toLocaleString()}</span>
        </div>
      )}
    </>
  )
}
