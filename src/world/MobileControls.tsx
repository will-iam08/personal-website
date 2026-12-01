import React, { useRef, useState } from 'react'
import type { Locale, StationId, UIStringKey, UIStrings } from '@/types/portfolio'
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

function resolveStationActionKey(station: StationId): UIStringKey {
  switch (station) {
    case 'lectern':
      return 'station.lectern'
    case 'resume-chest':
      return 'station.resumeChest'
    case 'sign-wall':
      return 'station.signWall'
    case 'contact-desk':
      return 'station.contactDesk'
    case 'trapdoor':
      return 'station.trapdoor'
    case 'tunnel':
      return 'station.tunnel'
    default:
      return 'station.bay'
  }
}

interface MobileControlsProps {
  inputRef: React.MutableRefObject<MobileInputState>
  visible: boolean
  paused: boolean
  cinematic: boolean
  locale: Locale
  uiStrings: UIStrings
  focusedStation: StationId | null
  onInteractFocused: () => void
}

const STICK_RADIUS = 38

const BEVEL_PANEL_STYLE: React.CSSProperties = {
  background: 'rgba(139, 139, 139, 0.82)',
  border: '2px solid #000000',
  boxShadow: 'inset 2px 2px 0 #FFFFFF, inset -2px -2px 0 #555555',
  borderRadius: 0,
}

const BEVEL_BUTTON_STYLE: React.CSSProperties = {
  background: '#9E9E9E',
  border: '2px solid #000000',
  boxShadow: 'inset 2px 2px 0 #FFFFFF, inset -2px -2px 0 #555555',
  borderRadius: 0,
  color: '#FFFFFF',
  textShadow: '2px 2px 0 #3F3F3F',
  fontFamily: '"Fusion Pixel", "Silkscreen", "Press Start 2P", monospace',
  WebkitFontSmoothing: 'none',
  cursor: 'pointer',
  touchAction: 'manipulation',
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  inputRef,
  visible,
  paused,
  cinematic,
  locale,
  uiStrings,
  focusedStation,
  onInteractFocused,
}) => {
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const activePointerId = useRef<number | null>(null)
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

  if (!visible || paused || cinematic) return null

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

  const actionText = focusedStation
    ? t(uiStrings[resolveStationActionKey(focusedStation)], locale) ||
      (locale === 'zh' ? '交互' : 'interact')
    : locale === 'zh'
      ? '交互'
      : 'interact'

  const interactLabel =
    ui(uiStrings, 'prompt.tapToInteract', locale, { action: actionText }) ||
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
      {/* Classic Beveled Gray Joystick Pad (bottom-left, positioned above hotbar) */}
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
          ...BEVEL_PANEL_STYLE,
          position: 'absolute',
          left: 'max(14px, env(safe-area-inset-left, 14px))',
          bottom: 'calc(74px + env(safe-area-inset-bottom, 0px))',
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
            background: 'rgba(0, 0, 0, 0.25)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            width: 68,
            height: 2,
            background: 'rgba(0, 0, 0, 0.25)',
          }}
        />
        <div
          style={{
            ...BEVEL_BUTTON_STYLE,
            background: '#C6C6C6',
            width: 36,
            height: 36,
            transform: `translate3d(${Math.round(knob.x)}px, ${Math.round(knob.y)}px, 0)`,
          }}
        />
      </div>

      {/* Beveled Gray Jump + Use Buttons (bottom-right, above hotbar) */}
      <div
        style={{
          position: 'absolute',
          right: 'max(14px, env(safe-area-inset-right, 14px))',
          bottom: 'calc(74px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 8,
          pointerEvents: 'auto',
        }}
      >
        {focusedStation && (
          <button
            type="button"
            data-testid="mobile-interact-btn"
            onClick={(e) => {
              e.stopPropagation()
              onInteractFocused()
            }}
            style={{
              ...BEVEL_BUTTON_STYLE,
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
            ...BEVEL_BUTTON_STYLE,
            width: 48,
            height: 48,
            fontSize: 16,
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
