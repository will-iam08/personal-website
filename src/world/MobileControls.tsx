import React, { useRef, useState } from 'react'
import type { Locale, StationId, UIStringKey, UIStrings } from '@/types/portfolio'
import { t, ui } from '@/state'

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

export interface MobileInputState {
  /** -1 (left) to +1 (right) */
  strafe: number
  /** -1 (backward) to +1 (forward) */
  forward: number
  /** Accumulated yaw delta in radians */
  lookDeltaX: number
  /** Accumulated pitch delta in radians */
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

interface MobileControlsProps {
  inputRef: React.MutableRefObject<MobileInputState>
  visible: boolean
  paused: boolean
  locale: Locale
  uiStrings: UIStrings
  focusedStation: StationId | null
  onInteractFocused: () => void
}

const STICK_RADIUS = 44

export const MobileControls: React.FC<MobileControlsProps> = ({
  inputRef,
  visible,
  paused,
  locale,
  uiStrings,
  focusedStation,
  onInteractFocused,
}) => {
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const activePointerId = useRef<number | null>(null)
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

  if (!visible || paused) return null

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
      {/* Left Virtual Thumbstick */}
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
          position: 'absolute',
          left: 'max(18px, env(safe-area-inset-left, 18px))',
          bottom: 'max(22px, env(safe-area-inset-bottom, 22px))',
          width: 112,
          height: 112,
          borderRadius: 16,
          border: '3px solid rgba(245, 158, 11, 0.7)',
          background: 'rgba(15, 18, 28, 0.72)',
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)',
          pointerEvents: 'auto',
          touchAction: 'none',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {/* Crosshair ticks */}
        <div
          style={{
            position: 'absolute',
            width: 2,
            height: 76,
            background: 'rgba(226, 232, 240, 0.14)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            width: 76,
            height: 2,
            background: 'rgba(226, 232, 240, 0.14)',
          }}
        />
        {/* Pixel Knob */}
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 8,
            border: '2px solid #fde68a',
            background: 'linear-gradient(180deg, #f59e0b 0%, #b45309 100%)',
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.5)',
          }}
        />
      </div>

      {/* Right Action Cluster: Interact + Hop */}
      <div
        style={{
          position: 'absolute',
          right: 'max(18px, env(safe-area-inset-right, 18px))',
          bottom: 'max(24px, env(safe-area-inset-bottom, 24px))',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 10,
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
              padding: '12px 16px',
              borderRadius: 8,
              border: '2px solid #fde68a',
              background: 'linear-gradient(180deg, #f59e0b 0%, #b45309 100%)',
              color: '#11131a',
              fontFamily: '"Silkscreen", "Press Start 2P", "Noto Sans SC", monospace',
              fontWeight: 700,
              fontSize: 12,
              boxShadow: '0 4px 16px rgba(245, 158, 11, 0.45)',
              cursor: 'pointer',
              touchAction: 'manipulation',
            }}
          >
            ✋ {interactLabel}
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
            width: 50,
            height: 50,
            borderRadius: 10,
            border: '2px solid rgba(226, 232, 240, 0.45)',
            background: 'rgba(15, 18, 28, 0.72)',
            color: '#f8fafc',
            fontFamily: '"Silkscreen", monospace',
            fontSize: 16,
            fontWeight: 700,
            cursor: 'pointer',
            touchAction: 'manipulation',
          }}
        >
          ▲
        </button>
      </div>
    </div>
  )
}
