import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { content } from '@/content'
import { requestWorldTeleport, t, useAppStore } from '@/state'
import type { ExternalLink, MediaAsset, Project, StationId } from '@/types/portfolio'
import { OVERVIEW_COLOR, play, useS, useX } from './hooks'
import { TextureCredit } from './Credit'
import { arrowImage } from './pixel'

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

const mailto = (e: string) => (e.startsWith('mailto:') ? e : `mailto:${e}`)

export function Book() {
  const s = useS()
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const chapter = useAppStore((st) => st.chapter)
  const setChapter = useAppStore((st) => st.setChapter)
  const closeBook = useAppStore((st) => st.closeBook)
  const pages = useMemo(buildPages, [])
  const firstOf = (ch: string) => Math.max(0, pages.findIndex((p) => p.chapter === ch && p.kind !== 'toc'))
  // Contents first for the generic "open book" path; deep links (bays/tunnel) land on their chapter.
  const [page, setPage] = useState(() => (chapter === '00' ? 0 : firstOf(chapter)))
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null)
  const [hover, setHover] = useState<'prev' | 'next' | null>(null)

  const cur = pages[page]
  const go = (n: number) => {
    const i = Math.min(pages.length - 1, Math.max(0, n))
    if (i === page) return
    play('page-turn')
    setTurn(i > page ? 'next' : 'prev')
    setPage(i)
    setChapter(pages[i].chapter)
  }
  const close = () => {
    play('book-close')
    closeBook()
  }

  const stateRef = useRef({ page, go, close })
  stateRef.current = { page, go, close }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = stateRef.current
      if (e.key === 'Escape') st.close()
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') st.go(st.page + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') st.go(st.page - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const ribbons = [
    { id: '00', color: OVERVIEW_COLOR, label: content.profile.name, idx: 1 },
    ...content.projects.map((p) => ({ id: p.chapter, color: p.tabColor, label: p.shortTitle, idx: firstOf(p.chapter) })),
  ]

  return (
    <div className="mc-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="mc-bookwrap" role="dialog" aria-modal="true" aria-label={s('book.contents')}>
        <div className="mc-book">
          <div className="mc-pageno">{x('page', { n: page + 1, total: pages.length })}</div>

          <div className="mc-bookpage" key={page} data-turn={turn ?? undefined} onAnimationEnd={() => setTurn(null)}>
            <PageBody def={cur} pages={pages} go={go} />
            {page === pages.length - 1 && <p className="mc-dim mc-center mc-credit"><TextureCredit /></p>}
          </div>

          <button className="mc-pagebtn mc-pagebtn--prev" disabled={page === 0} aria-label={s('book.prev')} onClick={() => go(page - 1)} onMouseEnter={() => setHover('prev')} onMouseLeave={() => setHover(null)}>
            <img className="mc-px" src={arrowImage('prev', hover === 'prev')} alt="" />
          </button>
          <button className="mc-pagebtn mc-pagebtn--next" disabled={page === pages.length - 1} aria-label={s('book.next')} onClick={() => go(page + 1)} onMouseEnter={() => setHover('next')} onMouseLeave={() => setHover(null)}>
            <img className="mc-px" src={arrowImage('next', hover === 'next')} alt="" />
          </button>

          <div className="mc-ribbons" role="tablist" aria-orientation="vertical">
            {ribbons.map((r) => (
              <button
                key={r.id}
                role="tab"
                aria-selected={cur.chapter === r.id && cur.kind !== 'toc'}
                className="mc-ribbon"
                style={{ ['--c' as string]: r.color }}
                title={t(r.label, locale)}
                onClick={() => go(r.idx)}
              >
                <span>{r.id}</span>
              </button>
            ))}
          </div>
        </div>
        <button className="mc-btn" style={{ minWidth: 200 }} onClick={close}>{s('hud.closeBook')}</button>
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
    <>
      {links.filter((l) => l.href).map((l, i) => (
        <div key={l.href + i} className="mc-line">
          <a href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => play('click')}>{tr(l.label)}</a>
        </div>
      ))}
    </>
  )
}

