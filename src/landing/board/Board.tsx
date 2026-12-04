import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Locale } from '@/types/portfolio'
import { profile } from '@/content/profile'
import { projects } from '@/content/projects'
import { hobbies } from '@/content/hobbies'
import { awards } from '@/content/awards'
import { T } from '../strings'
import { prefersReducedMotion } from '../detect'
import { Model3D } from '../Model3D'
import { Outline } from '../Showcase'
import type { AboutProps } from '../About'
import { B } from './strings'
import { BoardHero } from './BoardHero'
import { Cartridges } from './Cartridges'
import { IcSockets } from './IcSockets'
import { onSound, setSound, soundOn } from './sfx'
import './board.css'

/**
 * Landing v5, "The Board": the About page as William's circuit board (./BoardHero.tsx), then the same recruiter-first
 * sections as v4, dressed as parts of the board: About (U1, the MCU), Experience (dated memory chips), Projects
 * (cartridges and the expansion slot, ./Cartridges.tsx), Skills (ICs in sockets with an OLED demo, ./IcSockets.tsx),
 * Awards, Contact (J1). The normal top navigation stays for accessibility. v4 is kept behind `?v=4`.
 * Every fact comes from src/content; only chrome strings live in ../strings and ./strings.
 */

const strip = (s: string) => s.replace(/`/g, '')
const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)
const firstSentence = (s: string, l: Locale) => (l === 'zh' ? s.split('。')[0] + '。' : s.split(/(?<=\.)\s/)[0])
const electrium = projects.find((p) => p.id === 'hardware-lab')
const mainProjects = projects.filter((p) => p.status !== 'under-excavation' && p.id !== 'hardware-lab')
const ELECTRIUM_BULLETS = 3
const ELECTRIUM_LINKS = 2
const tennis = hobbies.activities?.find((a) => a.id === 'tennis')
const delay = (i: number) => ({ ['--d' as string]: `${i * 70}ms` }) as CSSProperties
const isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches

function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const items = [...el.querySelectorAll<HTMLElement>('[data-reveal]:not([data-in])')]
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      items.forEach((i) => i.setAttribute('data-in', ''))
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          e.target.setAttribute('data-in', '')
          io.unobserve(e.target)
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    )
    items.forEach((i) => io.observe(i))
    return () => io.disconnect()
  }, [root])
}

function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (vis[0]) setActive(vis[0].target.id)
      },
      { rootMargin: '-35% 0px -55% 0px' },
    )
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    })
    return () => io.disconnect()
  }, [ids])
  return active
}

const SECTIONS = ['about', 'experience', 'projects', 'skills', 'contact'] as const
const WATCHED = ['top', ...SECTIONS]
const NAVK: Record<(typeof SECTIONS)[number], keyof typeof T> = { about: 'navAbout', experience: 'navExperience', projects: 'navProjects', skills: 'navSkills', contact: 'navContact' }

export default function Board({ locale, onLocale, onVisitLab, leaving }: AboutProps) {
  const [l, setL] = useState(locale)
  const [swap, setSwap] = useState(false)
  const [snd, setSnd] = useState(soundOn())
  const rootRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<HTMLElement>(null)
  const plugRef = useRef<{ plug: () => boolean } | null>(null)
  const phone = useRef(isPhone() || !onVisitLab).current
  const active = useActiveSection(WATCHED)
  useReveal(rootRef)
  useEffect(() => onSound(setSnd), [])

  useEffect(() => {
    if (locale === l) return
    if (prefersReducedMotion()) return setL(locale)
    setSwap(true)
    const id = window.setTimeout(() => {
      setL(locale)
      setSwap(false)
    }, 170)
    return () => window.clearTimeout(id)
  }, [locale, l])

  useEffect(() => {
    let on: boolean | null = null
    const sync = () => {
      const next = window.scrollY > 4
      if (next !== on) topRef.current?.toggleAttribute('data-scrolled', (on = next))
    }
    sync()
    window.addEventListener('scroll', sync, { passive: true })
    return () => window.removeEventListener('scroll', sync)
  }, [])

  const navVisit = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (plugRef.current?.plug()) return
    const b = e.currentTarget.getBoundingClientRect()
    onVisitLab?.({ x: b.left + b.width / 2, y: b.top + b.height / 2 })
  }
  const email = profile.email
  const bench = electrium && { highlights: electrium.highlights.slice(ELECTRIUM_BULLETS), links: electrium.links.slice(ELECTRIUM_LINKS) }

  return (
    <div className="ab bd" ref={rootRef} data-leaving={leaving ? '' : undefined} data-v="5">
      <a className="ab-skip" href="#about">
        {T.about[l]}
      </a>
      <header className="ab-top" ref={topRef}>
        <div className="ab-top__in">
          <a className="ab-brand" href="#top">
            <span className="ab-brand__mark" aria-hidden>
              WL
            </span>
            <span className="ab-brand__name">{profile.name[l]}</span>
          </a>
          <nav className="ab-nav" aria-label="sections">
            {SECTIONS.map((id) => (
              <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined}>
                {T[NAVK[id]][l]}
              </a>
            ))}
          </nav>
          <div className="ab-top__acts">
            {onVisitLab && (
              <button type="button" className="ab-pill" onClick={navVisit} data-testid="visit-lab-nav">
                <span className="ab-pill__dot" aria-hidden />
                {T.labNav[l]}
              </button>
            )}
            <button type="button" className="bd-snd" aria-pressed={snd} onClick={() => setSound(!snd)} aria-label={snd ? B.soundOff[l] : B.soundOn[l]} data-testid="sound">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                <path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                {snd ? <path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /> : <path d="M16 10l4 4M20 10l-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
              </svg>
            </button>
            <button type="button" className="ab-lang" onClick={() => onLocale(locale === 'en' ? 'zh' : 'en')} aria-label={`EN 中文 · ${T.switchLabel[locale]}`} data-testid="m-lang">
              <span data-on={locale === 'en' ? '' : undefined}>EN</span>
              <span data-on={locale === 'zh' ? '' : undefined}>中文</span>
            </button>
          </div>
        </div>
      </header>

      <div className="ab-swap" data-swap={swap ? '' : undefined} lang={l === 'zh' ? 'zh-CN' : 'en'}>
        <BoardHero l={l} phone={phone} onVisitLab={onVisitLab} plugRef={plugRef} />

        <main className="bd-main">
          <section className="ab-sec bd-sec" id="about" aria-labelledby="ab-h-about">
            <p className="bd-k" data-reveal>
              <span className="bd-silk">{B.kAbout[l]}</span>
            </p>
            <h2 id="ab-h-about" className="ab-h" data-reveal>
              {T.about[l]}
            </h2>
            <p className="ab-bio" data-reveal>
              {profile.bio[l]}
            </p>
            <dl className="ab-stats bd-regs">
              {profile.stats.map((s, i) => (
                <div key={i} data-reveal style={delay(i)}>
                  <dt>{s.value}</dt>
                  <dd>{s.label[l]}</dd>
                </div>
              ))}
            </dl>
          </section>

          {electrium && (
            <section className="ab-sec bd-sec" id="experience" aria-labelledby="ab-h-exp">
              <p className="bd-k" data-reveal>
                <span className="bd-silk">{B.kExp[l]}</span>
              </p>
              <h2 id="ab-h-exp" className="ab-h" data-reveal>
                {T.experience[l]}
              </h2>
              <article className="ab-exp bd-memcard" id="p-hardware-lab" data-reveal>
                <p className="bd-memcard__chip" aria-hidden>
                  <i className="bd-chip__pin1" />
                  <span>U2 · WLM25</span>
                  <b>{electrium.period[l]}</b>
                </p>
                <div className="ab-exp__rail" aria-hidden />
                {electrium.outline && (
                  <div className="ab-art ab-art--exp">
                    <Model3D id={electrium.outline} l={l} label={`${T.model[l]} · ${electrium.shortTitle[l]}`} exLabel={T.explode[l]} />
                  </div>
                )}
                <header>
                  <h3>{electrium.role[l]}</h3>
                  <p className="ab-meta">{electrium.period[l]}</p>
                </header>
                <p className="ab-lead">{electrium.tagline[l]}</p>
                <ul className="ab-bullets">
                  {electrium.highlights.slice(0, ELECTRIUM_BULLETS).map((h, i) => (
                    <li key={i}>{strip(h[l])}</li>
                  ))}
                </ul>
                <p className="ab-links">
                  {electrium.links.slice(0, ELECTRIUM_LINKS).map((k) => (
                    <a key={k.href} href={linkHref(k.href)} target="_blank" rel="noreferrer">
                      {k.label[l]}
                      <span aria-hidden> ↗</span>
                    </a>
                  ))}
                </p>
              </article>
            </section>
          )}

          <section className="ab-sec bd-sec" id="projects" aria-labelledby="ab-h-proj">
            <p className="bd-k" data-reveal>
              <span className="bd-silk">{B.kProj[l]}</span>
            </p>
            <h2 id="ab-h-proj" className="ab-h" data-reveal>
              {T.projects[l]}
            </h2>
            <Cartridges items={mainProjects} l={l} />
            {bench && bench.highlights.length > 0 && (
              <article className="ab-bench" data-reveal>
                <div className="ab-art" aria-hidden>
                  <Outline id="circuit" />
                </div>
                <h3>{T.bench[l]}</h3>
                <ul className="ab-bullets">
                  {bench.highlights.map((h, i) => (
                    <li key={i}>{strip(h[l])}</li>
                  ))}
                </ul>
                <p className="ab-links">
                  {bench.links.map((k) => (
                    <a key={k.href} href={linkHref(k.href)} target="_blank" rel="noreferrer">
                      {k.label[l]}
                      <span aria-hidden> ↗</span>
                    </a>
                  ))}
                </p>
              </article>
            )}
          </section>

          <section className="ab-sec bd-sec" id="skills" aria-labelledby="ab-h-skills">
            <p className="bd-k" data-reveal>
              <span className="bd-silk">{B.kSkills[l]}</span>
            </p>
            <h2 id="ab-h-skills" className="ab-h" data-reveal>
              {T.skills[l]}
            </h2>
            <IcSockets groups={profile.skills} l={l} projects={projects} githubUrl={profile.githubUrl} />
          </section>

          <section className="ab-sec bd-sec" aria-labelledby="ab-h-awards">
            <p className="bd-k" data-reveal>
              <span className="bd-silk">{B.kAwards[l]}</span>
            </p>
            <h2 id="ab-h-awards" className="ab-h" data-reveal>
              {T.awards[l]}
            </h2>
            <ul className="ab-awards bd-awards">
              {awards.map((a, i) => (
                <li key={i} data-reveal style={delay(i)}>
                  {/Raider/.test(a.en) && (
                    <span className="ab-art ab-art--award" aria-hidden>
                      <Outline id="robot" />
                    </span>
                  )}
                  <span className="bd-awards__date" aria-hidden>
                    {a.en.match(/\b(20\d\d)\b/)?.[1] ?? ''}
                  </span>
                  {a[l]}
                </li>
              ))}
            </ul>
            {tennis && (
              <div className="ab-outside" data-reveal>
                <h3>{T.outside[l]}</h3>
                <p>
                  <b>{tennis.label[l]}</b> · {firstSentence(tennis.note[l], l)}
                </p>
              </div>
            )}
          </section>

          <section className="ab-sec ab-contact bd-sec" id="contact" aria-labelledby="ab-h-contact">
            <p className="bd-k" data-reveal>
              <span className="bd-silk">{B.kContact[l]}</span>
            </p>
            <h2 id="ab-h-contact" className="ab-h" data-reveal>
              {T.contact[l]}
            </h2>
            <p className="ab-contact__lead" data-reveal>
              {T.contactLead[l]}
            </p>
            <ul className="ab-contact__list" data-reveal>
              {email && (
                <li>
                  <span>{T.email[l]}</span>
                  <a href={`mailto:${email}`}>{email}</a>
                </li>
              )}
              <li>
                <span>GitHub</span>
                <a href={profile.githubUrl} target="_blank" rel="noreferrer">
                  github.com/{profile.githubUser}
                </a>
              </li>
              {profile.linkedinUrl && (
                <li>
                  <span>LinkedIn</span>
                  <a href={profile.linkedinUrl} target="_blank" rel="noreferrer">
                    {profile.linkedinUrl.replace(/^https?:\/\/(www\.)?/, '')}
                  </a>
                </li>
              )}
              <li>
                <span>{T.resume[l]}</span>
                <a href={profile.resumePdf} target="_blank" rel="noreferrer">
                  PDF ↗
                </a>
              </li>
            </ul>
          </section>
        </main>

        <footer className="ab-foot">
          <p>{T.footer[l]}</p>
        </footer>
      </div>
    </div>
  )
}
