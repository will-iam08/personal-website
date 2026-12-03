import { QA_HOOKS } from '@/state/qa'
import { boot } from '@/state/boot'
/**
 * Global app state (zustand). OWNED BY OPUS. Any module may READ and call actions;
 * only Opus changes the shape. UI (Sonnet) and World (Carbon) both use this.
 */
import { create } from 'zustand'
import type { BoardingChoice, Caption, ChapterId, Floor, Locale, NpcDef, Screen, Sign, SiteStats, StationId } from '@/types/portfolio'

export type ModalId = 'guestbook' | 'contact' | 'resume' | 'movie' | null
export type { Screen }

export interface AppState {
  /** v3: 'title' | 'entering' (fly-in) | 'play' | 'leaving' (fly-out). Book Mode can open from any. */
  screen: Screen
  /** v3: bump to skip the running fly-in / fly-out. */
  skipNonce: number
  /** v4: answer to the researcher during screen 'boarding'; reset to null whenever a new call starts. */
  boardingChoice: BoardingChoice
  /** selected hotbar slot (0-7; v5 has 8 slots, no camera slot). */
  hotbarSlot: number
  locale: Locale
  muted: boolean
  /** Lectern book overlay. */
  bookOpen: boolean
  chapter: ChapterId
  modal: ModalId
  focusedStation: StationId | null
  /** v3.2: station whose anchor the player is standing near (prompt pill). Set by the world via App. */
  nearStation: StationId | null
  /** v3.3: nearest talking NPC (null when none, and always null for the follower dog). */
  npcLine: NpcDef | null
  /** v5: current cinematic subtitle from the world. */
  caption: Caption | null
  /** v3.2: index into content.projects shown on the project screens (world and UI stay in sync). */
  projectIndex: number
  floor: Floor
  worldReady: boolean
  /** Coarse pointer / touch device → show joystick & tap controls. */
  isTouch: boolean
  signs: Sign[]
  stats: SiteStats | null
  apiOffline: boolean

  setScreen: (s: Screen) => void
  skipTransition: () => void
  chooseBoarding: (c: Exclude<BoardingChoice, null>) => void
  setHotbarSlot: (i: number) => void
  setLocale: (l: Locale) => void
  toggleLocale: () => void
  setMuted: (m: boolean) => void
  toggleMuted: () => void
  openBook: (chapter?: ChapterId) => void
  closeBook: () => void
  setChapter: (c: ChapterId) => void
  openModal: (m: Exclude<ModalId, null>) => void
  closeModal: () => void
  setFocusedStation: (s: StationId | null) => void
  setNearStation: (s: StationId | null) => void
  setNpcLine: (n: NpcDef | null) => void
  setCaption: (c: Caption | null) => void
  setProjectIndex: (i: number) => void
  /** Step the project screens; `count` = content.projects.length (excluding nothing). */
  stepProject: (delta: number, count: number) => void
  setFloor: (f: Floor) => void
  setWorldReady: (r: boolean) => void
  setSigns: (s: Sign[]) => void
  addSign: (s: Sign) => void
  setStats: (s: SiteStats | null) => void
  setApiOffline: (o: boolean) => void
}

const LOCALE_KEY = 'pw.locale'
const MUTE_KEY = 'pw.muted'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v)
  } catch {
    /* private mode */
  }
}

function initialLocale(): Locale {
  const saved = read(LOCALE_KEY)
  if (saved === 'en' || saved === 'zh') return saved
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

export const useAppStore = create<AppState>()((set, get) => ({
  screen: 'title',
  skipNonce: 0,
  boardingChoice: null,
  hotbarSlot: 0,
  locale: initialLocale(),
  muted: read(MUTE_KEY) === '1',
  bookOpen: false,
  chapter: '00',
  modal: null,
  focusedStation: null,
  nearStation: null,
  npcLine: null,
  caption: null,
  projectIndex: 0,
  floor: 'main',
  worldReady: false,
  isTouch: !!isTouch,
  signs: [],
  stats: null,
  apiOffline: false,

  setScreen: (screen) => set(screen === 'entering' ? { screen, boardingChoice: null } : { screen }),
  skipTransition: () => set({ skipNonce: get().skipNonce + 1 }),
  chooseBoarding: (boardingChoice) => set({ boardingChoice }),
  setHotbarSlot: (i) => set({ hotbarSlot: ((i % 8) + 8) % 8 }),
  setLocale: (locale) => {
    write(LOCALE_KEY, locale)
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    set({ locale })
  },
  toggleLocale: () => get().setLocale(get().locale === 'en' ? 'zh' : 'en'),
  setMuted: (muted) => {
    write(MUTE_KEY, muted ? '1' : '0')
    set({ muted })
  },
  toggleMuted: () => get().setMuted(!get().muted),
  openBook: (chapter) => set({ bookOpen: true, modal: null, ...(chapter ? { chapter } : {}) }),
  closeBook: () => set({ bookOpen: false }),
  setChapter: (chapter) => set({ chapter }),
  openModal: (modal) => set({ modal, bookOpen: false }),
  closeModal: () => set({ modal: null }),
  setFocusedStation: (focusedStation) => set({ focusedStation }),
  setNearStation: (nearStation) => set({ nearStation }),
  setNpcLine: (npcLine) => set({ npcLine }),
  setCaption: (caption) => set({ caption }),
  setProjectIndex: (projectIndex) => set({ projectIndex }),
  stepProject: (delta, count) => set({ projectIndex: (((get().projectIndex + delta) % count) + count) % count }),
  setFloor: (floor) => set({ floor }),
  setWorldReady: (worldReady) => {
    if (worldReady) boot.set({ ready: true }) // the landing page's lab transition (src/landing/LabLoader)
    set({ worldReady })
  },
  setSigns: (signs) => set({ signs }),
  addSign: (s) => set({ signs: [s, ...get().signs] }),
  setStats: (stats) => set({ stats }),
  setApiOffline: (apiOffline) => set({ apiOffline }),
}))

/** True when the 3D world should freeze input and release pointer lock. */
export const selectPaused = (s: AppState) => s.bookOpen || s.modal !== null || s.screen !== 'play'

// dev-only: lets tests/v5-flow.mjs and tests/v5-mobile.mjs read and drive the store
if (QA_HOOKS && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__store = useAppStore
