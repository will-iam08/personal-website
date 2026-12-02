import { useEffect, useState } from 'react'
import { useAppStore } from '@/state'

/**
 * Deferred asset loading: models that are only seen inside the lab (elevator cab, L2 observatory + galaxy sky, lab NPCs)
 * start downloading the first time the visitor reaches 'play' (after the shuttle lands), not on the title screen.
 * Until then (and while they load) the elevator and L2 use their procedural fallbacks.
 */
let reached: Promise<void> | null = null
const isLab = (screen: string) => screen === 'play'

export function whenLabReached(): Promise<void> {
  if (!reached) {
    reached = new Promise<void>((resolve) => {
      if (isLab(useAppStore.getState().screen)) return resolve()
      const unsub = useAppStore.subscribe((s) => {
        if (isLab(s.screen)) {
          unsub()
          resolve()
        }
      })
    })
  }
  return reached
}

/** React flag: true from the first time the visitor reaches the lab onwards. */
export function useLabReached(): boolean {
  const [ok, setOk] = useState(() => isLab(useAppStore.getState().screen))
  useEffect(() => {
    if (ok) return
    let alive = true
    void whenLabReached().then(() => alive && setOk(true))
    return () => {
      alive = false
    }
  }, [ok])
  return ok
}
