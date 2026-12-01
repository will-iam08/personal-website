/** Locale helpers. OWNED BY OPUS. */
import type { LocalizedText, Locale, UIStringKey, UIStrings } from '@/types/portfolio'
import { useAppStore } from './store'

export function t(text: LocalizedText | undefined, locale: Locale): string {
  if (!text) return ''
  return text[locale] || text.en
}

/** Format a UI string, replacing `{name}` placeholders. */
export function ui(strings: UIStrings, key: UIStringKey, locale: Locale, vars?: Record<string, string>): string {
  let s = t(strings[key], locale)
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v)
  return s
}

/** React hook: current locale + bound `t`. */
export function useT() {
  const locale = useAppStore((s) => s.locale)
  return { locale, t: (text: LocalizedText | undefined) => t(text, locale) }
}
