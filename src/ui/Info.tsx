import { useEffect, useRef } from 'react'
import { content } from '@/content'
import { selectPaused, t, useAppStore } from '@/state'
import type { StationId } from '@/types/portfolio'
import { play, useX } from './hooks'

/** Stations that show the crisp HTML info panel while focused. */
export const INFO_STATIONS: readonly StationId[] = ['project-screen', 'skills', 'hobbies', 'gym', 'hiking', 'tennis', 'sign-wall', 'bench', 'awards']

export function InfoPanel() {
  const focused = useAppStore((st) => st.focusedStation)
  const paused = useAppStore(selectPaused)
  if (!focused || paused || !INFO_STATIONS.includes(focused)) return null
  return (
    <div className="nn-info" key={focused} role="region">
      <Body id={focused} />
    </div>
  )
}

function Body({ id }: { id: StationId }) {
  switch (id) {
    case 'project-screen':
      return <Projects />
    case 'skills':
      return <Skills />
    case 'hobbies':
      return <Movie />
    case 'gym':
    case 'hiking':
    case 'tennis':
      return <Activity id={id} />
    case 'sign-wall':
      return <Signal />
    case 'bench':
      return <Bench />
    case 'awards':
      return <Awards />
    default:
      return null
  }
}

function Projects() {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const cur = useAppStore((st) => st.projectIndex)
  const stepProject = useAppStore((st) => st.stepProject)
  const n = content.projects.length
  const step = (d: 1 | -1) => {
    play('click')
    stepProject(d, n)
  }
  return (
    <>
      <h4>{x('infoProjects')}</h4>
      <ul>
        {content.projects.map((p, i) => (
          <li key={p.id} className={i === cur ? 'on' : undefined}>
            {p.chapter} {t(p.shortTitle, locale)}{p.metrics[0] ? ` · ${p.metrics[0].value}` : ''}
          </li>
        ))}
      </ul>
      <div className="nn-row2">
        <button onClick={() => step(-1)}>◂ {x('prev')}</button>
        <button onClick={() => step(1)}>{x('next')} ▸</button>
      </div>
      <p className="nn-k2">{x('infoProjectsHint')}</p>
    </>
  )
}

function Skills() {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  return (
    <>
      <h4>{x('infoSkills')}</h4>
      <ul>
        {content.profile.skills.map((g, i) => (
          <li key={i}>{t(g.label, locale)}: {g.items.join(' · ')}</li>
        ))}
      </ul>
    </>
  )
}

function Movie() {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const openModal = useAppStore((st) => st.openModal)
  const movie = content.hobbies?.movies[0]
  if (!movie) return null
  return (
    <>
      <h4>{x('infoHobbies')} {x('movieTag')}</h4>
      <p><b style={{ color: 'var(--amb)' }}>{movie.title.toUpperCase()}</b> ({movie.year}) — {t(movie.note, locale)}</p>
      <div className="nn-row2"><button onClick={() => { play('click'); openModal('movie') }}>{x('openPoster')}</button></div>
      <p className="nn-k2">{x('fanArtShort')}</p>
    </>
  )
}

function Activity({ id }: { id: 'gym' | 'hiking' | 'tennis' }) {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  const act = content.hobbies?.activities?.find((a) => a.id === id)
  const fallback = { gym: x('gymName'), hiking: x('hikeName'), tennis: x('tennisName') }[id]
  return (
    <>
      <h4>{x('infoHobbies')} {act ? t(act.label, locale) : fallback}</h4>
      {act && <p>{t(act.note, locale)}</p>}
      {id === 'tennis' && <Pong />}
    </>
  )
}

const BENCH_NOTE = {
  en: 'ESP32 dev board, breadboard and an MPU6050 on the scope: the same stack behind MotionTrack and the Stealth Bike OLED.',
  zh: '示波器前是 ESP32 开发板、面包板和 MPU6050：MotionTrack 与 Stealth Bike OLED 用的正是这套硬件。',
}
const BENCH_ITEMS = [
  'ESP32 · ESP8266 · Arduino',
  'MPU6050 · SSD1309 OLED · I2C / software I2C',
  { en: 'soldering · Fusion 360 · AutoCAD', zh: '焊接 · Fusion 360 · AutoCAD' },
]

