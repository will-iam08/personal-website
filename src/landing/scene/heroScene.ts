/**
 * Hero scene for the About page: a night city made of light, in raw WebGL 1 (no three.js on the landing page).
 *
 * Layers (back to front, all in one shader program):
 *   - towers: dark slate quads in three depth layers (solid, drawn first)
 *   - city lights: window lights on those towers, teal / amber, some twinkle; they scatter away from the cursor
 *   - motes: slow drifting dust / embers on a sine flow field; swirl in the cursor's wake
 *   - rain: thin slanted lines that bend around the cursor
 *
 * Everything moves in the vertex shader from per-particle constants plus a few uniforms (time, smoothed cursor, cursor
 * velocity, press, click bursts, scroll, portal), so the CPU work per frame is a dozen uniform writes, whatever the count.
 * Interactions: hover repels / wakes, press-and-hold gathers particles into a vortex at the cursor, click sends a shockwave,
 * hovering the "Visit my lab" button starts a faint pull toward it and clicking it pulls the whole scene into that point
 * (the LabLoader iris then opens from the same point).
 *
 * Budget: DPR capped at 1.5; counts drop on phones and weak GPUs and adapt down if frames run long (the draw just uses a
 * shorter prefix of each shuffled buffer). The loop stops when the tab is hidden or the hero is off-screen (`setActive`).
 */

export interface HeroSceneOptions {
  lite: boolean
  reduced: boolean
}

export interface HeroScene {
  setActive(on: boolean): void
  setScroll(vh: number): void
  /** region (CSS px) where particles dim so text stays readable */
  setCalm(rect: DOMRect | null): void
  /** hovering the lab button: particles lean toward it */
  hint(x: number, y: number, on: boolean): void
  /** the lab button was clicked: pull everything into (x, y) */
  portal(x: number, y: number): void
  burst(x: number, y: number, strength?: number): void
  destroy(): void
}

export interface HeroStats {
  frames: number
  /** CPU time spent in the frame callback (EMA, ms) */
  cpuMs: number
  /** time between frames (EMA, ms) */
  dtMs: number
  quality: number
  running: boolean
  counts: { towers: number; lights: number; motes: number; rain: number }
  webgl: boolean
}

declare global {
  interface Window {
    __hero?: HeroStats
  }
}

