import React, { useEffect, useRef, useState } from 'react'
import { LOOK_UI_EVENT, REQUEST_LOOK_EVENT, type LookUiState } from './interact'

const TXT = {
  en: {
    first: 'Click to look around',
    firstSub: 'Move the mouse to turn · WASD to walk · Esc frees the cursor',
    again: 'Click to resume',
    againSub: 'Mouse look is paused · WASD still walks',
    release: 'Esc frees the cursor',
    board: 'Board shuttle',
    boardSub: 'back to the station',
  },
  zh: {
    first: '点击画面，用鼠标环顾四周',
    firstSub: '移动鼠标转向 · WASD 行走 · Esc 释放鼠标',
    again: '点击画面继续',
    againSub: '鼠标视角已暂停 · WASD 仍可行走',
    release: '按 Esc 释放鼠标',
    board: '登船返回',
    boardSub: '飞回车站',
  },
} as const

/**
 * Mouse look is the default on desktop: a clear "Click to look around" card at the start, "Click to resume" after Esc
 * (or a panel) gave the cursor back, a short "Esc frees the cursor" note when the lock engages, the centre reticle under
 * pointer lock and the "Board shuttle / 登船返回" hover prompt. Clicking the card itself also takes the mouse.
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
  // the card stays out of the way while the shuttle is under the cursor (that click boards instead)
  const card = ui.mode === 'free' && !ui.hover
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
      {card && (
        <div
          data-testid="look-hint"
          data-kind={lockedOnce ? 'resume' : 'first'}
          onClick={() => window.dispatchEvent(new Event(REQUEST_LOOK_EVENT))}
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            padding: '14px 22px 12px',
            background: 'rgba(6, 12, 22, 0.8)',
            boxShadow: 'inset 0 0 0 2px rgba(56, 216, 255, 0.75), 0 0 24px #00e5ff33',
            color: '#eafaff',
            textAlign: 'center',
            maxWidth: 'calc(100vw - 32px)',
            cursor: 'pointer',
            pointerEvents: 'auto',
          }}
        >
          <div style={{ font: '600 18px Inter, "Noto Sans SC", sans-serif', letterSpacing: '0.02em' }}>
            <span
              style={{
                display: 'inline-block',
                width: 12,
                height: 18,
                marginRight: 10,
                verticalAlign: -3,
                borderRadius: 6,
                boxShadow: 'inset 0 0 0 2px #38d8ff',
                background: 'linear-gradient(#38d8ff 0 0) 5px 3px / 2px 5px no-repeat',
              }}
            />
            {lockedOnce ? t.again : t.first}
          </div>
          <div style={{ marginTop: 6, font: '500 12px Inter, "Noto Sans SC", sans-serif', color: '#9fd6e6', whiteSpace: 'normal' }}>
            {lockedOnce ? t.againSub : t.firstSub}
          </div>
        </div>
      )}
      {locked && showRelease && (
        <div
          data-testid="look-hint"
          data-kind="release"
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
            opacity: 0.95,
          }}
        >
          {t.release}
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
