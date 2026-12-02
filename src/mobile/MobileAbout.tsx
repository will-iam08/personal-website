import { useEffect, useRef, useState } from 'react'
import type { LocalizedText, Locale, Project } from '@/types/portfolio'
import { profile } from '@/content/profile'
import { projects } from '@/content/projects'
import { hobbies } from '@/content/hobbies'
import { awards } from '@/content/awards'
import './mobile.css'

/**
 * Phones get this single About page instead of the 3D lab (no three.js, no models).
 * Every fact comes from src/content (profile, projects, hobbies, awards); only the page chrome strings live here.
 */

const LOCALE_KEY = 'pw.locale' // same key as the desktop store, so the language choice carries over

const T = {
  about: { en: 'About', zh: '关于我' },
  projects: { en: 'Projects', zh: '项目' },
  experience: { en: 'Experience', zh: '经历' },
  awards: { en: 'Awards', zh: '奖项' },
  skills: { en: 'Skills', zh: '技能' },
  outside: { en: 'Outside the lab', zh: '课外' },
  contact: { en: 'Contact', zh: '联系方式' },
  email: { en: 'Email', zh: '邮箱' },
  resume: { en: 'Resume (PDF)', zh: '简历（PDF）' },
  role: { en: 'Role', zh: '角色' },
  desktop: {
    en: 'For the full 3D experience, open this site on a computer.',
    zh: '完整 3D 体验请用电脑打开。',
  },
  switchTo: { en: '中文', zh: 'EN' },
  switchLabel: { en: 'Switch to Chinese', zh: '切换到英文' },
} satisfies Record<string, LocalizedText>

function readLocale(): Locale {
  try {
    const v = localStorage.getItem(LOCALE_KEY)
    if (v === 'en' || v === 'zh') return v
  } catch {
    /* storage blocked */
  }
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/** First sentence only (the full notes mention lab-only things such as the arcade cabinet). */
const firstSentence = (s: string, l: Locale) => (l === 'zh' ? s.split('。')[0] + '。' : s.split(/(?<=\.)\s/)[0])

const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)

function ProjectCard({ p, l }: { p: Project; l: Locale }) {
  return (
    <article className="m-card" style={{ ['--acc' as string]: p.tabColor }}>
      <header className="m-card__head">
        <span className="m-card__no">{p.chapter}</span>
        <div>
          <h3>{p.title[l]}</h3>
          <p className="m-meta">
            {p.role[l]} · {p.period[l]}
          </p>
        </div>
      </header>
      <p className="m-lead">{p.tagline[l]}</p>
      <ul className="m-list">
        {p.highlights.slice(0, 3).map((h, i) => (
          <li key={i}>{h[l].replace(/`/g, '')}</li>
        ))}
      </ul>
      {p.metrics.length > 0 && (
        <dl className="m-metrics">
          {p.metrics.slice(0, 4).map((m, i) => (
            <div key={i}>
              <dt>{m.value}</dt>
              <dd>{m.label[l]}</dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="m-chips" aria-label="stack">
        {p.stack.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      {p.links.length > 0 && (
        <p className="m-links">
          {p.links.map((k) => (
            <a key={k.href} href={linkHref(k.href)} target="_blank" rel="noreferrer">
              {k.label[l]} ↗
            </a>
          ))}
        </p>
      )}
    </article>
  )
}

export default function MobileAbout() {
  const [l, setL] = useState<Locale>(readLocale)
  const [egg, setEgg] = useState(false)
  const buf = useRef('')

  useEffect(() => {
    document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en'
    try {
      localStorage.setItem(LOCALE_KEY, l)
    } catch {
      /* storage blocked */
    }
  }, [l])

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

  const shown = projects.filter((p) => p.status !== 'under-excavation')
  const electrium = projects.find((p) => p.id === 'hardware-lab')
  const tennis = hobbies.activities?.find((a) => a.id === 'tennis')
  const email = profile.email

  return (
    <div className="m-page" data-locale={l}>
      <nav className="m-top" aria-label="site">
        <span className="m-top__name">{profile.name[l]}</span>
        <button type="button" className="m-lang" onClick={() => setL(l === 'en' ? 'zh' : 'en')} aria-label={T.switchLabel[l]} data-testid="m-lang">
          {T.switchTo[l]}
        </button>
      </nav>

      <header className="m-hero">
        <p className="m-kicker">{profile.school[l]}</p>
        <h1>{profile.name[l]}</h1>
        <p className="m-headline">{profile.headline[l]}</p>
        <p className="m-meta">{profile.program[l]}</p>
        {profile.location && <p className="m-meta">{profile.location[l]}</p>}
        <p className="m-cta">
          {email && (
            <a className="m-btn m-btn--main" href={`mailto:${email}`}>
              {T.email[l]}
            </a>
          )}
          <a className="m-btn" href={profile.resumePdf} target="_blank" rel="noreferrer">
            {T.resume[l]}
          </a>
          <a className="m-btn" href={profile.githubUrl} target="_blank" rel="noreferrer">
            GitHub
          </a>
          {profile.linkedinUrl && (
            <a className="m-btn" href={profile.linkedinUrl} target="_blank" rel="noreferrer">
              LinkedIn
            </a>
          )}
        </p>
      </header>

      <main>
        <section className="m-sec" aria-labelledby="m-about">
          <h2 id="m-about">{T.about[l]}</h2>
          <p>{profile.bio[l]}</p>
          <dl className="m-metrics m-metrics--wide">
            {profile.stats.map((s, i) => (
              <div key={i}>
                <dt>{s.value}</dt>
                <dd>{s.label[l]}</dd>
              </div>
            ))}
          </dl>
        </section>

        {electrium && (
          <section className="m-sec" aria-labelledby="m-exp">
            <h2 id="m-exp">{T.experience[l]}</h2>
            <div className="m-exp">
              <h3>{electrium.role[l]}</h3>
              <p className="m-meta">{electrium.period[l]}</p>
              <p className="m-lead">{electrium.tagline[l]}</p>
            </div>
          </section>
        )}

        <section className="m-sec" aria-labelledby="m-proj">
          <h2 id="m-proj">{T.projects[l]}</h2>
          {shown.map((p) => (
            <ProjectCard key={p.id} p={p} l={l} />
          ))}
        </section>

        <section className="m-sec" aria-labelledby="m-skills">
          <h2 id="m-skills">{T.skills[l]}</h2>
          {profile.skills.map((g) => (
            <div key={g.label.en} className="m-skill">
              <h3>{g.label[l]}</h3>
              <ul className="m-chips">
                {g.items.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="m-sec" aria-labelledby="m-awards">
          <h2 id="m-awards">{T.awards[l]}</h2>
          <ul className="m-list">
            {awards.map((a, i) => (
              <li key={i}>{a[l]}</li>
            ))}
          </ul>
          {tennis && (
            <>
              <h3 className="m-sub">{T.outside[l]}</h3>
              <ul className="m-list">
                <li>
                  {tennis.label[l]}: {firstSentence(tennis.note[l], l)}
                </li>
              </ul>
            </>
          )}
        </section>

        <section className="m-sec" aria-labelledby="m-contact">
          <h2 id="m-contact">{T.contact[l]}</h2>
          <ul className="m-contact">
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

      <footer className="m-foot">
        <p>{T.desktop[l]}</p>
      </footer>

      {egg && (
        <div className="m-egg" aria-hidden>
          <span>李南东</span>
        </div>
      )}
    </div>
  )
}
