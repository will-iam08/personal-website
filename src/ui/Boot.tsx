import { useEffect, useState } from 'react'
import { useX } from './hooks'

/** Types out the three boot lines after the fly-in, then calls onDone (HUD slides in). */
export function Boot({ onDone }: { onDone: () => void }) {
  const x = useX()
  const [text, setText] = useState('')

  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const lines = [x('boot1'), x('boot2'), x('boot3')]
    let i = 0
    let j = 0
    let out = ''
    let done: number | undefined
    const id = window.setInterval(() => {
      if (i >= lines.length) {
        window.clearInterval(id)
        done = window.setTimeout(onDone, reduce ? 0 : 350)
        return
      }
      out += lines[i][j++] ?? ''
      if (j > lines[i].length) {
        out += '\n'
        i++
        j = 0
      }
      setText(out)
    }, reduce ? 1 : 22)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(done)
    }
    // run once per mount; locale at mount time is fine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div className="nn-boot" aria-hidden>{text}</div>
}
