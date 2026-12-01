import { useEffect, useMemo, useRef, useState } from 'react'
import { content } from '@/content'
import { requestWorldTeleport, t, useAppStore } from '@/state'
import type { ExternalLink, MediaAsset, Metric, Project } from '@/types/portfolio'
import { OVERVIEW_COLOR, play, useS } from './hooks'

interface Entry {
  id: string
  color: string
  num: string
  project?: Project
}

function useEntries(): Entry[] {
  return useMemo(
    () => [
      { id: '00', color: OVERVIEW_COLOR, num: '00' },
      ...content.projects.map((p) => ({ id: p.chapter, color: p.tabColor, num: p.chapter, project: p })),
    ],
    [],
  )
}

export function Book() {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const chapter = useAppStore((st) => st.chapter)
  const setChapter = useAppStore((st) => st.setChapter)
  const closeBook = useAppStore((st) => st.closeBook)
  const entries = useEntries()
  const tr = (x: Parameters<typeof t>[0]) => t(x, locale)

  const [showToc, setShowToc] = useState(false) // mobile single-page switch
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null)
  const prevIdx = useRef(0)
  const pageRef = useRef<HTMLDivElement>(null)

  const idx = Math.max(0, entries.findIndex((e) => e.id === chapter))
  const entry = entries[idx]

  const go = (i: number) => {
    const n = Math.min(entries.length - 1, Math.max(0, i))
    if (n === idx) return
    play('page-turn')
    setTurn(n > idx ? 'next' : 'prev')
    setChapter(entries[n].id)
    setShowToc(false)
  }

  useEffect(() => {
    pageRef.current?.scrollTo({ top: 0 })
    prevIdx.current = idx
  }, [idx])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        play('book-close')
        closeBook()
      } else if (e.key === 'ArrowRight') go(idx + 1)
      else if (e.key === 'ArrowLeft') go(idx - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const { profile } = content

  return (
    <div className="pw-scrim" onMouseDown={(e) => e.target === e.currentTarget && closeBook()}>
      <div className="pw-book-wrap" role="dialog" aria-modal="true" aria-label={s('book.contents')}>
        <button className="pw-btn pw-btn--primary pw-book-close" onClick={() => { play('book-close'); closeBook() }} aria-label={s('hud.closeBook')}>
          ✕<span className="pw-btn__label--hide-sm">{s('hud.closeBook')}</span>
        </button>

        <div className="pw-book" data-toc={showToc ? 1 : 0}>
          {/* ── Left page: identity + 目录 ── */}
          <section className="pw-page pw-page-left" aria-label={s('book.contents')}>
            <h2 className="pw-h-pixel" style={{ fontSize: 16 }}>{tr(profile.name)}</h2>
            <p className="pw-muted" style={{ marginTop: 6, fontWeight: 600 }}>
              {tr(profile.program)} · {tr(profile.school)}
            </p>
            <p style={{ marginTop: 6 }}>{tr(profile.headline)}</p>
            <div className="pw-rule" />
            <h3 className="pw-h-pixel" style={{ fontSize: 12, marginBottom: 10 }}>📖 {s('book.contents')}</h3>
            <nav>
              {entries.map((e, i) => (
                <button
                  key={e.id}
                  className="pw-toc-item"
                  aria-current={i === idx}
                  onClick={() => go(i)}
                >
                  <span className="pw-toc-num">{e.num}</span>
                  <span className="pw-toc-swatch" style={{ background: e.color }} />
                  <span className="pw-toc-title">
                    {e.project ? tr(e.project.title) : tr(profile.name)}
                    {e.project && <span className="pw-toc-tag" style={{ display: 'block', fontWeight: 400 }}>{tr(e.project.tagline)}</span>}
                  </span>
                </button>
              ))}
            </nav>
            <div className="pw-rule" />
            <LinkRow links={quickLinks()} />
          </section>

          {/* ── Right page: chapter ── */}
          <section
            key={entry.id}
            ref={pageRef}
            className="pw-page pw-page-right"
            data-turn={turn ?? undefined}
            aria-live="polite"
            onAnimationEnd={() => setTurn(null)}
          >
            {entry.project ? <ProjectPage p={entry.project} /> : <Overview />}
            <div className="pw-pager">
              <button className="pw-btn" disabled={idx === 0} onClick={() => go(idx - 1)}>◀ {s('book.prev')}</button>
              <button className="pw-btn pw-toc-toggle" onClick={() => { play('page-turn'); setShowToc(true) }}>📖 {s('book.contents')}</button>
              <span className="pw-pageno">{idx + 1} / {entries.length}</span>
              <button className="pw-btn" disabled={idx === entries.length - 1} onClick={() => go(idx + 1)}>{s('book.next')} ▶</button>
            </div>
          </section>
        </div>

        {/* Colored right-edge chapter tabs */}
        <div className="pw-tabs" role="tablist" aria-orientation="vertical">
          {entries.map((e, i) => (
            <button
              key={e.id}
              role="tab"
              aria-selected={i === idx}
              className="pw-tab"
              style={{ ['--tab' as string]: e.color }}
              onClick={() => go(i)}
            >
              {e.num}
              <span className="pw-tab__label">{e.project ? tr(e.project.shortTitle) : tr(profile.name)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )

  function quickLinks(): ExternalLink[] {
    const l = (kind: ExternalLink['kind'], label: string, href: string): ExternalLink => ({ kind, label: { en: label, zh: label }, href })
    return [
      l('github', 'GitHub', profile.githubUrl),
      l('linkedin', 'LinkedIn', profile.linkedinUrl),
      l('email', 'Email', profile.email.startsWith('mailto:') ? profile.email : `mailto:${profile.email}`),
      l('resume', 'Resume', profile.resumePdf),
    ].filter((x) => x.href)
  }
}

function LinkRow({ links }: { links: ExternalLink[] }) {
  const locale = useAppStore((st) => st.locale)
  if (!links.length) return null
  return (
    <div>
      {links.map((l, i) => (
        <a
          key={l.href + i}
          className={`pw-link${l.kind === 'live' || l.kind === 'resume' ? ' pw-link--primary' : ''}`}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => play('click')}
        >
          {linkIcon(l.kind)} {t(l.label, locale)}
        </a>
      ))}
    </div>
  )
}

function linkIcon(k: ExternalLink['kind']) {
  return { github: '🐙', live: '🌐', store: '🛒', demo: '▶', report: '📑', linkedin: '💼', email: '✉', resume: '📄', other: '🔗' }[k]
}

function MetricGrid({ metrics }: { metrics: Metric[] }) {
  const locale = useAppStore((st) => st.locale)
  if (!metrics.length) return null
  return (
    <div className="pw-metrics">
      {metrics.map((m, i) => (
        <div className="pw-metric" key={i}>
          <b>{m.value}</b>
          <span>{t(m.label, locale)}</span>
        </div>
      ))}
    </div>
  )
}

function Overview() {
  const locale = useAppStore((st) => st.locale)
  const { profile } = content
  const tr = (x: Parameters<typeof t>[0]) => t(x, locale)
  return (
    <>
      <h2 className="pw-h-pixel" style={{ fontSize: 14 }}>00 · {tr({ en: 'Overview & Character Stats', zh: '个人概览与技能栈' })}</h2>
      <div className="pw-rule" />
      <p>{tr(profile.bio)}</p>
      <MetricGrid metrics={profile.stats} />
      {profile.skills.map((g, i) => (
        <div className="pw-skill-row" key={i}>
          <b>{tr(g.label)}</b>
          {g.items.map((it) => <span className="pw-badge" key={it}>{it}</span>)}
        </div>
      ))}
      <LinkRow
        links={([
          { kind: 'github', label: { en: 'GitHub', zh: 'GitHub' }, href: profile.githubUrl },
          { kind: 'linkedin', label: { en: 'LinkedIn', zh: 'LinkedIn' }, href: profile.linkedinUrl },
          { kind: 'email', label: { en: 'Email', zh: '邮箱' }, href: profile.email.startsWith('mailto:') ? profile.email : `mailto:${profile.email}` },
          { kind: 'resume', label: { en: 'Resume PDF', zh: '简历 PDF' }, href: profile.resumePdf },
        ] as ExternalLink[]).filter((l) => l.href)}
      />
    </>
  )
}

function ProjectPage({ p }: { p: Project }) {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const closeBook = useAppStore((st) => st.closeBook)
  const tr = (x: Parameters<typeof t>[0]) => t(x, locale)
  const [mi, setMi] = useState(Math.min(p.coverIndex || 0, Math.max(0, p.media.length - 1)))
  const media = p.media[mi]

  if (p.status === 'under-excavation') {
    return (
      <>
        <h2 className="pw-h-pixel" style={{ fontSize: 14 }}>{p.chapter} · {tr(p.title)}</h2>
        <div className="pw-construction">
          <div>
            <div style={{ fontSize: 34 }} aria-hidden>🚧⛏️</div>
            <p style={{ fontWeight: 700, marginTop: 8 }}>{tr(p.tagline)}</p>
            <p className="pw-muted" style={{ marginTop: 6 }}>{tr(p.summary)}</p>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <span className="pw-status" data-s={p.status}>{p.status === 'shipped' ? '● LIVE' : '◐ WIP'}</span>
      <h2 className="pw-h-pixel" style={{ fontSize: 14, marginTop: 8 }}>{p.chapter} · {tr(p.title)}</h2>
      <p style={{ fontWeight: 600, marginTop: 6 }}>{tr(p.tagline)}</p>
      <p className="pw-muted" style={{ fontSize: 12, marginTop: 4 }}>{tr(p.role)} · {tr(p.period)}</p>

      {media && <MediaView m={media} />}
      {p.media.length > 1 && (
        <div className="pw-thumbs">
          {p.media.map((m, i) => (
            <button
              key={m.src}
              className="pw-thumb"
              aria-current={i === mi}
              aria-label={tr(m.alt)}
              style={{ backgroundImage: m.kind === 'image' || m.kind === 'gif' ? `url(${m.poster ?? m.src})` : m.poster ? `url(${m.poster})` : undefined }}
              onClick={() => { play('click'); setMi(i) }}
            >
              {m.kind === 'video' && !m.poster ? '▶' : ''}
            </button>
          ))}
        </div>
      )}

      <p>{tr(p.summary)}</p>
      <MetricGrid metrics={p.metrics} />
      <ul className="pw-list">
        {p.highlights.map((h, i) => <li key={i}>{tr(h)}</li>)}
      </ul>
      <div style={{ margin: '12px 0 6px' }}>{p.stack.map((x) => <span className="pw-badge" key={x}>{x}</span>)}</div>
      <LinkRow links={p.links} />
      <button
        className="pw-btn pw-btn--primary"
        style={{ marginTop: 6 }}
        onClick={() => {
          play('trapdoor')
          closeBook()
          requestWorldTeleport(`bay:${p.id}`)
        }}
      >
        🔴 {s('book.visitBay')} · {tr(p.shortTitle)}
      </button>
    </>
  )
}

function MediaView({ m }: { m: MediaAsset }) {
  const locale = useAppStore((st) => st.locale)
  return (
    <figure className="pw-media" style={{ margin: '10px 0 6px' }}>
      {m.kind === 'video' ? (
        <video src={m.src} poster={m.poster} controls muted loop playsInline preload="metadata" />
      ) : m.kind === 'pdf' ? (
        <a className="pw-link pw-link--primary" href={m.src} target="_blank" rel="noopener noreferrer">📑 {t(m.alt, locale)}</a>
      ) : (
        <img src={m.src} alt={t(m.alt, locale)} loading="lazy" decoding="async" />
      )}
      {m.caption && <figcaption className="pw-caption">{t(m.caption, locale)}</figcaption>}
    </figure>
  )
}
