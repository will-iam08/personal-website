#!/usr/bin/env node
/**
 * Side-by-side crops for the compression before/after captures (tests/compress-measure.mjs and the per-test QA_OUT runs).
 * Pairs every `raw-<name>.png` with `ktx-<name>.png` in DIR, writes `sbs-<name>.png` (left = uncompressed, right = compressed,
 * both at 50 %) and `zoom-<name>.png` (the crops in CROPS, or the centre 480×300, at 200 %), and prints PSNR + the share of
 * pixels that moved by more than 12/255, so a degraded texture shows up as a number as well as a picture.
 * Usage: node tests/compress-sidebyside.mjs [DIR]   (default .qa-shots/compress)
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const DIR = path.resolve(process.argv[2] ?? path.join(ROOT, '.qa-shots', 'compress'))
/** name → crop rects [x, y, w, h] in screenshot pixels (centre 480×300 when absent) */
const CROPS = JSON.parse(process.env.CROPS ?? '{}')

const raw = async (f) => {
  const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, w: info.width, h: info.height }
}
const label = (text, w) =>
  Buffer.from(`<svg width="${w}" height="28"><rect width="100%" height="100%" fill="#000"/><text x="8" y="20" font-family="Segoe UI, Arial" font-size="16" fill="#fff">${text}</text></svg>`)

const names = fs.readdirSync(DIR).filter((f) => /^raw-.*\.png$/.test(f)).map((f) => f.slice(4, -4)).filter((n) => fs.existsSync(path.join(DIR, `ktx-${n}.png`)))
const rows = []
for (const n of names) {
  const A = path.join(DIR, `raw-${n}.png`), B = path.join(DIR, `ktx-${n}.png`)
  const a = await raw(A), b = await raw(B)
  if (a.w !== b.w || a.h !== b.h) { console.log(n, 'size differs, skipped'); continue }
  let se = 0, moved = 0
  for (let i = 0; i < a.data.length; i += 3) {
    let m = 0
    for (let k = 0; k < 3; k++) { const d = a.data[i + k] - b.data[i + k]; se += d * d; m = Math.max(m, Math.abs(d)) }
    if (m > 12) moved++
  }
  const px = a.data.length / 3
  const psnr = se ? 10 * Math.log10((255 * 255) / (se / (px * 3))) : Infinity
  rows.push({ name: n, psnr: +psnr.toFixed(1), movedPct: +((moved / px) * 100).toFixed(2) })
  const hw = Math.round(a.w / 2), hh = Math.round(a.h / 2)
  const half = (f) => sharp(f).resize(hw, hh).png().toBuffer()
  await sharp({ create: { width: hw * 2 + 8, height: hh + 28, channels: 3, background: '#000' } })
    .composite([
      { input: await half(A), left: 0, top: 28 }, { input: await half(B), left: hw + 8, top: 28 },
      { input: label(`uncompressed (public/models)`, hw), left: 0, top: 0 }, { input: label(`Draco + KTX2 (dist/models) — PSNR ${psnr.toFixed(1)} dB`, hw), left: hw + 8, top: 0 },
    ])
    .png().toFile(path.join(DIR, `sbs-${n}.png`))
  const cw = Math.min(480, a.w), ch = Math.min(300, a.h)
  const rects = CROPS[n] ?? [[Math.round((a.w - cw) / 2), Math.round((a.h - ch) / 2), cw, ch]]
  const tiles = []
  let y = 0, width = 0
  for (const [x, yy, w, h] of rects) {
    const crop = (f) => sharp(f).extract({ left: x, top: yy, width: w, height: h }).resize(w * 2, h * 2, { kernel: 'nearest' }).png().toBuffer()
    tiles.push({ input: await crop(A), left: 0, top: y }, { input: await crop(B), left: w * 2 + 8, top: y })
    y += h * 2 + 8
    width = Math.max(width, w * 4 + 8)
  }
  await sharp({ create: { width, height: y, channels: 3, background: '#000' } }).composite(tiles).png().toFile(path.join(DIR, `zoom-${n}.png`))
}
console.table(rows)
fs.writeFileSync(path.join(DIR, 'sidebyside.json'), JSON.stringify(rows, null, 2))
