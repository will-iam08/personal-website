import { useCallback, useEffect, useRef, useState } from 'react'
import { content } from '@/content'
import { requestWorldTeleport, selectPaused, ui as uiText, useAppStore } from '@/state'
import type { UIStringKey } from '@/types/portfolio'
import { INFO_STATIONS } from './Info'
import { QualityButton } from './QualityButton'
import { play, useS, useX } from './hooks'
import type { XKey } from './strings'
import { exitToAbout } from '@/landing/detect'

interface SlotDef {
  code: string
  label: (c: { floor: string; muted: boolean }) => { ui?: UIStringKey; x?: XKey }
}

const SLOTS: SlotDef[] = [
  { code: '目录', label: () => ({ ui: 'hud.openBook' }) },
  { code: 'CV', label: () => ({ ui: 'hud.resume' }) },
  { code: 'MAP', label: ({ floor }) => ({ x: floor === 'basement' ? 'goUp' : 'goDown' }) },
  { code: 'MSG', label: () => ({ ui: 'station.signWall' }) },
  { code: '@', label: () => ({ ui: 'station.contactDesk' }) },
  { code: 'EN', label: () => ({ ui: 'hud.language' }) },
  { code: 'SND', label: ({ muted }) => ({ ui: muted ? 'hud.unmute' : 'hud.mute' }) },
  { code: 'EXIT', label: () => ({ ui: 'menu.backToTitle' }) },
]

function typingTarget(el: EventTarget | null) {
  const n = el as HTMLElement | null
  return !!n && (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.isContentEditable)
}

