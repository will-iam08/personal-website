/**
 * Points on the rendered glyphs of an element's text, for the hero's name assembly (./scene/renderer.ts).
 * Each word is redrawn on a 2D canvas at the exact box the browser laid it out in (Range rects), with the element's own font
 * and tracking, then ink pixels are sampled on a jittered grid. Runs once on the main thread after idle (~2 ms).
 * Positions are CSS px relative to `at`, the element's top-left in the viewport when sampled.
 */
export function sampleGlyphs(el: HTMLElement, max: number): { pts: Float32Array; at: [number, number] } | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const node = walker.nextNode() as Text | null
  if (!node || !node.data.trim()) return null
  const host = node.parentElement ?? el
  const box = el.getBoundingClientRect()
  if (box.width < 4 || box.height < 4) return null
  const cs = getComputedStyle(host)
  const pad = 8
  const cw = Math.ceil(box.width + pad * 2)
  const ch = Math.ceil(box.height + pad * 2)
  const c = document.createElement('canvas')
  c.width = cw
  c.height = ch
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  const tracking = cs.letterSpacing && cs.letterSpacing !== 'normal' ? cs.letterSpacing : '0px'
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = tracking
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  const ascent = ctx.measureText(node.data).fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.9
  const range = document.createRange()
  const words = /\S+/g
  let m: RegExpExecArray | null
  while ((m = words.exec(node.data))) {
    range.setStart(node, m.index)
    range.setEnd(node, m.index + m[0].length)
    const r = range.getBoundingClientRect()
    ctx.fillText(m[0], r.left - box.left + pad, r.top - box.top + pad + ascent)
  }
  const data = ctx.getImageData(0, 0, cw, ch).data
  let ink = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] > 140) ink++
  if (!ink) return null
  // grid step so that about 1.4 × max cells are inked, then keep a random `max`
  const step = Math.max(1, Math.sqrt(ink / (max * 1.4)))
  const cand: number[] = []
  let seed = 7
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  for (let y = step / 2; y < ch; y += step) {
    for (let x = step / 2; x < cw; x += step) {
      const jx = x + (rnd() - 0.5) * step
      const jy = y + (rnd() - 0.5) * step
      const ix = Math.min(cw - 1, Math.max(0, Math.round(jx)))
      const iy = Math.min(ch - 1, Math.max(0, Math.round(jy)))
      if (data[(iy * cw + ix) * 4 + 3] > 140) cand.push(jx - pad, jy - pad)
    }
  }
  const n = Math.min(max, cand.length / 2)
  // Fisher–Yates on point pairs, keep the first n
  for (let i = cand.length / 2 - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const ax = cand[i * 2], ay = cand[i * 2 + 1]
    cand[i * 2] = cand[j * 2]
    cand[i * 2 + 1] = cand[j * 2 + 1]
    cand[j * 2] = ax
    cand[j * 2 + 1] = ay
  }
  return { pts: new Float32Array(cand.slice(0, n * 2)), at: [box.left, box.top] }
}
