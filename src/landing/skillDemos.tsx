import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Locale } from '@/types/portfolio'
import { prefersReducedMotion } from './detect'

/**
 * Tiny live demos for the skills section (lazy chunk). Each shows the skill in use, as an illustration: the values are
 * made up for the demo except where noted (the OLED's I²C address 0x3C is from his OLEDHello sketch). SVG and DOM only,
 * animated by one rAF per demo that runs only while the demo is on screen; reduced motion shows a still frame.
 */

function useClock(ref: React.RefObject<HTMLElement | null>, fps = 30): number {
  const [t, setT] = useState(prefersReducedMotion() ? 2.2 : 0)
  useEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion()) return
    let raf = 0
    let on = false
    let last = 0
    const t0 = performance.now()
    const loop = (now: number) => {
      if (!on) return
      if (now - last > 1000 / fps) {
        last = now
        setT((now - t0) / 1000)
      }
      raf = requestAnimationFrame(loop)
    }
    const io = new IntersectionObserver((en) => {
      const v = en.some((e) => e.isIntersecting)
      if (v && !on) {
        on = true
        raf = requestAnimationFrame(loop)
      } else if (!v) {
        on = false
        cancelAnimationFrame(raf)
      }
    })
    io.observe(el)
    return () => {
      on = false
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [ref, fps])
  return t
}

