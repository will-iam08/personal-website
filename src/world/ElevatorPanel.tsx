import React, { useEffect, useState } from 'react'

type FloorChoice = 'main' | 'l2' | 'basement' | 'leave'

const ROWS: Array<{ id: FloorChoice; code: string; en: string; zh: string }> = [
  { id: 'l2', code: 'L2', en: 'Observatory', zh: '观星台' },
  { id: 'main', code: 'L1', en: 'Main Lab', zh: '主层实验室' },
  { id: 'basement', code: 'B1', en: 'Server Room', zh: '服务器机房' },
  { id: 'leave', code: '◀', en: 'Step out', zh: '走出电梯' },
]

/**
 * Floor-select panel shown while the visitor stands in the cab (PlayerController ride phase 'select').
 * Mouse/touch: hover + click. Keyboard: W/S or arrows to aim, E/Enter to press, Q to step out (never Esc) (1/2 jump straight to a floor).
 * L2 is the observation deck.
 */
export const ElevatorPanel: React.FC<{ locale: 'en' | 'zh' }> = ({ locale }) => {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState<'main' | 'l2' | 'basement'>('main')
  const [aim, setAim] = useState(0)

  useEffect(() => {
    const onPanel = (ev: Event) => {
      const d = (ev as CustomEvent<{ open: boolean; current: 'main' | 'l2' | 'basement' }>).detail
      setOpen(!!d?.open)
      if (d?.open) {
        setCurrent(d.current)
        setAim(ROWS.findIndex((r) => r.id === d.current))
      }
    }
    window.addEventListener('pw:elevator-panel', onPanel)
    return () => window.removeEventListener('pw:elevator-panel', onPanel)
  }, [])

  const pick = (c: FloorChoice) => window.dispatchEvent(new CustomEvent('pw:elevator-pick', { detail: { choice: c } }))

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const eat = () => {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') { eat(); setAim((a) => (a + ROWS.length - 1) % ROWS.length) }
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') { eat(); setAim((a) => (a + 1) % ROWS.length) }
      else if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') { eat(); pick(ROWS[aim].id) }
      else if (e.code === 'Digit1') { eat(); pick('main') }
      else if (e.code === 'Digit2') { eat(); pick('l2') }
      else if (e.code === 'Digit3') { eat(); pick('basement') }
      else if (e.code === 'KeyQ') { eat(); pick('leave') } // never Esc: Esc only releases the mouse
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, aim])

  if (!open) return null
  const zh = locale === 'zh'
  return (
    <div
      role="dialog"
      aria-label={zh ? '电梯楼层面板' : 'Elevator floor panel'}
      data-testid="elevator-panel"
      style={{
        position: 'absolute', right: 'max(16px, 5vw)', top: '50%', transform: 'translateY(-50%)', zIndex: 30,
        width: 'min(260px, 62vw)', padding: 12, background: 'rgba(8,13,22,0.88)', border: '2px solid #2a3b50',
        boxShadow: '0 0 0 2px #05080f, 0 0 24px rgba(36,200,232,0.18)', fontFamily: 'var(--font-pixel, monospace)', color: '#d6f2ff', pointerEvents: 'auto',
      }}
    >
      <div style={{ fontSize: 10, letterSpacing: 2, color: '#e69b28', marginBottom: 8 }}>{zh ? '电梯 · 选择楼层' : 'LIFT · SELECT FLOOR'}</div>
      {ROWS.map((r, i) => {
        const here = r.id === current
        const active = i === aim
        return (
          <button
            key={r.id}
            data-floor-btn={r.id}
            onMouseEnter={() => setAim(i)}
            onClick={() => pick(r.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 44, marginTop: 6, padding: '6px 10px', textAlign: 'left', cursor: 'pointer',
              background: active ? 'rgba(36,200,232,0.18)' : 'rgba(255,255,255,0.03)', color: 'inherit', font: 'inherit',
              border: `2px solid ${active ? '#24c8e8' : here ? '#e69b28' : '#2a3b50'}`,
            }}
          >
            <span style={{ fontSize: 20, minWidth: 34, color: here ? '#e69b28' : '#24c8e8' }}>{r.code}</span>
            <span style={{ fontSize: 12, lineHeight: 1.25 }}>
              {zh ? r.zh : r.en}
              {here && <em style={{ display: 'block', fontSize: 9, fontStyle: 'normal', color: '#e69b28' }}>{zh ? '● 当前楼层' : '● YOU ARE HERE'}</em>}
            </span>
          </button>
        )
      })}
      <div style={{ marginTop: 8, fontSize: 9, opacity: 0.7 }}>{zh ? 'W/S 选择 · E 确认 · Q 离开' : 'W/S aim · E press · Q step out'}</div>
    </div>
  )
}