function Bench() {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  return (
    <>
      <h4>{x('infoBench')}</h4>
      <p>{BENCH_NOTE[locale]}</p>
      <ul>{BENCH_ITEMS.map((it, i) => <li key={i}>{typeof it === 'string' ? it : it[locale]}</li>)}</ul>
    </>
  )
}

const AWARDS = [
  { en: "UWaterloo President's Scholarship of Distinction (2026)", zh: '滑铁卢大学校长荣誉奖学金（2026）' },
  { en: 'AP Scholar with Distinction (2026)', zh: 'AP 杰出学者奖（2026）' },
  { en: '3rd of 300+ teams, Raider Nationals 2023 (key team member)', zh: 'Raider Nationals 2023 全国赛 300+ 支队伍中第 3 名（核心队员）' },
]

function Awards() {
  const x = useX()
  const locale = useAppStore((st) => st.locale)
  return (
    <>
      <h4>{x('infoAwards')}</h4>
      <ul>{AWARDS.map((a, i) => <li key={i}>{a[locale]}</li>)}</ul>
    </>
  )
}

function Signal() {
  const x = useX()
  const openModal = useAppStore((st) => st.openModal)
  return (
    <>
      <h4>{x('infoSignal')}</h4>
      <p>{x('infoSignalText')}</p>
      <div className="nn-row2"><button onClick={() => { play('click'); openModal('guestbook') }}>{x('leaveSignal')}</button></div>
    </>
  )
}

/** Pixel tennis-pong vs the lab AI. Move the pointer (or finger) over the court. */
function Pong() {
  const x = useX()
  const ref = useRef<HTMLCanvasElement>(null)
  const scoreRef = useRef<HTMLParagraphElement>(null)
  const label = useRef({ you: x('pongYou'), lab: x('pongLab') })
  label.current = { you: x('pongYou'), lab: x('pongLab') }

  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    let by = 50, bx = 80, vx = 1.6, vy = 1.1, py = 40, ay = 40, me = 0, ai = 0
    let raf = 0
    let alive = true
    const onMove = (e: PointerEvent) => {
      const r = c.getBoundingClientRect()
      py = Math.max(0, Math.min(80, ((e.clientY - r.top) / r.height) * 100 - 10))
    }
    c.addEventListener('pointermove', onMove)
    c.addEventListener('pointerdown', onMove)
    const step = () => {
      if (!alive) return
      bx += vx
      by += vy
      if (by < 2 || by > 96) vy = -vy
      ay += Math.sign(by - 10 - ay) * Math.min(1.2, Math.abs(by - 10 - ay))
      if (bx < 8 && by > py && by < py + 20) {
        vx = Math.abs(vx) * 1.05
        vy += (by - py - 10) * 0.06
      }
      if (bx > 150 && by > ay && by < ay + 20) vx = -Math.abs(vx) * 1.03
      if (bx < 0) { ai++; bx = 80; by = 50; vx = 1.6 }
      if (bx > 160) { me++; bx = 80; by = 50; vx = -1.6 }
      g.fillStyle = '#04210f'; g.fillRect(0, 0, 160, 100)
      g.fillStyle = '#0a5a2c'
      for (let y = 0; y < 100; y += 6) g.fillRect(79, y, 2, 3)
      g.strokeStyle = '#38ff9c'; g.strokeRect(1.5, 1.5, 157, 97)
      g.fillStyle = '#38ff9c'; g.fillRect(4, py, 3, 20); g.fillRect(153, ay, 3, 20)
      g.fillStyle = '#ffe14a'; g.fillRect(bx - 2, by - 2, 4, 4)
      if (scoreRef.current) scoreRef.current.textContent = `${label.current.you} ${me} · ${label.current.lab} ${ai}`
      raf = requestAnimationFrame(step)
    }
    step()
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      c.removeEventListener('pointermove', onMove)
      c.removeEventListener('pointerdown', onMove)
    }
  }, [])

  return (
    <>
      <canvas ref={ref} className="nn-pong" width={160} height={100} aria-label="pixel tennis pong" />
      <p className="nn-k2" ref={scoreRef}>{x('pongYou')} 0 · {x('pongLab')} 0</p>
      <p className="nn-k2">{x('pongHint')}</p>
    </>
  )
}
