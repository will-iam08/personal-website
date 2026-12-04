import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import type { Locale } from '@/types/portfolio'
import { boot } from '@/state/boot'
import Board from './board/Board'
import { LabLoader } from './LabLoader'
import { exitToAbout, isPhoneLike, labRequested, urlFor } from './detect'
import './landing.css'
import { applyTheme } from './theme'

applyTheme()

/** `?v=4` keeps the v4 About page for comparison (its own lazy chunk); everyone else gets the v5 board. */
const V4 = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('v') === '4'
const About = lazy(() => import('./About').then((m) => ({ default: m.About })))

/**
 * Site root. Everyone lands on the About page; "Visit my lab" (desktop) runs the transit sequence while the 3D lab downloads:
 *   about → (click) → loading: LabLoader iris covers the page, About unmounts, App (three.js, models) mounts underneath
 *         → (world ready + shaders warmed) → lab: the loader dissolves onto the 3D title screen.
 * The 3D App is a dynamic import, so the first load is only this page. `?view=3d` starts the transition immediately.
 * Leaving the lab (title / HUD button, or the browser Back button) reloads the light About page.
 */

const LOCALE_KEY = 'pw.locale' // same key as the 3D store (src/state/store.ts), so the language carries over

function readLocale(): Locale {
  try {
    const v = localStorage.getItem(LOCALE_KEY)
    if (v === 'en' || v === 'zh') return v
  } catch {
    /* storage blocked */
  }
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

const ABOUT_VIEWPORT = 'width=device-width, initial-scale=1.0, viewport-fit=cover'
const LAB_VIEWPORT = 'width=device-width, initial-scale=1.0, viewport-fit=cover, user-scalable=no'
const setViewport = (c: string) => document.querySelector('meta[name="viewport"]')?.setAttribute('content', c)

type Phase = 'about' | 'loading' | 'lab'

export default function Site() {
  const [locale, setLocale] = useState<Locale>(readLocale)
  const [phase, setPhase] = useState<Phase>(() => (labRequested() ? 'loading' : 'about'))
  const [covered, setCovered] = useState(false)
  const [App, setApp] = useState<ComponentType | null>(null)
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null)
  const phone = useRef(isPhoneLike()).current
  const started = useRef(false)

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    try {
      localStorage.setItem(LOCALE_KEY, locale)
    } catch {
      /* storage blocked */
    }
  }, [locale])

  const startDownload = useCallback(() => {
    if (started.current) return
    started.current = true
    setViewport(LAB_VIEWPORT)
    // the world chunk is requested in parallel with the App chunk (App would only ask for it once it renders)
    void import('@/world').catch(() => {})
    import('../App')
      .then((m) => {
        boot.set({ code: 0.5 })
        setApp(() => m.default)
      })
      .catch((err) => {
        console.error('[landing] could not load the lab', err)
        exitToAbout()
      })
  }, [])

  useEffect(() => {
    if (phase === 'about') setViewport(ABOUT_VIEWPORT)
    else startDownload()
  }, [phase, startDownload])

  // Back button while in (or on the way to) the lab: the URL is the About page again, so load it
  useEffect(() => {
    const onPop = () => {
      if (!labRequested() && started.current) window.location.reload()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const visit = useCallback((p: { x: number; y: number }) => {
    setFrom(p)
    window.history.pushState(null, '', urlFor('3d'))
    setPhase('loading')
  }, [])

  const onCovered = useCallback(() => {
    window.scrollTo(0, 0)
    setCovered(true)
  }, [])

  const showAbout = phase === 'about' || (phase === 'loading' && !covered && !labRequestedAtBoot)
  return (
    <>
      {App && covered && <App />}
      {showAbout &&
        (V4 ? (
          <Suspense fallback={null}>
            <About locale={locale} onLocale={setLocale} onVisitLab={phone ? null : visit} leaving={phase === 'loading'} />
          </Suspense>
        ) : (
          <Board locale={locale} onLocale={setLocale} onVisitLab={phone ? null : visit} leaving={phase === 'loading'} />
        ))}
      {phase === 'loading' && (
        <LabLoader locale={locale} from={from} onCovered={onCovered} onDone={() => setPhase('lab')} onCancel={exitToAbout} />
      )}
    </>
  )
}

const labRequestedAtBoot = typeof window !== 'undefined' && labRequested()