function Frame({ children, kind }: { children: (t: number) => ReactNode; kind: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const t = useClock(ref)
  return (
    <div className={`sd sd--${kind}`} ref={ref} data-demo={kind}>
      {children(t)}
    </div>
  )
}

const lines = (all: string[], t: number, per = 0.7) => {
  const n = Math.floor(t / per) % (all.length + 3)
  return all.slice(0, Math.min(all.length, n + 1))
}

// ---- firmware: a serial monitor ----
function Serial({ chip }: { chip: string }) {
  const log = [`${chip} boot ok`, 'imu: init 0x68 ✓', 'ble: advertising', 'rep 1  ax 0.82g', 'rep 2  ax 0.79g', 'rep 3  ax 0.85g', 'ble: notify reps=3']
  return (
    <Frame kind="serial">
      {(t) => (
        <pre className="sd-term">
          {lines(log, t).map((s, i) => (
            <span key={i}>
              <i>{String(Math.floor(i * 412 + 1000)).padStart(6, '0')}</i> {s}
              {'\n'}
            </span>
          ))}
          <b className="sd-caret" />
        </pre>
      )}
    </Frame>
  )
}

// ---- C++: a register poked bit by bit ----
function Register() {
  return (
    <Frame kind="reg">
      {(t) => {
        const v = Math.floor(t * 1.5) % 256
        return (
          <div className="sd-reg">
            <code>
              REG |= (1 &lt;&lt; {Math.floor(t * 1.5) % 8});
            </code>
            <div className="sd-bits">
              {Array.from({ length: 8 }, (_, i) => (
                <span key={i} data-on={(v >> (7 - i)) & 1 ? '' : undefined}>
                  {(v >> (7 - i)) & 1}
                </span>
              ))}
            </div>
            <code className="sd-dim">
              0x{v.toString(16).padStart(2, '0').toUpperCase()} · {v}
            </code>
          </div>
        )
      }}
    </Frame>
  )
}

// ---- MPU6050: a live 3-axis trace ----
function Imu() {
  return (
    <Frame kind="imu">
      {(t) => {
        const path = (k: number, amp: number, ph: number) =>
          Array.from({ length: 60 }, (_, i) => {
            const x = i * (300 / 59)
            const tt = t * 2 + i * 0.12
            const y = 60 + amp * Math.sin(tt * k + ph) * (0.6 + 0.4 * Math.sin(tt * 0.5 + ph))
            return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
          }).join('')
        return (
          <svg viewBox="0 0 300 120" className="sd-svg" aria-hidden>
            <path d="M0 60H300" className="sd-axis" />
            <path d={path(1, 34, 0)} className="sd-l1" />
            <path d={path(1.7, 18, 1.3)} className="sd-l2" />
            <path d={path(0.6, 10, 2.1)} className="sd-l3" />
            <text x="4" y="12">ax · ay · az</text>
          </svg>
        )
      }}
    </Frame>
  )
}

// ---- I2C: SCL / SDA with the OLED's address byte (0x3C, from OLEDHello) ----
function I2c() {
  const bits = [0, 1, 1, 1, 1, 0, 0, 0] // 0x3C << 1 | W
  return (
    <Frame kind="i2c">
      {(t) => {
        const k = (t * 0.6) % 1
        let scl = 'M0 30'
        let sda = 'M0 70'
        bits.forEach((b, i) => {
          const x = 20 + i * 32
          scl += `H${x}V14H${x + 16}V30`
          sda += `H${x - 4}V${b ? 54 : 70}H${x + 28}`
        })
        scl += 'H300'
        sda += 'H300'
        return (
          <svg viewBox="0 0 300 100" className="sd-svg" aria-hidden>
            <path d={scl} className="sd-l2" />
            <path d={sda} className="sd-l1" />
            <rect x={k * 300 - 1} y="8" width="2" height="72" className="sd-cursor" />
            <text x="4" y="94">SCL · SDA · addr 0x3C + W</text>
          </svg>
        )
      }}
    </Frame>
  )
}

// ---- React: a live component ----
function ReactDemo() {
  const [n, setN] = useState(3)
  const [renders, setRenders] = useState(1)
  return (
    <div className="sd sd--react" data-demo="react">
      <code className="sd-dim">{'<Counter value={n} />'}</code>
      <div className="sd-react">
        <button type="button" onClick={() => (setN((v) => v - 1), setRenders((r) => r + 1))} aria-label="−1">
          −
        </button>
        <output key={renders}>{n}</output>
        <button type="button" onClick={() => (setN((v) => v + 1), setRenders((r) => r + 1))} aria-label="+1">
          +
        </button>
      </div>
      <code className="sd-dim">renders: {renders}</code>
    </div>
  )
}

// ---- languages: a snippet that runs ----
function Snippet({ code, out }: { code: string[]; out: string[] }) {
  return (
    <Frame kind="code">
      {(t) => {
        const total = code.join('\n').length
        const shown = Math.min(total, Math.floor(((t % 9) / 4) * total))
        let left = shown
        return (
          <pre className="sd-term">
            {code.map((c, i) => {
              const s = c.slice(0, Math.max(0, left))
              left -= c.length + 1
              return (
                <span key={i}>
                  {s}
                  {'\n'}
                </span>
              )
            })}
            {shown >= total && out.map((o, i) => <span key={'o' + i} className="sd-out">{`› ${o}\n`}</span>)}
          </pre>
        )
      }}
    </Frame>
  )
}

// ---- Python: a small chart ----
function Chart() {
  const data = [3, 5, 4, 7, 6, 9, 8]
  return (
    <Frame kind="chart">
      {(t) => (
        <svg viewBox="0 0 300 110" className="sd-svg" aria-hidden>
          {data.map((v, i) => {
            const k = Math.min(1, Math.max(0, (t % 6) * 1.2 - i * 0.12))
            const h = v * 9 * (1 - Math.pow(1 - k, 3))
            return <rect key={i} x={20 + i * 38} y={92 - h} width="22" height={h} rx="2" className={i === 5 ? 'sd-bar sd-bar--hi' : 'sd-bar'} />
          })}
          <path d="M10 92H290" className="sd-axis" />
          <text x="4" y="106">plt.bar(days, reps)</text>
        </svg>
      )}
    </Frame>
  )
}

// ---- HTTP: request / response ----
function Http({ route }: { route: string }) {
  const log = [`→ GET ${route}`, '← 200 OK  application/json', '  [{ "id": 1, "stage": "applied" },', '   { "id": 2, "stage": "interview" }]', `→ POST ${route}`, '← 201 Created']
  return <Frame kind="http">{(t) => <pre className="sd-term">{lines(log, t, 0.8).join('\n')}</pre>}</Frame>
}

// ---- PWA: online / offline ----
function Pwa({ l }: { l: Locale }) {
  const [off, setOff] = useState(false)
  return (
    <div className="sd sd--pwa" data-demo="pwa">
      <button type="button" className="sd-toggle" aria-pressed={off} onClick={() => setOff((v) => !v)}>
        <i />
        {off ? (l === 'zh' ? '离线' : 'Offline') : l === 'zh' ? '在线' : 'Online'}
      </button>
      <pre className="sd-term">
        {off ? 'fetch /app.js\n← service worker cache ✓\nfetch /api/sync\n← queued until online' : 'fetch /app.js\n← network 200 ✓\nfetch /api/sync\n← 200 synced'}
      </pre>
    </div>
  )
}

// ---- Git + CI ----
function Ci({ steps }: { steps: string[] }) {
  return (
    <Frame kind="ci">
      {(t) => {
        const k = (t * 0.8) % (steps.length + 2)
        return (
          <ol className="sd-ci">
            {steps.map((s, i) => (
              <li key={s} data-state={k > i + 1 ? 'done' : k > i ? 'live' : 'wait'}>
                <i />
                {s}
              </li>
            ))}
          </ol>
        )
      }}
    </Frame>
  )
}

function GitGraph() {
  return (
    <Frame kind="git">
      {(t) => {
        const n = 3 + (Math.floor(t * 0.9) % 6)
        return (
          <svg viewBox="0 0 300 100" className="sd-svg" aria-hidden>
            <path d={`M20 40H${20 + (n - 1) * 40}`} className="sd-l2" />
            <path d="M60 40C80 40 80 70 100 70H180C200 70 200 40 220 40" className="sd-l1" opacity={n > 5 ? 1 : 0.25} />
            {Array.from({ length: n }, (_, i) => (
              <circle key={i} cx={20 + i * 40} cy="40" r="5" className="sd-dot" />
            ))}
            {n > 3 && <circle cx="140" cy="70" r="5" className="sd-dot sd-dot--acc" />}
            <text x="4" y="94">main · feature → merge</text>
          </svg>
        )
      }}
    </Frame>
  )
}

// ---- SQL ----
function Sql({ q, rows, note }: { q: string; rows: string[][]; note?: string }) {
  return (
    <Frame kind="sql">
      {(t) => {
        const k = t % 7
        return (
          <div className="sd-sql">
            <code>{q.slice(0, Math.floor(Math.min(1, k / 2.2) * q.length))}</code>
            {note && <code className="sd-dim">{note}</code>}
            <table>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} data-on={k > 2.6 + i * 0.35 ? '' : undefined}>
                    {r.map((c, j) => (
                      <td key={j}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }}
    </Frame>
  )
}

// ---- hardware: a trace with current flowing / a turning wireframe / a bezier you can drag ----
function Trace() {
  return (
    <Frame kind="trace">
      {(t) => (
        <svg viewBox="0 0 300 110" className="sd-svg" aria-hidden>
          <path d="M20 80H90V30H170V80H230V40H280" className="sd-l2" />
          <path d="M20 80H90V30H170V80H230V40H280" className="sd-flow" style={{ strokeDashoffset: -t * 60 }} />
          {[[90, 30], [170, 80], [230, 40]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="5" className="sd-pad" />
          ))}
          <text x="4" y="104">pad · trace · joint</text>
        </svg>
      )}
    </Frame>
  )
}

function Cad({ label }: { label: string }) {
  return (
    <Frame kind="cad">
      {(t) => {
        const a = t * 0.5
        const P = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y * 0.6, z])))
        const pr = P.map(([x, y, z]) => {
          const X = x * Math.cos(a) - z * Math.sin(a)
          const Z = x * Math.sin(a) + z * Math.cos(a)
          const Y = y * Math.cos(0.45) - Z * Math.sin(0.45)
          return [150 + X * 38, 55 + Y * 38]
        })
        const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
        return (
          <svg viewBox="0 0 300 110" className="sd-svg" aria-hidden>
            {E.map(([i, j], k) => (
              <line key={k} x1={pr[i][0]} y1={pr[i][1]} x2={pr[j][0]} y2={pr[j][1]} className="sd-edge" />
            ))}
            <text x="4" y="104">{label}</text>
          </svg>
        )
      }}
    </Frame>
  )
}

