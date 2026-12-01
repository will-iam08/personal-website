import { content } from '@/content'
import { selectPaused, t, useAppStore } from '@/state'
import type { StationId, UIStringKey } from '@/types/portfolio'
import { useS } from './hooks'

const STATION_KEY: Record<string, UIStringKey> = {
  lectern: 'station.lectern',
  'resume-chest': 'station.resumeChest',
  'sign-wall': 'station.signWall',
  'contact-desk': 'station.contactDesk',
  trapdoor: 'station.trapdoor',
  tunnel: 'station.tunnel',
}

/** Crosshair + context prompt ("Press E to open the book") + control hint. */
export function CrosshairPrompt() {
  const s = useS()
  const locale = useAppStore((st) => st.locale)
  const focused = useAppStore((st) => st.focusedStation)
  const paused = useAppStore(selectPaused)
  const isTouch = useAppStore((st) => st.isTouch)
  const ready = useAppStore((st) => st.worldReady)

  if (paused || !ready) return null

  const action = focused ? actionFor(focused, s, (x) => t(x, locale)) : ''
  const text = focused
    ? isTouch
      ? `${s('prompt.tapToInteract')}: ${action}`
      : s('prompt.interact', { action })
    : ''

  return (
    <>
      {!isTouch && <div className="pw-cross" data-active={focused ? 1 : 0} aria-hidden />}
      {focused && (
        <div className="pw-prompt" role="status">
          {isTouch ? text : renderKey(text)}
        </div>
      )}
      {!focused && <div className="pw-hint">{isTouch ? s('controls.mobile') : s('controls.desktop')}</div>}
    </>
  )
}

function actionFor(id: StationId, s: ReturnType<typeof useS>, tr: (x: never) => string): string {
  if (id.startsWith('bay:')) {
    const p = content.projects.find((x) => x.id === id.slice(4))
    const base = s('station.bay')
    return p ? `${base} · ${tr(p.shortTitle as never)}` : base
  }
  const key = STATION_KEY[id]
  return key ? s(key) : ''
}

/** Highlight a leading "E" key token in "Press E to …" if present. */
function renderKey(text: string) {
  const m = text.match(/^(.*?)\bE\b(.*)$/)
  if (!m) return text
  return (
    <>
      {m[1]}
      <kbd>E</kbd>
      {m[2]}
    </>
  )
}
