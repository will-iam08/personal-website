/**
 * Esc belongs to the browser: it releases pointer lock and nothing in the site may also act on it in the same press.
 * Chrome may or may not deliver that keydown to the page (Firefox and Safari do), so anything that still listens for
 * Escape (only the book and the modal windows, which never open while the mouse is locked) asks `escReleasedLock()`
 * first and ignores the key when the lock was held or let go a moment ago.
 */
const GRACE_MS = 400
let releasedAt = -1e9
let wasLocked = false

if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerlockchange',
    () => {
      const locked = !!document.pointerLockElement
      if (wasLocked && !locked) releasedAt = performance.now()
      wasLocked = locked
    },
    true,
  )
}

/** true while the mouse is locked, or for a short grace period after the lock ended (the Esc that ended it) */
export function escReleasedLock(): boolean {
  if (typeof document === 'undefined') return false
  return !!document.pointerLockElement || performance.now() - releasedAt < GRACE_MS
}
