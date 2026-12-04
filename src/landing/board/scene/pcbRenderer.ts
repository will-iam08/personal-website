/**
 * The board renderer (landing v5): one full-screen pass in raw WebGL 1 that lights the PCB as an object on the lab bench.
 * Runs in ./pcbWorker.ts on an OffscreenCanvas where the browser can, otherwise inline (./pcbScene.ts). Messages only.
 *
 * Look: graphite solder mask with a fine satin grain, copper under the mask showing as raised lines (bevel from the
 * copper mask's gradient), exposed pads in a warm champagne finish (theme accent), white silkscreen, dark drills.
 * One cool key light from above plus a soft pool, a specular sweep that slides across copper and mask as the board
 * tilts, and the probe's own small light at the cursor. Depth of field: the board texture is sampled with a mip bias that
 * grows toward the edges, the bench around the board is darker and softer still.
 *
 * Current: every texel of a trace knows its net and how far along it lies (paint.ts), and a net table knows when the
 * boot current leaves each net's source. Power-on sweeps a bright head down every trace and leaves them faintly warm;
 * pulses (navigation clicks), the hovered net's signal train, the idle self-test chase and the plug-in surge all read the
 * same coordinates. The loop runs only while something moves and stops when the board is still.
 */
import { LAYOUTS, type LayoutId } from '../layout'
import { BOOT_MAX, paintBoard } from './paint'

export interface Pal {
  bg: [number, number, number]
  light: [number, number, number]
  acc: [number, number, number]
}

export interface BoardOpts {
  lite: boolean
  reduced: boolean
  w: number
  h: number
  dpr: number
  layout: LayoutId
  pal: Pal
  /** already booted (session) or reduced motion */
  on: boolean
}

export type BoardMsg =
  | { t: 'resize'; w: number; h: number; dpr: number }
  | { t: 'layout'; id: LayoutId }
  | { t: 'rect'; x: number; y: number; w: number; h: number }
  | { t: 'pointer'; x: number; y: number; on: boolean }
  | { t: 'tilt'; x: number; y: number }
  | { t: 'boot'; ago: number }
  | { t: 'on' }
  | { t: 'hover'; net: number }
  | { t: 'pulse'; nets: number[]; dir: 1 | -1 }
  | { t: 'chase'; on: boolean }
  | { t: 'surge'; x: number; y: number }
  | { t: 'active'; on: boolean }
  | { t: 'destroy' }

export interface BoardStats {
  frames: number
  cpuMs: number
  dtMs: number
  quality: number
  /** seconds since boot started (-1 off) */
  boot: number
  tex: number
}

export interface Renderer {
  handle(m: BoardMsg): void
}

const VS = `attribute vec2 aXY; void main() { gl_Position = vec4(aXY, 0.0, 1.0); }`

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uA, uB, uN;
uniform vec2 uRes, uTexel, uMouse, uTilt, uSurgeAt;
uniform vec4 uRect, uPulse[6];
uniform float uT, uBoot, uHover, uChase, uSurge, uExpo, uDof, uDpr, uMouseOn;
uniform vec3 uBg, uLight, uAcc;