const VS = `
precision highp float;
attribute vec3 aPos;   // x, y (scene units: y in [-1, 1], x in [-aspect, aspect]), depth 0 far .. 1 near
attribute vec4 aData;  // kind (0 light, 1 mote, 2 rain, 3 tower), seed, warm 0..1, size
attribute float aEnd;  // rain: 0 head, 1 tail; tower: 0 bottom, 1 top
uniform float uTime, uAspect, uScroll, uPortal, uPress, uHover, uPx, uIntro;
uniform vec2 uMouse, uVel, uTilt, uPortalPos;
uniform vec4 uBurst[3];
uniform vec4 uCalm;
varying vec4 vCol;
varying float vSoft;

const vec3 TEAL = vec3(0.435, 0.725, 0.769);
const vec3 AMBER = vec3(0.851, 0.647, 0.357);

vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

// cursor, press, bursts and portal acting on a point; glow collects how much energy hit it
vec2 field(vec2 p, float z, float s, float k, inout float glow) {
  vec2 d = p - uMouse;
  float r = length(d) + 1e-4;
  vec2 dir = d / r;
  vec2 perp = vec2(-dir.y, dir.x);
  float R = mix(0.2, 0.32, z);
  float f = exp(-(r * r) / (R * R)) * uHover * (1.0 - uPress);
  float push = k == 2.0 ? 0.06 : (k == 0.0 ? 0.09 + 0.07 * z : 0.14);
  vec2 off = dir * f * push;
  off += perp * f * dot(uVel, perp) * 0.05;
  off += uVel * f * (k == 1.0 ? 0.05 : 0.02);
  glow += f * 0.8;
  // press and hold: gather into a slow vortex around the cursor
  float g = uPress * uHover * exp(-(r * r) / 0.14);
  if (k != 2.0 && g > 0.001) {
    float nr = mix(r, 0.035 + r * 0.22 + s * 0.03, g);
    vec2 q = rot(dir, g * (1.6 + 2.2 * s) + uTime * g * 0.6) * nr;
    off += (q - d) ;
    glow += g * 0.9;
  }
  for (int i = 0; i < 3; i++) {
    vec4 b = uBurst[i];
    float age = uTime - b.z;
    if (age > 0.0 && age < 2.2) {
      vec2 bd = p - b.xy;
      float br = length(bd) + 1e-4;
      float ring = age * 1.05;
      float w = exp(-((br - ring) * (br - ring)) / 0.014) * exp(-age * 1.5) * b.w;
      off += (bd / br) * w * (k == 2.0 ? 0.07 : 0.2);
      glow += w * 2.0;
    }
  }
  vec2 q = p + off;
  if (uPortal > 0.0) {
    vec2 pd = q - uPortalPos;
    float dist = length(pd);
    float delay = clamp(dist * 0.22 + s * 0.18, 0.0, 0.55);
    float t = clamp((uPortal - delay) / 0.45, 0.0, 1.0);
    t = t * t * (3.0 - 2.0 * t);
    q = uPortalPos + rot(pd, t * t * (4.0 + 3.0 * s)) * pow(1.0 - t, 1.6);
    glow += t * 1.5;
  }
  return q;
}

void main() {
  float k = aData.x;
  float s = aData.y;
  float z = aPos.z;
  vec2 p = aPos.xy;
  vec2 par = uTilt * (0.012 + 0.05 * z);
  float glow = 0.0;
  float alpha = 1.0;
  vec3 col;
  float size = aData.w;

  if (k == 3.0) {
    // tower: parallax and a slight sink on scroll; never pushed by the cursor
    p += par;
    p.y -= uScroll * (0.05 + 0.18 * z);
    p.y -= (1.0 - uIntro) * (0.25 + 0.3 * z);
    vec3 far = vec3(0.1, 0.13, 0.17);
    vec3 near = vec3(0.035, 0.047, 0.064);
    col = mix(far, near, z) * mix(0.5, 1.15, aEnd);
    alpha = 1.0;
    vSoft = 0.0;
    vCol = vec4(col * alpha, alpha);
    gl_Position = vec4(p.x / uAspect, p.y, 0.0, 1.0);
    return;
  }

  if (k == 0.0) {
    p += par;
    p.y -= uScroll * (0.05 + 0.18 * z);
    p.y -= (1.0 - uIntro) * (0.25 + 0.3 * z);
    float tw = s > 0.82 ? 0.55 + 0.45 * sin(uTime * (0.6 + s * 2.0) + s * 91.0) : 1.0;
    alpha = (0.6 + 0.4 * z) * tw * smoothstep(0.0, 0.6, uIntro - s * 0.4);
    col = mix(TEAL, AMBER, aData.z);
  } else if (k == 1.0) {
    // drifting motes on a sine flow field, slowly rising, wrapped
    float t = uTime * (0.012 + 0.02 * s);
    p.y = mod(p.y + 1.15 + t, 2.3) - 1.15;
    p.x += sin(uTime * 0.11 * (0.5 + s) + p.y * 3.1 + s * 6.28) * 0.06 + sin(uTime * 0.05 + p.y * 7.0) * 0.02;
    p += par * 1.6;
    p.y += uScroll * (0.3 + 0.9 * z);
    alpha = (0.25 + 0.5 * z) * (0.6 + 0.4 * sin(uTime * (0.4 + s) + s * 30.0)) * uIntro;
    col = mix(TEAL, AMBER, aData.z);
  } else {
    // rain: falls and wraps; aEnd = 1 is the tail of the streak
    float speed = 0.55 + 0.5 * z;
    float y = 1.2 - fract(s + uTime * speed * 0.5) * 2.4;
    float slant = 0.16;
    p = vec2(p.x + y * slant, y);
    p += vec2(slant, 1.0) * aEnd * (0.025 + 0.05 * z);
    p += par;
    alpha = (0.07 + 0.16 * z) * uIntro * (1.0 - 0.6 * aEnd);
    col = vec3(0.62, 0.75, 0.82);
  }

  p = field(p, z, s, k, glow);

  // scroll fades the moving layers; lights only dim
  float fade = 1.0 - smoothstep(0.35, 1.0, uScroll);
  alpha *= k == 0.0 ? mix(0.45, 1.0, fade) : fade;
  // calm zone behind the text
  vec2 ndc = vec2(p.x / uAspect, p.y);
  vec2 cIn = smoothstep(uCalm.xy - 0.06, uCalm.xy + 0.06, ndc) * (1.0 - smoothstep(uCalm.zw - 0.06, uCalm.zw + 0.06, ndc));
  alpha *= 1.0 - 0.6 * cIn.x * cIn.y;

  glow = min(glow, 2.0);
  col = mix(col, vec3(0.92, 0.98, 1.0), min(glow * 0.35, 0.6));
  alpha = min(1.0, alpha * (1.0 + glow * 1.2));
  vSoft = 1.0;
  vCol = vec4(col * alpha, alpha);
  gl_PointSize = size * (0.7 + 1.1 * z) * uPx * (1.0 + glow * 0.5);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`