function Bezier() {
  const [c, setC] = useState({ x: 150, y: 20 })
  const drag = useRef(false)
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return
    const b = e.currentTarget.getBoundingClientRect()
    setC({ x: Math.max(0, Math.min(300, ((e.clientX - b.left) / b.width) * 300)), y: Math.max(0, Math.min(110, ((e.clientY - b.top) / b.height) * 110)) })
  }
  return (
    <div className="sd sd--vec" data-demo="vector">
      <svg viewBox="0 0 300 110" className="sd-svg" onPointerMove={move} onPointerUp={() => (drag.current = false)} onPointerLeave={() => (drag.current = false)} style={{ touchAction: 'none' }}>
        <path d={`M30 90Q${c.x} ${c.y} 270 90`} className="sd-l1" />
        <path d={`M30 90L${c.x} ${c.y}L270 90`} className="sd-axis" />
        <circle cx="30" cy="90" r="4" className="sd-dot" />
        <circle cx="270" cy="90" r="4" className="sd-dot" />
        <circle cx={c.x} cy={c.y} r="7" className="sd-handle" onPointerDown={(e) => ((drag.current = true), e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId))} />
        <text x="4" y="12">drag the handle</text>
      </svg>
    </div>
  )
}

const JAVA = ['record App(String co, String stage) {}', 'var a = new App("Acme", "applied");', 'System.out.println(a.stage());']
const JS = ["const res = await fetch('/api/apps');", 'const apps = await res.json();', 'apps.filter(a => a.stage === "offer").length']

