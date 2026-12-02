import React, { useRef, useState } from 'react'
import type { Locale, Screen, StationId, UIStringKey, UIStrings } from '@/types/portfolio'
import { t, ui } from '@/state'

export interface MobileInputState {
  strafe: number
  forward: number
  lookDeltaX: number
  lookDeltaY: number
  jumpQueued: boolean
}

export function createInitialMobileInput(): MobileInputState {
  return {
    strafe: 0,
    forward: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    jumpQueued: false,
  }
}

const EXTRA_LABELS: Record<string, { zh: string; en: string }> = {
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

function resolveStationActionText(
  station: StationId,
  uiStrings: UIStrings,
  locale: Locale,
): string {
  if (EXTRA_LABELS[station]) {
    return EXTRA_LABELS[station][locale]
  }
  let key: UIStringKey = 'station.bay'
  switch (station) {
    case 'lectern':
      key = 'station.lectern'
      break
    case 'resume-chest':
      key = 'station.resumeChest'
      break
    case 'sign-wall':
      key = 'station.signWall'
      break
    case 'contact-desk':
      key = 'station.contactDesk'
      break
    case 'trapdoor':
      key = 'station.trapdoor'
      break
    case 'tunnel':
      key = 'station.tunnel'
      break
    default:
      key = 'station.bay'
      break
  }
  return t(uiStrings[key], locale) || (locale === 'zh' ? '交互' : 'Interact')
}

interface MobileControlsProps {
  inputRef: React.MutableRefObject<MobileInputState>
  visible: boolean
  paused: boolean
  screen: Screen
  locale: Locale
  uiStrings: UIStrings
  focusedStation: StationId | null
  nearStation: StationId | null
  onInteractFocused: () => void
}

const STICK_RADIUS = 38

const CHAMFER_CLIP =
  'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)'

const NEON_PANEL_STYLE: React.CSSProperties = {
  background: 'rgba(10, 15, 30, 0.85)',
  boxShadow: 'inset 0 0 0 2px #1b2a44, 0 0 18px rgba(0, 229, 255, 0.14)',
  clipPath: CHAMFER_CLIP,
}

const NEON_BUTTON_STYLE: React.CSSProperties = {
  background: 'rgba(10, 15, 30, 0.88)',
  border: 0,
  boxShadow: 'inset 0 0 0 2px #00e5ff, 0 0 14px rgba(0, 229, 255, 0.25)',
  clipPath: CHAMFER_CLIP,
  color: '#d8f6ff',
  fontFamily: '"Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif',
  WebkitFontSmoothing: 'none',
  cursor: 'pointer',
  touchAction: 'manipulation',
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  inputRef,
  visible,
  paused,
  screen,
  locale,
  uiStrings,
  focusedStation,
  nearStation,
  onInteractFocused,
}) => {
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const activePointerId = useRef<number | null>(null)
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

  if (!visible || paused || screen !== 'play') return null

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - originRef.current.x
    const dy = clientY - originRef.current.y
    const dist = Math.hypot(dx, dy)
    const clamped = Math.min(dist, STICK_RADIUS)
    const angle = Math.atan2(dy, dx)
    const kx = dist > 2 ? Math.cos(angle) * clamped : 0
    const ky = dist > 2 ? Math.sin(angle) * clamped : 0
    setKnob({ x: kx, y: ky })
    inputRef.current.strafe = kx / STICK_RADIUS
    inputRef.current.forward = -ky / STICK_RADIUS
  }

  const resetStick = () => {
    activePointerId.current = null
    setKnob({ x: 0, y: 0 })
    inputRef.current.strafe = 0
    inputRef.current.forward = 0
  }

  const targetStation = focusedStation ?? nearStation
  const actionText = focusedStation
    ? locale === 'zh'
      ? '返回'
      : 'Back'
    : targetStation
      ? resolveStationActionText(targetStation, uiStrings, locale)
      : locale === 'zh'
        ? '交互'
        : 'interact'

  const interactLabel = focusedStation
    ? locale === 'zh'
      ? '点击返回'
      : 'Tap to Exit View'
    : ui(uiStrings, 'prompt.tapToInteract', locale, { action: actionText }) ||
      (locale === 'zh' ? `点击${actionText}` : `Tap to ${actionText}`)

  return (
    <div
      data-testid="mobile-world-controls"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 6,
      }}
    >
      {/* Chamfered Neon-Noir Joystick Pad (bottom-left, above hotbar) */}
      <div
        data-testid="mobile-joystick"
        role="application"
        aria-label={locale === 'zh' ? '移动摇杆' : 'Movement joystick'}
        onPointerDown={(e) => {
          e.stopPropagation()
          activePointerId.current = e.pointerId
          const rect = e.currentTarget.getBoundingClientRect()
          originRef.current = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          }
          e.currentTarget.setPointerCapture?.(e.pointerId)
          updateStick(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return
          e.stopPropagation()
          updateStick(e.clientX, e.clientY)
        }}
        onPointerUp={(e) => {
          if (activePointerId.current !== e.pointerId) return
          e.stopPropagation()
          resetStick()
        }}
        onPointerCancel={resetStick}
        style={{
          ...NEON_PANEL_STYLE,
          position: 'absolute',
          left: 'max(14px, env(safe-area-inset-left, 14px))',
          bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))',
          width: 100,
          height: 100,
          pointerEvents: 'auto',
          touchAction: 'none',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: 2,
            height: 68,
            background: 'rgba(0, 229, 255, 0.22)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            width: 68,
            height: 2,
            background: 'rgba(0, 229, 255, 0.22)',
          }}
        />
        <div
          style={{
            ...NEON_BUTTON_STYLE,
            width: 36,
            height: 36,
            transform: `translate3d(${Math.round(knob.x)}px, ${Math.round(knob.y)}px, 0)`,
          }}
        />
      </div>

      {/* Chamfered Neon Jump + Interact Buttons (bottom-right, above hotbar) */}
      <div
        style={{
          position: 'absolute',
          right: 'max(14px, env(safe-area-inset-right, 14px))',
          bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 8,
          pointerEvents: 'auto',
        }}
      >
        {targetStation && (
          <button
            type="button"
            data-testid="mobile-interact-btn"
            onClick={(e) => {
              e.stopPropagation()
              onInteractFocused()
            }}
            style={{
              ...NEON_BUTTON_STYLE,
              boxShadow: 'inset 0 0 0 2px #ff2bd6, 0 0 16px rgba(255, 43, 214, 0.35)',
              padding: '10px 14px',
              fontSize: 12,
              lineHeight: 1.2,
            }}
          >
            {interactLabel}
          </button>
        )}

        <button
          type="button"
          data-testid="mobile-jump-btn"
          aria-label={locale === 'zh' ? '跳跃' : 'Jump'}
          onPointerDown={(e) => {
            e.stopPropagation()
            inputRef.current.jumpQueued = true
          }}
          style={{
            ...NEON_BUTTON_STYLE,
            width: 48,
            height: 48,
            fontSize: 15,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          ▲
        </button>
      </div>
    </div>
  )
}
