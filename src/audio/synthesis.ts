const noiseBuffers = new WeakMap<BaseAudioContext, Partial<Record<'white' | 'pink', AudioBuffer>>>()

export function noiseSource(ctx: BaseAudioContext, color: 'white' | 'pink') {
  let buffers = noiseBuffers.get(ctx)
  if (!buffers) {
    buffers = {}
    noiseBuffers.set(ctx, buffers)
  }
  let buffer = buffers[color]
  if (!buffer) {
    buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 4), ctx.sampleRate)
    const samples = buffer.getChannelData(0)
    if (color === 'white') {
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    } else {
      // Give each octave range similar energy by summing scaled low-pass bands.
      const bands = [22, 88, 352, 1408, 5632].map((frequency) => {
        const step = 1 - Math.exp(-2 * Math.PI * frequency / ctx.sampleRate)
        return { step, scale: 1 / Math.sqrt(step), value: 0 }
      })
      for (let i = 0; i < samples.length; i++) {
        const white = Math.random() * 2 - 1
        let pink = 0
        for (const band of bands) {
          band.value += (white - band.value) * band.step
          pink += band.value * band.scale
        }
        samples[i] = pink * 0.12
      }
    }
    buffers[color] = buffer
  }

  const source = ctx.createBufferSource()
  source.buffer = buffer
  return source
}

export function oscillator(ctx: BaseAudioContext, type: OscillatorType, frequency: number) {
  const source = ctx.createOscillator()
  source.type = type
  source.frequency.value = frequency
  return source
}
