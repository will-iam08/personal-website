import { useEffect, useState } from 'react'
import { useAppStore } from '@/state'

/**
 * Deferred asset loading: models that are only seen inside the lab (elevator cab, L2 observatory + galaxy sky, lab NPCs)
 * are not part of the first load. They start downloading once the title screen is up and idle (world ready + a few seconds),
 * or when the visitor reaches the lab, whichever comes first, so they are decoded, compiled and on the GPU (shader prewarm in
 * StationOpening) long before the shuttle lands instead of freezing the first frames in the lab.
 * Until then (and while they load) the elevator and L2 use their procedural fallbacks.
 */
let reached: Promise<void> | null = null
const isLab = (screen: string) => screen === 'play'
const IDLE_DELAY_MS = 4000

export function whenLabReached(): Promise<void> {
  if (!reached) {
    reached = new Promise<void>((resolve) => {
      if (isLab(useAppStore.getState().screen)) return resolve()
      let timer = 0
      const done = () => {
        unsub()
        window.clearTimeout(timer)
        resolve()
      }
      const check = (s: { screen: string; worldReady: boolean }) => {
        if (isLab(s.screen)) return done()
        if (s.worldReady && !timer) timer = window.setTimeout(done, IDLE_DELAY_MS)
      }
      const unsub = useAppStore.subscribe(check)
      check(useAppStore.getState())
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
