import { useEffect, useState } from 'react'
import { useAppStore } from '@/state'
import type { Caption as CaptionT } from '@/types/portfolio'

/**
 * Cinematic subtitle: a letterbox-safe lower-third driven by store.caption.
 * kind 'comms' gets a comm-link look (signal bars, speaker chip, scan-in + flicker); 'voice' is a plain elegant subtitle.
 */
export function Caption() {
  const caption = useAppStore((st) => st.caption)
  const [cur, setCur] = useState<CaptionT | null>(null)
  const [on, setOn] = useState(false)

  useEffect(() => {
    if (caption) {
      setCur(caption)
      // next frame so the fade-in transition runs on mount
      const id = requestAnimationFrame(() => setOn(true))
      return () => cancelAnimationFrame(id)
    }
    setOn(false)
    const id = window.setTimeout(() => setCur(null), 450)
    return () => window.clearTimeout(id)
  }, [caption])

  if (!cur) return null
  const comms = cur.kind !== 'voice'
  return (
    <div className={`nn-cap nn-cap--${comms ? 'comms' : 'voice'}`} data-on={on ? 1 : 0} role="status" aria-live="polite" key={`${cur.speaker}|${cur.en}`}>
      <div className="nn-cap__box">
        <div className="nn-cap__head">
          {comms && (
            <span className="nn-cap__bars" aria-hidden>
              <i /><i /><i /><i /><i />
            </span>
          )}
          <span className="nn-cap__who">{cur.speaker}</span>
          {comms && <span className="nn-cap__tag">COMMS</span>}
        </div>
        <p className="nn-cap__en">{cur.en}</p>
        <p className="nn-cap__zh">{cur.zh}</p>
      </div>
    </div>
  )
}

/** Thin cinematic bars that slide in during flights and away on landing. */
export function Letterbox({ on }: { on: boolean }) {
  return (
    <>
      <div className="nn-lb nn-lb--t" data-on={on ? 1 : 0} aria-hidden />
      <div className="nn-lb nn-lb--b" data-on={on ? 1 : 0} aria-hidden />
    </>
  )
}
