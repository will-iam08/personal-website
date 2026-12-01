import { useMemo } from 'react'
import { content } from '@/content'
import { t, useAppStore } from '@/state'
import { play, useS } from './hooks'
import { TextureCredit } from './Credit'
import { logoImage } from './pixel'

/** Landing screen: stone-block logo, yellow splash, classic gray GUI buttons. Also the <30 s recruiter path. */
export function TitleScreen() {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const setScreen = useAppStore((st) => st.setScreen)
  const openBook = useAppStore((st) => st.openBook)
  const openModal = useAppStore((st) => st.openModal)
  const toggleLocale = useAppStore((st) => st.toggleLocale)
  const setChapter = useAppStore((st) => st.setChapter)
  const logo = useMemo(() => logoImage('WILLIAM LI', 8), [])

  // one random splash per visit; stable across locale toggles
  const splashIdx = useMemo(() => {
    const n = content.splashes?.length ?? 0
    return n ? Math.floor(Math.random() * n) : -1
  }, [])
  const splash = splashIdx >= 0 ? t(content.splashes![splashIdx], locale) : ''

  return (
    <div className="mc-title">
      <h1 style={{ margin: 0 }} aria-label="William Li">
        <div className="mc-title__logo">
          <img className="mc-px" src={logo.url} width={logo.width} height={logo.height} alt="" />
          {splash && <div className="mc-splash" aria-hidden>{splash}</div>}
        </div>
      </h1>
      <p className="mc-text mc-title__sub" style={{ marginTop: 0, marginBottom: 26 }}>{s('title.subtitle')}</p>

      <nav className="mc-menu" aria-label="Menu">
        <button
          className="mc-btn"
          onClick={() => {
            play('click')
            setScreen('play')
          }}
        >
          {s('title.play')}
        </button>
        <button
          className="mc-btn"
          onClick={() => {
            play('book-open')
            setChapter('00')
            openBook('00')
          }}
        >
          📖 {s('title.book')}
        </button>
        <div className="mc-menu__gap" />
        <div className="mc-menu__row">
          <button className="mc-btn" onClick={() => { play('click'); openModal('resume') }}>{s('hud.resume')}</button>
          <button className="mc-btn" onClick={() => { play('click'); toggleLocale() }}>{s('hud.language')}</button>
        </div>
      </nav>

      <div className="mc-corner mc-corner--l mc-text">
        <div className="mc-credit"><TextureCredit /></div>
        v2.0 · <a href={content.profile.githubUrl} target="_blank" rel="noopener noreferrer">github.com/{content.profile.githubUser}</a>
      </div>
      <div className="mc-corner mc-corner--r mc-text"><a href={`mailto:${content.profile.email.replace(/^mailto:/, '')}`}>{content.profile.email.replace(/^mailto:/, '')}</a></div>
    </div>
  )
}
