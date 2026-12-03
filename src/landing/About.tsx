import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import type { Locale, Project } from '@/types/portfolio'
import { profile } from '@/content/profile'
import { projects } from '@/content/projects'
import { hobbies } from '@/content/hobbies'
import { awards } from '@/content/awards'
import { T } from './strings'
import { Backdrop } from './Backdrop'
import { prefersReducedMotion } from './detect'
import { useHoverFx } from './hoverFx'
import { PORTAL_EVENT, PORTAL_HINT_EVENT } from './HeroCanvas'

/**
 * The About page every visitor lands on (phones and desktops). Recruiter-first: who, what he's looking for, how to reach him,
 * then experience, projects, skills and awards. On desktop the "Visit my lab" card starts the 3D transition (onVisitLab).
 * Every fact comes from src/content; only the page chrome strings live in ./strings.
 */

const strip = (s: string) => s.replace(/`/g, '')
const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)
/** First sentence only (the full tennis note mentions the lab's arcade cabinet). */
const firstSentence = (s: string, l: Locale) => (l === 'zh' ? s.split('。')[0] + '。' : s.split(/(?<=\.)\s/)[0])

const electrium = projects.find((p) => p.id === 'hardware-lab')
/** Software and wearable projects; the hardware-lab chapter is split into Experience (Electrium) and a bench card. */
const mainProjects = projects.filter((p) => p.status !== 'under-excavation' && p.id !== 'hardware-lab')
/** Electrium bullets are the first three of the chapter (from the Stealth-Bike-F26 repo); the rest are his own bench projects. */
const ELECTRIUM_BULLETS = 3
const ELECTRIUM_LINKS = 2
const tennis = hobbies.activities?.find((a) => a.id === 'tennis')

/** Reveal-on-scroll: elements with data-reveal get data-in once they enter the viewport. */
function useReveal(root: React.RefObject<HTMLElement | null>, deps: unknown[]) {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** Which section is in view (top-bar nav highlight). */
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

const delay = (i: number) => ({ ['--d' as string]: `${i * 70}ms` }) as CSSProperties

function ProjectCard({ p, l, i }: { p: Project; l: Locale; i: number }) {
  const cover = p.media[p.coverIndex]
  const img = cover?.kind === 'image' ? cover : p.media.find((m) => m.kind === 'image')
  return (
    <article className="ab-card" data-tilt="3" data-reveal style={delay(i % 2)} data-accent={i % 2 ? 'amber' : 'teal'}>
      {img && (
        <div className="ab-card__media">
          <img src={img.src} alt={img.alt[l]} loading="lazy" decoding="async" width={img.width} height={img.height} />
        </div>
      )}
      <div className="ab-card__body">
        <p className="ab-card__no">{p.chapter}</p>
        <h3>{p.title[l]}</h3>
        <p className="ab-meta">
          {p.role[l]} · {p.period[l]}
        </p>
        <p className="ab-lead">{p.tagline[l]}</p>
        <ul className="ab-bullets">
          {p.highlights.slice(0, 3).map((h, k) => (
            <li key={k}>{strip(h[l])}</li>
          ))}
        </ul>
        {p.metrics.length > 0 && (
          <dl className="ab-metrics">
            {p.metrics.slice(0, 3).map((m, k) => (
              <div key={k}>
                <dt>{m.value}</dt>
                <dd>{m.label[l]}</dd>
              </div>
            ))}
          </dl>
        )}
        <ul className="ab-chips" aria-label="stack">
          {p.stack.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        {p.links.length > 0 && (
          <p className="ab-links">
            {p.links.map((k) => (
              <a key={k.href} href={linkHref(k.href)} target="_blank" rel="noreferrer">
                {k.label[l]}
                <span aria-hidden> ↗</span>
              </a>
            ))}
          </p>
        )}
      </div>
    </article>
  )
}

export interface AboutProps {
  locale: Locale
  onLocale: (l: Locale) => void
  /** null on phones: the lab button is replaced by a "needs a computer" line */
  onVisitLab: ((from: { x: number; y: number }) => void) | null
  /** the lab transition has started: the page eases back while the loader covers it */
  leaving?: boolean
}

const SECTIONS = ['about', 'experience', 'projects', 'skills', 'contact'] as const
const WATCHED = ['top', ...SECTIONS]

export function About({ locale, onLocale, onVisitLab, leaving }: AboutProps) {
  // the language switch cross-fades: fade out, swap, fade in
  const [l, setL] = useState(locale)
  const [swap, setSwap] = useState(false)
  const [egg, setEgg] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buf = useRef('')
  const active = useActiveSection(WATCHED) // 'top' (the hero) highlights nothing
  useReveal(rootRef, [])
  useHoverFx(rootRef)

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

  // `l n d` easter egg (hardware keyboard): the only place the Chinese name appears
  useEffect(() => {
    let timer = 0
    const onKey = (e: KeyboardEvent) => {
      if (e.key.length !== 1) return
      buf.current = (buf.current + e.key.toLowerCase()).slice(-3)
      if (buf.current === 'lnd') {
        buf.current = ''
        setEgg(true)
        window.clearTimeout(timer)
        timer = window.setTimeout(() => setEgg(false), 2600)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
    }
  }, [])

  const visit = (e: MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const at = { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    // the hero scene pulls into the button; the transit iris opens from the same point
    window.dispatchEvent(new CustomEvent(PORTAL_EVENT, { detail: at }))
    onVisitLab?.(at)
  }
  // hovering "Enter the lab": the scene leans toward and orbits the whole card
  const hint = (on: boolean) => (e: { currentTarget: HTMLElement }) => {
    const card = e.currentTarget.closest('.ab-lab') ?? e.currentTarget
    const b = card.getBoundingClientRect()
    card.toggleAttribute('data-hot', on)
    window.dispatchEvent(new CustomEvent(PORTAL_HINT_EVENT, { detail: { left: b.left, top: b.top, width: b.width, height: b.height, on } }))
  }
  const email = profile.email
  const nav: Record<(typeof SECTIONS)[number], keyof typeof T> = {
    about: 'navAbout',
    experience: 'navExperience',
    projects: 'navProjects',
    skills: 'navSkills',
    contact: 'navContact',
  }
  const bench = electrium && {
    highlights: electrium.highlights.slice(ELECTRIUM_BULLETS),
    links: electrium.links.slice(ELECTRIUM_LINKS),
  }

  return (
    <div className="ab" ref={rootRef} data-leaving={leaving ? '' : undefined}>
      <Backdrop />
      <a className="ab-skip" href="#about">
        {T.about[l]}
      </a>
      <header className="ab-top">
        <div className="ab-top__in">
          <a className="ab-brand" href="#top" aria-label={profile.name[l]}>
            <span className="ab-brand__mark" aria-hidden>
              WL
            </span>
            <span className="ab-brand__name">{profile.name[l]}</span>
          </a>
          <nav className="ab-nav" aria-label="sections">
            {SECTIONS.map((id) => (
              <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined}>
                {T[nav[id]][l]}
              </a>
            ))}
          </nav>
          <div className="ab-top__acts">
            {onVisitLab && (
              <button type="button" className="ab-pill" onClick={visit} data-testid="visit-lab-nav" data-magnet="0.2">
                <span className="ab-pill__dot" aria-hidden />
                {T.labNav[l]}
              </button>
            )}
            <button
              type="button"
              className="ab-lang"
              onClick={() => onLocale(locale === 'en' ? 'zh' : 'en')}
              aria-label={T.switchLabel[locale]}
              data-testid="m-lang"
            >
              <span data-on={locale === 'en' ? '' : undefined}>EN</span>
              <span data-on={locale === 'zh' ? '' : undefined}>中文</span>
            </button>
          </div>
        </div>
      </header>

      <div className="ab-swap" data-swap={swap ? '' : undefined} lang={l === 'zh' ? 'zh-CN' : 'en'}>
        <section className="ab-hero" id="top">
          <div className="ab-hero__text">
            <p className="ab-kicker ab-in" style={delay(0)}>
              {profile.school[l]}
            </p>
            <h1 className="ab-name ab-in" style={delay(1)} data-testid="hero-name">
              <span className="ab-name__fill">{profile.name[l]}</span>
              <span className="ab-name__ghost" aria-hidden>
                {profile.name[l]}
              </span>
            </h1>
            <p className="ab-headline ab-in" style={delay(2)}>
              {profile.headline[l]}
            </p>
            <p className="ab-meta ab-in" style={delay(3)}>
              {profile.program[l]}
              {profile.location && (
                <>
                  <br />
                  {profile.location[l]}
                </>
              )}
            </p>
            <p className="ab-status ab-in" style={delay(4)}>
              <span className="ab-status__dot" aria-hidden />
              {T.seeking[l]}
            </p>
            <p className="ab-cta ab-in" style={delay(5)}>
              {email && (
                <a className="ab-btn ab-btn--main" href={`mailto:${email}`} data-magnet>
                  {T.emailMe[l]}
                </a>
              )}
              <a className="ab-btn" href={profile.resumePdf} target="_blank" rel="noreferrer" data-magnet>
                {T.resumeShort[l]}
              </a>
              <a className="ab-btn" href={profile.githubUrl} target="_blank" rel="noreferrer" data-magnet>
                GitHub
              </a>
              {profile.linkedinUrl && (
                <a className="ab-btn" href={profile.linkedinUrl} target="_blank" rel="noreferrer" data-magnet>
                  LinkedIn
                </a>
              )}
            </p>
          </div>

          {onVisitLab ? (
            <aside className="ab-lab ab-in" style={delay(4)} aria-labelledby="ab-lab-q" data-tilt="2.5">
              <div className="ab-lab__rim" aria-hidden />
              <div className="ab-lab__scope" aria-hidden>
                <span />
                <span />
                <span />
                <i />
              </div>
              <p className="ab-lab__k">{T.labKicker[l]}</p>
              <h2 id="ab-lab-q">{T.labAsk[l]}</h2>
              <p className="ab-lab__alt" lang={l === 'zh' ? 'en' : 'zh-CN'}>
                {T.labAsk[l === 'zh' ? 'en' : 'zh']}
              </p>
              <p className="ab-lab__body">{T.labBody[l]}</p>
              <button
                type="button"
                className="ab-lab__go"
                onClick={visit}
                onPointerEnter={hint(true)}
                onPointerLeave={hint(false)}
                onFocus={hint(true)}
                onBlur={hint(false)}
                data-testid="visit-lab"
                data-magnet="0.3"
              >
                <span>{T.labGo[l]}</span>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <p className="ab-lab__note">{T.labNote[l]}</p>
            </aside>
          ) : (
            <p className="ab-phone-lab ab-in" style={delay(6)} data-testid="phone-lab-note">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M3 5h18v11H3zM8 20h8M12 16v4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              </svg>
              <span>{T.phoneLab[l]}</span>
            </p>
          )}
          <a className="ab-cue" href="#about" aria-label={T.about[l]}>
            <span aria-hidden />
          </a>
        </section>

        <main>
          <section className="ab-sec" id="about" aria-labelledby="ab-h-about">
            <h2 id="ab-h-about" className="ab-h" data-reveal>
              {T.about[l]}
            </h2>
            <p className="ab-bio" data-reveal>
              {profile.bio[l]}
            </p>
            <dl className="ab-stats">
              {profile.stats.map((s, i) => (
                <div key={i} data-reveal style={delay(i)}>
                  <dt>{s.value}</dt>
                  <dd>{s.label[l]}</dd>
                </div>
              ))}
            </dl>
          </section>

          {electrium && (
            <section className="ab-sec" id="experience" aria-labelledby="ab-h-exp">
              <h2 id="ab-h-exp" className="ab-h" data-reveal>
                {T.experience[l]}
              </h2>
              <article className="ab-exp" data-reveal>
                <div className="ab-exp__rail" aria-hidden />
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

          <section className="ab-sec" id="projects" aria-labelledby="ab-h-proj">
            <h2 id="ab-h-proj" className="ab-h" data-reveal>
              {T.projects[l]}
            </h2>
            <div className="ab-grid">
              {mainProjects.map((p, i) => (
                <ProjectCard key={p.id} p={p} l={l} i={i} />
              ))}
            </div>
            {bench && bench.highlights.length > 0 && (
              <article className="ab-bench" data-reveal>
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

          <section className="ab-sec" id="skills" aria-labelledby="ab-h-skills">
            <h2 id="ab-h-skills" className="ab-h" data-reveal>
              {T.skills[l]}
            </h2>
            <div className="ab-skills">
              {profile.skills.map((g, i) => (
                <div key={g.label.en} className="ab-skill" data-reveal style={delay(i)}>
                  <h3>{g.label[l]}</h3>
                  <ul className="ab-chips">
                    {g.items.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section className="ab-sec" aria-labelledby="ab-h-awards">
            <h2 id="ab-h-awards" className="ab-h" data-reveal>
              {T.awards[l]}
            </h2>
            <ul className="ab-awards">
              {awards.map((a, i) => (
                <li key={i} data-reveal style={delay(i)}>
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

          <section className="ab-sec ab-contact" id="contact" aria-labelledby="ab-h-contact">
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

      {egg && (
        <div className="ab-egg" aria-hidden>
          <span>李南东</span>
        </div>
      )}
    </div>
  )
}
