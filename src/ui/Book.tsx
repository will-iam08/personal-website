import { useEffect, useMemo, useRef, useState } from 'react'
import { content } from '@/content'
import { t, useAppStore } from '@/state'
import type { ExternalLink, MediaAsset, Project } from '@/types/portfolio'
import { play, useS, useX } from './hooks'
import { setPendingTeleport } from './pending'
import { requestWorldTeleport } from '@/state'
import { escReleasedLock } from '@/state/pointerLock'

type Kind = 'toc' | 'ov1' | 'ov2' | 'p1' | 'p2' | 'p3' | 'excav'
interface PageDef {
  kind: Kind
  chapter: string
  project?: Project
}

function buildPages(): PageDef[] {
  const pages: PageDef[] = [
    { kind: 'toc', chapter: '00' },
    { kind: 'ov1', chapter: '00' },
    { kind: 'ov2', chapter: '00' },
  ]
  for (const p of content.projects) {
    if (p.status === 'under-excavation') pages.push({ kind: 'excav', chapter: p.chapter, project: p })
    else for (const k of ['p1', 'p2', 'p3'] as const) pages.push({ kind: k, chapter: p.chapter, project: p })
  }
  return pages
}

const mailto = (e: string) => `mailto:${e.replace(/^mailto:/, '')}`
const NAME = () => content.profile.name.en // the Chinese name only ever appears in the easter egg