export function Hud({ leaving }: { leaving: boolean }) {
  const s = useS()
  const x = useX()
  const rawSlot = useAppStore((st) => st.hotbarSlot)
  const slot = Math.min(rawSlot, SLOTS.length - 1) // first person only: 8 slots (the store wraps at 9)
  const setSlot = useAppStore((st) => st.setHotbarSlot)
  const floor = useAppStore((st) => st.floor)
  const muted = useAppStore((st) => st.muted)
  const paused = useAppStore(selectPaused)
  const [labelOn, setLabelOn] = useState(false)
  const first = useRef(true)

  const nameOf = (i: number) => {
    const k = SLOTS[i].label({ floor, muted })
    return k.ui ? s(k.ui) : x(k.x!)
  }

  const use = useCallback((i: number) => {
    const st = useAppStore.getState()
    switch (i) {
      case 0: play('book-open'); st.openBook(); break
      case 1: play('chest-open'); st.openModal('resume'); break
      case 2: {
        play('trapdoor')
        requestWorldTeleport('trapdoor')
        break
      }
      case 3: play('click'); st.openModal('guestbook'); break
      case 4: play('click'); st.openModal('contact'); break
      case 5: play('click'); st.toggleLocale(); break
      case 6: st.toggleMuted(); if (st.muted) play('click'); break
      case 7: play('click'); st.setScreen('leaving'); break
    }
  }, [])

  // item-name pop whenever the selection changes
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setLabelOn(true)
    const id = window.setTimeout(() => setLabelOn(false), 2000)
    return () => window.clearTimeout(id)
  }, [slot])

  // B = back to the station. It is a long trip, so the key asks first: press B again within 3 s (the HUD button and the
  // EXIT slot click go straight away; a click is already deliberate).
  const [confirmBack, setConfirmBack] = useState(false)
  const confirmTimer = useRef<number | null>(null)
  const armOrLeave = useCallback(() => {
    if (confirmTimer.current !== null) {
      window.clearTimeout(confirmTimer.current)
      confirmTimer.current = null
      setConfirmBack(false)
      play('click')
      useAppStore.getState().setScreen('leaving')
      return
    }
    play('dialog-blip')
    setConfirmBack(true)
    confirmTimer.current = window.setTimeout(() => {
      confirmTimer.current = null
      setConfirmBack(false)
    }, 3000)
  }, [])
  useEffect(() => () => { if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current) }, [])

  useEffect(() => {
    if (paused) return
    const onKey = (e: KeyboardEvent) => {
      if (typingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      const st = useAppStore.getState()
      if (e.key >= '1' && e.key <= String(SLOTS.length)) setSlot(Number(e.key) - 1)
      else if (e.code === 'KeyB') {
        if (st.screen === 'play' && !e.repeat) armOrLeave()
      } else if ((e.key === 'e' || e.key === 'E') && !st.focusedStation && !st.nearStation) {
        const i = Math.min(st.hotbarSlot, SLOTS.length - 1)
        if (i === SLOTS.length - 1) { if (st.screen === 'play' && !e.repeat) armOrLeave() } // EXIT slot by key asks first too
        else use(i)
      }
    }
    const onWheel = (e: WheelEvent) => {
      if (typingTarget(e.target) || !e.deltaY) return
      const st = useAppStore.getState()
      const n = SLOTS.length
      st.setHotbarSlot((((Math.min(st.hotbarSlot, n - 1) + (e.deltaY > 0 ? 1 : -1)) % n) + n) % n)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('wheel', onWheel)
    }
  }, [paused, setSlot, use, armOrLeave])

  const l2 = useL2State()
  const arriving = useElevatorArrival()
  const locKey: XKey = arriving
    ? (ARRIVE_LOC[arriving] ?? 'locFloor')
    : l2.l2 ? 'locL2' : floor === 'basement' ? 'locBase' : floor === 'rooftop' ? 'locRoof' : 'locFloor'

  return (
    <div className="nn-hud" data-leave={leaving ? 1 : 0}>
      <div className="nn-loc">{x(locKey)}</div>
      <div className="nn-acts">
        <button className="nn-chip" onClick={() => { play('click'); useAppStore.getState().setScreen('leaving') }}>{x('backTitle')} <span>B</span></button>
        <button className="nn-chip" onClick={() => { play('click'); useAppStore.getState().setScreen('entering') }}>{x('replay')}</button>
        <QualityButton className="nn-chip" />
        <button className="nn-chip" onClick={() => { play('click'); exitToAbout() }} data-testid="exit-lab-hud">{x('aboutPage')}</button>
      </div>
      {confirmBack && !leaving && <div className="nn-confirm" role="status" data-testid="back-confirm">{x('backConfirm')}</div>}
      <Stats />
      <Pill />
      <div className="nn-hb-wrap">
        <div className="nn-itemname" data-show={labelOn ? 1 : 0} aria-live="polite">&gt; {nameOf(slot)}</div>
        <div className="nn-hb" role="toolbar" aria-label="Hotbar">
          {SLOTS.map((d, i) => (
            <button
              key={d.code}
              className="nn-slot"
              aria-pressed={i === slot}
              aria-label={nameOf(i)}
              title={nameOf(i)}
              onClick={() => { setSlot(i); use(i) }}
            >
              <kbd>{i + 1}</kbd>
              {d.code}
            </button>
          ))}
        </div>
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
// v3.1 stations without a UIStringKey: bilingual labels live here
const EXTRA_STATION: Record<string, { zh: string; en: string }> = {
  hobbies: { zh: '兴趣 · 电影', en: 'Hobbies' },
  'project-screen': { zh: '项目大屏', en: 'Project Screen' },
  skills: { zh: '技能全息图', en: 'Skills Hologram' },
  gym: { zh: '健身', en: 'Gym' },
  hiking: { zh: '爬山', en: 'Hiking' },
  tennis: { zh: '网球街机', en: 'Tennis Arcade' },
  bench: { zh: '电子工作台', en: 'Electronics Bench' },
  awards: { zh: '奖项休息区', en: 'Awards Lounge' },
  exit: { zh: '出口 ▸ 屋顶', en: 'Exit ▸ Rooftop' },
}

const ARRIVE_LOC: Record<string, XKey> = { L2: 'locL2', L1: 'locFloor', B1: 'locBase' }

/**
 * Floor code the elevator is opening its doors on (`pw:elevator-arrive`, from the player controller), or null. The label follows it
 * from the moment the doors open; after the ride ends (null) it is held a moment so the floor / L2 state can catch up without a flash.
 */
function useElevatorArrival() {
  const [floor, setFloor] = useState<string | null>(null)
  useEffect(() => {
    let timer = 0
    const on = (e: Event) => {
      const f = (e as CustomEvent<{ floor: string | null }>).detail?.floor ?? null
      window.clearTimeout(timer)
      if (f) setFloor(f)
      else timer = window.setTimeout(() => setFloor(null), 400)
    }
    window.addEventListener('pw:elevator-arrive', on)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pw:elevator-arrive', on)
    }
  }, [])
  return floor
}

/** L2 observation deck state published by the world (`pw:l2-state`): drives the location label and hides the walk hint in the telescope view. */
function useL2State() {
  const [st, setSt] = useState({ l2: false, scope: false })
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ l2: boolean; scope: boolean }>).detail
      if (d) setSt({ l2: !!d.l2, scope: !!d.scope })
    }
    window.addEventListener('pw:l2-state', on)
    return () => window.removeEventListener('pw:l2-state', on)
  }, [])
  return st
}

