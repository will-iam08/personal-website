import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/state'
import { play } from './hooks'
import { X } from './strings'

/** v4: the researcher at the station platform asks "Heading to the W.Li Lab?" while screen === 'boarding'. */
export function Boarding() {
  const choice = useAppStore((st) => st.boardingChoice)
  const choose = useAppStore((st) => st.chooseBoarding)
  const [hidden, setHidden] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // keyboard access: focus the dialog container (not a button) so a stray Space can't board
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [])

  // after NOT NOW, the farewell line stays ~1.6 s, then the dialog goes away
  useEffect(() => {
    if (choice !== 'no') return
    const id = window.setTimeout(() => setHidden(true), 1600)
    return () => window.clearTimeout(id)
  }, [choice])

  if (choice === 'yes' || hidden) return null
  return (
    <div ref={box} tabIndex={-1} className="nn-dlg" role="dialog" aria-live="polite" aria-label={X.dlgWho.en}>
      <div className="nn-who">DR. R. VOLT // W.LI LAB</div>
      <div className="nn-line">
        {(choice === 'no' ? X.dlgBye : X.dlgAsk).en}
        <span className="zh">{(choice === 'no' ? X.dlgBye : X.dlgAsk).zh}</span>
      </div>
      {choice === null && (
        <div className="nn-ch">
          <button className="nn-btn nn-btn--main" onClick={() => { play('click'); choose('yes') }}>{X.dlgYes.en}<small>{X.dlgYes.zh}</small></button>
          <button className="nn-btn" onClick={() => { play('click'); choose('no') }}>{X.dlgNo.en}<small>{X.dlgNo.zh}</small></button>
        </div>
      )}
    </div>
  )
}