/** Data-shard book: chamfered cyan panel, 00–05 tabs, scan-wipe page change. */
export function Book() {
  const s = useS()
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const chapter = useAppStore((st) => st.chapter)
  const setChapter = useAppStore((st) => st.setChapter)
  const closeBook = useAppStore((st) => st.closeBook)
  const pages = useMemo(buildPages, [])
  const firstOf = (ch: string) => Math.max(0, pages.findIndex((p) => p.chapter === ch && p.kind !== 'toc'))
  // Contents first for the generic path; deep links (bays/tunnel) land on their chapter.
  const [page, setPage] = useState(() => (chapter === '00' ? 0 : firstOf(chapter)))
  const [turn, setTurn] = useState(false)

  const cur = pages[page]
  const go = (n: number) => {
    const i = Math.min(pages.length - 1, Math.max(0, n))
    if (i === page) return
    play('page-turn')
    setTurn(true)
    setPage(i)
    setChapter(pages[i].chapter)
  }
  const close = () => {
    play('book-close')
    closeBook()
  }

  const ref = useRef({ page, go, close })
  ref.current = { page, go, close }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = ref.current
      if (e.key === 'Escape') {
        if (escReleasedLock()) return // that Esc only gave the mouse back
        e.stopPropagation()
        st.close()
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') st.go(st.page + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') st.go(st.page - 1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const tabs = [
    { id: '00', idx: 1, label: NAME() },
    ...content.projects.map((p) => ({ id: p.chapter, idx: firstOf(p.chapter), label: t(p.shortTitle, locale) })),
  ]

  return (
    <div className="nn-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="nn-book" role="dialog" aria-modal="true" aria-label={s('book.contents')}>
        <div className="nn-tabs" role="tablist">
          <button role="tab" className="nn-tab" aria-selected={cur.kind === 'toc'} title={s('book.contents')} onClick={() => go(0)}>目录</button>
          {tabs.map((tab) => (
            <button key={tab.id} role="tab" className="nn-tab" aria-selected={cur.chapter === tab.id && cur.kind !== 'toc'} title={tab.label} onClick={() => go(tab.idx)}>
              {tab.id}
            </button>
          ))}
          <button className="nn-tab nn-tab--x" onClick={close} aria-label={s('hud.closeBook')}>[X]</button>
        </div>

        <div className="nn-shard">
          <div className="nn-page" key={page} data-turn={turn ? 1 : undefined} onAnimationEnd={() => setTurn(false)}>
            <PageBody def={cur} pages={pages} go={go} />
          </div>
          <div className="nn-pager">
            <button className="nn-btn nn-btn--sm" disabled={page === 0} onClick={() => go(page - 1)}>◂ {x('prev')}</button>
            <span>{x('page', { n: page + 1, total: pages.length })}</span>
            <button className="nn-btn nn-btn--sm" disabled={page === pages.length - 1} onClick={() => go(page + 1)}>{x('next')} ▸</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function PageBody({ def, pages, go }: { def: PageDef; pages: PageDef[]; go: (i: number) => void }) {
  switch (def.kind) {
    case 'toc':
      return <TocPage pages={pages} go={go} />
    case 'ov1':
      return <OverviewA />
    case 'ov2':
      return <OverviewB />
    case 'excav':
      return <ExcavPage p={def.project!} />
    case 'p1':
      return <ProjectA p={def.project!} />
    case 'p2':
      return <ProjectB p={def.project!} />
    case 'p3':
      return <ProjectC p={def.project!} />
  }
}

function useTr() {
  const locale = useAppStore((st) => st.locale)
  return (v: Parameters<typeof t>[0]) => t(v, locale)
}

function Links({ links }: { links: ExternalLink[] }) {
  const tr = useTr()
  return (
    <ul className="nn-ul">
      {links.filter((l) => l.href).map((l, i) => (
        <li key={l.href + i}>
          <a href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => play('click')}>{tr(l.label)}</a>
        </li>
      ))}
    </ul>
  )
}

function TocPage({ pages, go }: { pages: PageDef[]; go: (i: number) => void }) {
  const s = useS()
  const x = useX()
  const tr = useTr()
  const { profile } = content
  const rows = [
    { id: '00', title: x('overviewTitle'), page: pages.findIndex((p) => p.kind === 'ov1') },
    ...content.projects.map((p) => ({ id: p.chapter, title: tr(p.title), page: pages.findIndex((q) => q.project === p) })),
  ]
  return (
    <>
      <h2>00 // {s('book.contents')}</h2>
      <div className="nn-meta">{NAME()} · {tr(profile.school)}</div>
      <ul className="nn-toc">
        {rows.map((r) => (
          <li key={r.id}>
            <button onClick={() => go(r.page)}>
              <b>{r.id}</b>
              <span>{r.title}</span>
              <em>{r.page + 1}</em>
            </button>
          </li>
        ))}
      </ul>
      <h4>{x('find')}</h4>
      <div className="nn-tags">
        <span><a href={profile.githubUrl} target="_blank" rel="noopener noreferrer">GitHub</a></span>
        {profile.linkedinUrl && <span><a href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer">LinkedIn</a></span>}
        {profile.email && <span><a href={mailto(profile.email)}>{profile.email.replace(/^mailto:/, '')}</a></span>}
        {profile.resumePdf && <span><a href={profile.resumePdf} target="_blank" rel="noopener noreferrer">{s('hud.resume')} (PDF)</a></span>}
      </div>
    </>
  )
}

function OverviewA() {
  const x = useX()
  const tr = useTr()
  const { profile } = content
  return (
    <>
      <h2>00 // {x('overviewTitle')}</h2>
      <div className="nn-meta">{NAME()} · {tr(profile.school)}{profile.location ? ` · ${tr(profile.location)}` : ''}</div>
      <p className="nn-dim">{tr(profile.program)}</p>
      <h4>{tr(profile.headline)}</h4>
      <p>{tr(profile.bio)}</p>
    </>
  )
}

function Metrics({ items }: { items: { value: string; label: Parameters<typeof t>[0] }[] }) {
  const tr = useTr()
  return (
    <div className="nn-metrics">
      {items.map((m, i) => (
        <div key={i}>
          <div className="nn-big">{m.value}</div>
          <span>{tr(m.label)}</span>
        </div>
      ))}
    </div>
  )
}

function OverviewB() {
  const x = useX()
  const tr = useTr()
  const { profile } = content
  return (
    <>
      <h2>00 // {x('stats')}</h2>
      <Metrics items={profile.stats} />
      <h4>{x('skills')}</h4>
      {profile.skills.map((g, i) => (
        <div key={i}>
          <div className="nn-dim">{tr(g.label)}</div>
          <div className="nn-tags">{g.items.map((it) => <span key={it}>{it}</span>)}</div>
        </div>
      ))}
    </>
  )
}

function Pic({ m }: { m: MediaAsset }) {
  const tr = useTr()
  return (
    <figure className="nn-pic" style={{ margin: '8px 0' }}>
      {m.kind === 'video' ? (
        <video src={m.src} poster={m.poster} controls muted loop playsInline preload="metadata" />
      ) : m.kind === 'pdf' ? (
        <a href={m.src} target="_blank" rel="noopener noreferrer" style={{ display: 'block', padding: 8 }}>{tr(m.alt)}</a>
      ) : (
        <img src={m.src} alt={tr(m.alt)} loading="lazy" decoding="async" />
      )}
      {m.caption && <figcaption>{tr(m.caption)}</figcaption>}
    </figure>
  )
}

function ProjectA({ p }: { p: Project }) {
  const x = useX()
  const tr = useTr()
  const cover = p.media[Math.min(Math.max(p.coverIndex, 0), Math.max(0, p.media.length - 1))]
  return (
    <>
      <h2>{p.chapter} // {tr(p.title)}</h2>
      <div className="nn-meta">{tr(p.role)} · {tr(p.period)}</div>
      <p style={{ color: 'var(--amb)' }}>{tr(p.tagline)}</p>
      {cover && <Pic m={cover} />}
      <p>{tr(p.summary)}</p>
      <p className="nn-dim">{p.status === 'shipped' ? x('shipped') : x('wip')}</p>
    </>
  )
}

function ProjectB({ p }: { p: Project }) {
  const x = useX()
  const tr = useTr()
  const ci = Math.min(Math.max(p.coverIndex, 0), Math.max(0, p.media.length - 1))
  const extra = p.media.filter((_, i) => i !== ci).slice(0, 2)
  return (
    <>
      <h2>{p.chapter} // {tr(p.shortTitle)}</h2>
      <h4>{x('keyNumbers')}</h4>
      <Metrics items={p.metrics} />
      <h4>{x('highlights')}</h4>
      <ul className="nn-ul">{p.highlights.map((h, i) => <li key={i}>{tr(h)}</li>)}</ul>
      {extra.map((m) => <Pic key={m.src} m={m} />)}
    </>
  )
}

function ProjectC({ p }: { p: Project }) {
  const s = useS()
  const x = useX()
  const tr = useTr()
  const closeBook = useAppStore((st) => st.closeBook)
  return (
    <>
      <h2>{p.chapter} // {tr(p.shortTitle)}</h2>
      <h4>{x('techStack')}</h4>
      <div className="nn-tags">{p.stack.map((it) => <span key={it}>{it}</span>)}</div>
      {p.links.length > 0 && (
        <>
          <h4>{x('links')}</h4>
          <Links links={p.links} />
        </>
      )}
      <div style={{ marginTop: 18 }}>
        <button
          className="nn-btn nn-btn--sm nn-btn--main"
          onClick={() => {
            play('trapdoor')
            closeBook()
            const target = `bay:${p.id}`
            const st = useAppStore.getState()
            if (st.screen === 'play') requestWorldTeleport(target as never)
            else {
              setPendingTeleport(target)
              if (st.screen === 'title') st.setScreen('entering')
            }
          }}
        >
          {s('book.visitBay')}
        </button>
      </div>
    </>
  )
}

function ExcavPage({ p }: { p: Project }) {
  const tr = useTr()
  return (
    <>
      <h2>{p.chapter} // {tr(p.title)}</h2>
      <div className="nn-excav">
        <div>
          <p style={{ color: 'var(--amb)' }}><b>{tr(p.tagline)}</b></p>
          <p className="nn-dim">{tr(p.summary)}</p>
        </div>
      </div>
    </>
  )
}
