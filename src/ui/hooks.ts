import { useCallback } from 'react'
import { content } from '@/content'
import { sfx } from '@/audio'
import { useAppStore, ui as uiText } from '@/state'
import type { SfxName, UIStringKey } from '@/types/portfolio'
import { X, type XKey } from './strings'

/** Bound UI-string lookup for the current locale: `s('hud.resume')`. */
export function useS() {
  const locale = useAppStore((st) => st.locale)
  return useCallback(
    (key: UIStringKey, vars?: Record<string, string>) => uiText(content.ui, key, locale, vars),
    [locale],
  )
}

/** Fire a UI sound; never throws if audio is unavailable. */
export function play(name: SfxName) {
  try {
    sfx.play(name)
  } catch {
    /* audio is optional */
  }
}

export const OVERVIEW_COLOR = '#f4c542'

/** Resolve a UI-only string (see strings.ts) for the current locale. */
export function useX() {
  const locale = useAppStore((st) => st.locale)
  return useCallback(
    (key: XKey, vars?: Record<string, string | number>) => {
      let out = X[key][locale] || X[key].en
      if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v))
      return out
    },
    [locale],
  )
}
