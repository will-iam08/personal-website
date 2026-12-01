import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api } from '@/api/client'
import { content } from '@/content'
import { useAppStore } from '@/state'
import { play, useS, useX } from './hooks'

function Gui({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const closeModal = useAppStore((st) => st.closeModal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeModal()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeModal])
  return (
    <div className="mc-scrim" onMouseDown={(e) => e.target === e.currentTarget && closeModal()}>
      <div className={`mc-gui${wide ? ' mc-gui--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <button className="mc-btn mc-gui__x" aria-label="Close" onClick={() => { play('click'); closeModal() }}>✕</button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

type Status = { kind: 'ok' | 'err' | 'warn'; text: string } | null
const mail = (e: string) => (e.startsWith('mailto:') ? e : `mailto:${e}`)

/** Guestbook: existing signs + the "edit sign" screen (one big oak sign, four lines). */
export function GuestbookModal() {
  const s = useS()
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const signs = useAppStore((st) => st.signs)
  const setSigns = useAppStore((st) => st.setSigns)
  const addSign = useAppStore((st) => st.addSign)
  const offline = useAppStore((st) => st.apiOffline)
  const setApiOffline = useAppStore((st) => st.setApiOffline)
  const closeModal = useAppStore((st) => st.closeModal)
  const [author, setAuthor] = useState('')
  const [lines, setLines] = useState(['', '', ''])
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

  const message = lines.map((l) => l.trim()).filter(Boolean).join(' ').slice(0, 80)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !author.trim() || !message) return
    setBusy(true)
    const r = await api.postSign({ author: author.trim(), message })
    setBusy(false)
    setApiOffline(r.offline)
    if (r.ok) {
      play('sign-place')
      addSign(r.data)
      setLines(['', '', ''])
      setStatus(r.offline ? { kind: 'warn', text: s('guestbook.offline') } : null)
    } else {
      play('error')
      setStatus({ kind: 'err', text: r.error })
    }
  }

  return (
    <Gui title={s('guestbook.title')} wide>
      <div className="mc-inset">
        <div className="mc-signgrid" aria-live="polite">
          {signs.length === 0 && <div style={{ gridColumn: '1/-1', textAlign: 'center', color: '#fff', textShadow: '2px 2px 0 #3f3f3f' }}>{x('noSigns')}</div>}
          {signs.map((sg) => (
            <div className="mc-smallsign" key={sg.id}>
              {sg.message}
              <small>— {sg.author} · {new Date(sg.createdAt).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-CA')}</small>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={submit}>
        <p style={{ margin: '12px 0 0', textAlign: 'center' }}>{s('guestbook.message')}</p>
        <div className="mc-signedit">
          {lines.map((l, i) => (
            <input
              key={i}
              value={l}
              maxLength={28}
              aria-label={x('signLine', { n: i + 1 })}
              placeholder={x('signLine', { n: i + 1 })}
              onChange={(e) => setLines(lines.map((v, j) => (j === i ? e.target.value : v)))}
            />
          ))}
          <input
            value={author}
            maxLength={24}
            required
            autoComplete="nickname"
            aria-label={s('guestbook.name')}
            placeholder={`— ${x('signName')}`}
            onChange={(e) => setAuthor(e.target.value)}
            style={{ marginBottom: 0 }}
          />
        </div>
        <div className="mc-signpost" aria-hidden />
        <p className="mc-status" data-kind={status?.kind ?? (offline ? 'warn' : undefined)} role="status" style={{ textAlign: 'center' }}>
          {status?.text ?? (offline ? s('guestbook.offline') : '')}
        </p>
        <div className="mc-actions" style={{ justifyContent: 'center' }}>
          <button className="mc-btn" type="submit" disabled={busy || !message || !author.trim()} style={{ minWidth: 220 }}>{s('guestbook.submit')}</button>
          <button className="mc-btn" type="button" onClick={() => { play('click'); closeModal() }} style={{ minWidth: 140 }}>{x('cancel')}</button>
        </div>
      </form>
    </Gui>
  )
}

export function ContactModal() {
  const s = useS()
  const x = useX()
  const closeModal = useAppStore((st) => st.closeModal)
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
    <Gui title={s('contact.title')}>
      <form onSubmit={submit}>
        <label className="mc-field"><span>{s('contact.name')}</span>
          <input className="mc-input" value={name} maxLength={60} autoComplete="name" required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="mc-field"><span>{s('contact.email')}</span>
          <input className="mc-input" type="email" value={email} maxLength={120} autoComplete="email" required onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="mc-field"><span>{s('contact.message')}<span>{message.length}/2000</span></span>
          <textarea className="mc-input" value={message} maxLength={2000} required onChange={(e) => setMessage(e.target.value)} />
        </label>
        <div className="mc-actions">
          <button className="mc-btn" type="submit" disabled={busy} style={{ flex: 1 }}>{s('contact.submit')}</button>
          <button className="mc-btn" type="button" onClick={() => { play('click'); closeModal() }}>{x('cancel')}</button>
        </div>
        <p className="mc-status" data-kind={status?.kind} role="status">
          {status?.text}
          {status?.kind === 'err' && addr && <> {x('sendFailed')} <a className="mc-link" href={mail(addr)}>{addr}</a></>}
        </p>
      </form>
    </Gui>
  )
}

export function ResumeModal() {
  const s = useS()
  const x = useX()
  const closeModal = useAppStore((st) => st.closeModal)
  const { profile } = content
  const addr = profile.email.replace(/^mailto:/, '')
  return (
    <Gui title={s('hud.resume')} wide>
      {profile.resumePdf && (
        <div className="mc-inset">
          <iframe className="mc-resume-frame" src={profile.resumePdf} title={s('hud.resume')} />
        </div>
      )}
      <div className="mc-actions" style={{ alignItems: 'center' }}>
        {profile.resumePdf && <a className="mc-btn mc-btn--sm" href={profile.resumePdf} target="_blank" rel="noopener noreferrer" download style={{ textDecoration: 'none' }}>{x('download')}</a>}
        <a className="mc-btn mc-btn--sm" href={profile.githubUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>GitHub</a>
        {profile.linkedinUrl && <a className="mc-btn mc-btn--sm" href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>LinkedIn</a>}
        {addr && <a className="mc-btn mc-btn--sm" href={mail(addr)} style={{ textDecoration: 'none' }}>{addr}</a>}
        <button className="mc-btn mc-btn--sm" onClick={() => { play('click'); closeModal() }} style={{ marginLeft: 'auto' }}>{x('done')}</button>
      </div>
    </Gui>
  )
}
