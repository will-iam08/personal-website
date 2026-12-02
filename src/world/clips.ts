/**
 * Animation clips are optional on our side: a glb may lack a clip the code or a flight JSON asks for
 * (e.g. the pilot's `ThrottlePush`). Callers skip the clip and log one warning per model + clip name.
 */
const warned = new Set<string>()

export function warnMissingClip(model: string, clip: string): void {
  const key = `${model}:${clip}`
  if (warned.has(key)) return
  warned.add(key)
  console.warn(`[clips] ${model} has no clip "${clip}"; skipping it`)
}
