/**
 * The board's sounds, synthesised with Web Audio (no files): a soft relay click, a short power hum on boot, the snap of the
 * plug seating, a flash chirp and a tiny tick. Everything is quiet (peak gain ≤ 0.18) and short.
 */
import type { Sfx } from './sfx'

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null

function ac(): AudioContext | null {
  if (ctx) return ctx
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!C) return null
  ctx = new C()
  const n = ctx.sampleRate * 0.25
  noise = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  return ctx
}

function burst(c: AudioContext, at: number, dur: number, freq: number, q: number, gain: number) {
  const src = c.createBufferSource()
  src.buffer = noise
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = c.createGain()
  g.gain.setValueAtTime(gain, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  src.connect(f).connect(g).connect(c.destination)
  src.start(at)
  src.stop(at + dur + 0.02)
}

function tone(c: AudioContext, at: number, dur: number, freq: number, gain: number, type: OscillatorType = 'sine', to?: number) {
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.04, dur / 4))
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(c.destination)
  o.start(at)
  o.stop(at + dur + 0.02)
}

export function play(kind: Sfx) {
  const c = ac()
  if (!c) return
  if (c.state === 'suspended') void c.resume()
  const t = c.currentTime + 0.01
  switch (kind) {
    case 'click': // relay: two close clicks, armature then contact
      burst(c, t, 0.03, 3200, 4, 0.12)
      burst(c, t + 0.012, 0.04, 1800, 6, 0.08)
      break
    case 'tick':
      burst(c, t, 0.015, 5200, 8, 0.05)
      break
    case 'hum': // mains-ish hum swelling with the rails, plus a faint coil whine
      tone(c, t, 1.2, 100, 0.06, 'sawtooth')
      tone(c, t, 1.2, 50, 0.08)
      tone(c, t + 0.2, 0.8, 7800, 0.006)
      break
    case 'snap':
      burst(c, t, 0.05, 2400, 3, 0.18)
      tone(c, t, 0.12, 140, 0.12, 'sine', 70)
      break
    case 'flash':
      tone(c, t, 0.09, 1800, 0.03, 'square', 2600)
      tone(c, t + 0.11, 0.09, 2600, 0.03, 'square', 3400)
      break
  }
}