float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 uv = (px - uRect.xy) / uRect.zw;
  vec2 hb = uRect.zw * 0.5;
  float corner = min(hb.x, hb.y) * 0.035;
  float sd = box(px - uRect.xy - hb, hb - corner) - corner;
  float unit = uRect.z / 1000.0;

  // the overhead light: a soft pool on the bench, centred a little above the board's middle
  vec2 pc = (px - (uRect.xy + uRect.zw * vec2(0.48, 0.32))) / max(uRect.z, uRect.w);
  float pool = 0.5 + 0.75 * exp(-dot(pc, pc) * 2.2);
  // probe light
  vec2 dm = (px - uMouse) / (uRect.z * 0.09);
  float probe = exp(-dot(dm, dm)) * uMouseOn;

  // ---- bench (anti-static mat) and the board's soft shadow ----
  vec3 bench = uBg * 0.9 + vec3(0.006, 0.007, 0.009) * vnoise(px * 0.35);
  vec2 g = fract(px / (14.0 * unit + 6.0)) - 0.5;
  bench += uLight * 0.006 * smoothstep(0.12, 0.0, length(g));
  float sh = smoothstep(-6.0, 70.0 * unit + 20.0, sd + 10.0 * unit);
  bench *= mix(0.35, 1.0, sh);
  bench *= pool;
  bench += uLight * probe * 0.02;
  vec3 col = bench;

  if (sd < 1.5) {
    // depth of field toward the board edges (mip bias), stronger on the long axis
    vec2 e = (uv - 0.5) * 2.0;
    float de = max(abs(e.x) * 0.92, abs(e.y) * 0.85);
    float bias = smoothstep(0.62, 1.0, de) * uDof;
    vec4 A = texture2D(uA, uv, bias);
    vec2 o = uTexel * (1.2 + bias * 2.0);
    float cx = texture2D(uA, uv + vec2(o.x, 0.0), bias).r - texture2D(uA, uv - vec2(o.x, 0.0), bias).r;
    float cy = texture2D(uA, uv + vec2(0.0, o.y), bias).r - texture2D(uA, uv - vec2(0.0, o.y), bias).r;
    vec3 n = normalize(vec3(-cx * 1.25, -cy * 1.25, 1.0));
    float cu = A.r, op = A.g, silk = A.b;
    vec4 B = texture2D(uB, uv);
    float drill = B.b;

    // materials
    float grain = vnoise(px * 0.9) * 0.6 + vnoise(px * 0.21) * 0.4;
    vec3 mask = vec3(0.062, 0.069, 0.078) * (0.9 + 0.2 * grain);
    vec3 copperTint = mix(uAcc, vec3(0.86, 0.56, 0.36), 0.45);
    vec3 underMask = mix(mask, copperTint * 0.32, 0.36);
    float brushed = vnoise(vec2(px.x * 0.06, px.y * 1.6));
    vec3 finish = copperTint * (0.72 + 0.2 * brushed);
    vec3 ceramic = vec3(0.30, 0.26, 0.21) * (0.9 + 0.2 * grain);
    vec3 base = mix(mask, underMask, cu);
    float metal = op * cu;
    base = mix(base, finish, metal);
    base = mix(base, ceramic, op * (1.0 - cu));
    base = mix(base, vec3(0.74, 0.75, 0.73), silk * 0.7 * (1.0 - metal));
    base = mix(base, vec3(0.008, 0.009, 0.011), smoothstep(0.35, 0.75, drill));

    // light: one cool key from above-left; the view leans with the tilt
    vec3 L = normalize(vec3(-0.32 + uTilt.x * 0.25, -0.58 + uTilt.y * 0.25, 0.75));
    vec3 V = normalize(vec3(uTilt.x * 0.35, -uTilt.y * 0.35, 1.0));
    vec3 H = normalize(L + V);
    float dif = 0.62 + 0.38 * max(dot(n, L), 0.0);
    float gloss = mix(18.0, 70.0, metal);
    float spec = pow(max(dot(n, H), 0.0), gloss) * mix(0.10, 0.55, metal) * (0.6 + 0.4 * cu);
    // specular sweep: a broad sheen band that slides across the board as it tilts
    float d = dot(uv - 0.5, normalize(vec2(1.0, 0.62)));
    float sweep = exp(-pow((d - (uTilt.x * 0.42 + uTilt.y * 0.26)) / 0.17, 2.0));
    float sheen = sweep * mix(0.035, 0.22, metal) * (0.5 + 0.5 * cu);
    // the probe's light: a local lift plus a sharp glint on copper
    vec3 Lp = normalize(vec3((uMouse - px) / (uRect.z * 0.05), 1.0));
    float glint = pow(max(dot(n, normalize(Lp + vec3(0.0, 0.0, 1.0))), 0.0), 40.0) * probe * mix(0.05, 0.6, cu);

    vec3 lit = base * dif * pool * uLight * 1.05 + uLight * (spec + sheen) * pool + uLight * glint + base * probe * 0.35;

    // ---- current ----
    float id = floor(B.g * 255.0 / 8.0 + 0.5);
    float flow = B.r;
    float glow = 0.0;
    if (id > 0.5) {
      vec4 tab = texture2D(uN, vec2((id + 0.5) / 32.0, 0.5));
      float ta = tab.r * ${BOOT_MAX.toFixed(1)} + flow * tab.g * ${BOOT_MAX.toFixed(1)};
      float since = uBoot - ta;
      float live = uBoot < 0.0 ? 0.0 : step(0.0, since);
      glow += live * 0.08;
      glow += exp(-pow(since * 9.0, 2.0)) * 1.6 * step(0.0, uBoot);
      float netId = id - 1.0;
      for (int i = 0; i < 6; i++) {
        vec4 p = uPulse[i];
        if (p.w > 0.0 && abs(p.x - netId) < 0.5) {
          float age = uT - p.y;
          float pos = p.z > 0.0 ? age * 2.4 : 1.0 - age * 2.4;
          glow += p.w * exp(-pow((flow - pos) * 7.0, 2.0)) * smoothstep(1.1, 0.7, age * 2.4) * step(0.0, age);
        }
      }
      float travel = tab.g * ${BOOT_MAX.toFixed(1)} * 1500.0;
      if (abs(uHover - netId) < 0.5) glow += 0.9 * pow(0.5 + 0.5 * sin(flow * travel / 70.0 - uT * 9.0), 6.0) + 0.12;
      if (uChase > 0.0) {
        float ph = fract(uT * 0.22 + netId * 0.071);
        glow += uChase * 0.9 * exp(-pow((flow - ph * 1.6 + 0.3) * 6.0, 2.0));
      }
    }
    if (uSurge > 0.0) {
      float dd = length((px - uSurgeAt) / uRect.z);
      glow += uSurge * (1.3 * exp(-pow((dd - (1.0 - uSurge) * 1.4) * 9.0, 2.0)) + 0.35) * step(0.5, id);
    }
    float onCu = max(cu, 0.0);
    float halo = texture2D(uA, uv, bias + 2.5).r;
    vec3 amber = mix(uAcc, vec3(1.0, 0.72, 0.42), 0.35);
    lit += amber * glow * (onCu * 0.85 + halo * 0.35);

    float inside = smoothstep(1.5, -1.0, sd);
    // the board's edge catches the key light (a thin chamfer highlight)
    float rim = smoothstep(-6.0 * unit - 2.0, 0.0, sd) * inside;
    lit += uLight * rim * 0.06 * pool;
    col = mix(col, lit, inside);
  }

  col *= uExpo;
  // vignette and grain
  vec2 vq = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(vq, vq) * 0.55;
  col += (hash(gl_FragCoord.xy + fract(uT) * 91.0) - 0.5) * 0.012;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas

