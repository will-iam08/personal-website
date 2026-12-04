/**
 * Main-thread controller of the board renderer (./pcbRenderer.ts). Starts it in ./pcbWorker.ts on an OffscreenCanvas
 * where possible (`?heroWorker=0` forces the inline path), otherwise inline; resolves null when WebGL is missing or
 * software-only, and the SVG drawing of the board (BoardHero's fallback) simply stays.
 * Exposes the stats on window.__board.
 */
import type { BoardMsg, BoardOpts, BoardStats } from './pcbRenderer'

export interface BoardScene {
  send(m: BoardMsg): void
  destroy(): void
}

export interface SceneStats extends BoardStats {
  running: boolean
  webgl: boolean
  worker: boolean
}

declare global {
  interface Window {
    __board?: SceneStats
  }
}

function canUseWorker(canvas: HTMLCanvasElement): boolean {
  if (new URLSearchParams(window.location.search).get('heroWorker') === '0') return false
  return typeof Worker !== 'undefined' && typeof canvas.transferControlToOffscreen === 'function' && typeof OffscreenCanvas !== 'undefined'
}

export async function createBoardScene(canvas: HTMLCanvasElement, opts: BoardOpts, onLost: () => void): Promise<BoardScene | null> {
  const stats: SceneStats = { frames: 0, cpuMs: 0, dtMs: 0, quality: 1, boot: -1, tex: 0, running: false, webgl: true, worker: false }
  const onStats = (s: BoardStats, running: boolean) => {
    Object.assign(stats, s)
    stats.running = running
  }
  let send: ((m: BoardMsg) => void) | null = null
  let close = () => {}
  if (canUseWorker(canvas)) {
    let worker: Worker | null = null
    try {
      worker = new Worker(new URL('./pcbWorker.ts', import.meta.url), { type: 'module', name: 'board-scene' })
    } catch {
      worker = null
    }
    if (worker) {
      const w = worker
      const off = canvas.transferControlToOffscreen()
      const ok = await new Promise<boolean>((resolve) => {
        w.onmessage = (e: MessageEvent<{ t: string; s?: BoardStats; running?: boolean }>) => {
          const d = e.data
          if (d.t === 'stats' && d.s) onStats(d.s, !!d.running)
          else if (d.t === 'ready') resolve(true)
          else if (d.t === 'fail') resolve(false)
          else if (d.t === 'lost') {
            stats.webgl = false
            stats.running = false
            onLost()
          }
        }
        w.onerror = () => resolve(false)
        w.postMessage({ t: 'init', canvas: off, opts }, [off])
      })
      if (!ok) {
        w.terminate()
        // the canvas now belongs to the dead worker: the SVG board stays
        return null
      }
      stats.worker = true
      send = (m) => w.postMessage(m)
      close = () => window.setTimeout(() => w.terminate(), 500)
    }
  }
  if (!send) {
    const { createRenderer } = await import('./pcbRenderer')
    const r = await createRenderer(canvas, opts, onStats, () => {
      stats.webgl = false
      stats.running = false
      onLost()
    })
    if (!r) return null
    send = (m) => r.handle(m)
  }
  window.__board = stats
  const s = send
  let alive = true
  return {
    send(m) {
      if (alive) s(m)
    },
    destroy() {
      if (!alive) return
      alive = false
      s({ t: 'destroy' })
      close()
      stats.running = false
    },
  }
}
