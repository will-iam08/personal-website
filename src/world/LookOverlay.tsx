import React, { useEffect, useRef, useState } from 'react'
import { LOOK_UI_EVENT, type LookUiState } from './interact'

const TXT = {
  en: {
    first: 'Click to look around · Esc releases the mouse',
    again: 'Click to look around',
    release: 'Esc to release the mouse',
    board: 'Board shuttle',
    boardSub: 'back to the station',
  },
  zh: {
    first: '点击画面即可环顾四周 · 按 Esc 释放鼠标',
    again: '点击画面环顾四周',
    release: '按 Esc 释放鼠标',
    board: '登船返回',
    boardSub: '飞回车站',
  },
} as const

/**
 * Mouse-look hint, centre reticle (pointer lock) and the "Board shuttle / 登船返回" hover prompt.
 * Driven by PlayerController's `pw:look-ui` event (sent only on change); the prompt follows the cursor with a direct
 * style write, so moving the mouse never re-renders React.
 */
export const LookOverlay: React.FC<{ locale: 'en' | 'zh' }> = ({ locale }) => {
  const [ui, setUi] = useState<LookUiState>({ mode: 'off', hover: null })
  const [lockedOnce, setLockedOnce] = useState(false)
  const [showRelease, setShowRelease] = useState(false)
  const promptRef = useRef<HTMLDivElement | null>(null)
  const posRef = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const onUi = (ev: Event) => {
      const d = (ev as CustomEvent<LookUiState>).detail
      if (d) setUi(d)
    }
    const onMove = (e: PointerEvent) => {
      posRef.current.x = e.clientX
      posRef.current.y = e.clientY
      const el = promptRef.current
      if (el && el.dataset.follow === '1') el.style.transform = `translate(${e.clientX + 18}px, ${e.clientY + 14}px)`
    }
    window.addEventListener(LOOK_UI_EVENT, onUi)
    window.addEventListener('pointermove', onMove)
    return () => {
      window.removeEventListener(LOOK_UI_EVENT, onUi)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  const locked = ui.mode === 'locked'
  useEffect(() => {
    if (!locked) return
    setLockedOnce(true)
    setShowRelease(true)
    const id = window.setTimeout(() => setShowRelease(false), 2600)
    return () => window.clearTimeout(id)
  }, [locked])

  const t = TXT[locale]
  const follow = ui.hover && !locked
  return (
    <div aria-hidden data-testid="look-overlay" data-mode={ui.mode} data-hover={ui.hover ?? ''} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 3 }}>
      {locked && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: ui.hover ? 14 : 6,
            height: ui.hover ? 14 : 6,
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            background: ui.hover ? 'transparent' : 'rgba(235, 250, 255, 0.85)',
            boxShadow: ui.hover ? 'inset 0 0 0 2px #38d8ff, 0 0 10px #00e5ff88' : '0 0 0 1px rgba(0, 0, 0, 0.45)',
            transition: 'width .12s ease, height .12s ease',
          }}
        />
      )}
      {(ui.mode === 'free' || (locked && showRelease)) && (
        <div
          data-testid="look-hint"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 'calc(154px + env(safe-area-inset-bottom, 0px))',
            transform: 'translateX(-50%)',
            padding: '6px 12px',
            background: 'rgba(6, 12, 22, 0.72)',
            boxShadow: 'inset 0 0 0 1px rgba(56, 216, 255, 0.45)',
            color: '#d6f2ff',
            font: '500 13px Inter, "Noto Sans SC", sans-serif',
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
            maxWidth: 'calc(100vw - 32px)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            opacity: locked || !lockedOnce ? 0.95 : 0.6,
          }}
        >
          {locked ? t.release : lockedOnce ? t.again : t.first}
        </div>
      )}
      {ui.hover === 'shuttle' && (
        <div
          ref={promptRef}
          data-testid="board-prompt"
          data-follow={follow ? '1' : '0'}
          style={{
            position: 'absolute',
            left: follow ? 0 : '50%',
            top: follow ? 0 : 'calc(50% + 18px)',
            transform: follow ? `translate(${posRef.current.x + 18}px, ${posRef.current.y + 14}px)` : 'translateX(-50%)',
            padding: '6px 11px',
            background: 'rgba(6, 12, 22, 0.8)',
            boxShadow: 'inset 0 0 0 2px #38d8ff, 0 0 14px #00e5ff40',
            color: '#eafaff',
            font: '600 14px Inter, "Noto Sans SC", sans-serif',
            whiteSpace: 'nowrap',
          }}
        >
          {t.board}
          <span style={{ marginLeft: 8, color: '#8fd8ea', fontWeight: 500, fontSize: 12 }}>{t.boardSub} · {locale === 'zh' ? '点击' : 'click'}</span>
        </div>
      )}
    </div>
  )
}