const scheduler = () => {
  const g = globalThis as unknown as { requestAnimationFrame?: (cb: (t: number) => void) => number; cancelAnimationFrame?: (id: number) => void }
  if (typeof g.requestAnimationFrame === 'function') return { raf: (cb: (t: number) => void) => g.requestAnimationFrame!(cb), caf: (id: number) => g.cancelAnimationFrame!(id) }
  return { raf: (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 16) as unknown as number, caf: (id: number) => clearTimeout(id) }
}

function isWeakGpu(gl: WebGLRenderingContext): boolean {
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase()
  return /mali-[gt]?[0-9]{1,2}\b|adreno \(tm\) [3-5]|powervr|intel\(r\) (hd|uhd) graphics [2-5]|swiftshader|llvmpipe|software/.test(r)
}

async function linked(gl: WebGLRenderingContext, prog: WebGLProgram, raf: (cb: (t: number) => void) => number) {
  const ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
  if (!ext) return
  const t0 = performance.now()
  while (!gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR) && performance.now() - t0 < 4000) await new Promise((r) => raf(r))
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)

export async function createRenderer(canvas: AnyCanvas, opts: BoardOpts, onStats: (s: BoardStats, running: boolean) => void, onLost: () => void): Promise<Renderer | null> {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: opts.lite ? 'low-power' : 'default',
    failIfMajorPerformanceCaveat: true,
  }) as WebGLRenderingContext | null
  if (!gl) return null
  const { raf, caf } = scheduler()
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  await linked(gl, prog, raf)
  if (gl.isContextLost()) return null
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[board] WebGL unavailable', gl.getProgramInfoLog(prog), gl.getAttachedShaders(prog)?.map((s) => gl.getShaderInfoLog(s)).join(' '))
    return null
  }
  gl.useProgram(prog)
  const U = Object.fromEntries(
    ['uA', 'uB', 'uN', 'uRes', 'uTexel', 'uMouse', 'uTilt', 'uSurgeAt', 'uRect', 'uPulse', 'uT', 'uBoot', 'uHover', 'uChase', 'uSurge', 'uExpo', 'uDof', 'uDpr', 'uMouseOn', 'uBg', 'uLight', 'uAcc'].map((n) => [n, gl.getUniformLocation(prog, n)]),
  ) as Record<string, WebGLUniformLocation | null>
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aXY = gl.getAttribLocation(prog, 'aXY')
  gl.enableVertexAttribArray(aXY)
  gl.vertexAttribPointer(aXY, 2, gl.FLOAT, false, 0, 0)
  gl.uniform1i(U.uA, 0)
  gl.uniform1i(U.uB, 1)
  gl.uniform1i(U.uN, 2)
  gl.uniform3fv(U.uBg, opts.pal.bg)
  gl.uniform3fv(U.uLight, opts.pal.light)
  gl.uniform3fv(U.uAcc, opts.pal.acc)

  const weak = isWeakGpu(gl)
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const texA = gl.createTexture()
  const texB = gl.createTexture()
  const texN = gl.createTexture()
  let layout: LayoutId = opts.layout
  let texInfo = 0
  const upload = () => {
    const L = LAYOUTS[layout]
    // texels across the board's long side: 2048 on desktops, 1024 on phones and weak GPUs
    const long = Math.min(maxTex, opts.lite || weak ? 1024 : 2048)
    const texW = L.W >= L.H ? long : long / 2
    const p = paintBoard(L, texW)
    const put = (tex: WebGLTexture | null, unit: number, src: TexImageSource, mip: boolean) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
      if (mip) gl.generateMipmap(gl.TEXTURE_2D)
    }
    put(texA, 0, p.a as TexImageSource, true)
    put(texB, 1, p.b as TexImageSource, false)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, texN)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.n)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
    gl.uniform2f(U.uTexel, 1 / p.w, 1 / p.h)
    texInfo = p.w
  }
  upload()

  // ---- state ----
  const t0 = performance.now()
  const now = () => (performance.now() - t0) / 1000
  let W = 1
  let H = 1
  let dpr = 1
  const rect = { x: 0, y: 0, w: 1, h: 1 }
  const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, on: 0, onT: 0 }
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
  let bootAt = opts.on || opts.reduced ? -100 : Infinity
  let hover = -1
  let chase = 0
  let chaseT = 0
  let surge = 0
  let surgeAt = -1
  const surgePos = { x: 0, y: 0 }
  const pulses = new Float32Array(24)
  let pi = 0
  let active = false
  let rafId = 0
  let last = 0
  let dirty = true
  const stats: BoardStats = { frames: 0, cpuMs: 0, dtMs: 0, quality: 1, boot: -1, tex: texInfo }

  function resize(w: number, h: number, d: number) {
    W = Math.max(1, w)
    H = Math.max(1, h)
    // DPR cap 1.5 (1 on weak GPUs); the board is mostly soft light, so this is plenty
    dpr = Math.min(weak ? 1 : 1.5, d || 1)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    gl!.viewport(0, 0, canvas.width, canvas.height)
    poke()
  }

  function animating(t: number): boolean {
    if (opts.reduced) return false
    const booting = bootAt !== Infinity && t - bootAt < LAYOUTS[layout].bootS + 0.6
    let pulsing = false
    for (let i = 0; i < 6; i++) if (pulses[i * 4 + 3] > 0 && t - pulses[i * 4 + 1] < 0.6) pulsing = true
    const moving = Math.abs(tilt.tx - tilt.x) + Math.abs(tilt.ty - tilt.y) > 0.002 || Math.abs(mouse.tx - mouse.x) + Math.abs(mouse.ty - mouse.y) > 0.5 || Math.abs(mouse.onT - mouse.on) > 0.01
    return booting || pulsing || moving || hover >= 0 || chase > 0.01 || chaseT > 0 || (surgeAt >= 0 && t - surgeAt < 2)
  }

  function frame(ts: number, once = false) {
    const c0 = performance.now()
    const t = now()
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016
    last = ts
    const k = opts.reduced ? 1 : 1 - Math.exp(-dt * 7)
    tilt.x += (tilt.tx - tilt.x) * k
    tilt.y += (tilt.ty - tilt.y) * k
    const km = opts.reduced ? 1 : 1 - Math.exp(-dt * 22)
    mouse.x += (mouse.tx - mouse.x) * km
    mouse.y += (mouse.ty - mouse.y) * km
    mouse.on += (mouse.onT - mouse.on) * (1 - Math.exp(-dt * 6))
    chase += (chaseT - chase) * (1 - Math.exp(-dt * 2))
    surge = surgeAt >= 0 ? ease((t - surgeAt) / 0.9) : 0
    const boot = bootAt === Infinity ? -1 : t - bootAt
    stats.boot = boot
    const expo = bootAt === Infinity ? 0.58 : 0.58 + 0.42 * ease(boot / 0.8)

    gl!.uniform2f(U.uRes, canvas.width, canvas.height)
    gl!.uniform1f(U.uDpr, dpr)
    gl!.uniform4f(U.uRect, rect.x, rect.y, rect.w, rect.h)
    gl!.uniform2f(U.uMouse, mouse.x, mouse.y)
    gl!.uniform1f(U.uMouseOn, mouse.on)
    gl!.uniform2f(U.uTilt, tilt.x, tilt.y)
    gl!.uniform1f(U.uT, t)
    gl!.uniform1f(U.uBoot, boot)
    gl!.uniform1f(U.uHover, hover)
    gl!.uniform1f(U.uChase, chase)
    gl!.uniform1f(U.uSurge, surge)
    gl!.uniform2f(U.uSurgeAt, surgePos.x, surgePos.y)
    gl!.uniform1f(U.uExpo, expo)
    gl!.uniform1f(U.uDof, opts.lite ? 1.6 : 2.6)
    gl!.uniform4fv(U.uPulse, pulses)
    gl!.drawArrays(gl!.TRIANGLES, 0, 3)

    const cpu = performance.now() - c0
    stats.frames++
    stats.cpuMs = stats.cpuMs * 0.9 + cpu * 0.1
    stats.dtMs = stats.dtMs * 0.9 + dt * 1000 * 0.1
    if (stats.frames % 20 === 0 || once) onStats(stats, active)
    dirty = false
    if (once || !active) return
    if (animating(t)) rafId = raf(frame)
    else {
      rafId = 0
      last = 0
      onStats(stats, active)
    }
  }

  function poke() {
    dirty = true
    if (!active) return
    if (!rafId) rafId = raf(frame)
  }

  function setActive(on: boolean) {
    if (on === active) return
    active = on
    caf(rafId)
    rafId = 0
    last = 0
    if (on) poke()
    onStats(stats, on)
  }

  const target = canvas as unknown as EventTarget
  const lost = (e: Event) => {
    e.preventDefault()
    setActive(false)
    onLost()
  }
  target.addEventListener?.('webglcontextlost', lost)
  resize(opts.w, opts.h, opts.dpr)

  return {
    handle(m) {
      switch (m.t) {
        case 'resize':
          resize(m.w, m.h, m.dpr)
          break
        case 'layout':
          if (m.id !== layout) {
            layout = m.id
            upload()
          }
          break
        case 'rect':
          Object.assign(rect, { x: m.x, y: m.y, w: m.w, h: m.h })
          break
        case 'pointer':
          if (m.on && mouse.onT === 0) {
            mouse.x = m.x
            mouse.y = m.y
          }
          mouse.tx = m.x
          mouse.ty = m.y
          mouse.onT = m.on ? 1 : 0
          break
        case 'tilt':
          tilt.tx = m.x
          tilt.ty = m.y
          break
        case 'boot':
          bootAt = now() - m.ago
          break
        case 'on':
          bootAt = -100
          break
        case 'hover':
          hover = m.net
          break
        case 'pulse':
          for (const n of m.nets) {
            pulses.set([n, now(), m.dir, 1.4], pi * 4)
            pi = (pi + 1) % 6
          }
          break
        case 'chase':
          chaseT = m.on ? 1 : 0
          break
        case 'surge':
          surgePos.x = m.x
          surgePos.y = m.y
          surgeAt = now()
          break
        case 'active':
          setActive(m.on)
          break
        case 'destroy':
          setActive(false)
          target.removeEventListener?.('webglcontextlost', lost)
          gl!.deleteProgram(prog)
          for (const t of [texA, texB, texN]) gl!.deleteTexture(t)
          gl!.getExtension('WEBGL_lose_context')?.loseContext()
          return
      }
      if (active) poke()
      else if (dirty && m.t !== 'active') {
        // paused (hidden or scrolled away) but the layout changed: draw one still frame so a later resume is correct
        frame(performance.now(), true)
      }
    },
  }
}
