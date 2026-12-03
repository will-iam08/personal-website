/**
 * Worker side of the hero scene: owns the OffscreenCanvas and the WebGL context, so context creation (which can wait on a
 * cold or sleeping GPU for a long time), shader linking and every frame stay off the page's main thread.
 * In:  { t: 'init', canvas, opts } once, then RenderMsg.   Out: { t: 'ready' | 'fail' | 'lost' } and { t: 'stats', s, running }.
 */
import { createRenderer, type RenderMsg, type RenderOpts, type Renderer } from './renderer'

type InMsg = RenderMsg | { t: 'init'; canvas: OffscreenCanvas; opts: RenderOpts }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<InMsg>) => void) | null
  postMessage: (m: unknown) => void
  close: () => void
}

let renderer: Renderer | null = null
let failed = false
const queue: RenderMsg[] = []

scope.onmessage = (e) => {
  const m = e.data
  if (m.t === 'init') {
    createRenderer(
      m.canvas,
      m.opts,
      (s, running) => scope.postMessage({ t: 'stats', s, running }),
      () => scope.postMessage({ t: 'lost' }),
    )
      .then((r) => {
        renderer = r
        if (!r) {
          failed = true
          scope.postMessage({ t: 'fail' })
          return
        }
        scope.postMessage({ t: 'ready' })
        for (const q of queue.splice(0)) r.handle(q)
      })
      .catch((err) => {
        failed = true
        scope.postMessage({ t: 'fail', err: String(err) })
      })
    return
  }
  if (renderer) renderer.handle(m)
  else if (!failed) queue.push(m)
  if (m.t === 'destroy') scope.close()
}
