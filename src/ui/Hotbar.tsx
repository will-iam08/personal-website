import { useCallback, useEffect, useRef, useState } from 'react'
import { content } from '@/content'
import { selectPaused, requestWorldTeleport, t, useAppStore } from '@/state'
import type { LocalizedText, StationId, UIStringKey } from '@/types/portfolio'
import { play, useS, useX } from './hooks'
import { iconImage, type IconName } from './pixel'
import type { XKey } from './strings'

interface SlotDef {
  icon: IconName
  /** UIStringKey or UI-only key from strings.ts */
  label: (ctx: { floor: string; view: string; muted: boolean }) => { ui?: UIStringKey; x?: XKey }
}

const SLOTS: SlotDef[] = [
  { icon: 'book', label: () => ({ ui: 'hud.openBook' }) },
  { icon: 'paper', label: () => ({ ui: 'hud.resume' }) },
  { icon: 'compass', label: ({ floor }) => ({ x: floor === 'basement' ? 'goUp' : 'goDown' }) },
  { icon: 'sign', label: () => ({ ui: 'guestbook.title' }) },
  { icon: 'feather', label: () => ({ ui: 'contact.title' }) },
  { icon: 'globe', label: () => ({ ui: 'hud.language' }) },
  { icon: 'eye', label: ({ view }) => ({ ui: view === 'first' ? 'hud.view.first' : 'hud.view.third' }) },
  { icon: 'note', label: ({ muted }) => ({ ui: muted ? 'hud.unmute' : 'hud.mute' }) },
  { icon: 'door', label: () => ({ ui: 'menu.backToTitle' }) },
]

function typingTarget(el: EventTarget | null) {
  const n = el as HTMLElement | null
  return !!n && (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.isContentEditable)
}

export function Hotbar() {
  const s = useS()
  const x = useX()
  const slot = useAppStore((st) => st.hotbarSlot)
  const setSlot = useAppStore((st) => st.setHotbarSlot)
  const floor = useAppStore((st) => st.floor)
  const view = useAppStore((st) => st.viewMode)
  const muted = useAppStore((st) => st.muted)
  const paused = useAppStore(selectPaused)
  const [labelOn, setLabelOn] = useState(false)
  const first = useRef(true)

  const ctx = { floor, view, muted }
  const nameOf = (i: number) => {
    const k = SLOTS[i].label(ctx)
    return k.ui ? s(k.ui) : x(k.x!)
  }

  const use = useCallback((i: number) => {
    const st = useAppStore.getState()
    switch (i) {
      case 0: play('book-open'); st.openBook(); break
      case 1: play('chest-open'); st.openModal('resume'); break
      case 2: {
        play('trapdoor')
        if (st.floor === 'basement') requestWorldTeleport('lectern' as StationId)
        else {
          const p = content.projects.find((q) => q.status !== 'under-excavation') ?? content.projects[0]
          requestWorldTeleport(p ? (`bay:${p.id}` as StationId) : 'trapdoor')
        }
        break
      }
      case 3: play('click'); st.openModal('guestbook'); break
      case 4: play('click'); st.openModal('contact'); break
      case 5: play('click'); st.toggleLocale(); break
      case 6: play('click'); st.toggleViewMode(); break
      case 7: st.toggleMuted(); if (st.muted) play('click'); break
      case 8: play('click'); st.setScreen('title'); break
    }
  }, [])

  // show the item name for ~2 s whenever the selection changes
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setLabelOn(true)
    const id = window.setTimeout(() => setLabelOn(false), 2000)
    return () => window.clearTimeout(id)
  }, [slot])

  // keyboard (1–9, E), wheel, right-click
  useEffect(() => {
    if (paused) return
    const onKey = (e: KeyboardEvent) => {
      if (typingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key >= '1' && e.key <= '9') setSlot(Number(e.key) - 1)
      else if ((e.key === 'e' || e.key === 'E') && !useAppStore.getState().focusedStation) use(useAppStore.getState().hotbarSlot)
    }
    const onWheel = (e: WheelEvent) => {
      if (typingTarget(e.target) || !e.deltaY) return
      const st = useAppStore.getState()
      st.setHotbarSlot(st.hotbarSlot + (e.deltaY > 0 ? 1 : -1))
    }
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 2 || (e.target as HTMLElement)?.closest?.('.mc-ui > :not(.mc-hotbar-wrap)')) return
      if (useAppStore.getState().focusedStation) return
      use(useAppStore.getState().hotbarSlot)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('mousedown', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('mousedown', onMouse)
    }
  }, [paused, setSlot, use])

  return (
    <div className="mc-hotbar-wrap">
      <div className="mc-itemname mc-text" data-show={labelOn ? 1 : 0} aria-live="polite">{nameOf(slot)}</div>
      <div className="mc-hotbar" role="toolbar" aria-label="Hotbar">
        {SLOTS.map((d, i) => (
          <button
            key={d.icon}
            className="mc-slot"
            aria-pressed={i === slot}
            aria-label={nameOf(i)}
            title={nameOf(i)}
            onClick={() => {
              setSlot(i)
              use(i)
            }}
          >
            <kbd>{i + 1}</kbd>
            <img className="mc-px" src={iconImage(d.icon)} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  )
}

const STATION_KEY: Record<string, UIStringKey> = {
  lectern: 'station.lectern',
  'resume-chest': 'station.resumeChest',
  'sign-wall': 'station.signWall',
  'contact-desk': 'station.contactDesk',
  trapdoor: 'station.trapdoor',
  tunnel: 'station.tunnel',
}

/** Crosshair + game-style tooltip above the hotbar + tiny control hint. */
export function CrosshairTooltip() {
  const s = useS()
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const focused = useAppStore((st) => st.focusedStation)
  const isTouch = useAppStore((st) => st.isTouch)
  const paused = useAppStore(selectPaused)

  if (paused) return null

  let action = ''
  if (focused) {
    if (focused.startsWith('bay:')) {
      const p = content.projects.find((q) => q.id === focused.slice(4))
      const sub: LocalizedText | undefined = p?.shortTitle
      action = `${s('station.bay')}${sub ? ` · ${t(sub, locale)}` : ''}`
    } else {
      const k = STATION_KEY[focused]
      action = k ? s(k) : ''
    }
  }
  const text = focused ? (isTouch ? s('prompt.tapToInteract', { action }) : s('prompt.interact', { action })) : ''

  return (
    <>
      {!isTouch && <div className="mc-cross" aria-hidden />}
      {focused && <div className="mc-tip" role="status">{text}</div>}
      {!focused && !isTouch && <div className="mc-hint">{x('hotbarHint')}</div>}
    </>
  )
}

/** Top-left debug-style readout (visitors / stars). */
export function DebugText() {
  const s = useS()
  const stats = useAppStore((st) => st.stats)
  if (!stats) return null
  return (
    <div className="mc-debug mc-text" aria-hidden>
      <span>{s('stats.visitors')}: {stats.visitors.toLocaleString()}</span>
      <br />
      <span>{s('stats.stars')}: {stats.totalStars.toLocaleString()}</span>
    </div>
  )
}
