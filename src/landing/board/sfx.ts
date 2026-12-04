/**
 * Sound for the board, off by default. The synth (./sound.ts) is a lazy chunk loaded only when the visitor turns sound on;
 * it makes every sound with Web Audio (no audio files at all). The choice is remembered in localStorage.
 */
export type Sfx = 'click' | 'hum' | 'snap' | 'flash' | 'tick'

const KEY = 'pw.sound'
let enabled = false
try {
  enabled = localStorage.getItem(KEY) === '1'
} catch {
  /* storage blocked */
}
let mod: Promise<typeof import('./sound')> | null = null
const load = () => (mod ??= import('./sound'))
const listeners = new Set<(on: boolean) => void>()

export const soundOn = () => enabled

export function setSound(on: boolean) {
  enabled = on
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* storage blocked */
  }
  listeners.forEach((f) => f(on))
  if (on) void load().then((m) => m.play('click')).catch(() => {})
}

export function onSound(f: (on: boolean) => void) {
  listeners.add(f)
  return () => void listeners.delete(f)
}

export function sfx(kind: Sfx) {
  if (!enabled) return
  void load().then((m) => m.play(kind)).catch(() => {})
}
