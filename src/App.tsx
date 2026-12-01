/**
 * App shell. OWNED BY OPUS. Wires World (Carbon) + UIRoot (Sonnet) + api/sfx (Sol) + content (Neon)
 * through the shared store in src/state.
 */
import { lazy, Suspense, useCallback, useEffect } from 'react'
import type { Floor, StationId } from '@/types/portfolio'
import { selectPaused, useAppStore } from '@/state'
import { content } from '@/content'
import { api } from '@/api/client'
import { sfx } from '@/audio'
import { UIRoot, handleStationInteract } from '@/ui'

// The 3D world (three.js) loads in its own chunk so the HUD and Book Mode are usable immediately.
const World = lazy(() => import('@/world').then((m) => ({ default: m.World })))

export default function App() {
  const locale = useAppStore((s) => s.locale)
  const viewMode = useAppStore((s) => s.viewMode)
  const signs = useAppStore((s) => s.signs)
  const paused = useAppStore(selectPaused)
  const setFocusedStation = useAppStore((s) => s.setFocusedStation)
  const setFloor = useAppStore((s) => s.setFloor)
  const setWorldReady = useAppStore((s) => s.setWorldReady)

  // Initial data: signs for the Sign Wall, visitor count + GitHub stats for the HUD. Never throws.
  useEffect(() => {
    const st = useAppStore.getState()
    document.documentElement.lang = st.locale === 'zh' ? 'zh-CN' : 'en'
    let cancelled = false
    ;(async () => {
      const [signsRes, statsRes] = await Promise.all([api.getSigns(), api.getStats()])
      if (cancelled) return
      if (signsRes.ok) st.setSigns(signsRes.data)
      if (statsRes.ok) st.setStats(statsRes.data)
      st.setApiOffline(signsRes.offline || statsRes.offline)
      const visit = await api.recordVisit()
      if (cancelled || !visit.ok) return
      const cur = useAppStore.getState().stats
      if (cur) useAppStore.getState().setStats({ ...cur, visitors: visit.data.visitors })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Footsteps from the world → audio engine.
  useEffect(() => {
    const onSfx = (e: Event) => {
      if ((e as CustomEvent<string>).detail === 'footstep') sfx.play('footstep')
    }
    window.addEventListener('pw:sfx', onSfx)
    return () => window.removeEventListener('pw:sfx', onSfx)
  }, [])

  const onFloorChange = useCallback(
    (floor: Floor) => {
      setFloor(floor)
      sfx.setAmbience(floor)
    },
    [setFloor],
  )
  const onFocusStation = useCallback((id: StationId | null) => setFocusedStation(id), [setFocusedStation])
  const onReady = useCallback(() => setWorldReady(true), [setWorldReady])

  return (
    <>
      <Suspense fallback={null}>
        <World
          content={content}
          locale={locale}
          viewMode={viewMode}
          paused={paused}
          signs={signs}
          onFocusStation={onFocusStation}
          onInteract={handleStationInteract}
          onFloorChange={onFloorChange}
          onReady={onReady}
        />
      </Suspense>
      <UIRoot />
    </>
  )
}