function TocPage({ pages, go }: { pages: PageDef[]; go: (i: number) => void }) {
  const s = useS()
  const x = useX()
  const tr = useTr()
  const { profile } = content
  const rows: { id: string; color: string; title: string; page: number }[] = [
    { id: '00', color: OVERVIEW_COLOR, title: x('overviewTitle'), page: pages.findIndex((p) => p.kind === 'ov1') },
    ...content.projects.map((p) => ({ id: p.chapter, color: p.tabColor, title: tr(p.title), page: pages.findIndex((q) => q.project === p) })),
  ]
  return (
    <>
      <h2 className="mc-h1">{s('book.contents')}</h2>
      <p className="mc-center" style={{ marginBottom: 2 }}><b>{tr(profile.name)}</b></p>
      <p className="mc-center mc-dim" style={{ fontSize: 16 }}>{tr(profile.school)}</p>
      <ul className="mc-toc">
        {rows.map((r) => (
          <li key={r.id}>
            <button onClick={() => go(r.page)}>
              <span className="mc-swatch" style={{ background: r.color }} />
              <b>{r.id}</b>
              <span>{r.title}</span>
              <i />
              <em>{r.page + 1}</em>
            </button>
          </li>
        ))}
      </ul>
      <h3 className="mc-h2">{x('find')}</h3>
      <div className="mc-stack" style={{ gap: '0 16px' }}>
        <a href={profile.githubUrl} target="_blank" rel="noopener noreferrer">GitHub</a>
        {profile.linkedinUrl && <a href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
        {profile.email && <a href={mailto(profile.email)}>{profile.email.replace(/^mailto:/, '')}</a>}
        {profile.resumePdf && <a href={profile.resumePdf} target="_blank" rel="noopener noreferrer">{s('hud.resume')} (PDF)</a>}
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
      <h2 className="mc-h1">00 · {x('overviewTitle')}</h2>
      <p className="mc-center"><b>{tr(profile.name)}</b></p>
      <p className="mc-center mc-dim">{tr(profile.program)}</p>
      <p className="mc-center mc-dim">{tr(profile.school)}{profile.location ? ` · ${tr(profile.location)}` : ''}</p>
      <h3 className="mc-h2">{tr(profile.headline)}</h3>
      <p>{tr(profile.bio)}</p>
    </>
  )
}

function OverviewB() {
  const x = useX()
  const tr = useTr()
  const { profile } = content
  return (
    <>
      <h2 className="mc-h1">00 · {x('stats')}</h2>
      {profile.stats.map((m, i) => (
        <div className="mc-line" key={i}><b>{m.value}</b><span>{tr(m.label)}</span></div>
      ))}
      <h3 className="mc-h2">{x('skills')}</h3>
      {profile.skills.map((g, i) => (
        <div key={i}>
          <div><b>{tr(g.label)}</b></div>
          <div className="mc-stack">{g.items.map((it) => <span key={it}>{it}</span>)}</div>
        </div>
      ))}
    </>
  )
}

function Frame({ m }: { m: MediaAsset }) {
  const tr = useTr()
  return (
    <figure className="mc-frame" style={{ margin: '6px auto 10px' }}>
      {m.kind === 'video' ? (
        <video src={m.src} poster={m.poster} controls muted loop playsInline preload="metadata" />
      ) : m.kind === 'pdf' ? (
        <a href={m.src} target="_blank" rel="noopener noreferrer" style={{ background: '#efe2b8', padding: 4, display: 'block' }}>{tr(m.alt)}</a>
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
      <h2 className="mc-h1">{p.chapter} · {tr(p.title)}</h2>
      <p className="mc-center"><b>{tr(p.tagline)}</b></p>
      <p className="mc-center mc-dim" style={{ fontSize: 16 }}>{tr(p.role)} · {tr(p.period)}</p>
      {cover && <Frame m={cover} />}
      <p>{tr(p.summary)}</p>
      <p className="mc-dim">{p.status === 'shipped' ? x('shipped') : x('wip')}</p>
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
      <h2 className="mc-h1">{p.chapter} · {tr(p.shortTitle)}</h2>
      <h3 className="mc-h2">{x('keyNumbers')}</h3>
      {p.metrics.map((m, i) => (
        <div className="mc-line" key={i}><b>{m.value}</b><span>{tr(m.label)}</span></div>
      ))}
      <h3 className="mc-h2">{x('highlights')}</h3>
      {p.highlights.map((h, i) => <div className="mc-bullet" key={i}>{tr(h)}</div>)}
      {extra.map((m) => <Frame key={m.src} m={m} />)}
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
      <h2 className="mc-h1">{p.chapter} · {tr(p.shortTitle)}</h2>
      <h3 className="mc-h2">{x('techStack')}</h3>
      <div className="mc-stack">{p.stack.map((it) => <span key={it}>{it}</span>)}</div>
      {p.links.length > 0 && (
        <>
          <h3 className="mc-h2">{x('links')}</h3>
          <Links links={p.links} />
        </>
      )}
      <div style={{ marginTop: 18 }} className="mc-center">
        <button
          className="mc-btn mc-btn--sm"
          onClick={() => {
            play('trapdoor')
            closeBook()
            useAppStore.getState().setScreen('play')
            requestWorldTeleport(`bay:${p.id}` as StationId)
          }}
        >
          {s('book.visitBay')}
        </button>
      </div>
    </>
  )
}

function ExcavPage({ p }: { p: Project }): ReactNode {
  const tr = useTr()
  return (
    <>
      <h2 className="mc-h1">{p.chapter} · {tr(p.title)}</h2>
      <div className="mc-excav">
        <div>
          <p style={{ fontSize: 24, marginBottom: 6 }} aria-hidden>🚧</p>
          <p><b>{tr(p.tagline)}</b></p>
          <p className="mc-dim">{tr(p.summary)}</p>
        </div>
      </div>
    </>
  )
}
