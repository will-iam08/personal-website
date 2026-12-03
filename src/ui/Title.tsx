import { useEffect, useRef } from 'react'
import { QualityButton } from './QualityButton'
import { content } from '@/content'
import { useAppStore } from '@/state'
import { play, useS, useX } from './hooks'
import { X } from './strings'
import { exitToAbout } from '@/landing/detect'

/** Neon-noir title: glitch logo with mouse parallax, chamfered menu. Animates out on 'entering', in on 'leaving'→'title'. */
export function TitleScreen({ phase }: { phase: 'idle' | 'out' | 'in' }) {
  const s = useS()
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const setScreen = useAppStore((st) => st.setScreen)
  const openBook = useAppStore((st) => st.openBook)
  const openModal = useAppStore((st) => st.openModal)
  const toggleLocale = useAppStore((st) => st.toggleLocale)
  const setChapter = useAppStore((st) => st.setChapter)
  const logoRef = useRef<HTMLHeadingElement>(null)

  // glitch pulse every ~4 s (skipped under reduced motion)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => {
      const el = logoRef.current
      if (!el) return
      el.classList.remove('g')
      void el.offsetWidth
      el.classList.add('g')
    }, 4200)
    return () => window.clearInterval(id)
  }, [])

  // mouse parallax on the logo
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const onMove = (e: PointerEvent) => {
      const el = logoRef.current
      if (!el) return
      el.style.setProperty('--px', `${(e.clientX / innerWidth - 0.5) * -14}px`)
      el.style.setProperty('--py', `${(e.clientY / innerHeight - 0.5) * -8}px`)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  const name = content.profile.name.en
  const mail = content.profile.email.replace(/^mailto:/, '')
  const [lead, rest] = splitAt(s('title.subtitle'))

  return (
    <div className="nn-title" data-phase={phase === 'idle' ? undefined : phase}>
      <button type="button" className="nn-chip nn-about-back" onClick={() => { play('click'); exitToAbout() }} data-testid="exit-lab">{x('aboutPage')}</button>
      <p className="nn-status-line">{x('station')}</p>
      <h1 ref={logoRef} className="nn-logo">{name.toUpperCase()}</h1>
      <p className="nn-sub">{lead}{rest !== null && <><b>@</b>{rest}</>}</p>
      <nav className="nn-menu" aria-label="Menu">
        <button className="nn-btn nn-btn--main" onClick={() => { play('click'); setScreen('entering') }}>
          {x('callShuttle')}<small>{locale === 'zh' ? X.callShuttle.en : X.callShuttle.zh}</small>
        </button>
        <button className="nn-btn" onClick={() => { play('book-open'); setChapter('00'); openBook('00') }}>
          {s('title.book')}<small>{x('fast')}</small>
        </button>
        <div className="nn-row">
          <button className="nn-btn" onClick={() => { play('click'); openModal('resume') }}>{s('hud.resume')}</button>
          <button className="nn-btn" onClick={() => { play('click'); toggleLocale() }}>{s('hud.language')}</button>
          <QualityButton className="nn-btn" />
        </div>
      </nav>
      <div className="nn-corner nn-corner--l">v5 · <a href={content.profile.githubUrl} target="_blank" rel="noopener noreferrer">github.com/{content.profile.githubUser}</a></div>
      <div className="nn-corner nn-corner--r"><a href={`mailto:${mail}`}>{mail}</a></div>
    </div>
  )
}

/** Split "a @ b" around the first " @ " so the @ can be tinted magenta; returns [whole, null] if absent. */
function splitAt(text: string): [string, string | null] {
  const i = text.indexOf(' @ ')
  if (i < 0) return [text, null]
  return [text.slice(0, i + 1), text.slice(i + 2)]
}
