/**
 * Lightweight world commands for UI code. OWNED BY OPUS.
 * Lives in src/state (not src/world) so importing it never pulls the lazy three.js chunk into the first load.
 * Event name and detail must match src/world/PlayerController.tsx (WORLD_TELEPORT_EVENT / TeleportDetail).
 */
import type { ChapterId, StationId } from '@/types/portfolio'

export const WORLD_TELEPORT_EVENT = 'pw:world-teleport'

export function requestWorldTeleport(target: StationId | ChapterId): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(WORLD_TELEPORT_EVENT, { detail: { target } }))
}
