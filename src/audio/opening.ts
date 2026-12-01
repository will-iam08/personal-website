import type { SfxName } from '../types/portfolio'
import { noiseSource, oscillator } from './synthesis'

type Curve = readonly [seconds: number, value: number][]
type Filter = {
  type: BiquadFilterType
  from: number
  to?: number
  q?: number
}

function playVoice(
  ctx: BaseAudioContext,
  output: AudioNode,
  source: AudioScheduledSourceNode,
  start: number,
  level: Curve,
  sweep?: Filter,
) {
  const end = start + level[level.length - 1][0]
  const gain = ctx.createGain()
  const filter = sweep && ctx.createBiquadFilter()
  gain.gain.setValueAtTime(level[0][1], start)
  for (const [time, value] of level.slice(1)) gain.gain.linearRampToValueAtTime(value, start + time)

  const disconnect = () => {
    source.disconnect()
    filter?.disconnect()
    gain.disconnect()
  }
  try {
    if (filter && sweep) {
      filter.type = sweep.type
      filter.Q.value = sweep.q ?? 0.7
      filter.frequency.setValueAtTime(sweep.from, start)
      if (sweep.to !== undefined) filter.frequency.exponentialRampToValueAtTime(sweep.to, end)
      source.connect(filter).connect(gain)
    } else {
      source.connect(gain)
    }
    gain.connect(output)
    source.onended = disconnect
    source.start(start)
    source.stop(end)
  } catch (error) {
    disconnect()
    throw error
  }
}

export function playOpeningSound(ctx: BaseAudioContext, output: AudioNode, name: SfxName) {
  const now = ctx.currentTime
  const tone = (offset: number, type: OscillatorType, pitch: Curve, level: Curve, filter?: Filter) => {
    const start = now + offset
    const source = oscillator(ctx, type, pitch[0][1])
    source.frequency.setValueAtTime(pitch[0][1], start)
    for (const [time, hz] of pitch.slice(1)) source.frequency.exponentialRampToValueAtTime(hz, start + time)
    playVoice(ctx, output, source, start, level, filter)
  }
  const noise = (offset: number, level: Curve, filter: Filter) =>
    playVoice(ctx, output, noiseSource(ctx, 'white'), now + offset, level, filter)

  switch (name) {
    case 'shuttle-approach': {
      const intake: Filter = { type: 'lowpass', from: 300, to: 1200 }
      const swell: Curve = [[0, 0], [0.65, 0.012], [2.1, 0.042], [2.72, 0.078], [3.05, 0]]
      tone(0, 'sawtooth', [[0, 51], [3.05, 64]], swell, intake)
      tone(0, 'sawtooth', [[0, 52.6], [3.05, 66]], swell, intake)
      noise(0, [[0, 0], [1, 0.02], [2.72, 0.13], [3.05, 0]], intake)
      break
    }
    case 'shuttle-land':
      noise(0, [[0, 0], [0.035, 0.22], [0.21, 0.14], [0.67, 0]], { type: 'bandpass', from: 1500, to: 200 })
      tone(0.23, 'sine', [[0, 90]], [[0, 0], [0.005, 0.18], [0.155, 0]])
      noise(0.23, [[0, 0], [0.003, 0.095], [0.055, 0]], { type: 'bandpass', from: 2400, to: 950 })
      noise(0.35, [[0, 0], [0.025, 0.105], [0.38, 0.041], [1.2, 0]], { type: 'highpass', from: 3100, to: 2050 })
      break
    case 'ramp-open':
    case 'ramp-close': {
      const opening = name === 'ramp-open'
      noise(0, [[0, 0], [0.075, 0.073], [0.54, 0.042], [0.88, 0]], { type: 'highpass', from: 2500, to: 1450 })
      tone(0.055, 'square', [[0, opening ? 400 : 700], [0.71, opening ? 700 : 400]],
        [[0, 0], [0.085, 0.028], [0.66, 0.023], [0.75, 0]], { type: 'lowpass', from: 980 })
      tone(0.81, 'triangle', [[0, 142], [0.11, 79]], [[0, 0], [0.006, 0.079], [0.11, 0]])
      noise(0.81, [[0, 0], [0.004, 0.06], [0.08, 0]], { type: 'bandpass', from: 920, to: 380 })
      break
    }
    case 'shuttle-takeoff': {
      const spool: Curve = [[0, 0], [0.28, 0.027], [0.94, 0.092], [1.43, 0.061], [3.1, 0]]
      const thrust: Filter = { type: 'lowpass', from: 1100, to: 440 }
      tone(0, 'sawtooth', [[0, 54], [0.94, 108], [2.95, 60]], spool, thrust)
      tone(0, 'sawtooth', [[0, 55.4], [0.94, 111], [2.95, 61.5]], spool, thrust)
      noise(0, [[0, 0], [0.32, 0.035], [0.98, 0.17], [1.6, 0.075], [3.1, 0]], thrust)
      break
    }
    case 'dialog-blip':
      tone(0, 'sine', [[0, 620]], [[0, 0], [0.005, 0.045], [0.051, 0]])
      tone(0.055, 'triangle', [[0, 910]], [[0, 0], [0.004, 0.032], [0.064, 0]])
      break
    case 'board':
      for (const [offset, pitch] of [[0, 154], [0.24, 173], [0.48, 159]]) {
        tone(offset, 'triangle', [[0, pitch], [0.09, pitch * 0.62]], [[0, 0], [0.004, 0.072], [0.09, 0]])
        noise(offset, [[0, 0], [0.004, 0.09], [0.095, 0]], { type: 'bandpass', from: pitch * 9, to: pitch * 6, q: 2.2 })
      }
      tone(0.72, 'sine', [[0, 104], [0.17, 53]], [[0, 0], [0.007, 0.13], [0.17, 0]])
      noise(0.78, [[0, 0], [0.015, 0.084], [0.29, 0]], { type: 'highpass', from: 2450, to: 1600 })
      break
  }
}
