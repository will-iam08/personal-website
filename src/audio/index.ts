import type { Floor, SfxEngine, SfxName } from '../types/portfolio'
import { playOpeningSound } from './opening'
import { createSceneMixer, type Scene } from './scenes'

let context: AudioContext | undefined
let master: GainNode | undefined
let noiseBuffer: AudioBuffer | undefined
let muted = false
let floor: Floor | null = null
let scene: Scene | null | undefined
let mixScene: ReturnType<typeof createSceneMixer> | undefined
let ambience: { tone: OscillatorNode; gain: GainNode } | undefined
let resuming: Promise<void> | undefined
let pendingSound: SfxName | undefined
let lastStep = -Infinity

function envelope(ctx: AudioContext, start: number, duration: number, volume: number, attack: number) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + attack)
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
  gain.connect(master!)
  return gain
}

function tone(ctx: AudioContext, start: number, duration: number, type: OscillatorType, from: number, to: number, volume: number) {
  const oscillator = ctx.createOscillator()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(from, start)
  oscillator.frequency.exponentialRampToValueAtTime(to, start + duration)
  const gain = envelope(ctx, start, duration, volume, 0.005)
  oscillator.connect(gain)
  oscillator.onended = () => {
    oscillator.disconnect()
    gain.disconnect()
  }
  oscillator.start(start)
  oscillator.stop(start + duration)
}

function noise(ctx: AudioContext, start: number, duration: number, from: number, to: number, volume: number, attack = 0.007) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.7), ctx.sampleRate)
    const samples = noiseBuffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }

  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 0.8
  filter.frequency.setValueAtTime(from, start)
  filter.frequency.exponentialRampToValueAtTime(to, start + duration)
  const gain = envelope(ctx, start, duration, volume, attack)
  source.connect(filter).connect(gain)
  source.onended = () => {
    source.disconnect()
    filter.disconnect()
    gain.disconnect()
  }
  source.start(start, Math.random() * 0.2, duration)
}

function playSound(ctx: AudioContext, name: SfxName) {
  const t = ctx.currentTime
  switch (name) {
    case 'click':
      tone(ctx, t, 0.035, 'triangle', 790, 450, 0.16)
      break
    case 'page-turn':
      noise(ctx, t, 0.18, 1300, 3600, 0.26, 0.04)
      noise(ctx, t + 0.11, 0.08, 2400, 850, 0.16)
      break
    case 'book-open':
      noise(ctx, t, 0.22, 650, 2100, 0.24, 0.04)
      tone(ctx, t + 0.035, 0.13, 'triangle', 180, 240, 0.1)
      break
    case 'book-close':
      noise(ctx, t, 0.1, 1550, 480, 0.2)
      tone(ctx, t + 0.055, 0.12, 'triangle', 135, 66, 0.22)
      break
    case 'chest-open':
      noise(ctx, t, 0.065, 1800, 500, 0.28)
      tone(ctx, t + 0.04, 0.23, 'triangle', 125, 268, 0.15)
      noise(ctx, t + 0.07, 0.21, 460, 920, 0.18, 0.035)
      break
    case 'trapdoor':
      noise(ctx, t, 0.32, 980, 310, 0.26, 0.025)
      tone(ctx, t + 0.12, 0.26, 'triangle', 86, 36, 0.30)
      noise(ctx, t + 0.15, 0.13, 340, 140, 0.34)
      break
    case 'footstep': {
      if (t - lastStep < 0.13) break
      lastStep = t
      const variation = 0.82 + Math.random() * 0.36
      noise(ctx, t, 0.13, 1200 * variation, 260, 0.30)
      tone(ctx, t, 0.08, 'sine', 100 * variation, 54, 0.14)
      break
    }
    case 'sign-place':
      noise(ctx, t, 0.09, 950, 350, 0.25)
      tone(ctx, t + 0.012, 0.1, 'triangle', 250, 112, 0.18)
      break
    case 'redstone-on':
      tone(ctx, t, 0.12, 'sine', 262, 392, 0.15)
      tone(ctx, t + 0.06, 0.17, 'triangle', 392, 523, 0.14)
      break
    case 'error':
      tone(ctx, t, 0.15, 'triangle', 205, 148, 0.18)
      break
    default:
      playOpeningSound(ctx, master!, name)
  }
}

function updateAmbience() {
  if (!context || context.state === 'closed') return
  if (context.state !== 'running' && scene === undefined) return
  const t = context.currentTime
  if (scene === undefined && floor === 'basement' && !muted) {
    if (ambience) return
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.type = 'sine'
    tone.frequency.value = 57
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.025, t + 0.25)
    tone.connect(gain).connect(master!)
    tone.onended = () => {
      tone.disconnect()
      gain.disconnect()
    }
    tone.start(t)
    ambience = { tone, gain }
  } else if (ambience) {
    ambience.gain.gain.setTargetAtTime(0, t, 0.035)
    ambience.tone.stop(t + 0.18)
    ambience = undefined
  }
}

function updateSoundscape() {
  updateAmbience()
  if (scene === undefined || !context || !master || context.state === 'closed') return
  mixScene ??= createSceneMixer(context, master)
  mixScene(muted ? null : scene)
}

export const sfx: SfxEngine = {
  unlock() {
    try {
      if (typeof navigator !== 'undefined' && navigator.userActivation?.isActive === false) return
      if (!context || context.state === 'closed') {
        if (typeof window === 'undefined') return
        const Audio = window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Audio) return
        const created = new Audio()
        const gain = created.createGain()
        gain.gain.value = muted ? 0 : 0.52
        gain.connect(created.destination)
        context = created
        master = gain
        noiseBuffer = undefined
        ambience = undefined
        mixScene = undefined
        lastStep = -Infinity
      }
      if (context.state === 'running') {
        updateSoundscape()
        return
      }
      const resumed = context.resume()
      resuming = resumed
      void resumed.then(() => {
        if (resuming !== resumed) return
        updateSoundscape()
        if (pendingSound) sfx.play(pendingSound)
      }).catch(() => {}).finally(() => {
        if (resuming !== resumed) return
        resuming = undefined
        pendingSound = undefined
      })
    } catch {
      // Audio is optional on devices without a usable context.
    }
  },
  play(name) {
    if (muted || !context) return
    if (context.state !== 'running') {
      if (resuming) pendingSound = name
      return
    }
    try {
      playSound(context, name)
    } catch {
      // An audio interruption should leave the rest of the app usable.
    }
  },
  setMuted(value) {
    muted = value
    if (value) pendingSound = undefined
    if (!context || !master) return
    try {
      master.gain.setTargetAtTime(value ? 0 : 0.52, context.currentTime, 0.01)
      updateSoundscape()
    } catch {
      // Preserve mute state even if Web Audio is unavailable.
    }
  },
  setAmbience(value) {
    floor = value
    try {
      updateAmbience()
    } catch {
      // Preserve the floor state even if Web Audio is unavailable.
    }
  },
  setScene(value) {
    if (value !== 'station' && value !== 'flight' && value !== 'lab' && value !== null) return
    // The first scene call opts into v4. An explicit null keeps every bed off.
    scene = value
    try {
      updateSoundscape()
    } catch {
      // Preserve scene intent even if Web Audio is unavailable.
    }
  },
}