const FS = `
precision mediump float;
uniform float uMode; // 0 points, 1 lines / solids
varying vec4 vCol;
varying float vSoft;
void main() {
  if (uMode < 0.5) {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a = smoothstep(0.5, 0.05, d);
    gl_FragColor = vCol * a;
  } else {
    gl_FragColor = vCol;
  }
}
`

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface Layer {
  buf: WebGLBuffer
  /** vertices per item (1 point, 2 line, 6 tower) */
  per: number
  items: number
  mode: number
  kind: 'towers' | 'lights' | 'motes' | 'rain'
}

const STRIDE = 8 // aPos(3) aData(4) aEnd(1)

interface Tower {
  x0: number
  x1: number
  top: number
  z: number
}

/** Build every buffer for a given aspect (x spans ±halfW). */
function build(halfW: number, lite: boolean, weak: boolean) {
  const r = rng(20261203)
  const scale = (lite ? 0.4 : 1) * (weak ? 0.55 : 1)
  const towers: Tower[] = []
  // three depth layers; far ones shorter and narrower
  const layers = [
    { z: 0.12, wMin: 0.035, wMax: 0.09, hMin: 0.18, hMax: 0.55 },
    { z: 0.45, wMin: 0.05, wMax: 0.13, hMin: 0.12, hMax: 0.5 },
    { z: 0.85, wMin: 0.08, wMax: 0.2, hMin: 0.06, hMax: 0.38 },
  ]
  for (const L of layers) {
    let x = -halfW - 0.1
    while (x < halfW + 0.1) {
      const w = L.wMin + r() * (L.wMax - L.wMin)
      // taller towers toward the sides, so the middle (text) stays clearer
      const side = Math.min(1, Math.abs(x) / Math.max(0.6, halfW))
      const h = L.hMin + Math.pow(r(), 1.5) * (L.hMax - L.hMin) * (0.6 + 0.4 * side)
      towers.push({ x0: x, x1: x + w, top: -1 + h, z: L.z })
      x += w + r() * 0.02 * (1 + L.z)
    }
  }

  // towers: 6 vertices each
  const tw = new Float32Array(towers.length * 6 * STRIDE)
  towers.forEach((t, i) => {
    const v = (j: number, x: number, y: number, top: number) => {
      const o = (i * 6 + j) * STRIDE
      tw.set([x, y, t.z, 3, 0, 0, 0, top], o)
    }
    v(0, t.x0, -1.3, 0)
    v(1, t.x1, -1.3, 0)
    v(2, t.x1, t.top, 1)
    v(3, t.x0, -1.3, 0)
    v(4, t.x1, t.top, 1)
    v(5, t.x0, t.top, 1)
  })

  // lights: windows on a grid inside a tower (picked by area), plus a beacon on some tall roofs
  const nLights = Math.round(3000 * scale)
  const area = towers.map((t) => (t.x1 - t.x0) * (t.top + 1))
  const total = area.reduce((a, b) => a + b, 0)
  const lights = new Float32Array(nLights * STRIDE)
  for (let i = 0; i < nLights; i++) {
    let pick = r() * total
    let t = towers[0]
    for (let j = 0; j < towers.length; j++) {
      pick -= area[j]
      if (pick <= 0) {
        t = towers[j]
        break
      }
    }
    const beacon = i % 37 === 0
    const gx = 0.011 + 0.006 * t.z
    const gy = 0.016 + 0.008 * t.z
    const cols = Math.max(1, Math.floor((t.x1 - t.x0 - 0.01) / gx))
    const x = beacon ? (t.x0 + t.x1) / 2 : t.x0 + 0.006 + (Math.floor(r() * cols) + 0.5) * gx
    const rows = Math.max(1, Math.floor((t.top + 1 - 0.03) / gy))
    const y = beacon ? t.top + 0.006 : t.top - 0.015 - Math.floor(Math.pow(r(), 1.2) * rows) * gy
    const warm = beacon ? 1 : r() > 0.45 ? 1 : 0
    const size = beacon ? 4.4 : 2.2 + r() * 1.6
    lights.set([x, y, t.z + (r() - 0.5) * 0.05, 0, beacon ? 0.95 : r() * 0.8, warm, size, 0], i * STRIDE)
  }

  const nMotes = Math.round(1000 * scale)
  const motes = new Float32Array(nMotes * STRIDE)
  for (let i = 0; i < nMotes; i++) {
    const z = Math.pow(r(), 1.4)
    motes.set([(r() * 2 - 1) * (halfW + 0.1), r() * 2.3 - 1.15, z, 1, r(), r() > 0.6 ? 1 : 0, 1.4 + r() * 2.4 * (0.4 + z), 0], i * STRIDE)
  }

  const nRain = Math.round(800 * scale)
  const rain = new Float32Array(nRain * 2 * STRIDE)
  for (let i = 0; i < nRain; i++) {
    const z = r()
    const x = (r() * 2 - 1) * (halfW + 0.3) - 0.1
    const s = r()
    rain.set([x, 0, z, 2, s, 0, 1, 0], i * 2 * STRIDE)
    rain.set([x, 0, z, 2, s, 0, 1, 1], (i * 2 + 1) * STRIDE)
  }
  return { tw, nTowers: towers.length, lights, nLights, motes, nMotes, rain, nRain }
}

