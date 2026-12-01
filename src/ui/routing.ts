import { content } from '@/content'
import { useAppStore } from '@/state'
import type { StationId } from '@/types/portfolio'
import { play } from './hooks'

/**
 * Route a 3D-world interaction to the right UI. Opus: pass this as `World`'s `onInteract`.
 * `trapdoor` is handled by the world itself (stairs / floor change) — this is a no-op for it.
 */
export function handleStationInteract(id: StationId) {
  const st = useAppStore.getState()
  switch (id) {
    case 'lectern':
      play('book-open')
      st.openBook(st.chapter)
      return
    case 'resume-chest':
      play('chest-open')
      st.openModal('resume')
      return
    case 'sign-wall':
      return // v3.2: the Signal Wall info panel has the LEAVE A SIGNAL button
    case 'contact-desk':
      play('click')
      st.openModal('contact')
      return
    case 'tunnel': {
      const p = content.projects.find((x) => x.status === 'under-excavation')
      play('book-open')
      st.openBook(p?.chapter ?? '05')
      return
    }
    // v3.2: these stations are handled by the focus info panel (src/ui/Info.tsx), not by E/onInteract
    case 'hobbies':
    case 'project-screen':
    case 'skills':
    case 'gym':
    case 'hiking':
    case 'tennis':
      return
    case 'trapdoor':
      play('trapdoor')
      return
    default: {
      if (id.startsWith('bay:')) {
        const p = content.projects.find((x) => x.id === id.slice(4))
        play('book-open')
        st.openBook(p?.chapter)
      }
    }
  }
}
