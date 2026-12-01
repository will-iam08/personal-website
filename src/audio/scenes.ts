import { noiseSource, oscillator } from './synthesis'

export type Scene = 'station' | 'flight' | 'lab'

const fadeSeconds = 1.5

function createBed(ctx: AudioContext, output: AudioNode, scene: Scene, now: number) {
  const gain = ctx.createGain()
  const sources: AudioScheduledSourceNode[] = []
  const nodes: AudioNode[] = [gain]
  gain.gain.value = 0

  const layer = (source: AudioScheduledSourceNode, level: number, filter?: BiquadFilterNode) => {
    const trim = ctx.createGain()
    trim.gain.value = level
    nodes.push(source, trim)
    if (filter) {
      nodes.push(filter)
      source.connect(filter).connect(trim)
    } else {
      source.connect(trim)
    }
    trim.connect(gain)
    source.start(now)
    sources.push(source)
  }
  const tone = (type: OscillatorType, frequency: number, level: number) =>
    layer(oscillator(ctx, type, frequency), level)
  const noise = (color: 'white' | 'pink', type: BiquadFilterType, frequency: number, level: number) => {
    const source = noiseSource(ctx, color)
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = 0.7
    layer(source, level, filter)
  }
  const dispose = () => {
    if (ctx.state !== 'closed') {
      for (const source of sources) source.stop()
    }
    for (const node of nodes) node.disconnect()
  }

  try {
    switch (scene) {
      case 'station':
        noise('pink', 'highpass', 720, 0.19)
        noise('white', 'lowpass', 115, 0.19)
        tone('triangle', 43, 0.009)
        tone('sine', 60, 0.018)
        break
      case 'flight':
        tone('triangle', 74, 0.036)
        tone('sine', 112, 0.015)
        noise('pink', 'lowpass', 650, 0.068)
        break
      case 'lab':
        tone('sine', 60, 0.012)
        tone('triangle', 120, 0.023)
        noise('white', 'bandpass', 830, 0.057)
        break
    }
    gain.connect(output)
  } catch (error) {
    dispose()
    throw error
  }

  return { gain, dispose, fade: { from: 0, to: 0, start: now, end: now } }
}

export function createSceneMixer(ctx: AudioContext, output: AudioNode) {
  const beds = new Map<Scene, ReturnType<typeof createBed>>()
  let target: Scene | null = null
  let cleanup: ReturnType<typeof setTimeout> | undefined

  function update() {
    clearTimeout(cleanup)
    if (ctx.state === 'closed') {
      ctx.removeEventListener('statechange', onStateChange)
      for (const bed of beds.values()) bed.dispose()
      beds.clear()
    }
    if (ctx.state !== 'running') return

    const now = ctx.currentTime
    for (const [name, bed] of beds) {
      if (bed.fade.to === 0 && now >= bed.fade.end) {
        beds.delete(name)
        bed.dispose()
      }
    }
    if (target && !beds.has(target)) beds.set(target, createBed(ctx, output, target, now))

    let nextEnd = Infinity
    for (const [name, bed] of beds) {
      const to = name === target ? 1 : 0
      const previous = bed.fade
      if (to !== previous.to) {
        // Preserve the current gain when a scene changes partway through a fade.
        const elapsed = now >= previous.end ? 1 : (now - previous.start) / (previous.end - previous.start)
        const from = previous.from + (previous.to - previous.from) * elapsed
        bed.gain.gain.cancelScheduledValues(now)
        bed.gain.gain.setValueAtTime(from, now)
        bed.gain.gain.linearRampToValueAtTime(to, now + fadeSeconds)
        bed.fade = { from, to, start: now, end: now + fadeSeconds }
      }
      if (to === 0) nextEnd = Math.min(nextEnd, bed.fade.end)
    }
    // Use audio time so a suspended context can finish its fade after resuming.
    if (nextEnd < Infinity) cleanup = setTimeout(onStateChange, (nextEnd - now) * 1000 + 10)
  }

  function onStateChange() {
    try {
      update()
    } catch {
      // An unavailable audio device should never interrupt the app.
    }
  }

  ctx.addEventListener('statechange', onStateChange)
  return (scene: Scene | null) => {
    target = scene
    update()
  }
}