/**
 * Prompt pill. Near a station: `[E] 查看 · name`. Focused on an info station: `[E] 返回 · 移动离开`.
 * Otherwise a walk hint. (No crosshair; the world outlines the target.)
 */
function Pill() {
  const x = useX()
  const focused = useAppStore((st) => st.focusedStation)
  const near = useAppStore((st) => st.nearStation)
  const npc = useAppStore((st) => st.npcLine)
  const locale = useAppStore((st) => st.locale)
  const isTouch = useAppStore((st) => st.isTouch)
  const paused = useAppStore(selectPaused)
  const l2 = useL2State()
  if (paused || l2.scope) return null

  const both = (key: UIStringKey) => ({ zh: uiText(content.ui, key, 'zh'), en: uiText(content.ui, key, 'en') })
  const nameOf = (id: string) => {
    if (id.startsWith('bay:')) {
      const p = content.projects.find((q) => q.id === id.slice(4))
      const b = both('station.bay')
      return { zh: `${b.zh}${p ? ` · ${p.shortTitle.zh}` : ''}`, en: `${b.en}${p ? ` · ${p.shortTitle.en}` : ''}` }
    }
    if (EXTRA_STATION[id]) return EXTRA_STATION[id]
    if (STATION_KEY[id]) return both(STATION_KEY[id])
    return { zh: '', en: '' }
  }
  const key = isTouch ? x('tapShort') : 'E'

  if (focused && INFO_STATIONS.includes(focused)) {
    // on touch the info panel sits where this pill would (both bottom: 190px) and the joystick-side
    // "Tap to exit view" button already offers the same action, so the pill is dropped there
    if (isTouch) return null
    return (
      <div className="nn-pill" role="status">
        <span className="nn-key">{key}</span>
        返回 · 移动离开<em> // back · walk away</em>
      </div>
    )
  }
  const id = focused ?? near
  if (id) {
    const n = nameOf(id)
    return (
      <div className="nn-pill" role="status">
        <span className="nn-key">{key}</span>
        查看 · {n.zh}<em> // view · {n.en}</em>
      </div>
    )
  }
  if (npc) {
    // compact two-line card: name chip on the left, EN on line 1, ZH on line 2 (EN first regardless of locale)
    const en = npc.line.en
    const zh = npc.line.zh
    return (
      <div className="nn-npc" role="status">
        <span className="nn-npc__name">{npc.name}</span>
        <div className="nn-npc__lines">
          <div title={en}>{en}</div>
          <div title={zh} className="nn-npc__zh">{zh}</div>
        </div>
      </div>
    )
  }
  return (
    <div className="nn-pill" role="status">
      {isTouch ? (
        x('walkHintTouch')
      ) : (
        <>
          <span className="nn-key">WASD</span>{locale === 'zh' ? '移动 · ' : 'move · '}
          <span className="nn-key">{locale === 'zh' ? '鼠标' : 'MOUSE'}</span>{locale === 'zh' ? '视角' : 'look'}
        </>
      )}
    </div>
  )
}
/** Top-right visitor / star readout. */
function Stats() {
  const s = useS()
  const stats = useAppStore((st) => st.stats)
  if (!stats) return null
  return (
    <div className="nn-stats" aria-hidden>
      <div>{s('stats.visitors')} <b>{stats.visitors.toLocaleString()}</b></div>
      <div>{s('stats.stars')} <b>{stats.totalStars.toLocaleString()}</b></div>
    </div>
  )
}
