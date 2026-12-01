import { useEffect, useRef, useState } from 'react'

/** Typing `l n d` anywhere (outside inputs) flashes the glitching hologram for 2.6 s. The only place the Chinese name appears. */
export function Egg() {
  const [on, setOn] = useState(false)
  const buf = useRef('')
  useEffect(() => {
    let timer = 0
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.key.length !== 1) return
      buf.current = (buf.current + e.key.toLowerCase()).slice(-3)
      if (buf.current === 'lnd') {
        buf.current = ''
        setOn(true)
        window.clearTimeout(timer)
        timer = window.setTimeout(() => setOn(false), 2600)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
    }
  }, [])
  return (
    <div className="nn-egg" data-on={on ? 1 : 0} aria-hidden>
      <span>李南东</span>
    </div>
  )
}