function isWeakGpu(gl: WebGLRenderingContext): boolean {
  let name = ''
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
  } catch {
    /* ignore */
  }
  if (/swiftshader|llvmpipe|software|mali-[4t]|adreno \(tm\) [345]\d\d|powervr|intel\(r\) hd graphics [2-5]/i.test(name)) return true
  const cores = navigator.hardwareConcurrency || 4
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  return cores <= 2 || mem <= 2
}

export function createHeroScene(canvas: HTMLCanvasElement, opts: HeroSceneOptions): HeroScene | null {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: opts.lite ? 'low-power' : 'default',
  }) as WebGLRenderingContext | null
  if (!gl) return null

  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    return s
  }
  let prog: WebGLProgram
  try {
    prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link')
  } catch (e) {
    console.warn('[hero] WebGL scene unavailable', e)
    return null
  }
  gl.useProgram(prog)
  const U = (n: string) => gl.getUniformLocation(prog, n)
  const u = {
    time: U('uTime'), aspect: U('uAspect'), scroll: U('uScroll'), portal: U('uPortal'), press: U('uPress'), hover: U('uHover'),
    px: U('uPx'), intro: U('uIntro'), mouse: U('uMouse'), vel: U('uVel'), tilt: U('uTilt'), portalPos: U('uPortalPos'),
    burst: U('uBurst'), calm: U('uCalm'), mode: U('uMode'),
  }
  const aPos = gl.getAttribLocation(prog, 'aPos')
  const aData = gl.getAttribLocation(prog, 'aData')
  const aEnd = gl.getAttribLocation(prog, 'aEnd')
  gl.enableVertexAttribArray(aPos)
  gl.enableVertexAttribArray(aData)
  gl.enableVertexAttribArray(aEnd)
  gl.disable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)

  const weak = isWeakGpu(gl)
  let quality = 1
  let layers: Layer[] = []
  let builtFor = 0
  const counts = { towers: 0, lights: 0, motes: 0, rain: 0 }

  const upload = (aspect: number) => {
    const halfW = Math.max(1, aspect) * 1.08
    builtFor = halfW
    for (const L of layers) gl.deleteBuffer(L.buf)
    const b = build(halfW, opts.lite, weak)
    const mk = (data: Float32Array, per: number, items: number, mode: number, kind: Layer['kind']): Layer => {
      const buf = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      return { buf, per, items, mode, kind }
    }
    layers = [
      mk(b.tw, 6, b.nTowers, gl.TRIANGLES, 'towers'),
      mk(b.rain, 2, b.nRain, gl.LINES, 'rain'),
      mk(b.lights, 1, b.nLights, gl.POINTS, 'lights'),
      mk(b.motes, 1, b.nMotes, gl.POINTS, 'motes'),
    ]
    counts.towers = b.nTowers
    counts.lights = b.nLights
    counts.motes = b.nMotes
    counts.rain = b.nRain
  }

  // ---- state ----
  const dprCap = 1.5
  let W = 1
  let H = 1
  let aspect = 1
  let dpr = 1
  const mouse = { x: 0, y: -0.2, tx: 0, ty: -0.2, vx: 0, vy: 0 }
  let hover = 0
  let hoverT = 0
  let press = 0
  let pressT = 0
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
  let scroll = 0
  let portal = 0
  let portalT = 0
  let portalFire = false
  const portalPos = { x: 0, y: 0 }
  const bursts = new Float32Array(12).fill(-100)
  let burstI = 0
  let calm = [9, 9, 9, 9]
  let active = false
  let raf = 0
  let t0 = performance.now()
  let last = t0
  let introStart = -1
  const stats: HeroStats = { frames: 0, cpuMs: 0, dtMs: 16.7, quality: 1, running: false, counts, webgl: true }
  window.__hero = stats
  let slowFrames = 0

  const toScene = (cx: number, cy: number) => ({ x: ((cx / W) * 2 - 1) * aspect, y: 1 - (cy / H) * 2 })

  const resize = () => {
    W = Math.max(1, window.innerWidth)
    H = Math.max(1, window.innerHeight)
    aspect = W / H
    dpr = Math.min(dprCap, window.devicePixelRatio || 1)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
    const need = Math.max(1, aspect) * 1.08
    if (!layers.length || need > builtFor + 0.05 || need < builtFor - 0.4) upload(aspect)
    if (!active) frame(performance.now(), true)
  }

  const draw = (time: number) => {
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform1f(u.time, time)
    gl.uniform1f(u.aspect, aspect)
    gl.uniform1f(u.scroll, scroll)
    gl.uniform1f(u.portal, portal)
    gl.uniform1f(u.press, press)
    gl.uniform1f(u.hover, hover)
    gl.uniform1f(u.px, dpr * Math.min(1.25, Math.max(0.75, H / 900)))
    gl.uniform1f(u.intro, introStart < 0 ? 0 : opts.reduced ? 1 : Math.min(1, (time - introStart) / 1.8))
    gl.uniform2f(u.mouse, mouse.x, mouse.y)
    gl.uniform2f(u.vel, mouse.vx, mouse.vy)
    gl.uniform2f(u.tilt, tilt.x, tilt.y)
    gl.uniform2f(u.portalPos, portalPos.x, portalPos.y)
    gl.uniform4fv(u.burst, bursts)
    gl.uniform4f(u.calm, calm[0], calm[1], calm[2], calm[3])
    for (const L of layers) {
      const n = L.kind === 'towers' ? L.items : Math.max(1, Math.floor(L.items * quality))
      if (L.mode === gl.TRIANGLES) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      else gl.blendFunc(gl.ONE, gl.ONE)
      gl.uniform1f(u.mode, L.mode === gl.POINTS ? 0 : 1)
      gl.bindBuffer(gl.ARRAY_BUFFER, L.buf)
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, STRIDE * 4, 0)
      gl.vertexAttribPointer(aData, 4, gl.FLOAT, false, STRIDE * 4, 12)
      gl.vertexAttribPointer(aEnd, 1, gl.FLOAT, false, STRIDE * 4, 28)
      gl.drawArrays(L.mode, 0, n * L.per)
    }
  }

  function frame(now: number, once = false) {
    const c0 = performance.now()
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    if (introStart < 0) introStart = (now - t0) / 1000
    const time = (now - t0) / 1000
    // smoothing
    const a = 1 - Math.exp(-dt * 7)
    const px = mouse.x
    const py = mouse.y
    mouse.x += (mouse.tx - mouse.x) * a
    mouse.y += (mouse.ty - mouse.y) * a
    const b = 1 - Math.exp(-dt * 5)
    mouse.vx += (Math.max(-3, Math.min(3, (mouse.x - px) / dt)) - mouse.vx) * b
    mouse.vy += (Math.max(-3, Math.min(3, (mouse.y - py) / dt)) - mouse.vy) * b
    hover += (hoverT - hover) * (1 - Math.exp(-dt * 4))
    press += (pressT - press) * (1 - Math.exp(-dt * (pressT > press ? 3 : 5)))
    tilt.x += (tilt.tx - tilt.x) * (1 - Math.exp(-dt * 3))
    tilt.y += (tilt.ty - tilt.y) * (1 - Math.exp(-dt * 3))
    if (portalFire) portal = Math.min(1.05, portal + dt / 0.75)
    else portal += (portalT - portal) * (1 - Math.exp(-dt * 3))
    if (portal < 0.002 && !portalFire) portal = 0
    draw(opts.reduced ? 6 : time)
    stats.frames++
    if (once) return
    const cpu = performance.now() - c0
    stats.cpuMs += (cpu - stats.cpuMs) * 0.05
    stats.dtMs += (dt * 1000 - stats.dtMs) * 0.05
    // adaptive quality: sustained long frames drop the particle count (never below 35%)
    if (stats.frames > 90) {
      slowFrames = stats.dtMs > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
      if (slowFrames > 60 && quality > 0.36) {
        quality = Math.max(0.35, quality * 0.75)
        stats.quality = quality
        slowFrames = 0
      }
    }
    raf = requestAnimationFrame((n) => frame(n))
  }

  // ---- input ----
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const p = toScene(e.clientX, e.clientY)
    mouse.tx = p.x
    mouse.ty = p.y
    hoverT = 1
    if (!opts.lite) {
      tilt.tx = (e.clientX / W) * 2 - 1
      tilt.ty = -((e.clientY / H) * 2 - 1)
    }
  }
  const onLeave = () => {
    hoverT = 0
    pressT = 0
  }
  const interactive = (t: EventTarget | null) => t instanceof Element && !!t.closest('a, button, input, textarea, [role="dialog"]')
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0 || interactive(e.target)) return
    const p = toScene(e.clientX, e.clientY)
    mouse.tx = mouse.x = p.x
    mouse.ty = mouse.y = p.y
    pressT = 1
    api.burst(e.clientX, e.clientY, 0.8)
  }
  const onUp = () => {
    if (pressT > 0 && press > 0.5) api.burst(lastClient.x, lastClient.y, 0.6)
    pressT = 0
  }
  const lastClient = { x: 0, y: 0 }
  const track = (e: PointerEvent) => {
    lastClient.x = e.clientX
    lastClient.y = e.clientY
  }
  // touch: the finger repels while it is down (scrolling included) and a tap sends a burst
  let touchStart = { x: 0, y: 0, t: 0 }
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    if (!t) return
    const p = toScene(t.clientX, t.clientY)
    mouse.tx = mouse.x = p.x
    mouse.ty = mouse.y = p.y
    hoverT = 1
    touchStart = { x: t.clientX, y: t.clientY, t: performance.now() }
  }
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0]
    if (!t) return
    const p = toScene(t.clientX, t.clientY)
    mouse.tx = p.x
    mouse.ty = p.y
  }
  const onTouchEnd = (e: TouchEvent) => {
    hoverT = 0
    const t = e.changedTouches[0]
    if (t && performance.now() - touchStart.t < 350 && Math.hypot(t.clientX - touchStart.x, t.clientY - touchStart.y) < 12 && !interactive(e.target)) {
      api.burst(t.clientX, t.clientY, 1)
    }
  }
  // device tilt, only where it needs no permission prompt (Android Chrome); iOS asks, so it is skipped there
  const DO = (window as Window & { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent
  const tiltOk = opts.lite && !!DO && typeof DO.requestPermission !== 'function'
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return
    tilt.tx = Math.max(-1, Math.min(1, e.gamma / 30))
    tilt.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30))
  }

  const passive = { passive: true } as const
  if (!opts.reduced) {
    window.addEventListener('pointermove', onMove, passive)
    window.addEventListener('pointermove', track, passive)
    window.addEventListener('pointerdown', onDown, passive)
    window.addEventListener('pointerup', onUp, passive)
    window.addEventListener('pointercancel', onUp, passive)
    document.documentElement.addEventListener('pointerleave', onLeave, passive)
    window.addEventListener('blur', onLeave)
    window.addEventListener('touchstart', onTouchStart, passive)
    window.addEventListener('touchmove', onTouchMove, passive)
    window.addEventListener('touchend', onTouchEnd, passive)
    if (tiltOk) window.addEventListener('deviceorientation', onOrient, passive)
  }
  window.addEventListener('resize', resize, passive)

  const onLost = (e: Event) => {
    e.preventDefault()
    api.setActive(false)
    stats.webgl = false
    canvas.dispatchEvent(new CustomEvent('hero-lost'))
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const api: HeroScene = {
    setActive(on) {
      if (opts.reduced) on = false
      if (on === active) return
      active = on
      stats.running = on
      cancelAnimationFrame(raf)
      if (on) {
        last = performance.now()
        raf = requestAnimationFrame((n) => frame(n))
      }
    },
    setScroll(v) {
      scroll = v
      if (!active) frame(performance.now(), true)
    },
    setCalm(rect) {
      if (!rect) {
        calm = [9, 9, 9, 9]
        return
      }
      calm = [(rect.left / W) * 2 - 1, 1 - (rect.bottom / H) * 2, (rect.right / W) * 2 - 1, 1 - (rect.top / H) * 2]
    },
    hint(x, y, on) {
      if (portalFire) return
      const p = toScene(x, y)
      portalPos.x = p.x
      portalPos.y = p.y
      portalT = on ? 0.14 : 0
    },
    portal(x, y) {
      const p = toScene(x, y)
      portalPos.x = p.x
      portalPos.y = p.y
      portalFire = true
      api.burst(x, y, 0.7)
    },
    burst(x, y, strength = 1) {
      const p = toScene(x, y)
      const now = (performance.now() - t0) / 1000
      bursts.set([p.x, p.y, now, strength], burstI * 4)
      burstI = (burstI + 1) % 3
    },
    destroy() {
      api.setActive(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointermove', track)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('deviceorientation', onOrient)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('webglcontextlost', onLost)
      for (const L of layers) gl.deleteBuffer(L.buf)
      gl.deleteProgram(prog)
      // give the GPU back before the 3D lab starts compiling its shaders
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      stats.running = false
    },
  }

  resize()
  return api
}