export default function SkillDemo({ skill, l }: { skill: string; l: Locale }) {
  switch (skill) {
    case 'ESP32':
    case 'ESP8266':
    case 'Arduino':
      return <Serial chip={skill} />
    case 'C++':
      return <Register />
    case 'MPU6050':
      return <Imu />
    case 'I2C':
      return <I2c />
    case 'React':
      return <ReactDemo />
    case 'Java':
      return <Snippet code={JAVA} out={['applied']} />
    case 'JavaScript':
      return <Snippet code={JS} out={['2']} />
    case 'Python':
      return <Chart />
    case 'Node.js':
    case 'Express':
    case 'REST APIs':
      return <Http route={skill === 'Express' ? '/api/sessions' : '/api/applications'} />
    case 'PWAs':
      return <Pwa l={l} />
    case 'Git':
      return <GitGraph />
    case 'GitHub Actions':
      return <Ci steps={['lint', 'unit tests', 'e2e', 'deploy']} />
    case 'Playwright':
      return <Ci steps={['opens the app', 'adds an application', 'works offline', 'mobile WebKit']} />
    case 'PostgreSQL':
      return <Sql q="SELECT stage, count(*) FROM apps GROUP BY stage;" rows={[['applied', '12'], ['interview', '3'], ['offer', '1']]} />
    case 'Supabase':
      return <Sql q="supabase.from('apps').select('*')" note="RLS: user_id = auth.uid()" rows={[['row 1', 'own'], ['row 2', 'own']]} />
    case 'SQLite':
      return <Sql q="SELECT * FROM sessions ORDER BY ts DESC LIMIT 3;" rows={[['curl', '12'], ['press', '10'], ['row', '11']]} />
    case 'Soldering':
      return <Trace />
    case 'Fusion 360':
    case 'AutoCAD':
      return <Cad label={skill === 'AutoCAD' ? 'orbit · wireframe' : 'extrude · orbit'} />
    case 'Adobe Illustrator':
      return <Bezier />
    default:
      return <Trace />
  }
}
