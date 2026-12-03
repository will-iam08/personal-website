import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Locale, Project, SkillGroup } from '@/types/portfolio'
import { T } from './strings'

/**
 * Skills with a small live demo each. Every skill chip is a button; the selected one plays its demo in the card's stage
 * (./skillDemos.tsx, one lazy chunk loaded when the section nears the viewport; each demo only animates while on screen).
 * Under the stage, "Used in" links to the projects whose stack or highlights name that skill, computed from src/content,
 * so a link only appears where the data says the skill was used. The demos are illustrations of the skill, labelled so.
 * Phones get the same demos with tap controls; reduced motion shows each demo's still state.
 */
const Demo = lazy(() => import('./skillDemos'))

/** how a skill is written in project stacks / highlights, when it differs */
const ALIAS: Record<string, RegExp> = {
  'C++': /C\+\+/,
  'Node.js': /\bNode(\.js)?\b/,
  PWAs: /\bPWA\b/,
  'REST APIs': /\bREST\b/,
  I2C: /\bI[2²]C\b/,
  React: /\bReact\b/,
  Git: /^$/, // every repo uses Git: linked to the GitHub profile instead
  JavaScript: /\bJavaScript\b/,
  Java: /\bJava\b(?!Script)/,
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function usedIn(skill: string, projects: Project[]): Project[] {
  const re = ALIAS[skill] ?? new RegExp(`\\b${esc(skill)}\\b`)
  return projects.filter((p) => p.status !== 'under-excavation' && (p.stack.some((s) => re.test(s)) || p.highlights.some((h) => re.test(h.en)) || re.test(p.summary.en)))
}

function Group({ g, l, projects, ready, githubUrl, i }: { g: SkillGroup; l: Locale; projects: Project[]; ready: boolean; githubUrl: string; i: number }) {
  const [sel, setSel] = useState(g.items[0])
  const used = usedIn(sel, projects)
  return (
    <div className="ab-skill" data-reveal style={{ ['--d' as string]: `${i * 70}ms` }} data-testid="skill-group">
      <h3>{g.label[l]}</h3>
      <div className="ab-skill__stage" data-testid="skill-stage">
        {ready ? (
          <Suspense fallback={null}>
            <Demo skill={sel} l={l} />
          </Suspense>
        ) : null}
        <span className="ab-skill__note">{T.demoNote[l]}</span>
      </div>
      <p className="ab-skill__used" data-testid="skill-used">
        <span>{T.usedIn[l]}</span>
        {sel === 'Git' ? (
          <a href={githubUrl} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        ) : used.length ? (
          used.map((p) => (
            <a key={p.id} href={`#p-${p.id}`} data-testid="skill-link">
              {p.shortTitle[l]}
            </a>
          ))
        ) : (
          <em>—</em>
        )}
      </p>
      <ul className="ab-chips ab-chips--btn" aria-label={g.label[l]}>
        {g.items.map((s) => (
          <li key={s}>
            <button type="button" aria-pressed={s === sel} onClick={() => setSel(s)} onPointerEnter={(e) => e.pointerType === 'mouse' && setSel(s)} data-testid="skill-chip">
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Skills({ groups, l, projects, githubUrl }: { groups: SkillGroup[]; l: Locale; projects: Project[]; githubUrl: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') return setReady(true)
    const io = new IntersectionObserver((en) => {
      if (en.some((e) => e.isIntersecting)) {
        io.disconnect()
        setReady(true)
      }
    }, { rootMargin: '300px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div className="ab-skills" ref={ref}>
      {groups.map((g, i) => (
        <Group key={g.label.en} g={g} l={l} projects={projects} ready={ready} githubUrl={githubUrl} i={i} />
      ))}
    </div>
  )
}
