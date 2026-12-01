/** A teleport requested while the world was still flying in (e.g. "Visit bay" from Recruiter Mode on the title). */
let pending: string | null = null
export function setPendingTeleport(target: string | null) {
  pending = target
}
export function takePendingTeleport(): string | null {
  const p = pending
  pending = null
  return p
}
