import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api } from '@/api/client'
import { content } from '@/content'
import { t, useAppStore } from '@/state'
import { play, useS, useX } from './hooks'
import { escReleasedLock } from '@/state/pointerLock'

function Win({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const closeModal = useAppStore((st) => st.closeModal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (escReleasedLock()) return // that Esc only gave the mouse back
        e.stopPropagation()
        closeModal()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [closeModal])
  return (
    <div className="nn-overlay" onMouseDown={(e) => e.target === e.currentTarget && closeModal()}>
      <div className={`nn-win${wide ? ' nn-win--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="nn-bar">
          <span>{title}</span>
          <button aria-label="Close" onClick={() => { play('click'); closeModal() }}>[X]</button>
        </div>
        {children}
      </div>
    </div>
  )
}

type Status = { kind: 'ok' | 'err' | 'warn'; text: string } | null
const mail = (e: string) => `mailto:${e.replace(/^mailto:/, '')}`

/** Guestbook: "LEAVE A SIGNAL / TRANSMIT". */
export function GuestbookModal() {
  const s = useS()
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const signs = useAppStore((st) => st.signs)
  const setSigns = useAppStore((st) => st.setSigns)
  const addSign = useAppStore((st) => st.addSign)
  const offline = useAppStore((st) => st.apiOffline)
  const setApiOffline = useAppStore((st) => st.setApiOffline)
  const [author, setAuthor] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  useEffect(() => {
    let live = true
    api.getSigns().then((r) => {
      if (!live) return
      if (r.ok) setSigns(r.data)
      setApiOffline(r.offline)
    })
    return () => { live = false }
  }, [setSigns, setApiOffline])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !author.trim() || !message.trim()) return
    setBusy(true)
    const r = await api.postSign({ author: author.trim(), message: message.trim() })
    setBusy(false)
    setApiOffline(r.offline)
    if (r.ok) {
      play('sign-place')
      addSign(r.data)
      setMessage('')
      setStatus(r.offline ? { kind: 'warn', text: s('guestbook.offline') } : null)
    } else {
      play('error')
      setStatus({ kind: 'err', text: r.error })
    }
  }

  return (
    <Win title={x('signalTitle')} wide>
      <ul className="nn-signals" aria-live="polite">
        {signs.length === 0 && <li style={{ color: 'var(--mute)' }}>{x('noSigns')}</li>}
        {signs.map((sg) => (
          <li key={sg.id}>
            <b>{sg.author}</b>: {sg.message}
            <small>{new Date(sg.createdAt).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-CA')}</small>
          </li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <input className="nn-input" style={{ marginBottom: 8 }} value={author} maxLength={24} required autoComplete="off" placeholder={x('signName')} aria-label={s('guestbook.name')} onChange={(e) => setAuthor(e.target.value)} />
        <input className="nn-input" style={{ marginBottom: 10 }} value={message} maxLength={80} required autoComplete="off" placeholder={x('signMsg')} aria-label={s('guestbook.message')} onChange={(e) => setMessage(e.target.value)} />
        <button className="nn-btn nn-btn--main" type="submit" disabled={busy || !author.trim() || !message.trim()}>{x('transmit')}<small>{message.length}/80</small></button>
        <p className="nn-status" data-kind={status?.kind ?? (offline ? 'warn' : undefined)} role="status">
          {status?.text ?? (offline ? s('guestbook.offline') : '')}
        </p>
      </form>
    </Win>
  )
}

export function ContactModal() {
  const s = useS()
  const x = useX()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const r = await api.sendContact({ name: name.trim(), email: email.trim(), message: message.trim() })
    setBusy(false)
    if (r.ok && !r.offline) {
      play('sign-place')
      setStatus({ kind: 'ok', text: s('contact.sent') })
      setMessage('')
    } else {
      play('error')
      setStatus({ kind: 'err', text: r.ok ? s('contact.error') : r.error || s('contact.error') })
    }
  }

  const addr = content.profile.email.replace(/^mailto:/, '')
  return (
    <Win title={`// ${s('contact.title')}`}>
      <form onSubmit={submit}>
        <label className="nn-field"><span>{s('contact.name')}</span>
          <input className="nn-input" value={name} maxLength={60} autoComplete="name" required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="nn-field"><span>{s('contact.email')}</span>
          <input className="nn-input" type="email" value={email} maxLength={120} autoComplete="email" required onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="nn-field"><span>{s('contact.message')}<span>{message.length}/2000</span></span>
          <textarea className="nn-input" value={message} maxLength={2000} required onChange={(e) => setMessage(e.target.value)} />
        </label>
        <button className="nn-btn nn-btn--main" type="submit" disabled={busy}>{s('contact.submit')}<small>{x('transmit').toLowerCase()}</small></button>
        <p className="nn-status" data-kind={status?.kind} role="status">
          {status?.text}
          {status?.kind === 'err' && addr && <> {x('sendFailed')} <a href={mail(addr)}>{addr}</a></>}
        </p>
      </form>
    </Win>
  )
}

export function ResumeModal() {
  const s = useS()
  const x = useX()
  const closeModal = useAppStore((st) => st.closeModal)
  const { profile } = content
  const addr = profile.email.replace(/^mailto:/, '')
  return (
    <Win title={`// ${s('hud.resume')}`} wide>
      {profile.resumePdf && <iframe className="nn-frame" src={profile.resumePdf} title={s('hud.resume')} />}
      <div className="nn-acts2">
        {profile.resumePdf && <a className="nn-btn nn-btn--sm nn-btn--main" href={profile.resumePdf} target="_blank" rel="noopener noreferrer" download>{x('download')}</a>}
        <a className="nn-btn nn-btn--sm" href={profile.githubUrl} target="_blank" rel="noopener noreferrer">GitHub</a>
        {profile.linkedinUrl && <a className="nn-btn nn-btn--sm" href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
        {addr && <a className="nn-btn nn-btn--sm" href={mail(addr)}>{addr}</a>}
        <button className="nn-btn nn-btn--sm" style={{ marginLeft: 'auto' }} onClick={() => { play('click'); closeModal() }}>{x('done')}</button>
      </div>
    </Win>
  )
}

/** Original pixel-art poster (64x96): deep space, dimming orange sun, astronaut, small ship, title text. Used when no poster file is set. */
function drawPoster(c: HTMLCanvasElement) {
  const g = c.getContext('2d')
  if (!g) return
  g.imageSmoothingEnabled = false
  const gr = g.createLinearGradient(0, 0, 0, 96)
  gr.addColorStop(0, '#020309')
  gr.addColorStop(1, '#0b1030')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 96)
  let seed = 7
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 70; i++) {
    g.fillStyle = r() < 0.2 ? '#9fdcff' : '#ffffff'
    g.globalAlpha = 0.4 + r() * 0.6
    g.fillRect(Math.floor(r() * 64), Math.floor(r() * 96), 1, 1)
  }
  g.globalAlpha = 1
  for (let rr = 24; rr > 0; rr--) {
    g.fillStyle = rr > 21 ? '#5a1a08' : rr > 16 ? '#b8420e' : rr > 9 ? '#f08a1a' : '#ffd27a'
    g.beginPath()
    g.arc(52, 82, rr, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#ffd27a'
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2
    const d = 26 + r() * 6
    g.fillRect(Math.floor(52 + Math.cos(a) * d), Math.floor(82 + Math.sin(a) * d), 1, 1)
  }
  // small ship
  g.fillStyle = '#c9ccd6'
  g.fillRect(8, 58, 22, 3); g.fillRect(12, 55, 6, 9); g.fillRect(26, 56, 3, 7)
  g.fillStyle = '#7a8090'; g.fillRect(8, 61, 22, 1)
  g.fillStyle = '#7fe0ff'; g.fillRect(5, 58, 3, 3); g.fillRect(2, 59, 3, 1)
  // astronaut
  g.fillStyle = '#e8e8ee'
  g.fillRect(28, 34, 8, 10); g.fillRect(29, 30, 6, 5); g.fillRect(26, 36, 2, 6); g.fillRect(36, 35, 3, 2); g.fillRect(39, 33, 2, 2); g.fillRect(29, 44, 3, 6); g.fillRect(33, 44, 3, 5)
  g.fillStyle = '#e0a020'; g.fillRect(30, 31, 4, 3)
  g.fillStyle = '#fff6c0'; g.fillRect(31, 31, 1, 1)
  g.fillStyle = '#555b6a'; g.fillRect(36, 42, 8, 1); g.fillRect(43, 43, 6, 1)
  // title
  g.textBaseline = 'top'
  g.fillStyle = '#ffd27a'; g.font = '600 7px Inter, sans-serif'; g.fillText('PROJECT', 14, 6)
  g.fillStyle = '#ffffff'; g.font = '700 10px Inter, sans-serif'; g.fillText('HAIL', 17, 14); g.fillText('MARY', 16, 24)
  g.fillStyle = '#8094aa'; g.font = '5px Inter, sans-serif'; g.fillText('2026', 26, 88)
}

function Poster({ src, alt }: { src?: string; alt: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (src && !failed) return
    const c = ref.current
    if (!c) return
    drawPoster(c)
    // redraw once the pixel font has loaded so the title text uses it
    document.fonts?.load('600 7px Inter').then(() => ref.current && drawPoster(ref.current)).catch(() => {})
  }, [src, failed])
  if (src && !failed) return <img className="nn-poster" src={src} alt={alt} onError={() => setFailed(true)} />
  return <canvas ref={ref} className="nn-poster" width={64} height={96} role="img" aria-label={alt} />
}

/** Hobbies corner: featured favorite film (content.hobbies.movies[0]). */
export function MovieModal() {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const closeModal = useAppStore((st) => st.closeModal)
  const hobbies = content.hobbies
  const movie = hobbies?.movies[0]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (escReleasedLock()) return // that Esc only gave the mouse back
        e.stopPropagation()
        closeModal()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [closeModal])
  if (!movie) return null
  const title = movie.title.toUpperCase()
  return (
    <div className="nn-overlay" onMouseDown={() => closeModal()}>
      <div className="nn-movie" role="dialog" aria-modal="true" aria-label={movie.title} onMouseDown={(e) => e.stopPropagation()}>
        <Poster src={movie.poster} alt={`${movie.title} (${movie.year}) — pixel fan art`} />
        <div>
          <h3>// {hobbies ? t(hobbies.label, locale) : ''}</h3>
          <div className="nn-big">{title}</div>
          <div className="nn-meta">{x('favFilm', { year: movie.year })}</div>
          <p>{t(movie.note, locale)}</p>
          <p className="nn-hint">{x('fanArt')}</p>
          <button className="nn-btn nn-btn--sm" onClick={() => { play('click'); closeModal() }}>{x('done')}</button>
        </div>
      </div>
    </div>
  )
}
