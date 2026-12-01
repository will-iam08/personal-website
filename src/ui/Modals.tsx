import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api } from '@/api/client'
import { content } from '@/content'
import { useAppStore } from '@/state'
import { play, useS } from './hooks'

function Modal({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const closeModal = useAppStore((st) => st.closeModal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeModal()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeModal])
  return (
    <div className="pw-scrim" onMouseDown={(e) => e.target === e.currentTarget && closeModal()}>
      <div className={`pw-modal${wide ? ' pw-modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <button className="pw-btn pw-modal__close" aria-label="Close" onClick={() => { play('click'); closeModal() }}>✕</button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

type Status = { kind: 'ok' | 'err' | 'warn'; text: string } | null

export function GuestbookModal() {
  const s = useS()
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
    <Modal title={`🪧 ${s('guestbook.title')}`} wide>
      <div className="pw-signs" aria-live="polite">
        {signs.length === 0 && <div className="pw-empty">…</div>}
        {signs.map((sg) => (
          <div className="pw-sign" key={sg.id}>
            {sg.message}
            <small>— {sg.author} · {new Date(sg.createdAt).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-CA')}</small>
          </div>
        ))}
      </div>
      <form onSubmit={submit}>
        <label className="pw-field-wrap">{s('guestbook.name')}
          <input className="pw-field" value={author} maxLength={24} autoComplete="nickname" required onChange={(e) => setAuthor(e.target.value)} />
        </label>
        <label className="pw-field-wrap">{s('guestbook.message')} <span className="pw-count">{message.length}/80</span>
          <textarea className="pw-field" value={message} maxLength={80} required onChange={(e) => setMessage(e.target.value)} />
        </label>
        <button className="pw-btn pw-btn--gold" type="submit" disabled={busy}>🪧 {s('guestbook.submit')}</button>
        <p className="pw-status-line" data-kind={status?.kind ?? (offline ? 'warn' : undefined)} role="status">
          {status?.text ?? (offline ? s('guestbook.offline') : '')}
        </p>
      </form>
    </Modal>
  )
}

export function ContactModal() {
  const s = useS()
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

  const mail = content.profile.email
  return (
    <Modal title={`✉ ${s('contact.title')}`}>
      <form onSubmit={submit}>
        <label className="pw-field-wrap">{s('contact.name')}
          <input className="pw-field" value={name} maxLength={60} autoComplete="name" required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="pw-field-wrap">{s('contact.email')}
          <input className="pw-field" type="email" value={email} maxLength={120} autoComplete="email" required onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="pw-field-wrap">{s('contact.message')} <span className="pw-count">{message.length}/2000</span>
          <textarea className="pw-field" value={message} maxLength={2000} required onChange={(e) => setMessage(e.target.value)} />
        </label>
        <button className="pw-btn pw-btn--gold" type="submit" disabled={busy}>✉ {s('contact.submit')}</button>
        <p className="pw-status-line" data-kind={status?.kind} role="status">
          {status?.text}
          {status?.kind === 'err' && mail && (
            <> <a className="pw-link" href={mail.startsWith('mailto:') ? mail : `mailto:${mail}`}>✉ {mail.replace(/^mailto:/, '')}</a></>
          )}
        </p>
      </form>
    </Modal>
  )
}

export function ResumeModal() {
  const s = useS()
  const { profile } = content
  const mail = profile.email.startsWith('mailto:') ? profile.email : `mailto:${profile.email}`
  return (
    <Modal title={`📄 ${s('hud.resume')}`} wide>
      {profile.resumePdf && <iframe className="pw-resume-frame" src={profile.resumePdf} title={s('hud.resume')} />}
      <div>
        {profile.resumePdf && <a className="pw-link pw-link--primary" href={profile.resumePdf} target="_blank" rel="noopener noreferrer" download>⬇ PDF</a>}
        <a className="pw-link" href={profile.githubUrl} target="_blank" rel="noopener noreferrer">🐙 GitHub</a>
        {profile.linkedinUrl && <a className="pw-link" href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer">💼 LinkedIn</a>}
        {profile.email && <a className="pw-link" href={mail}>✉ {profile.email.replace(/^mailto:/, '')}</a>}
      </div>
    </Modal>
  )
}
