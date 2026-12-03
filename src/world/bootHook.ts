/**
 * Reports real load progress to the landing page's transition (src/state/boot.ts): every file three.js loads without its own
 * LoadingManager (all glb models, textures and sky images here) goes through THREE.DefaultLoadingManager. drei's useProgress
 * store owns that manager's callbacks (it assigns them when drei loads), so the counts are read from it.
 * Imported for its side effect by World.tsx, so it runs as soon as the world chunk arrives, before any model starts loading.
 */
import { useProgress } from '@react-three/drei'
import { boot } from '@/state/boot'

const push = (s: { loaded: number; total: number }) => boot.set({ itemsLoaded: s.loaded, itemsTotal: s.total })
push(useProgress.getState())
useProgress.subscribe(push)
boot.set({ code: 1 })
